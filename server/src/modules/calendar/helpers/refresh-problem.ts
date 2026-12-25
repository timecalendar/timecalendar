import { differenceInDays, max, subDays } from "date-fns"
import {
  CalendarRefreshProblem,
  CalendarRefreshProblemStateEnum,
} from "modules/calendar/models/dto/calendar-refresh-problem.dto"
import { CalendarFetchClassification } from "modules/fetch/models/calendar-fetch-failure"

/**
 * When to tell students that a calendar stopped. Calendars are refreshed only when
 * somebody opens the app, so an old date alone means nothing: failures count.
 */
export const REFRESH_PROBLEM_RULE = {
  /** The first failure of the series is at least this old. */
  failingDays: 5,
  /** Refreshes failed on at least this many different days. */
  failedDays: 3,
  /** This many other links of the host prove that the host works. */
  workingLinks: 3,
  /** They worked in this many last days. */
  workingLinksDays: 5,
  /** After this long, a silent host is probably gone. The longest closure seen is 17 days. */
  goneDays: 30,
} as const

/** The school answered, and the answer is no calendar. Anything else can be the network. */
const ANSWERS_OF_THE_SCHOOL: ReadonlySet<CalendarFetchClassification> = new Set(
  ["no_events", "invalid_ical", "ui_link", "authentication", "http_client"],
)

/** We never asked the school, so its silence proves nothing. */
const NEVER_ASKED: ReadonlySet<CalendarFetchClassification> = new Set([
  "invalid_url",
  "refused",
])

export interface RefreshEvidence {
  failingSince: Date
  failedDays: number
  lastFailure: CalendarFetchClassification
  /** The last refresh of this calendar that worked. */
  workedAt: Date | null
  /** Other, different links of the host that worked since `workingLinksSince`. */
  workingLinks: number
  /** The last refresh of any calendar of the host that worked. */
  hostWorkedAt: Date | null
}

/**
 * A series of failures long enough to say that a calendar stopped, whatever the other
 * links of its host do. A success ends it.
 */
export const isLongSeries = (
  {
    failingSince,
    failedDays,
  }: Pick<RefreshEvidence, "failingSince" | "failedDays">,
  now: Date,
) =>
  differenceInDays(now, failingSince) >= REFRESH_PROBLEM_RULE.failingDays &&
  failedDays >= REFRESH_PROBLEM_RULE.failedDays

/**
 * As a series is at least as old as this window, a link that worked in it also
 * worked after the series began.
 */
export const workingLinksSince = (now: Date) =>
  subDays(now, REFRESH_PROBLEM_RULE.workingLinksDays)

export const findRefreshProblem = (
  evidence: RefreshEvidence,
  now: Date,
): CalendarRefreshProblem | undefined => {
  const { failingSince, lastFailure, workedAt, workingLinks } = evidence
  if (!isLongSeries(evidence, now)) return undefined

  const isEmpty = lastFailure === "no_events"
  if (workingLinks === 0 && !NEVER_ASKED.has(lastFailure)) {
    const known = [workedAt, evidence.hostWorkedAt].filter(
      (date) => date !== null,
    )
    const since = known.length > 0 ? max(known) : failingSince
    return {
      state: CalendarRefreshProblemStateEnum.SCHOOL_SILENT,
      since,
      isEmpty,
      needsNewLink:
        differenceInDays(now, since) >= REFRESH_PROBLEM_RULE.goneDays,
    }
  }
  if (
    workingLinks >= REFRESH_PROBLEM_RULE.workingLinks &&
    ANSWERS_OF_THE_SCHOOL.has(lastFailure)
  )
    return {
      state: CalendarRefreshProblemStateEnum.LINK_DEAD,
      since: workedAt ?? failingSince,
      isEmpty,
      needsNewLink: true,
    }
  return undefined
}
