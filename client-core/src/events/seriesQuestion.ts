import { datesOf } from "./dates"
import { gives, readDateOf, type Series } from "./families"
import {
  canEndBefore,
  changedOf,
  type DateOfSeries,
  findOpenDate,
  type Found,
  hasAfter,
  hasBefore,
  holdsTasksOfSeries,
  numberOf,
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
  readForm,
  type SeriesChange,
} from "./typedChange"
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
      sentence: "changeAll" | "changeFollowing" | "deleteFollowing"
      /** Dates that the student changed, or that have tasks, stay after a new rule. */
      hasDatesThatStay: boolean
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

function scopeOf(
  { opened, all, content }: Found,
  edit: SeriesEdit,
  answer: SeriesAnswer,
): SeriesScope {
  const tasksOf = (...events: (SeriesEvent | null)[]) =>
    edit.do === "delete"
      ? content.tasks.filter(({ owner }) =>
          events.some(
            (event) =>
              "personalEvent" in owner && event?.id === owner.personalEvent,
          ),
        ).length
      : 0
  if (!opened.series) return { answer, dates: 1, tasks: tasksOf(opened.event) }
  const { series, day, own } = opened
  if (answer === "this") {
    const first = holdsTasksOfSeries(opened) ? series.event : null
    return { answer, dates: 1, tasks: tasksOf(own, first) }
  }
  const isAll = answer === "all"
  const from = isAll ? Number.NEGATIVE_INFINITY : numberOf(series, day)
  const changed = changedOf(series, all).filter(
    (date) => isAll || date.day >= day,
  )
  const isEndless =
    series.repeat.until === null && series.last === Number.POSITIVE_INFINITY
  return {
    answer,
    dates: isEndless
      ? null
      : [...datesOf(series, from, Number.POSITIVE_INFINITY)].length +
        changed.length,
    tasks: tasksOf(
      isAll ? series.event : null,
      ...changed.map(({ event }) => event),
    ),
  }
}

/** The rows of D03 where the rule stays as it is. */
function askWhichDates(
  opened: DateOfSeries,
  offered: readonly Several[],
  scope: ScopeOf,
): SeriesQuestion {
  const isAlone = !hasBefore(opened) && !hasAfter(opened)
  if (isAlone && offered.includes("all")) return nothing(scope("all"))
  return offered.length === 0
    ? nothing(scope("this"))
    : {
        ask: "choose",
        answers: (["this", ...offered] as const).map(scope),
        hasDatesThatStay: false,
      }
}

function askWhichRule(
  { opened, all }: { opened: DateOfSeries; all: Found["all"] },
  change: SeriesChange,
  offered: readonly Several[],
  scope: ScopeOf,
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
      return askWhichRule({ opened, all }, change, offered, scope)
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
      }
    : nothing(scope("following"))
}

/** An event that shows once, or whose rule is not understood: that one is only deleted. */
function canEditLone(
  event: SeriesEvent,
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
  if (edit.do === "own" || !edit.repeat) return true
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
    const can = canEditLone(opened.event, all, edit, clock)
    return { question: can ? nothing(scope("this")) : null, change: null }
  }
  const change =
    edit.do === "change" && edit.repeat !== null
      ? changeSeries(opened, edit, clock)
      : null
  return { question: askAbout(opened, all, edit, change, scope), change }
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
