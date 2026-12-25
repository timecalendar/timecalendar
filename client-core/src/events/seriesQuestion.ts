import {
  findOpenDate,
  hasAfter,
  hasBefore,
  type DateOfSeries,
} from "./openDate"
import type { SeriesAnswer, SeriesEdit, SeriesEditInput } from "./seriesEdit"
import {
  changeSeries,
  dateIn,
  readChange,
  readFirstRule,
  type TypedChange,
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
      sentence: "changeAll" | "deleteFollowing"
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

const choose = (
  answers: SeriesAnswer[],
  hasDatesThatStay = false,
): SeriesQuestion => ({ ask: "choose", answers, hasDatesThatStay })

/** The rows of D03 where the rule stays as it is. */
function askWhichDates(opened: DateOfSeries): SeriesQuestion {
  if (hasBefore(opened)) return choose(["this", "following", "all"])
  return hasAfter(opened) ? choose(["this", "all"]) : nothing("all")
}

/** The new rule can leave out every date of one answer, which is then not offered. */
function askWhichRule(
  opened: DateOfSeries,
  typed: TypedChange,
  clock: ZoneClock,
): SeriesQuestion | null {
  const { series, day } = opened
  const isFirst = !hasBefore(opened)
  const answers: SeriesAnswer[] = []
  let hasDatesThatStay = false
  for (const answer of isFirst
    ? (["all"] as const)
    : (["following", "all"] as const)) {
    const cut = answer === "following" ? day : undefined
    const next = changeSeries(opened, typed, clock, cut)
    if (!next) continue
    answers.push(answer)
    hasDatesThatStay ||= series.changed.some(
      (date) =>
        date.day !== null &&
        (cut === undefined || date.day >= cut) &&
        !dateIn(next, date.day),
    )
  }
  if (answers.length === 0) return null
  if (!isFirst) return choose(answers, hasDatesThatStay)
  return hasAfter(opened)
    ? {
        ask: "confirm",
        answer: "all",
        sentence: "changeAll",
        hasDatesThatStay,
      }
    : nothing("all")
}

/** The first row of D03 that fits. */
export function askAbout(
  opened: DateOfSeries,
  edit: SeriesEdit,
  clock: ZoneClock,
): SeriesQuestion | null {
  if (edit.do === "own") return nothing("this")
  if (edit.do === "delete") return askWhichDates(opened)
  if (edit.repeat === null)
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
  const typed = readChange(opened, { time: edit.time, rule: edit.repeat ?? {} })
  if (typed.isRuleChanged) return askWhichRule(opened, typed, clock)
  if (typed.isTimeLeft) return nothing("this", "onlyThisDate")
  return askWhichDates(opened)
}

/**
 * Which answers to offer, once the student saves or deletes. Null when the edit cannot
 * be written: the date shows no more, its rule is not understood, or the new rule has no
 * date before its end.
 */
export function questionOfSeriesEdit({
  content,
  open,
  edit,
  clock,
}: SeriesEditInput): SeriesQuestion | null {
  const found = findOpenDate(content, open, clock)
  if (!found) return null
  const { opened } = found
  if (opened.series) return askAbout(opened, edit, clock)
  const { event } = opened
  const isRefused =
    edit.do !== "delete" &&
    (event.repeat ||
      (edit.do === "change" &&
        edit.repeat &&
        !readFirstRule(
          event,
          { time: edit.time?.after, rule: edit.repeat },
          clock,
        )))
  return isRefused ? null : nothing("this")
}
