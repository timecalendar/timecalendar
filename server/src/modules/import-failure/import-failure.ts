import { HttpException } from "@nestjs/common"
import { isAxiosError } from "axios"
import {
  CalendarFetchClassification,
  CalendarFetchFailure,
  dispositionOf,
} from "modules/fetch/models/calendar-fetch-failure"
import {
  ImportFailure,
  ImportFailureReason as Reason,
} from "modules/import-failure/import-failure.model"
import {
  describeFailure,
  findLinkMistake,
  isGuideExample,
  isTwoGluedLinks,
  schoolSiteOf,
} from "modules/import-failure/link-mistake"

const REASONS: Record<CalendarFetchClassification, Reason> = {
  timeout: Reason.SchoolNotAnswering,
  connection_reset: Reason.SchoolNotAnswering,
  rate_limited: Reason.SchoolNotAnswering,
  gateway_timeout: Reason.SchoolNotAnswering,
  bad_gateway: Reason.SchoolNotAnswering,
  connection_refused: Reason.SchoolClosed,
  service_unavailable: Reason.SchoolClosed,
  tls: Reason.SchoolNotAnswering,
  ui_link: Reason.NotACalendar,
  invalid_ical: Reason.NotACalendar,
  invalid_url: Reason.NotALink,
  no_events: Reason.NoClasses,
  authentication: Reason.LinkRefused,
  http_client: Reason.LinkRefused,
  // One reason for both: two would tell which names exist in our network.
  dns_permanent: Reason.UnknownSite,
  refused: Reason.UnknownSite,
  unknown: Reason.Unknown,
}

/** These schools close their site for the holidays, and answer 403. */
const CLOSES_WITH_403 =
  /^https?:\/\/(?:edt\.inp-toulouse|ade(?:app)?\.bordeaux-inp)\.fr[:/]/i

const statusOf = (error: unknown) => {
  const cause =
    error instanceof CalendarFetchFailure ? error.originalCause : error
  return isAxiosError(cause) ? cause.response?.status : undefined
}

/** Why the import of `url` failed: the text first, then what the school said. */
export const readImportFailure = (
  url: string,
  classification: CalendarFetchClassification,
  error: unknown,
): ImportFailure => {
  const mistake = findLinkMistake(url)
  if (mistake) return mistake

  // A slow day at the school tells nothing about the link.
  const status = statusOf(error)
  if (status !== undefined && status >= 500 && classification === "unknown")
    return describeFailure(Reason.SchoolNotAnswering, url)
  if (dispositionOf(classification) === "terminal") {
    if (isGuideExample(url)) return describeFailure(Reason.GuideExample, url)
    if (isTwoGluedLinks(url)) return describeFailure(Reason.TwoLinks, url)
    if (schoolSiteOf(url)?.schoolOnly)
      return describeFailure(Reason.SchoolOnly, url)
  }

  if (status === 403 && CLOSES_WITH_403.test(url.trim()))
    return describeFailure(Reason.SchoolClosed, url)
  return describeFailure(REASONS[classification], url)
}

/**
 * The same answer as `cause` makes alone, same status and same fields, with the
 * reason added: installed apps read this answer.
 */
export class ImportFailedException extends HttpException {
  constructor(
    cause: HttpException,
    readonly importFailure: ImportFailure,
  ) {
    const status = cause.getStatus()
    const body = cause.getResponse()
    super(
      {
        ...(typeof body === "string"
          ? { statusCode: status, message: body }
          : body),
        importFailure,
      },
      status,
      { cause },
    )
  }
}
