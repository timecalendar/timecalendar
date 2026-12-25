import { Injectable, Logger } from "@nestjs/common"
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

  constructor(private readonly repository: CalendarRefreshRepository) {}

  async recordSuccess(calendarId: string, url: string): Promise<void> {
    try {
      await inTime(this.repository.recordSuccess(calendarId, url))
    } catch (error) {
      this.warn("A success was not written", error)
    }
  }

  async recordFailure(
    calendar: RefreshedCalendar,
    failure: CalendarFetchClassification,
  ): Promise<void> {
    try {
      await inTime(this.repository.recordFailure(calendar, failure))
    } catch (error) {
      this.warn("A failure was not written", error)
    }
  }

  /** Only the calendars with a problem, by calendar id. */
  async findProblems(
    calendarIds: string[],
  ): Promise<Map<string, CalendarRefreshProblem>> {
    const now = new Date()
    const evidence = await inTime(
      this.repository.findEvidence(calendarIds, now),
    ).catch((error: unknown) => {
      this.warn("The failures were not read", error)
      return new Map<string, RefreshEvidence>()
    })
    return new Map(
      [...evidence].flatMap(([calendarId, known]) => {
        const problem = findRefreshProblem(known, now)
        return problem ? [[calendarId, problem] as const] : []
      }),
    )
  }

  private warn(what: string, error: unknown) {
    this.logger.warn(`${what}: ${toErrorType(error)}`)
  }
}
