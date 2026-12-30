import { createHash, type Hash } from "node:crypto"
import { Injectable } from "@nestjs/common"
import { DEFAULT_COLOR } from "modules/calendar/helpers/calendar-event.helper"
import { CalendarHelper } from "modules/calendar/helpers/calendar.helper"
import { titleWithStatus } from "modules/calendar/helpers/title-with-status"
import { CalendarForPublic } from "modules/calendar/models/dto/calendar-for-public.dto"
import {
  CalendarStatus,
  CalendarStatusEnum,
} from "modules/calendar/models/dto/calendar-status.dto"
import { CalendarRefreshProblem } from "modules/calendar/models/dto/calendar-refresh-problem.dto"
import { CalendarWithContent } from "modules/calendar/models/dto/calendar-with-content.dto"
import {
  CalendarRepository,
  CalendarSyncMetadataRow,
} from "modules/calendar/repositories/calendar.repository"
import { CalendarRefreshService } from "modules/calendar/services/calendar-refresh.service"
import { CalendarEventCustomFields } from "modules/fetch/models/event.model"
import { ByteLruCache } from "modules/shared/cache/byte-lru-cache"
import {
  brotliFastAsync,
  ContentEncoding,
} from "modules/shared/http/accept-encoding"
import {
  assembleSingleMemberGzip,
  DeflatePart,
  deflateRawSyncFlushAsync,
  deflateRawSyncFlushSync,
  inflateDeflatePartsAsync,
  toExactBuffer,
} from "modules/shared/http/gzip-concat"
import { slugify } from "modules/shared/utils/slugify"
import { EventSubject } from "modules/subject/models/event-subject.model"
import { CalendarSubjectRepository } from "modules/subject/repositories/calendar-subject.repository"

type CachedCalendarChunk = {
  fingerprint: string
  part: DeflatePart
}

export type SerializedCalendarsBodyPayload = {
  notModified?: false
  etag: string
  body: Buffer
  encoding: ContentEncoding
  revalidating?: boolean
}

export type SerializedCalendarsPayload =
  | {
      notModified: true
      etag: string
      revalidating?: boolean
    }
  | SerializedCalendarsBodyPayload

const normalizeEtagToken = (raw: string): string => {
  const trimmed = raw.trim()
  return trimmed.startsWith("W/") || trimmed.startsWith("w/")
    ? trimmed.slice(2).trim()
    : trimmed
}

export const matchesIfNoneMatch = (
  header: string | string[] | undefined,
  etag: string,
): boolean => {
  if (!header) return false
  const raw = Array.isArray(header) ? header.join(",") : header
  if (!raw.trim()) return false
  const target = normalizeEtagToken(etag)
  const candidates = raw.split(",")
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i].trim()
    if (candidate === "*" || normalizeEtagToken(candidate) === target) {
      return true
    }
  }
  return false
}

const MAX_CALENDAR_CACHE_ENTRIES = 2_048
const MAX_CALENDAR_CACHE_BYTES = 24 * 1024 * 1024 // 24 MB hard ceiling
const MAX_BATCH_CACHE_ENTRIES = 512
const MAX_BATCH_CACHE_BYTES = 12 * 1024 * 1024 // 12 MB hard ceiling
const ASYNC_STATUSES_DEFLATE_THRESHOLD = 8_192
const MAX_DEFLATE_CONCURRENCY = 8

/**
 * Maps `items` through `fn` with at most `concurrency` in-flight promises,
 * preserving input index order in the returned array so cold-cache bursts
 * cannot spawn thousands of simultaneous native zlib compressors.
 */
export const mapWithBoundedConcurrency = async <T, R>(
  items: readonly T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> => {
  const results = new Array<R>(items.length)
  if (items.length === 0) return results
  let nextIndex = 0
  const workerCount = Math.min(Math.max(1, concurrency), items.length)
  const worker = async () => {
    while (true) {
      const index = nextIndex++
      if (index >= items.length) return
      results[index] = await fn(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: workerCount }, worker))
  return results
}

const RAW_OPEN_ARRAY = Buffer.from("[", "utf8")
const RAW_CLOSE_ARRAY = Buffer.from("]", "utf8")
const RAW_COMMA = Buffer.from(",", "utf8")
const RAW_WITH_STATUSES_PREFIX = Buffer.from('{"calendars":[', "utf8")
const RAW_WITH_STATUSES_MID = Buffer.from('],"statuses":', "utf8")
const RAW_WITH_STATUSES_SUFFIX = Buffer.from("}", "utf8")

const PART_OPEN_ARRAY = deflateRawSyncFlushSync(RAW_OPEN_ARRAY)
const PART_CLOSE_ARRAY = deflateRawSyncFlushSync(RAW_CLOSE_ARRAY)
const PART_COMMA = deflateRawSyncFlushSync(RAW_COMMA)
const PART_WITH_STATUSES_PREFIX = deflateRawSyncFlushSync(
  RAW_WITH_STATUSES_PREFIX,
)
const PART_WITH_STATUSES_MID = deflateRawSyncFlushSync(RAW_WITH_STATUSES_MID)
const PART_WITH_STATUSES_SUFFIX = deflateRawSyncFlushSync(
  RAW_WITH_STATUSES_SUFFIX,
)

const deflateStatuses = (
  statuses: string,
): Promise<DeflatePart> | DeflatePart => {
  const buf = Buffer.from(statuses, "utf8")
  return buf.byteLength > ASYNC_STATUSES_DEFLATE_THRESHOLD
    ? deflateRawSyncFlushAsync(buf)
    : deflateRawSyncFlushSync(buf)
}

const buildBatchDeflateParts = (
  chunks: readonly DeflatePart[],
  statusesPart?: DeflatePart,
): DeflatePart[] => {
  const parts: DeflatePart[] = []
  parts.push(
    statusesPart === undefined ? PART_OPEN_ARRAY : PART_WITH_STATUSES_PREFIX,
  )
  for (let i = 0; i < chunks.length; i++) {
    if (i > 0) parts.push(PART_COMMA)
    parts.push(chunks[i])
  }
  if (statusesPart === undefined) {
    parts.push(PART_CLOSE_ARRAY)
  } else {
    parts.push(PART_WITH_STATUSES_MID, statusesPart, PART_WITH_STATUSES_SUFFIX)
  }
  return parts
}

/**
 * Conservative retained JS heap overhead per `ByteLruCache` entry (Map slot,
 * Entry wrapper, Buffer/object header) in addition to key and value bytes.
 */
const CACHE_ENTRY_OVERHEAD_BYTES = 256

const batchEntryByteSize = (key: string, body: Buffer): number =>
  body.byteLength +
  Buffer.byteLength(key, "utf8") * 2 +
  CACHE_ENTRY_OVERHEAD_BYTES

const calendarEntryByteSize = (
  key: string,
  fingerprint: string,
  part: DeflatePart,
): number =>
  part.rawDeflate.byteLength +
  Buffer.byteLength(key, "utf8") * 2 +
  Buffer.byteLength(fingerprint, "utf8") * 2 +
  CACHE_ENTRY_OVERHEAD_BYTES

const updateHashField = (hash: Hash, value: string): void => {
  hash.update(`${Buffer.byteLength(value, "utf8")}:`)
  hash.update(value)
  hash.update("\0")
}

const buildCalendarFingerprint = (row: CalendarSyncMetadataRow): string =>
  JSON.stringify([
    row.token,
    row.name,
    row.schoolName ?? null,
    row.schoolId ?? null,
    row.schoolEntityName ?? null,
    row.lastUpdatedAt.getTime(),
    row.contentCtid ?? null,
    row.contentXmin ?? null,
    row.subjectCtid ?? null,
    row.subjectXmin ?? null,
  ])

const serializeCalendarWithRawEvents = (
  row: CalendarSyncMetadataRow,
  rawEvents: Record<string, unknown>[],
  subjects: EventSubject[],
  hasStatusInTitle: boolean,
  contentExportedAt?: Date | string | null,
): string => {
  const colorBySubjects = new Map<string, string>()
  for (let i = 0; i < subjects.length; i++) {
    colorBySubjects.set(subjects[i].name, subjects[i].color)
  }

  const exportedAtIso =
    contentExportedAt == null
      ? undefined
      : contentExportedAt instanceof Date
        ? contentExportedAt.toISOString()
        : new Date(contentExportedAt).toISOString()

  const colorByTitle = new Map<string, string>()
  const len = rawEvents.length

  // Mutate the freshly pg-parsed event objects in place instead of allocating
  // thousands of shallow clones solely to attach `color` and `groupColor`.
  for (let i = 0; i < len; i++) {
    const event = rawEvents[i]
    const title = (event.title as string) ?? ""
    let color = colorByTitle.get(title)
    if (color === undefined) {
      color = colorBySubjects.get(slugify(title)) || DEFAULT_COLOR
      colorByTitle.set(title, color)
    }
    event.color = color
    event.groupColor = DEFAULT_COLOR
    if (exportedAtIso !== undefined) {
      event.exportedAt = exportedAtIso
    }
    if (hasStatusInTitle) {
      event.title = titleWithStatus({
        title,
        fields: event.fields as CalendarEventCustomFields | null,
      })
    }
    // `JSON.stringify` leaves it out, without the cost of `delete`.
    event.source = undefined
  }

  const calendar: CalendarForPublic = {
    id: row.id,
    token: row.token,
    name: row.name,
    schoolName: row.schoolEntityName || row.schoolName,
    schoolId: row.schoolId ?? undefined,
    lastUpdatedAt: row.lastUpdatedAt,
    createdAt: row.createdAt,
  }

  return JSON.stringify({ calendar, events: rawEvents })
}

/** One status per distinct token, in the order of the request. */
const buildStatuses = (
  tokens: string[],
  found: CalendarSyncMetadataRow[],
  problems: ReadonlyMap<string, CalendarRefreshProblem>,
): CalendarStatus[] => {
  const idByToken = new Map(found.map((row) => [row.token, row.id]))
  return [...new Set(tokens)].map((token) => {
    const id = idByToken.get(token)
    if (id === undefined) return { token, status: CalendarStatusEnum.NOT_FOUND }
    return {
      token,
      status: CalendarStatusEnum.FOUND,
      problem: problems.get(id),
    }
  })
}

@Injectable()
export class CalendarService {
  private readonly calendarJsonCache = new ByteLruCache<
    string,
    CachedCalendarChunk
  >({
    maxEntries: MAX_CALENDAR_CACHE_ENTRIES,
    maxBytes: MAX_CALENDAR_CACHE_BYTES,
  })
  private readonly batchResponseCache = new ByteLruCache<string, Buffer>({
    maxEntries: MAX_BATCH_CACHE_ENTRIES,
    maxBytes: MAX_BATCH_CACHE_BYTES,
  })

  constructor(
    private readonly repository: CalendarRepository,
    private readonly calendarSubjectRepository: CalendarSubjectRepository,
    private readonly calendarHelper: CalendarHelper,
    private readonly calendarRefreshService: CalendarRefreshService,
  ) {}

  async findCalendarByToken(token: string): Promise<CalendarForPublic> {
    return this.repository.findPublicByToken(token)
  }

  async renameCalendar(
    token: string,
    name: string,
  ): Promise<CalendarForPublic> {
    return this.repository.renameByToken(token, name)
  }

  async findCalendarsForPublic(
    tokens: string[],
  ): Promise<CalendarWithContent[]> {
    if (tokens.length === 0) return []

    const calendarsWithContent =
      await this.repository.findByTokensWithContent(tokens)
    if (calendarsWithContent.length === 0) return []

    const subjects =
      await this.calendarSubjectRepository.findSubjectsByCalendarIds(
        calendarsWithContent.map((calendar) => calendar.id),
      )

    return calendarsWithContent.map((calendar) =>
      this.calendarHelper.withContentForPublic({
        calendar,
        subjects: subjects[calendar.id] ?? [],
      }),
    )
  }

  /**
   * High-throughput serialized read path of the two calendar sync routes. The
   * body is the bare array of `POST /calendars/sync`, or with `withStatuses`
   * the object of `POST /v1/calendars/sync`. Only the first one says in the
   * title that a class is cancelled: its app does not read `fields.canceled`.
   *
   * Uses live PostgreSQL `(ctid, xmin)` tuple versions from `metadataRows` to
   * serve strongly-consistent cached pre-deflated calendar chunks, assembled
   * into single-member RFC 1952 gzip streams in O(K) without re-deflating or
   * materializing multi-MB JSON strings, with lazy Brotli-4 (`br`) caching.
   */
  async findCalendarsForPublicSerialized(
    tokens: string[],
    options?: {
      preloadedMetadata?: CalendarSyncMetadataRow[]
      encoding?: ContentEncoding
      wantsGzip?: boolean
      withStatuses?: boolean
      ifNoneMatch?: undefined
    },
  ): Promise<SerializedCalendarsBodyPayload>
  async findCalendarsForPublicSerialized(
    tokens: string[],
    options: {
      preloadedMetadata?: CalendarSyncMetadataRow[]
      encoding?: ContentEncoding
      wantsGzip?: boolean
      withStatuses?: boolean
      ifNoneMatch: string | string[] | undefined
    },
  ): Promise<SerializedCalendarsPayload>
  async findCalendarsForPublicSerialized(
    tokens: string[],
    options: {
      preloadedMetadata?: CalendarSyncMetadataRow[]
      encoding?: ContentEncoding
      wantsGzip?: boolean
      withStatuses?: boolean
      ifNoneMatch?: string | string[]
    } = {},
  ): Promise<SerializedCalendarsPayload> {
    const encoding: ContentEncoding =
      options.encoding ?? (options.wantsGzip ? "gzip" : "identity")
    const found =
      options.preloadedMetadata ??
      (await this.repository.findMetadataForSync(tokens))

    const statuses = options.withStatuses
      ? JSON.stringify(
          buildStatuses(
            tokens,
            found,
            await this.calendarRefreshService.findProblems(
              found.map(({ id }) => id),
              {
                lastUpdatedAtById: new Map(
                  found.map(({ id, lastUpdatedAt }) => [id, lastUpdatedAt]),
                ),
                urlById: new Map(found.map(({ id, url }) => [id, url])),
              },
            ),
          ),
        )
      : undefined

    // A calendar whose classes were never saved: an answer without events would
    // clear the timetable on the device. The bare array has no other way to say
    // that the calendar exists, so it keeps sending it empty.
    const metadata = options.withStatuses
      ? found.filter((row) => row.contentCtid !== null)
      : found

    const hasStatusInTitle = !options.withStatuses

    const fingerprints = new Array<string>(metadata.length)
    const rowFingerprints = new Array<string>(metadata.length)
    for (let i = 0; i < metadata.length; i++) {
      const row = metadata[i]
      const fp = buildCalendarFingerprint(row)
      rowFingerprints[i] = fp
      fingerprints[i] = `${row.id}:${fp}`
    }

    const contentDigest = this.buildContentDigest(
      fingerprints,
      statuses,
      hasStatusInTitle,
    )
    const etag = `"${contentDigest}"`
    if (matchesIfNoneMatch(options.ifNoneMatch, etag)) {
      return { notModified: true, etag }
    }

    if (metadata.length === 0) {
      return this.getOrBuildBatch(contentDigest, etag, [], statuses, encoding)
    }

    const batchKey = this.buildBatchCacheKey(contentDigest, encoding)
    const cachedBatch = this.batchResponseCache.get(batchKey)
    if (cachedBatch) {
      return { etag, body: cachedBatch, encoding }
    }

    const cacheKeyOf = (id: string) => (hasStatusInTitle ? `${id}:v3` : id)

    // Capture cache-hit deflate parts eagerly BEFORE any await so concurrent
    // LRU evictions during DB I/O can never cause a missing entry.
    const chunks = new Array<DeflatePart>(metadata.length)
    const missedIds: string[] = []
    const missedIndices: number[] = []

    for (let i = 0; i < metadata.length; i++) {
      const row = metadata[i]
      const fp = rowFingerprints[i]
      const cached = this.calendarJsonCache.get(cacheKeyOf(row.id))
      if (cached && cached.fingerprint === fp) {
        chunks[i] = cached.part
      } else {
        missedIds.push(row.id)
        missedIndices.push(i)
      }
    }

    let rawChunks: Buffer[] | undefined
    if (missedIds.length > 0) {
      const rawRows =
        await this.repository.findRawContentAndSubjectsByIds(missedIds)
      const byId = new Map(rawRows.map((r) => [r.calendarId, r]))

      // A calendar deleted since the metadata was read has lost its content
      // row. Leave it out: an answer without events would clear the timetable
      // on the device.
      const stillThere = metadata.filter(
        (row, i) =>
          chunks[i] !== undefined ||
          row.contentCtid === null ||
          byId.has(row.id),
      )
      if (stillThere.length < metadata.length) {
        const kept = new Set(stillThere.map(({ id }) => id))
        const missing = metadata.flatMap(({ id }) => (kept.has(id) ? [] : [id]))
        if ((await this.repository.findByIds(missing)).length > 0) {
          throw new Error("A calendar lost its classes while it was read")
        }
        return this.findCalendarsForPublicSerialized(tokens, {
          ...options,
          preloadedMetadata: found.filter(({ id }) => !missing.includes(id)),
          ifNoneMatch: options.ifNoneMatch,
        })
      }

      const missedBuffers = missedIndices.map((idx) => {
        const row = metadata[idx]
        const raw = byId.get(row.id)
        return Buffer.from(
          serializeCalendarWithRawEvents(
            row,
            raw?.events ?? [],
            raw?.subjects ?? [],
            hasStatusInTitle,
            raw?.contentExportedAt,
          ),
          "utf8",
        )
      })
      const deflatedParts = await mapWithBoundedConcurrency(
        missedBuffers,
        MAX_DEFLATE_CONCURRENCY,
        (buf) => deflateRawSyncFlushAsync(buf),
      )

      for (let m = 0; m < missedIndices.length; m++) {
        const idx = missedIndices[m]
        const row = metadata[idx]
        const part = deflatedParts[m]
        chunks[idx] = part
        const calendarKey = cacheKeyOf(row.id)
        const fingerprint = rowFingerprints[idx]
        this.calendarJsonCache.set(
          calendarKey,
          { fingerprint, part },
          calendarEntryByteSize(calendarKey, fingerprint, part),
        )
      }

      if (missedIndices.length === metadata.length) {
        rawChunks = missedBuffers
      }
    }

    return this.getOrBuildBatch(
      contentDigest,
      etag,
      chunks,
      statuses,
      encoding,
      batchKey,
      rawChunks,
    )
  }

  private buildContentDigest(
    fingerprints: readonly string[],
    statuses: string | undefined,
    hasStatusInTitle: boolean,
  ): string {
    const hash = createHash("sha256")
    hash.update(hasStatusInTitle ? "v3\0" : "v1\0")
    hash.update(`${fingerprints.length}\0`)
    for (let i = 0; i < fingerprints.length; i++) {
      updateHashField(hash, fingerprints[i])
    }
    if (statuses !== undefined) {
      hash.update("1\0")
      updateHashField(hash, statuses)
    } else {
      hash.update("0\0")
    }
    return hash.digest("hex")
  }

  private buildBatchCacheKey(
    contentDigest: string,
    encoding: ContentEncoding,
  ): string {
    return createHash("sha256")
      .update(`${encoding}\0`)
      .update(contentDigest)
      .digest("hex")
  }

  private async getOrBuildBatch(
    contentDigest: string,
    etag: string,
    chunks: readonly DeflatePart[],
    statuses: string | undefined,
    encoding: ContentEncoding,
    precomputedKey?: string,
    rawChunks?: readonly Buffer[],
  ): Promise<SerializedCalendarsBodyPayload> {
    const batchKey =
      precomputedKey ?? this.buildBatchCacheKey(contentDigest, encoding)
    const cached = this.batchResponseCache.get(batchKey)
    if (cached) {
      return { etag, body: cached, encoding }
    }

    if (encoding === "gzip") {
      const statusesPart =
        statuses === undefined ? undefined : await deflateStatuses(statuses)
      const parts = buildBatchDeflateParts(chunks, statusesPart)
      const gzipBuffer = assembleSingleMemberGzip(parts)
      this.batchResponseCache.set(
        batchKey,
        gzipBuffer,
        batchEntryByteSize(batchKey, gzipBuffer),
      )
      return { etag, body: gzipBuffer, encoding: "gzip" }
    }

    const existingRaw =
      encoding === "br"
        ? this.batchResponseCache.get(
            this.buildBatchCacheKey(contentDigest, "identity"),
          )
        : undefined
    const rawJson =
      existingRaw ??
      (await this.materializeBatchJson(chunks, statuses, rawChunks))

    if (encoding === "identity") {
      const exactJson = toExactBuffer(rawJson)
      this.batchResponseCache.set(
        batchKey,
        exactJson,
        batchEntryByteSize(batchKey, exactJson),
      )
      return { etag, body: exactJson, encoding: "identity" }
    }

    // Store only the compact Brotli buffer when the caller accepts br so large
    // batches fit cleanly under the byte ceiling without retaining the
    // uncompressed payload alongside it.
    const brotliBuffer = await brotliFastAsync(rawJson)
    this.batchResponseCache.set(
      batchKey,
      brotliBuffer,
      batchEntryByteSize(batchKey, brotliBuffer),
    )
    return { etag, body: brotliBuffer, encoding: "br" }
  }

  private async materializeBatchJson(
    chunks: readonly DeflatePart[],
    statuses: string | undefined,
    rawChunks?: readonly Buffer[],
  ): Promise<Buffer> {
    if (chunks.length === 0) {
      return Buffer.from(
        statuses === undefined
          ? "[]"
          : `{"calendars":[],"statuses":${statuses}}`,
        "utf8",
      )
    }
    if (rawChunks && rawChunks.length === chunks.length) {
      const buffers: Buffer[] = [
        statuses === undefined ? RAW_OPEN_ARRAY : RAW_WITH_STATUSES_PREFIX,
      ]
      for (let i = 0; i < rawChunks.length; i++) {
        if (i > 0) buffers.push(RAW_COMMA)
        buffers.push(rawChunks[i])
      }
      if (statuses === undefined) {
        buffers.push(RAW_CLOSE_ARRAY)
      } else {
        buffers.push(
          RAW_WITH_STATUSES_MID,
          Buffer.from(statuses, "utf8"),
          RAW_WITH_STATUSES_SUFFIX,
        )
      }
      return Buffer.concat(buffers)
    }
    const statusesPart =
      statuses === undefined ? undefined : await deflateStatuses(statuses)
    const parts = buildBatchDeflateParts(chunks, statusesPart)
    return inflateDeflatePartsAsync(parts)
  }
}
