import type { ImportFailure, ImportFailureReason } from "./failure"
import { type LinkGuide, LINK_GUIDES } from "./guides"

/** The words of a failure: several reasons can share them. */
export type RecoveryWords =
  | "page"
  | "file"
  | "empty_groups"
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
   * What gets the student a calendar: another link, other groups of the school,
   * the same link again, or nothing that we or the student can do.
   */
  next: "new_link" | "other_groups" | "try_again" | "no_link"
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
const CELCAT_GUIDES = ["celcat_mail", "celcat_list"] as const

const GUIDES_OF_SOFTWARE: Readonly<Record<string, readonly LinkGuide[]>> = {
  ade: ADE_GUIDES,
  ade_new: ["ade_share"],
  ade_old: ["ade_export"],
  hyperplanning: ["hyperplanning"],
  celcat: ["celcat_mail"],
  ypareo: ["ypareo"],
}

/** The guides of the school that the student picked, by its assistant or its guide. */
const GUIDES_OF_ASSISTANT: Readonly<Record<string, readonly LinkGuide[]>> = {
  ade: ADE_GUIDES,
  "ade-share": ["ade_share"],
  "ade-export": ["ade_export"],
  hplanning: ["hyperplanning"],
  celcat: CELCAT_GUIDES,
  "celcat-mail": ["celcat_mail"],
  "celcat-list": ["celcat_list"],
  ypareo: ["ypareo"],
}

/** The guides for a school, before anything failed. */
export function guidesOfSchool(assistant: string | null = null): {
  guides: readonly LinkGuide[]
  isKnown: boolean
} {
  const guides = GUIDES_OF_ASSISTANT[assistant ?? ""]
  return { guides: guides ?? LINK_GUIDES, isKnown: guides !== undefined }
}

/** The other way: the steps a student reads, named like the assistant of a school. */
export const assistantOfGuides = (guides: readonly LinkGuide[]) =>
  Object.keys(GUIDES_OF_ASSISTANT).find(
    (name) => GUIDES_OF_ASSISTANT[name]?.join() === guides.join(),
  )

/**
 * What was pasted says more than the picked school. But a link can tell only
 * "ADE" when the student already said which screen of ADE is theirs.
 */
function guidesFor(software: string | null, assistant: string | null) {
  const { guides, isKnown } = guidesOfSchool(assistant)
  const found = GUIDES_OF_SOFTWARE[software ?? ""]
  if (!found) return guides
  return isKnown && guides.every((guide) => found.includes(guide))
    ? guides
    : found
}

/**
 * The guides after one more failure. The student keeps the steps they read, or
 * the question they asked again, unless the new link tells another screen.
 */
export const guidesAfter = (
  shown: readonly LinkGuide[],
  { software }: ImportFailure,
  /** The assistant of the picked school, when no guide was shown yet. */
  assistant: string | null = null,
): readonly LinkGuide[] =>
  guidesFor(
    software,
    shown.length > 0 ? (assistantOfGuides(shown) ?? null) : assistant,
  )

function wordsFor(reason: ImportFailureReason): RecoveryWords {
  if (PAGES.includes(reason)) return "page"
  return reason === "document" ? "file" : (reason as RecoveryWords)
}

/** What to show a student whose link gave no calendar. */
export function planRecovery(
  failure: ImportFailure,
  {
    assistant = null,
    fromGroups = false,
  }: {
    /** The assistant of the picked school, like `ade`. */
    assistant?: string | null
    /** The student picked groups in a list, and never saw the link we made. */
    fromGroups?: boolean
  } = {},
): ImportRecovery {
  const { reason, software, linkPage } = failure
  const words = wordsFor(reason)
  const isAnotherThing = OTHER_THINGS.includes(reason)
  const noGuide = { reason, words, isAnotherThing, guides: [], linkPage: null }
  if (reason === "school_not_answering" || reason === "school_closed")
    return { ...noGuide, next: "try_again" }
  if (reason === "school_only") return { ...noGuide, next: "no_link" }
  if (fromGroups)
    return { ...noGuide, next: "other_groups", words: "empty_groups" }
  return {
    reason,
    words,
    next: "new_link",
    isAnotherThing,
    guides: guidesFor(software, assistant),
    linkPage,
  }
}

/** Never show, keep or send again a code that opens the account of a student. */
export const isSecret = (reason: ImportFailureReason) => reason === "login_code"

/** The explanation of a code that the app knows by itself, without the server. */
export const LOGIN_CODE_FAILURE: ImportFailure = {
  reason: "login_code",
  software: null,
  linkPage: null,
}

/**
 * The codes that schools show for their own app, one-time passwords and
 * passkeys. The server has the same marks (`login-code.ts`); the apps know them
 * too so that such a code never leaves the device.
 */
const LOGIN_CODE_MARK =
  /"jeton"\s*:|(?:moodlemobile|otpauth(?:-migration)?):\/\/|fido:\/\d/iu

/** Undoes the encoding of a link and the quotes of a JSON inside another. */
const plain = (text: string) =>
  text
    .replace(/%25/gu, "%")
    .replace(/%(0[9ad]|[2-7][\da-f])/giu, (_, code: string) =>
      String.fromCharCode(parseInt(code, 16)),
    )
    .replace(/\\[nrt]|\+/gu, " ")
    .replace(/\\/gu, "")

export const isLoginCode = (text: string) => LOGIN_CODE_MARK.test(plain(text))

const SHOWN_LENGTH = 44

/**
 * The start of what was pasted, to recognise it. All that follows the first
 * parameter is left out, after a space too: a copy can break a link in two, and
 * a parameter can open a timetable.
 */
export function shortenPasted(pasted: string): string {
  const shown = pasted
    .trim()
    .replace(/\s+/gu, " ")
    .replace(/ ?(?:[?#]|=(?=.)).*$/u, "…")
    .replace(/\b\w+:\/\//gu, "")
  return shown.length > SHOWN_LENGTH
    ? `${shown.slice(0, SHOWN_LENGTH)}…`
    : shown
}

/**
 * A scheme with a host behind it, or an address without its scheme. Behind a
 * slash, `jean.dupont/` is a folder of a computer and not a host.
 */
const LINK_MARK =
  /(?::\/\/|^\s*(?:https?|webcals?):\/*)(?:[^\s/@]*@)?[a-zÀ-ɏ\d-]+(?:\.[a-zÀ-ɏ\d-]+)+|(?:^|\s)(?:[a-zÀ-ɏ\d-]+\.)+[a-zÀ-ɏ]{2,}(?::\d+)?\//iu

/**
 * What a paste may send without another tap. The clipboard can hold a private
 * message or a password: that stays on the device until the student sends it.
 */
export const canSendAtOnce = (text: string) =>
  isLoginCode(text) || LINK_MARK.test(text)

/** `webcal` is another way to write `https`. */
const withoutWebcal = (link: string) =>
  link.trim().replace(/^(?:webcals?|https):\/\//iu, "https://")

/** True when the student pasted the link that has just failed. */
export const isSameLink = (a: string, b: string) =>
  withoutWebcal(a) === withoutWebcal(b)
