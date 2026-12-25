import { BadRequestException } from "@nestjs/common"
import {
  classifyCalendarSource,
  UNSUPPORTED_CALENDAR_URL,
} from "modules/fetch/calendar-source-classifier"
import {
  CalendarFetchClassification,
  dispositionOf,
} from "modules/fetch/models/calendar-fetch-failure"
import { ADE_EXPORT, correctLink } from "modules/import-failure/correct-link"
import { readImportFailure } from "modules/import-failure/import-failure"
import {
  ImportFailure,
  ImportFailureReason,
} from "modules/import-failure/import-failure.model"
import { recordCorrection } from "modules/import-failure/import-metrics"
import { findLinkMistake } from "modules/import-failure/link-mistake"

type Opened<Events> =
  | { ok: true; events: Events }
  | {
      ok: false
      error: unknown
      classification: CalendarFetchClassification
    }

type PastedLink<Events> = {
  /** What the link gave. After a correction that failed too, the first answer. */
  opened: Opened<Events>
  /** The link to keep. Not the pasted one when only the corrected one works. */
  link: string
  importFailure: ImportFailure | null
}

const refused = () => ({
  ok: false as const,
  classification: "ui_link" as const,
  error: new BadRequestException(UNSUPPORTED_CALENDAR_URL),
})

const isTransient = (classification: CalendarFetchClassification) =>
  dispositionOf(classification) === "transient"

/**
 * Opens what a student pasted. The pasted link goes first: one that works stays
 * as it is. When it fails for good, the link the student meant is tried, and
 * kept only when it returns classes. A slow school is no reason to change a link.
 */
export const openPastedLink = async <Events>(
  pasted: string,
  open: (link: string) => Promise<Opened<Events>>,
): Promise<PastedLink<Events>> => {
  const mistake = findLinkMistake(pasted)
  const opened =
    // Else `open` refuses it without a request, and counts why.
    mistake && classifyCalendarSource(pasted).accepted
      ? refused()
      : await open(pasted)
  if (opened.ok) return { opened, link: pasted, importFailure: null }

  const failed = (importFailure: ImportFailure) => ({
    opened,
    link: pasted,
    importFailure,
  })
  const failure = readImportFailure(pasted, opened.classification, opened.error)
  if (isTransient(opened.classification)) return failed(failure)

  const { link, rules, page } = correctLink(pasted, {
    siteExists: opened.classification !== "dns_permanent",
  })
  if (link === pasted) return failed(failure)
  // ADE answers 500 to a damaged link. Anywhere else it only says that the school
  // has a problem.
  if (
    failure.reason === ImportFailureReason.SchoolNotAnswering &&
    (page || !ADE_EXPORT.test(link))
  )
    return failed(failure)
  const mistakeLeft = findLinkMistake(link)
  if (mistakeLeft) return failed(mistakeLeft)

  const corrected = await open(link)
  recordCorrection(rules, corrected.ok)
  if (corrected.ok) return { opened: corrected, link, importFailure: null }

  // The page of a school that gave no calendar is still a page, and the student
  // can repair that. A slow school is another matter.
  const pageMistake = page && findLinkMistake(page)
  return failed(
    pageMistake && !isTransient(corrected.classification)
      ? pageMistake
      : readImportFailure(link, corrected.classification, corrected.error),
  )
}
