import type { ImportFailure, ImportFailureReason } from "./failure"
import { type LinkGuide, LINK_GUIDES } from "./guides"

/** The words of a failure: several reasons can share them. */
export type RecoveryWords =
  | "page"
  | "file"
  | Exclude<
      ImportFailureReason,
      | "document"
      | "ade_page_new"
      | "ade_page_old"
      | "celcat_page"
      | "hyperplanning_page"
      | "ypareo_page"
    >

export type ImportRecovery = {
  reason: ImportFailureReason
  words: RecoveryWords
  /**
   * What gets the student a calendar: another link, the same link again, or
   * nothing that we or the student can do.
   */
  next: "new_link" | "try_again" | "no_link"
  /** One guide: open it. Several: ask which screen looks like theirs. */
  guides: readonly LinkGuide[]
  /** Where to find the link at the school. */
  linkPage: string | null
  /** True when the student pasted something else than a calendar link. */
  isAnotherThing: boolean
}

const PAGES: readonly ImportFailureReason[] = [
  "ade_page_new",
  "ade_page_old",
  "celcat_page",
  "hyperplanning_page",
  "ypareo_page",
]

/** Beside the right link, one sees the difference. A cut link looks the same. */
const OTHER_THINGS: readonly ImportFailureReason[] = [
  ...PAGES,
  "login_page",
  "document",
  "not_a_link",
  "not_a_calendar",
]

const ADE_GUIDES = ["ade_share", "ade_export"] as const

const GUIDE_OF_SOFTWARE: Readonly<Record<string, LinkGuide>> = {
  ade_new: "ade_share",
  ade_old: "ade_export",
  hyperplanning: "hyperplanning",
  celcat: "celcat_mail",
  ypareo: "ypareo",
}

/** The guides of the school that the student picked, by its assistant. */
const GUIDES_OF_ASSISTANT: Readonly<Record<string, readonly LinkGuide[]>> = {
  ade: ADE_GUIDES,
  hplanning: ["hyperplanning"],
  celcat: ["celcat_mail"],
}

/** The guides for a school, before anything failed. */
export function guidesOfSchool(assistant: string | null = null): {
  guides: readonly LinkGuide[]
  isKnown: boolean
} {
  const guides = GUIDES_OF_ASSISTANT[assistant ?? ""]
  return { guides: guides ?? LINK_GUIDES, isKnown: guides !== undefined }
}

function wordsFor(reason: ImportFailureReason): RecoveryWords {
  if (PAGES.includes(reason)) return "page"
  return reason === "document" ? "file" : (reason as RecoveryWords)
}

function guidesFor(
  { reason, software }: ImportFailure,
  pasted: string,
  assistant: string | null,
): readonly LinkGuide[] {
  // Both screens of ADE write short links, so such a link does not tell which.
  const isShortAdeLink = /\/plannings\/[^/?]*\.shu/iu.test(pasted)
  if (isShortAdeLink && software !== "ade_new") return ADE_GUIDES
  const known = software === null ? undefined : GUIDE_OF_SOFTWARE[software]
  if (known) return [known]
  if (reason === "ade_link_too_early" || reason === "nothing_selected")
    return ADE_GUIDES
  return guidesOfSchool(assistant).guides
}

/** What to show a student whose link gave no calendar. */
export function planRecovery(
  failure: ImportFailure,
  {
    pasted,
    assistant = null,
  }: {
    pasted: string
    /** The assistant of the picked school, like `ade`. */
    assistant?: string | null
  },
): ImportRecovery {
  const { reason, linkPage } = failure
  const words = wordsFor(reason)
  const isAnotherThing = OTHER_THINGS.includes(reason)
  const noGuide = { reason, words, isAnotherThing, guides: [], linkPage: null }
  if (reason === "school_not_answering" || reason === "school_closed")
    return { ...noGuide, next: "try_again" }
  if (reason === "school_only") return { ...noGuide, next: "no_link" }
  return {
    reason,
    words,
    next: "new_link",
    isAnotherThing,
    guides: guidesFor(failure, pasted, assistant),
    linkPage,
  }
}

/** Never show, keep or send again a code that opens the account of a student. */
export const isSecret = (reason: ImportFailureReason) => reason === "login_code"

const SHOWN_LENGTH = 44

/**
 * The start of what was pasted, to recognise it. The parameters are left out:
 * they can open a timetable, and nobody reads them.
 */
export function shortenPasted(pasted: string): string {
  const text = pasted.replace(/\s+/gu, " ").trim()
  const isLink = /^\w+:\/\//u.test(text)
  const shown = isLink ? text.replace(/^\w+:\/\/|[?#].*$/gu, "") : text
  return shown.length > SHOWN_LENGTH || (isLink && /[?#]/u.test(text))
    ? `${shown.slice(0, SHOWN_LENGTH)}…`
    : shown
}

/** True when the student pasted the link that has just failed. */
export const isSameLink = (a: string, b: string) => a.trim() === b.trim()
