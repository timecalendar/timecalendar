import { Injectable, Logger } from "@nestjs/common"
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
 * warm sync while staying fresh across refreshes via immediate invalidation.
 */
const PROBLEM_CACHE_TTL_MS = 30_000
const MAX_PROBLEM_CACHE_ENTRIES = 8_192

type CachedProblemEntry = {
  problem: CalendarRefreshProblem | undefined
  expiresAt: number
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

  constructor(private readonly repository: CalendarRefreshRepository) {}

  async recordSuccess(calendarId: string, url: string): Promise<void> {
    this.problemCache.delete(calendarId)
    try {
      await inTime(this.repository.recordSuccess(calendarId, url))
    } catch (error) {
      this.warn("A success was not written", error)
    } finally {
      this.problemCache.delete(calendarId)
    }
  }

  async recordFailure(
    calendar: RefreshedCalendar,
    failure: CalendarFetchClassification,
  ): Promise<void> {
    this.problemCache.delete(calendar.id)
    try {
      await inTime(this.repository.recordFailure(calendar, failure))
    } catch (error) {
      this.warn("A failure was not written", error)
    } finally {
      this.problemCache.delete(calendar.id)
    }
  }

  /** Only the calendars with a problem, by calendar id. */
  async findProblems(
    calendarIds: string[],
  ): Promise<Map<string, CalendarRefreshProblem>> {
    if (calendarIds.length === 0) return new Map()
    const now = new Date()
    const nowMs = now.getTime()
    const useTtlCache = NODE_ENV !== "test"

    const result = new Map<string, CalendarRefreshProblem>()
    const missedIds: string[] = []

    if (useTtlCache) {
      const seen = new Set<string>()
      for (let i = 0; i < calendarIds.length; i++) {
        const id = calendarIds[i]
        if (seen.has(id)) continue
        seen.add(id)
        const cached = this.problemCache.get(id)
        if (cached && cached.expiresAt > nowMs) {
          this.problemCache.delete(id)
          this.problemCache.set(id, cached)
          if (cached.problem) result.set(id, cached.problem)
        } else {
          if (cached) this.problemCache.delete(id)
          missedIds.push(id)
        }
      }
      if (missedIds.length === 0) return result
    }

    const queryIds = useTtlCache ? missedIds : calendarIds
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
      for (let i = 0; i < missedIds.length; i++) {
        const id = missedIds[i]
        const known = evidence.get(id)
        const problem = known ? findRefreshProblem(known, now) : undefined
        this.setCachedProblem(id, { problem, expiresAt })
        if (problem) result.set(id, problem)
      }
      return result
    }

    for (const [calendarId, known] of evidence) {
      const problem = findRefreshProblem(known, now)
      if (problem) result.set(calendarId, problem)
    }
    return result
  }

  private setCachedProblem(calendarId: string, entry: CachedProblemEntry) {
    if (this.problemCache.has(calendarId)) {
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
