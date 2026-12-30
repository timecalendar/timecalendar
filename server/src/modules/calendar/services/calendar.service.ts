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
} from "modules/shared/http/gzip-concat"
import { slugify } from "modules/shared/utils/slugify"
import { EventSubject } from "modules/subject/models/event-subject.model"
import { CalendarSubjectRepository } from "modules/subject/repositories/calendar-subject.repository"

type CachedCalendarChunk = {
  fingerprint: string
  part: DeflatePart
}

type CachedBatchEntry = {
  jsonBuffer?: Buffer
  gzipBuffer?: Buffer
  brotliBuffer?: Buffer
}

export type SerializedCalendarsPayload = {
  body: Buffer
  encoding: ContentEncoding
}

const MAX_CALENDAR_CACHE_ENTRIES = 2_048
const MAX_CALENDAR_CACHE_BYTES = 24 * 1024 * 1024 // 24 MB hard ceiling
const MAX_BATCH_CACHE_ENTRIES = 512
const MAX_BATCH_CACHE_BYTES = 12 * 1024 * 1024 // 12 MB hard ceiling
const ASYNC_STATUSES_DEFLATE_THRESHOLD = 8_192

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

const batchEntryBytes = (entry: CachedBatchEntry): number =>
  (entry.jsonBuffer?.byteLength ?? 0) +
  (entry.gzipBuffer?.byteLength ?? 0) +
  (entry.brotliBuffer?.byteLength ?? 0)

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

const buildCalendarFingerprint = (row: CalendarSyncMetadataRow): string =>
  `${row.token}|${row.name}|${row.schoolName ?? ""}|${row.schoolId ?? ""}|${
    row.schoolEntityName ?? ""
  }|${row.lastUpdatedAt.getTime()}|${row.contentCtid ?? ""}:${
    row.contentXmin ?? ""
  }|${row.subjectCtid ?? ""}:${row.subjectXmin ?? ""}`

const serializeCalendarWithRawEvents = (
  row: CalendarSyncMetadataRow,
  rawEvents: Record<string, unknown>[],
  subjects: EventSubject[],
  hasStatusInTitle: boolean,
): string => {
  const colorBySubjects = new Map<string, string>()
  for (let i = 0; i < subjects.length; i++) {
    colorBySubjects.set(subjects[i].name, subjects[i].color)
  }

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
  private readonly batchResponseCache = new ByteLruCache<
    string,
    CachedBatchEntry
  >({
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
    options: {
      preloadedMetadata?: CalendarSyncMetadataRow[]
      encoding?: ContentEncoding
      wantsGzip?: boolean
      withStatuses?: boolean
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

    if (metadata.length === 0) {
      return this.getOrBuildBatch("EMPTY", [], statuses, encoding)
    }

    const hasStatusInTitle = !options.withStatuses
    const cacheKeyOf = (id: string) => (hasStatusInTitle ? `${id}:v3` : id)

    const fingerprints = new Array<string>(metadata.length)
    // Capture cache-hit deflate parts eagerly BEFORE any await so concurrent
    // LRU evictions during DB I/O can never cause a missing entry.
    const chunks = new Array<DeflatePart>(metadata.length)
    const missedIds: string[] = []
    const missedIndices: number[] = []

    for (let i = 0; i < metadata.length; i++) {
      const row = metadata[i]
      const fp = buildCalendarFingerprint(row)
      fingerprints[i] = `${row.id}:${fp}`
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
          ),
          "utf8",
        )
      })
      const deflatedParts = await Promise.all(
        missedBuffers.map((buf) => deflateRawSyncFlushAsync(buf)),
      )

      for (let m = 0; m < missedIndices.length; m++) {
        const idx = missedIndices[m]
        const row = metadata[idx]
        const part = deflatedParts[m]
        chunks[idx] = part
        this.calendarJsonCache.set(
          cacheKeyOf(row.id),
          { fingerprint: buildCalendarFingerprint(row), part },
          part.rawDeflate.byteLength,
        )
      }

      if (missedIndices.length === metadata.length) {
        rawChunks = missedBuffers
      }
    }

    return this.getOrBuildBatch(
      fingerprints.join(","),
      chunks,
      statuses,
      encoding,
      rawChunks,
    )
  }

  private async getOrBuildBatch(
    calendarsKey: string,
    chunks: readonly DeflatePart[],
    statuses: string | undefined,
    encoding: ContentEncoding,
    rawChunks?: readonly Buffer[],
  ): Promise<SerializedCalendarsPayload> {
    const batchKey =
      statuses === undefined ? calendarsKey : `${calendarsKey}|${statuses}`
    const cached = this.batchResponseCache.get(batchKey)

    if (encoding === "gzip" && cached?.gzipBuffer) {
      return { body: cached.gzipBuffer, encoding: "gzip" }
    }
    if (encoding === "br" && cached?.brotliBuffer) {
      return { body: cached.brotliBuffer, encoding: "br" }
    }
    if (encoding === "identity" && cached?.jsonBuffer) {
      return { body: cached.jsonBuffer, encoding: "identity" }
    }

    if (encoding === "gzip") {
      const statusesPart =
        statuses === undefined ? undefined : await deflateStatuses(statuses)
      const parts = buildBatchDeflateParts(chunks, statusesPart)
      const gzipBuffer = assembleSingleMemberGzip(parts)
      this.cacheBatchVariant(batchKey, "gzipBuffer", gzipBuffer)
      return { body: gzipBuffer, encoding: "gzip" }
    }

    const rawJson =
      cached?.jsonBuffer ??
      (await this.materializeBatchJson(chunks, statuses, rawChunks))

    if (encoding === "identity") {
      this.cacheBatchVariant(batchKey, "jsonBuffer", rawJson)
      return { body: rawJson, encoding: "identity" }
    }

    const brotliBuffer = await brotliFastAsync(rawJson)
    this.cacheBatchVariant(batchKey, "brotliBuffer", brotliBuffer)
    return { body: brotliBuffer, encoding: "br" }
  }

  private cacheBatchVariant(
    batchKey: string,
    field: keyof CachedBatchEntry,
    buffer: Buffer,
  ): void {
    const entry = this.batchResponseCache.get(batchKey) ?? {}
    entry[field] = buffer
    this.batchResponseCache.set(batchKey, entry, batchEntryBytes(entry))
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
