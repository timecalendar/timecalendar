/** Why the server got no calendar from a link. It can send a newer reason. */
export const IMPORT_FAILURE_REASONS = [
  "ade_page_new",
  "ade_page_old",
  "celcat_page",
  "hyperplanning_page",
  "ypareo_page",
  "login_page",
  "login_code",
  "empty",
  "not_a_link",
  "two_links",
  "ade_link_too_early",
  "cut_link",
  "nothing_selected",
  "document",
  "guide_example",
  "not_a_calendar",
  "unknown_site",
  "link_refused",
  "no_classes",
  "school_not_answering",
  "school_closed",
  "school_only",
  "unknown",
] as const

export type ImportFailureReason = (typeof IMPORT_FAILURE_REASONS)[number]

export type ImportFailure = {
  reason: ImportFailureReason
  /** The software of the school, as the server names it. */
  software: string | null
  /** The page of the school where the right link is. */
  linkPage: string | null
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isReason = (value: unknown): value is ImportFailureReason =>
  (IMPORT_FAILURE_REASONS as readonly unknown[]).includes(value)

export const UNKNOWN_IMPORT_FAILURE: ImportFailure = {
  reason: "unknown",
  software: null,
  linkPage: null,
}

/**
 * The reason in the server's answer to an import, or null when the answer is not
 * about the link (too many requests, a server that is down).
 */
export function readImportFailure(answer: unknown): ImportFailure | null {
  const failure = isRecord(answer) ? answer.importFailure : undefined
  if (!isRecord(failure)) return null
  const { reason, software, linkPage } = failure
  return {
    reason: isReason(reason) ? reason : "unknown",
    software: typeof software === "string" ? software : null,
    // The app opens it: only a page of the web.
    linkPage:
      typeof linkPage === "string" && /^https?:\/\//iu.test(linkPage)
        ? linkPage
        : null,
  }
}
