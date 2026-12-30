import { Inject, Injectable, Logger, Optional } from "@nestjs/common"
import { NODE_ENV } from "config/constants"
import {
  findRefreshProblem,
  RefreshEvidence,
} from "modules/calendar/helpers/refresh-problem"
import { CalendarRefreshProblem } from "modules/calendar/models/dto/calendar-refresh-problem.dto"
import {
  CalendarRefreshRepository,
  RefreshedCalendar,
} from "modules/calendar/repositories/calendar-refresh.repository"
import { CalendarFetchClassification } from "modules/fetch/models/calendar-fetch-failure"
import { toErrorType } from "modules/shared/utils/to-error-type"

/** The database gives up before: this is for when all its connections are busy. */
const TIME_LIMIT_MS = 2_000

/**
 * Refresh problems change on the scale of days (`REFRESH_PROBLEM_RULE`), while
 * warm `POST /v1/calendars/sync` requests run every few seconds. Caching per
 * calendar id avoids a 4-statement `statement_timeout` transaction on every
 * warm sync while staying fresh across refreshes via generation-guarded
 * invalidation and `lastUpdatedAt` validation.
 */
const PROBLEM_CACHE_TTL_MS = 30_000
const MAX_PROBLEM_CACHE_ENTRIES = 8_192
const MAX_CALENDAR_GENERATION_ENTRIES = 16_384
const MAX_HOST_GENERATION_ENTRIES = 4_096

export const CALENDAR_REFRESH_CACHE_ENABLED = Symbol(
  "CALENDAR_REFRESH_CACHE_ENABLED",
)

export interface ProblemLookupOptions {
  /** Current `lastUpdatedAt` per calendar id to invalidate cross-process refreshes. */
  lastUpdatedAtById?: ReadonlyMap<string, Date>
  /** Calendar URLs per calendar id for host-level freshness validation. */
  urlById?: ReadonlyMap<string, string>
}

type CachedProblemEntry = {
  problem: CalendarRefreshProblem | undefined
  expiresAt: number
  calendarGen: number
  host: string
  hostGen: number
  globalGen: number
  lastUpdatedAtMs: number | null
}

type PendingLookup = {
  id: string
  host: string
  lastUpdatedAtMs: number | null
  startCalendarGen: number
  startHostGen: number
  startGlobalGen: number
}

const hostOf = (url: string | undefined): string => {
  if (!url) return ""
  const link = url.trim()
  return URL.canParse(link) ? new URL(link).hostname.toLowerCase() : ""
}

class TrackingTimeoutError extends Error {
  readonly name = "TrackingTimeoutError"
}

const inTime = async <T>(work: Promise<T>): Promise<T> => {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new TrackingTimeoutError()), TIME_LIMIT_MS)
  })
  try {
    return await Promise.race([work, late])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * An addition to the refresh of a calendar: when it fails or takes too long, it is
 * logged, and the student still gets their classes.
 */
@Injectable()
export class CalendarRefreshService {
  private readonly logger = new Logger(CalendarRefreshService.name)
  private readonly problemCache = new Map<string, CachedProblemEntry>()
  private readonly calendarGenerations = new Map<string, number>()
  private readonly hostGenerations = new Map<string, number>()
  private generationSeq = 0
  private calendarGenerationFloor = 0
  private hostGenerationFloor = 0
  private readonly cacheEnabled: boolean

  constructor(
    private readonly repository: CalendarRefreshRepository,
    @Optional()
    @Inject(CALENDAR_REFRESH_CACHE_ENABLED)
    cacheEnabled?: boolean,
  ) {
    this.cacheEnabled = cacheEnabled ?? NODE_ENV !== "test"
  }

  async recordSuccess(calendarId: string, url: string): Promise<void> {
    this.invalidate(calendarId, url)
    try {
      await inTime(this.repository.recordSuccess(calendarId, url))
    } catch (error) {
      this.warn("A success was not written", error)
    } finally {
      this.invalidate(calendarId, url)
    }
  }

  async recordFailure(
    calendar: RefreshedCalendar,
    failure: CalendarFetchClassification,
  ): Promise<void> {
    this.invalidate(calendar.id, calendar.url)
    try {
      await inTime(this.repository.recordFailure(calendar, failure))
    } catch (error) {
      this.warn("A failure was not written", error)
    } finally {
      this.invalidate(calendar.id, calendar.url)
    }
  }

  /** Only the calendars with a problem, by calendar id. */
  async findProblems(
    calendarIds: string[],
    options?: ProblemLookupOptions,
  ): Promise<Map<string, CalendarRefreshProblem>> {
    if (calendarIds.length === 0) return new Map()
    const now = new Date()
    const nowMs = now.getTime()
    const useTtlCache = this.cacheEnabled

    const result = new Map<string, CalendarRefreshProblem>()
    const pending: PendingLookup[] = []

    if (useTtlCache) {
      const seen = new Set<string>()
      for (let i = 0; i < calendarIds.length; i++) {
        const id = calendarIds[i]
        if (seen.has(id)) continue
        seen.add(id)
        const host = hostOf(options?.urlById?.get(id))
        const lastUpdatedAtMs =
          options?.lastUpdatedAtById?.get(id)?.getTime() ?? null
        const calendarGen = this.getCalendarGeneration(id)
        const hostGen = host ? this.getHostGeneration(host) : this.generationSeq
        const globalGen = this.generationSeq

        const cached = this.problemCache.get(id)
        if (
          cached &&
          cached.expiresAt > nowMs &&
          cached.lastUpdatedAtMs === lastUpdatedAtMs &&
          cached.calendarGen === calendarGen &&
          cached.host === host &&
          (host !== ""
            ? cached.hostGen === hostGen
            : cached.globalGen === globalGen)
        ) {
          this.problemCache.delete(id)
          this.problemCache.set(id, cached)
          if (cached.problem) result.set(id, cached.problem)
        } else {
          if (cached) this.problemCache.delete(id)
          pending.push({
            id,
            host,
            lastUpdatedAtMs,
            startCalendarGen: calendarGen,
            startHostGen: hostGen,
            startGlobalGen: globalGen,
          })
        }
      }
      if (pending.length === 0) return result
    }

    const queryIds = useTtlCache ? pending.map(({ id }) => id) : calendarIds
    let failed = false
    const evidence = await inTime(
      this.repository.findEvidence(queryIds, now),
    ).catch((error: unknown) => {
      failed = true
      this.warn("The failures were not read", error)
      return new Map<string, RefreshEvidence>()
    })

    if (useTtlCache && !failed) {
      const expiresAt = nowMs + PROBLEM_CACHE_TTL_MS
      for (let i = 0; i < pending.length; i++) {
        const item = pending[i]
        const known = evidence.get(item.id)
        const problem = known ? findRefreshProblem(known, now) : undefined
        if (problem) result.set(item.id, problem)

        // Do not populate the cache if any relevant invalidation occurred while
        // the evidence read was in flight.
        const stillFresh =
          this.getCalendarGeneration(item.id) === item.startCalendarGen &&
          (item.host !== ""
            ? this.getHostGeneration(item.host) === item.startHostGen
            : this.generationSeq === item.startGlobalGen)
        if (stillFresh) {
          this.setCachedProblem(item.id, {
            problem,
            expiresAt,
            calendarGen: item.startCalendarGen,
            host: item.host,
            hostGen: item.startHostGen,
            globalGen: item.startGlobalGen,
            lastUpdatedAtMs: item.lastUpdatedAtMs,
          })
        }
      }
      return result
    }

    for (const [calendarId, known] of evidence) {
      const problem = findRefreshProblem(known, now)
      if (problem) result.set(calendarId, problem)
    }
    return result
  }

  private invalidate(calendarId: string, url: string): void {
    this.problemCache.delete(calendarId)
    const next = ++this.generationSeq
    this.setCalendarGeneration(calendarId, next)
    const host = hostOf(url)
    if (host) {
      this.setHostGeneration(host, next)
    }
  }

  private getCalendarGeneration(calendarId: string): number {
    return (
      this.calendarGenerations.get(calendarId) ?? this.calendarGenerationFloor
    )
  }

  private setCalendarGeneration(calendarId: string, gen: number): void {
    if (this.calendarGenerations.has(calendarId)) {
      this.calendarGenerations.delete(calendarId)
    } else if (
      this.calendarGenerations.size >= MAX_CALENDAR_GENERATION_ENTRIES
    ) {
      const oldest = this.calendarGenerations.entries().next()
      if (!oldest.done) {
        const [oldestKey, oldestGen] = oldest.value
        this.calendarGenerations.delete(oldestKey)
        if (oldestGen > this.calendarGenerationFloor) {
          this.calendarGenerationFloor = oldestGen
        }
      }
    }
    this.calendarGenerations.set(calendarId, gen)
  }

  private getHostGeneration(host: string): number {
    return this.hostGenerations.get(host) ?? this.hostGenerationFloor
  }

  private setHostGeneration(host: string, gen: number): void {
    if (this.hostGenerations.has(host)) {
      this.hostGenerations.delete(host)
    } else if (this.hostGenerations.size >= MAX_HOST_GENERATION_ENTRIES) {
      const oldest = this.hostGenerations.entries().next()
      if (!oldest.done) {
        const [oldestKey, oldestGen] = oldest.value
        this.hostGenerations.delete(oldestKey)
        if (oldestGen > this.hostGenerationFloor) {
          this.hostGenerationFloor = oldestGen
        }
      }
    }
    this.hostGenerations.set(host, gen)
  }

  private setCachedProblem(calendarId: string, entry: CachedProblemEntry) {
    const existing = this.problemCache.get(calendarId)
    if (existing) {
      // Never downgrade an entry written from a newer `lastUpdatedAt`.
      if (
        existing.lastUpdatedAtMs !== null &&
        entry.lastUpdatedAtMs !== null &&
        existing.lastUpdatedAtMs > entry.lastUpdatedAtMs
      ) {
        return
      }
      this.problemCache.delete(calendarId)
    } else if (this.problemCache.size >= MAX_PROBLEM_CACHE_ENTRIES) {
      const first = this.problemCache.keys().next()
      if (!first.done) this.problemCache.delete(first.value)
    }
    this.problemCache.set(calendarId, entry)
  }

  private warn(what: string, error: unknown) {
    this.logger.warn(`${what}: ${toErrorType(error)}`)
  }
}
