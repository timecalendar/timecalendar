import { countDates, countDeleted } from "./answerDates"
import { changeSeries, type SeriesChange } from "./changedSeries"
import { gives, readDateOf, type Series } from "./families"
import { openForEdit } from "./leavingPart"
import {
  canEndBefore,
  changedOf,
  type DateOfSeries,
  type Found,
  hasAfter,
  hasBefore,
  isAboutTasks,
  type LoneEvent,
  previousOf,
  startOf,
} from "./openDate"
import type {
  SeriesAnswer,
  SeriesEdit,
  SeriesEditInput,
  SeriesEvent,
} from "./seriesEdit"
import { newNameOf, readFirstRule, readForm } from "./typedChange"
import type { ZoneClock } from "./zones"

/** What the screen tells about an answer. */
export type SeriesScope = {
  answer: SeriesAnswer
  /** How many dates on screen it is about, with the open one. Null without an end. */
  dates: number | null
  /** How many tasks it deletes. */
  tasks: number
}

/**
 * What to ask before an edit is written, with all that depends on the dates of the
 * series: `planSeriesEdit` refuses an answer to a question that would say something else
 * now. Each app has the words.
 */
export type SeriesQuestion =
  /** Written at once, or after the usual confirmation of a deletion. */
  | (SeriesScope & {
      ask: "nothing"
      /** To say in the form: the changes will apply to this event only. */
      sentence: "onlyThisDate" | null
    })
  | (SeriesScope & {
      ask: "confirm"
      sentence: "changeAll" | "changeFollowing"
      /** Dates that the student changed, or that have tasks, stay after a new rule. */
      hasDatesThatStay: boolean
    })
  | (SeriesScope & {
      ask: "confirm"
      sentence: "deleteFollowing"
      hasDatesThatStay: boolean
      /** How many go: not the open one, nor those that stay. Null without an end. */
      deleted: number | null
    })
  | {
      ask: "choose"
      /** In the order of the screen. */
      answers: SeriesScope[]
      hasDatesThatStay: boolean
    }

const nothing = (
  scope: SeriesScope,
  sentence: "onlyThisDate" | null = null,
): SeriesQuestion => ({ ask: "nothing", ...scope, sentence })

type Several = Exclude<SeriesAnswer, "this">
type ScopeOf = (answer: SeriesAnswer) => SeriesScope

/** The events that a deletion with this answer takes. */
function eventsTaken(
  opened: Found["opened"],
  answer: SeriesAnswer,
): readonly (SeriesEvent | null)[] {
  if (!opened.series) return [opened.event]
  const { series, day, own } = opened
  const holder = isAboutTasks(opened, answer) ? series.event : null
  if (answer === "this") return [own, holder]
  const changed = changedOf(series).filter(
    (date) => answer === "all" || date.day >= day,
  )
  return [holder, ...changed.map(({ event }) => event)]
}

/** The ids of the tasks that go with this answer, in one order. Only a deletion takes any. */
function tasksTaken(
  { opened, content }: Found,
  edit: SeriesEdit,
  answer: SeriesAnswer,
): string[] {
  if (edit.do !== "delete") return []
  const taken = new Set(eventsTaken(opened, answer).map((event) => event?.id))
  return content.tasks
    .flatMap(({ id, owner }) =>
      "personalEvent" in owner && taken.has(owner.personalEvent) ? [id] : [],
    )
    .sort()
}

const scopeOf = (
  found: Found,
  edit: SeriesEdit,
  answer: SeriesAnswer,
): SeriesScope => ({
  answer,
  dates: found.opened.series ? countDates(found.opened, answer) : 1,
  tasks: tasksTaken(found, edit, answer).length,
})

/** The rows of D03 where the rule stays as it is. */
function askWhichDates(
  opened: DateOfSeries,
  offered: readonly Several[],
  scope: ScopeOf,
): SeriesQuestion {
  const isLast = !hasAfter(opened)
  if (isLast && !hasBefore(opened) && offered.includes("all"))
    return nothing(scope("all"))
  // A new part of one date shows nowhere once another device deletes that date.
  const others = offered.filter((answer) => !isLast || answer === "all")
  return others.length === 0
    ? nothing(scope("this"))
    : {
        ask: "choose",
        answers: (["this", ...others] as const).map(scope),
        hasDatesThatStay: false,
      }
}

function askWhichRule(
  opened: DateOfSeries,
  change: SeriesChange,
  offered: readonly Several[],
  scope: ScopeOf,
): SeriesQuestion | null {
  const [answer] = offered
  if (!answer) return null
  const hasDatesThatStay = offered.some((one) => {
    const next = change[one] as Series<SeriesEvent>
    const isRenamed = newNameOf(opened, change, next) !== null
    return opened.series.changed.some(
      ({ event, day }) =>
        day !== null &&
        (one === "all" || day >= opened.day) &&
        !gives(next, day) &&
        !(isRenamed && event === opened.own),
    )
  })
  if (offered.length > 1)
    return { ask: "choose", answers: offered.map(scope), hasDatesThatStay }
  if (!hasBefore(opened) && !hasAfter(opened)) return nothing(scope(answer))
  const sentence = answer === "all" ? "changeAll" : "changeFollowing"
  return { ask: "confirm", ...scope(answer), sentence, hasDatesThatStay }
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
  scope: ScopeOf,
): SeriesQuestion | null {
  if (edit.do === "own") return nothing(scope("this"))
  if (change) {
    const offered = offeredOf(change)
    if (change.isRuleChanged)
      return askWhichRule(opened, change, offered, scope)
    return change.isTimeLeft
      ? nothing(scope("this"), "onlyThisDate")
      : askWhichDates(opened, offered, scope)
  }
  const can = deletable(opened, all)
  if (edit.do === "delete") return askWhichDates(opened, offeredOf(can), scope)
  // "Jamais".
  if (!(hasBefore(opened) ? can.following : can.all)) return null
  return hasAfter(opened)
    ? {
        ask: "confirm",
        ...scope("following"),
        sentence: "deleteFollowing",
        hasDatesThatStay: opened.series.changed.some(
          ({ day }) => day !== null && day > opened.day,
        ),
        deleted: countDeleted(opened),
      }
    : nothing(scope("following"))
}

/**
 * An event that shows once, or whose rule is not understood: that one is only deleted, and
 * so is a changed date of such a series.
 */
function canEditLone(
  { event, unsure }: LoneEvent,
  all: Found["all"],
  edit: SeriesEdit,
  clock: ZoneClock,
): boolean {
  const partOf = event.repeat ? readDateOf(event.partOf) : null
  if (edit.do === "delete")
    return (
      !partOf ||
      previousOf(partOf.event, partOf.day, all).every((one) =>
        canEndBefore(one, partOf.day),
      )
    )
  if (event.repeat) return false
  if (edit.do === "own") return true
  if (unsure) return false
  if (!edit.repeat) return true
  const { onForm } = readForm(edit.form)
  return readFirstRule(event, onForm, edit.repeat, clock) !== null
}

/** The question about an edit, with what each answer leaves of the series. */
export function considerEdit(
  found: Found,
  edit: SeriesEdit,
  clock: ZoneClock,
): { question: SeriesQuestion | null; change: SeriesChange | null } {
  const { opened, all } = found
  const scope: ScopeOf = (answer) => scopeOf(found, edit, answer)
  if (!opened.series) {
    const can = canEditLone(opened, all, edit, clock)
    return { question: can ? nothing(scope("this")) : null, change: null }
  }
  const change =
    edit.do === "change" && edit.repeat !== null
      ? changeSeries(opened, edit, { all, clock })
      : null
  return { question: askAbout(opened, all, edit, change, scope), change }
}

/**
 * Which answers to offer, once the student saves or deletes. Null when the edit cannot
 * be written: the date shows no more, its rule is not understood, or the new rule leaves
 * no date.
 */
export function questionOfSeriesEdit(
  input: SeriesEditInput,
): SeriesQuestion | null {
  const opened = openForEdit(input)
  return opened && considerEdit(opened.found, opened.edit, input.clock).question
}

/** Which tasks an answer takes: the question itself only counts them. */
export function tasksOfAnswer(
  input: SeriesEditInput,
  answer: SeriesAnswer,
): string[] {
  const opened = openForEdit(input)
  return opened ? tasksTaken(opened.found, opened.edit, answer) : []
}
