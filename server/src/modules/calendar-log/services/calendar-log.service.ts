import { Injectable } from "@nestjs/common"
import { CalendarLogRepository } from "modules/calendar-log/repositories/calendar-log.repository"
import { CalendarLogMapper } from "modules/calendar-log/mappers/calendar-log.mapper"
import { GetCalendarLogsDto } from "modules/calendar-log/models/dto/get-calendar-logs.dto"
import { CalendarLogGet } from "modules/calendar-log/models/dto/calendar-log-get.dto"
import {
  CalendarLogCursor,
  decodeCursor,
  encodeCursor,
  invalidCalendarLogCursor,
  isFragmentResumeCursor,
  timestampTextToDate,
} from "modules/calendar-log/models/calendar-log-cursor"
import { CalendarLogSearchV1Response } from "modules/calendar-log/models/dto/calendar-log-search-v1-response.dto"
import { SearchCalendarLogsV1Dto } from "modules/calendar-log/models/dto/search-calendar-logs-v1.dto"
import { CalendarLogMetricsService } from "modules/calendar-log/services/calendar-log-metrics.service"
import {
  CalendarLogV1Projection,
  getFragmentSerialization,
  projectCalendarLogV1,
  serializedJsonBytes,
} from "modules/calendar-log/models/calendar-log-v1-projection"
import { ByteLruCache } from "modules/shared/cache/byte-lru-cache"

export const MAX_SERIALIZED_PAGE_BYTES = 900_000
const MAX_PROJECTION_CACHE_ENTRIES = 1_024
const MAX_PROJECTION_CACHE_BYTES = 12 * 1024 * 1024
const MAX_LEGACY_JSON_CACHE_ENTRIES = 1_024
const MAX_LEGACY_JSON_CACHE_BYTES = 4 * 1024 * 1024

type PendingCursorSpec = {
  asOfText: string
  createdAtText: string
  id: string
  offset: number
}

const estimateProjectionBytes = (
  projection: CalendarLogV1Projection,
): number => {
  let bytes = 128
  for (let i = 0; i < projection.fragments.length; i++) {
    // Count both the cached WeakMap JSON string and the hydrated DTO tree.
    bytes += getFragmentSerialization(projection.fragments[i]).bytes * 2
  }
  return bytes
}

@Injectable()
export class CalendarLogService {
  /**
   * Byte-bounded LRU cache of immutable `CalendarLogV1Projection` keyed by
   * `${id}:${createdAtText}:${calendarName}` so repeated reads of large
   * fragmented logs skip mapping and `JSON.stringify` entirely.
   */
  private readonly projectionCache = new ByteLruCache<
    string,
    CalendarLogV1Projection
  >({
    maxEntries: MAX_PROJECTION_CACHE_ENTRIES,
    maxBytes: MAX_PROJECTION_CACHE_BYTES,
  })
  private readonly legacyJsonCache = new ByteLruCache<string, string>({
    maxEntries: MAX_LEGACY_JSON_CACHE_ENTRIES,
    maxBytes: MAX_LEGACY_JSON_CACHE_BYTES,
  })

  constructor(
    private readonly repository: CalendarLogRepository,
    private readonly mapper: CalendarLogMapper,
    private readonly metrics: CalendarLogMetricsService,
  ) {}

  async getCalendarLogs(
    payload: GetCalendarLogsDto,
  ): Promise<CalendarLogGet[]> {
    const logs = await this.repository.findByCalendarTokens(payload.tokens)
    return logs.map((log) => this.mapper.toCalendarLogGet(log))
  }

  /**
   * Pre-serialized fast path for legacy `POST /calendar-logs/search`.
   * Reuses cached JSON per immutable log row so Express skips re-stringifying
   * hundreds of logs on every request.
   */
  async getCalendarLogsSerialized(
    payload: GetCalendarLogsDto,
  ): Promise<string> {
    const logs = await this.repository.findByCalendarTokens(payload.tokens)
    if (logs.length === 0) return "[]"

    const chunks = new Array<string>(logs.length)
    for (let i = 0; i < logs.length; i++) {
      const log = logs[i]
      const key = `${log.id}:${log.createdAt.getTime()}:${
        log.calendar?.name ?? ""
      }:${log.calendar?.token ?? ""}`
      let json = this.legacyJsonCache.get(key)
      if (json === undefined) {
        json = JSON.stringify(this.mapper.toCalendarLogGet(log))
        this.legacyJsonCache.set(key, json, json.length * 2)
      }
      chunks[i] = json
    }
    return `[${chunks.join(",")}]`
  }

  /**
   * One bounded, snapshot-bound page of calendar logs.
   *
   * Nothing here catches to log. The only deliberate throw is the malformed
   * cursor's `BadRequestException` with its constant message; anything else
   * propagates to Nest's default exception layer as the standard sanitized 5xx.
   * A hand-written catch on this path would be a chance to interpolate the
   * payload into a message. `sanitizeLog`'s id rule does target the opaque
   * `nanoid()` run a calendar token is, but a redactor is a pattern match with
   * edges — never emitting the token is a stronger guarantee than trusting
   * one, so not logging is what this path relies on.
   */
  async searchV1(
    payload: SearchCalendarLogsV1Dto,
  ): Promise<CalendarLogSearchV1Response> {
    const built = await this.buildSearchV1(payload, false)
    return built.response
  }

  /**
   * Pre-serialized JSON fast path for `POST /v1/calendar-logs/search`:
   * assembles the response directly from cached `fragment.serializedJson`
   * chunks without re-stringifying 50 items or 256KB fragments.
   */
  async searchV1Serialized(payload: SearchCalendarLogsV1Dto): Promise<string> {
    const built = await this.buildSearchV1(payload, true)
    const { response, itemJsons } = built
    const unreadPart =
      response.unreadCount !== undefined
        ? `,"unreadCount":${response.unreadCount}`
        : ""
    return `{"items":[${itemJsons.join(",")}],"nextCursor":${JSON.stringify(
      response.nextCursor,
    )},"asOf":${JSON.stringify(response.asOf)}${unreadPart}}`
  }

  private async buildSearchV1(
    payload: SearchCalendarLogsV1Dto,
    collectJson: boolean,
  ): Promise<{ response: CalendarLogSearchV1Response; itemJsons: string[] }> {
    const page = payload.cursor ? "following" : "first"

    let cursor: CalendarLogCursor | null = null
    if (payload.cursor) {
      try {
        cursor = decodeCursor(payload.cursor)
      } catch (error) {
        // Records a counter with two literal labels and rethrows untouched.
        // This is telemetry, not logging: nothing about the value is emitted.
        this.metrics.recordSearch({ page, outcome: "invalid_cursor" })
        throw error
      }
    }

    if (payload.tokens.length === 0) {
      return { response: await this.emptyPage(cursor), itemJsons: [] }
    }

    // A cursor carries its chain's snapshot forward; only a first page takes a
    // new one. That is what stops a log arriving mid-scroll from shifting the
    // window under the reader.
    const asOfText = cursor
      ? cursor.asOfText
      : (await this.repository.getSnapshotTime()).asOfText

    const resumeOffset = isFragmentResumeCursor(cursor) ? cursor.offset : null
    const inclusiveResume = resumeOffset !== null

    // One source row beyond the maximum number of virtual items decides
    // whether the chain continues. An inclusive fragment resume can add its
    // anchored row without reducing that look-ahead.
    const [rows, unreadCount] = await Promise.all([
      this.repository.searchPage({
        tokens: payload.tokens,
        asOfText,
        cursor,
        limit: payload.limit + 1 + (inclusiveResume ? 1 : 0),
      }),
      this.countUnread(payload, cursor, asOfText),
    ])

    if (
      inclusiveResume &&
      (rows[0]?.log.id !== cursor?.id ||
        rows[0]?.createdAtText !== cursor?.createdAtText)
    ) {
      throw invalidCalendarLogCursor()
    }

    const asOf = timestampTextToDate(asOfText)
    const response: CalendarLogSearchV1Response = {
      items: [],
      nextCursor: null,
      asOf,
      unreadCount,
    }
    const itemJsons: string[] = []

    const nullEnvelopeBytes = serializedJsonBytes(response) - 2
    let serializedItemsBytes = 0
    let consumedRows = 0
    let overflowEntries = 0
    let lastCursorSpec: PendingCursorSpec | null = null
    let itemCount = 0

    outer: for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex]
      const projectionKey = `${row.log.id}:${row.createdAtText}:${
        row.log.calendar?.name ?? ""
      }`
      let projection = this.projectionCache.get(projectionKey)
      if (!projection) {
        projection = projectCalendarLogV1(this.mapper.toCalendarLogV1(row.log))
        this.projectionCache.set(
          projectionKey,
          projection,
          estimateProjectionBytes(projection),
        )
      }

      let fragments = projection.fragments
      if (rowIndex === 0 && resumeOffset !== null) {
        if (resumeOffset >= projection.totalEntries) {
          throw invalidCalendarLogCursor()
        }
        const fragmentIndex = fragments.findIndex(
          (fragment) => fragment.startOffset === resumeOffset,
        )
        if (fragmentIndex === -1) throw invalidCalendarLogCursor()
        fragments = fragments.slice(fragmentIndex)
      }

      for (
        let fragmentIndex = 0;
        fragmentIndex < fragments.length;
        fragmentIndex += 1
      ) {
        const fragment = fragments[fragmentIndex]
        const hasLaterFragment = fragmentIndex + 1 < fragments.length
        const hasLaterRow = rowIndex + 1 < rows.length
        const hasNext = hasLaterFragment || hasLaterRow

        const fragmentSerialization = getFragmentSerialization(fragment)
        const fragmentBytes = fragmentSerialization.bytes
        const candidateItemsBytes =
          serializedItemsBytes + (itemCount > 0 ? 1 : 0) + fragmentBytes

        // Only encode cursor eagerly when approaching the byte budget (avoids 49 wasted base64 encodings)
        let encodedCursor: string | null = null
        let candidateResponseBytes =
          nullEnvelopeBytes + (hasNext ? 220 : 0) + candidateItemsBytes
        if (
          itemCount > 0 &&
          candidateResponseBytes > MAX_SERIALIZED_PAGE_BYTES - 256
        ) {
          if (hasNext) {
            encodedCursor = encodeCursor({
              version: 2,
              asOfText,
              createdAtText: row.createdAtText,
              id: row.log.id,
              offset: hasLaterFragment ? fragment.endOffset : 0,
            })
          }
          const cursorDelta = encodedCursor ? encodedCursor.length - 2 : 0
          candidateResponseBytes =
            nullEnvelopeBytes + cursorDelta + candidateItemsBytes
          if (candidateResponseBytes > MAX_SERIALIZED_PAGE_BYTES) {
            break outer
          }
        }

        if (collectJson) {
          itemJsons.push(fragmentSerialization.json)
        } else {
          response.items.push(fragment.item)
        }
        itemCount += 1
        lastCursorSpec = hasNext
          ? {
              asOfText,
              createdAtText: row.createdAtText,
              id: row.log.id,
              offset: hasLaterFragment ? fragment.endOffset : 0,
            }
          : null
        response.nextCursor = encodedCursor
        serializedItemsBytes = candidateItemsBytes
        if (fragmentIndex === 0) consumedRows += 1
        if (fragment.oversized) overflowEntries += 1
        if (itemCount === payload.limit) break outer
      }
    }

    if (lastCursorSpec && response.nextCursor === null) {
      response.nextCursor = encodeCursor({
        version: 2,
        ...lastCursorSpec,
      })
    }

    this.metrics.recordPageRows(consumedRows, page)
    if (overflowEntries > 0) {
      this.metrics.recordFragmentOverflow(overflowEntries)
    }
    this.metrics.recordSearch({ page, outcome: "ok" })

    return { response, itemJsons }
  }

  /**
   * A student holding no calendars still gets a database-sourced `asOf`, so the
   * client's read watermark never silently switches source depending on how
   * many calendars they hold. No `calendar_log` query runs at all.
   */
  private async emptyPage(
    cursor: CalendarLogCursor | null,
  ): Promise<CalendarLogSearchV1Response> {
    const asOf = cursor
      ? timestampTextToDate(cursor.asOfText)
      : (await this.repository.getSnapshotTime()).asOf

    return {
      items: [],
      nextCursor: null,
      asOf,
      // Nothing is unread when nothing is subscribed. Still omitted on a
      // following page, where the contract says `unreadCount` never appears.
      unreadCount: cursor ? undefined : 0,
    }
  }

  /**
   * The count is defined against the *first* page's snapshot, so it is computed
   * once per chain. A request carrying both a cursor and `unreadSince` pages
   * normally and omits the field rather than erroring — the API-behavior table
   * enumerates every 400 case and this is not one of them.
   */
  private async countUnread(
    payload: SearchCalendarLogsV1Dto,
    cursor: CalendarLogCursor | null,
    asOfText: string,
  ): Promise<number | undefined> {
    if (payload.unreadSince === undefined || cursor) return undefined

    const startedAt = performance.now()
    const count = await this.repository.countSince({
      tokens: payload.tokens,
      unreadSince: new Date(payload.unreadSince),
      asOfText,
    })
    this.metrics.recordUnreadCountDuration(performance.now() - startedAt)

    return count
  }
}
