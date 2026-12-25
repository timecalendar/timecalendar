import { gives, readDateOf, type Series } from "./families"
import {
  canEndBefore,
  type DateOfSeries,
  findOpenDate,
  type Found,
  hasAfter,
  hasBefore,
  previousOf,
  startOf,
} from "./openDate"
import type {
  SeriesAnswer,
  SeriesEdit,
  SeriesEditInput,
  SeriesEvent,
} from "./seriesEdit"
import {
  changeSeries,
  newNameOf,
  readFirstRule,
  type SeriesChange,
} from "./typedChange"
import type { ZoneClock } from "./zones"

/** What to ask before an edit is written. Each app has the words. */
export type SeriesQuestion =
  /** Written at once, or after the usual confirmation of a deletion. */
  | {
      ask: "nothing"
      answer: SeriesAnswer
      /** To say in the form: the changes will apply to this event only. */
      sentence: "onlyThisDate" | null
    }
  | {
      ask: "confirm"
      answer: SeriesAnswer
      sentence: "changeAll" | "changeFollowing" | "deleteFollowing"
      /** Dates that the student changed, or that have tasks, stay after a new rule. */
      hasDatesThatStay: boolean
    }
  | {
      ask: "choose"
      /** In the order of the screen. */
      answers: SeriesAnswer[]
      hasDatesThatStay: boolean
    }

const nothing = (
  answer: SeriesAnswer,
  sentence: "onlyThisDate" | null = null,
): SeriesQuestion => ({ ask: "nothing", answer, sentence })

type Several = Exclude<SeriesAnswer, "this">

/** The rows of D03 where the rule stays as it is. */
function askWhichDates(
  opened: DateOfSeries,
  offered: readonly Several[],
): SeriesQuestion {
  const isAlone = !hasBefore(opened) && !hasAfter(opened)
  if (isAlone && offered.includes("all")) return nothing("all")
  return offered.length === 0
    ? nothing("this")
    : {
        ask: "choose",
        answers: ["this", ...offered],
        hasDatesThatStay: false,
      }
}

function askWhichRule(
  opened: DateOfSeries,
  all: Found["all"],
  change: SeriesChange,
  offered: readonly Several[],
): SeriesQuestion | null {
  const [answer] = offered
  if (!answer) return null
  const hasDatesThatStay = offered.some((one) => {
    const next = change[one] as Series<SeriesEvent>
    const isRenamed = newNameOf(opened, change, { next, all }) !== null
    return opened.series.changed.some(
      ({ event, day }) =>
        day !== null &&
        (one === "all" || day >= opened.day) &&
        !gives(next, day) &&
        !(isRenamed && event === opened.own),
    )
  })
  if (offered.length > 1)
    return { ask: "choose", answers: [...offered], hasDatesThatStay }
  if (!hasBefore(opened) && !hasAfter(opened)) return nothing(answer)
  const sentence = answer === "all" ? "changeAll" : "changeFollowing"
  return { ask: "confirm", answer, sentence, hasDatesThatStay }
}

/** What a deletion can end where it must, before 2200. */
function deletable(
  opened: DateOfSeries,
  all: Found["all"],
): Record<Several, boolean> {
  const { series, day } = opened
  const start = startOf(series)
  return {
    following: hasBefore(opened) && canEndBefore(series, day),
    all: previousOf(series.family, start, all).every((one) =>
      canEndBefore(one, start),
    ),
  }
}

const offeredOf = (is: Record<Several, unknown>): Several[] =>
  (["following", "all"] as const).filter((answer) => is[answer])

/** The first row of D03 that fits. */
function askAbout(
  opened: DateOfSeries,
  all: Found["all"],
  edit: SeriesEdit,
  change: SeriesChange | null,
): SeriesQuestion | null {
  if (edit.do === "own") return nothing("this")
  if (change) {
    const offered = offeredOf(change)
    if (change.isRuleChanged) return askWhichRule(opened, all, change, offered)
    return change.isTimeLeft
      ? nothing("this", "onlyThisDate")
      : askWhichDates(opened, offered)
  }
  const can = deletable(opened, all)
  if (edit.do === "delete") return askWhichDates(opened, offeredOf(can))
  // "Jamais".
  if (!(hasBefore(opened) ? can.following : can.all)) return null
  return hasAfter(opened)
    ? {
        ask: "confirm",
        answer: "following",
        sentence: "deleteFollowing",
        hasDatesThatStay: opened.series.changed.some(
          ({ day }) => day !== null && day > opened.day,
        ),
      }
    : nothing("following")
}

/** An event that shows once, or whose rule is not understood: that one is only deleted. */
function askAboutLone(
  event: SeriesEvent,
  all: Found["all"],
  edit: SeriesEdit,
  clock: ZoneClock,
): SeriesQuestion | null {
  const partOf = event.repeat ? readDateOf(event.partOf) : null
  const time = edit.do === "change" ? edit.time?.after : undefined
  const canWrite =
    edit.do === "delete"
      ? !partOf ||
        previousOf(partOf.event, partOf.day, all).every((one) =>
          canEndBefore(one, partOf.day),
        )
      : !event.repeat &&
        (edit.do === "own" ||
          !edit.repeat ||
          readFirstRule(event, { time, rule: edit.repeat }, clock) !== null)
  return canWrite ? nothing("this") : null
}

/** The question about an edit, with what each answer leaves of the series. */
export function considerEdit(
  { opened, all }: Found,
  edit: SeriesEdit,
  clock: ZoneClock,
): { question: SeriesQuestion | null; change: SeriesChange | null } {
  if (!opened.series)
    return {
      question: askAboutLone(opened.event, all, edit, clock),
      change: null,
    }
  const change =
    edit.do === "change" && edit.repeat !== null
      ? changeSeries(opened, edit, clock)
      : null
  return { question: askAbout(opened, all, edit, change), change }
}

/**
 * Which answers to offer, once the student saves or deletes. Null when the edit cannot
 * be written: the date shows no more, its rule is not understood, or the new rule leaves
 * no date.
 */
export function questionOfSeriesEdit({
  content,
  open,
  edit,
  clock,
}: SeriesEditInput): SeriesQuestion | null {
  const found = findOpenDate(content, open, clock)
  return found && considerEdit(found, edit, clock).question
}
