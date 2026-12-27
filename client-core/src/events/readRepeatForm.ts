import {
  type Day,
  DAY_MS,
  dayOfMonth,
  dayOfNumber,
  isDay,
  monthOf,
  numberOfDay,
  weekdayOf,
} from "./days"
import { changeSeries } from "./changedSeries"
import { openContent, type Series } from "./families"
import type { EventFormValues } from "./form"
import { openForEdit } from "./leavingPart"
import { type DatesLeft, datesLeft, leftBy } from "./leftDates"
import type { DateOfSeries, LoneEvent } from "./openDate"
import { type Repeat, REPEAT_LIMITS } from "./repeat"
import {
  choiceOf,
  isSameChoice,
  type RepeatChoice,
  type RepeatEnd,
  type RepeatValues,
} from "./repeatForm"
import type {
  EventTime,
  OpenDate,
  RuleChange,
  SeriesContent,
  SeriesEdit,
  SeriesEvent,
} from "./seriesEdit"
import { considerEdit } from "./seriesQuestion"
import {
  dayOnForm,
  dayShown,
  readAgain,
  readFirstRule,
  ruleOnForm,
  timeOf,
} from "./typedChange"
import { openWallClock, type ZoneClock } from "./zones"

type ChangeForm = Extract<SeriesEdit, { do: "change" }>["form"]

export type RepeatFormInput = {
  content: SeriesContent
  /** Null for a new event. */
  open: OpenDate | null
  form: Omit<ChangeForm, "zone">
  repeat: RepeatValues
  /** The one of the form, also for a rule that starts here. A series keeps its own. */
  zone: string
  clock: ZoneClock
}

export type RepeatFormError =
  /** The field of the end holds no whole date, or one after 2199. */
  | "endMissing"
  | "endBeforeStart"
  /** The last date would be after 2199. */
  | "tooManyTimes"
  | "noDates"

/** What the form says of a repetition, and what it saves. */
export type RepeatForm = {
  /** What is picked, or what the event has. Null is "Jamais". */
  choice: RepeatChoice | null
  end: RepeatEnd
  /** The last day that the event has now, or had last. Null: it has no end. */
  ownEnd: Day | null
  /** The day that the choices name: the one of the other dates, when this one was moved. */
  day: Day
  /** The day of this date itself: its repetition cannot end before. */
  start: Day
  /** The rule from this date on, for its words. Without its end when that one is wrong. */
  rule: Repeat | null
  /** Where an event that starts to repeat goes, when the picked days leave out its own. */
  first: Date | null
  /** The next three dates, or fewer. */
  next: Date[]
  /** With an end only: how many dates are left, without those that were deleted. */
  dates: { count: number; last: Date; isLastOnEnd: boolean } | null
  /** What a month or a year must have to get a date: 31, or 29 for 29 February. */
  skips: { unit: "month" | "year"; date: number } | null
  /** "Jamais" deletes the dates that follow. Null when none does. */
  stops: { hasDatesThatStay: boolean } | null
  error: RepeatFormError | null
  isChanged: boolean
  /** For `SeriesEdit`. Undefined when nothing was picked. */
  edit: RuleChange | null | undefined
  /** What a new event saves. Null when it does not repeat, or with an error. */
  created: { repeat: Repeat; time: EventTime } | null
}

const NEVER: RepeatEnd = { by: "never" }
const NEW_EVENT = "new"

const newEventOf = (values: EventFormValues): SeriesEvent => ({
  id: NEW_EVENT,
  title: values.title,
  color: values.color,
  time: timeOf(values),
  location: null,
  description: null,
})

/** What a rule makes of this date and of those that follow. */
type ReadRule = (change: RuleChange) => {
  /** For the words, also when no date is left. */
  rule: Repeat | null
  /** The day that the form gives to the series. */
  day: Day
  /** The day of the open date, which no end can come before. */
  start: Day
  /** The same dates for each answer that is offered. Null when none is left. */
  left: (DatesLeft & { series: Series<SeriesEvent> }) | null
}

/** A rule changed on a date of a series. */
const readerOfSeries =
  (
    opened: DateOfSeries,
    form: ChangeForm,
    context: Parameters<typeof changeSeries>[2],
  ): ReadRule =>
  (repeat) => {
    const { clock } = opened.series
    const now = readAgain(opened, { form, repeat }, context.clock)
    const change = changeSeries(opened, { form: now, repeat }, context)
    // The rule stays, and only this date can take its new time: the others keep theirs.
    const isLeftAlone = change.isTimeLeft && !change.isRuleChanged
    const series = isLeftAlone
      ? opened.series
      : (change.following ?? change.all)
    const left = series && datesLeft(leftBy(opened, change, series))
    return {
      rule: ruleOnForm(opened, change),
      day: dayOfNumber(change.day),
      start: dayOfNumber(dayShown(now.saved, clock)),
      left: series && left ? { ...left, series } : null,
    }
  }

/** A rule for an event that shows once, or for a new one. */
const readerOfLone =
  (
    opened: LoneEvent | null,
    form: ChangeForm,
    day: Day,
    clock: ZoneClock,
  ): ReadRule =>
  (change) => {
    const event = opened?.event ?? newEventOf(form.saved)
    const now = opened
      ? readAgain(opened, { form, repeat: change }, clock)
      : form
    const time = timeOf(now.saved)
    const { until: _, times: __, ...endless } = change
    const words = readFirstRule(event, time, endless, clock)
    const whole = readFirstRule(event, time, change, clock)
    const first = whole && { ...event, ...whole, partOf: null }
    const [series] = first
      ? openContent({ events: [first], marks: [] }, clock).series
      : []
    const left =
      series && datesLeft({ series, from: series.first, beside: null })
    return {
      rule: words?.repeat ?? null,
      day,
      start: day,
      left: series && left ? { ...left, series } : null,
    }
  }

const dayIn = (date: Date, clock: { shownAt: (instant: number) => number }) =>
  Math.floor(clock.shownAt(date.getTime()) / DAY_MS)

/** A field that is half typed has no day: the event then keeps the ones that it had. */
function withWholeTime({
  opened,
  saved,
}: RepeatFormInput["form"]): RepeatFormInput["form"] {
  const start = saved.startsAt.getTime()
  if (saved.endsAt.getTime() > start) return { opened, saved }
  if (Number.isNaN(start))
    return { opened, saved: { ...saved, ...timeOf(opened) } }
  const length = opened.endsAt.getTime() - opened.startsAt.getTime()
  return { opened, saved: { ...saved, endsAt: new Date(start + length) } }
}

function openForm({ content, open, zone, clock, ...input }: RepeatFormInput) {
  const form = { ...withWholeTime(input.form), zone }
  const edit = { do: "change", form } as const
  const found = open && openForEdit({ content, open, edit, clock })?.found
  const opened = found?.opened
  if (opened && opened.series) {
    const { repeat } = opened.series
    const day = dayOfNumber(dayOnForm(opened, form, clock))
    const read = readerOfSeries(opened, form, { all: found.all, clock })
    return { form, found, repeat, day, read }
  }
  const own = openWallClock(zone, clock) ?? { shownAt: (at: number) => at }
  const day = dayOfNumber(dayIn(form.saved.startsAt, own))
  const read = readerOfLone(opened ?? null, form, day, clock)
  return { form, found: found ?? null, repeat: null, day, read }
}

/** What the end gives to the rule, or what is wrong with it. */
function readEnd(
  end: RepeatEnd,
  start: Day,
): { change: RuleChange } | { error: RepeatFormError } {
  if (end.by === "never") return { change: { until: null } }
  if (end.by === "times") return { change: { times: end.times } }
  const { day } = end
  if (!isDay(day) || day > REPEAT_LIMITS.until) return { error: "endMissing" }
  return day < start ? { error: "endBeforeStart" } : { change: { until: day } }
}

/**
 * The end of a rule as it is stored, and as the form shows it: a part that another one
 * follows ends on the last date that it shows.
 */
function endsOf({ rule, left }: ReturnType<ReadRule>): {
  stored: Day | null
  shown: Day | null
} {
  const stored = rule?.until ?? null
  if (!left?.dates) return { stored, shown: stored }
  const isCut = left.series.last < numberOfDay(stored ?? REPEAT_LIMITS.until)
  return { stored, shown: isCut ? left.dates.lastDay : stored }
}

/** Whether the picked end is the one that the form showed already. */
function isSameEnd(
  end: RepeatEnd,
  until: Day | null,
  { stored, shown }: ReturnType<typeof endsOf>,
  count: number | undefined,
): boolean {
  if (end.by === "never") return stored === null
  if (until === null) return false
  if (until === stored || (end.by === "date" && until === shown)) return true
  return end.by === "times" && stored !== shown && end.times === count
}

/**
 * Reads what the student picked under "Répéter", on a new event or on one that exists.
 * Every word of the form and what it saves come from here, so they cannot differ.
 */
export function readRepeatForm(input: RepeatFormInput): RepeatForm {
  const { repeat: values, zone, clock } = input
  const { form, found, repeat, day, read } = openForm(input)
  const had = repeat && choiceOf(repeat)
  const choice = values.choice === undefined ? had : values.choice
  const nothing = {
    day,
    rule: null,
    first: null,
    next: [],
    dates: null,
    skips: null,
    stops: null,
    error: null,
    created: null,
  }
  if (!choice) {
    const stop = { do: "change", form, repeat: null } as const
    const question = had && found && considerEdit(found, stop, clock).question
    return {
      ...nothing,
      start: read({}).start,
      choice,
      end: values.end ?? NEVER,
      ownEnd: null,
      stops: question && question.ask === "confirm" ? question : null,
      isChanged: had !== null,
      edit: had ? null : undefined,
    }
  }

  const parts: RuleChange = {
    ...(values.choice && {
      every: choice.every,
      unit: choice.unit,
      // A rule on other days keeps them when it is told of none.
      ...((choice.weekdays || repeat?.weekdays) &&
        choice.unit === "week" && {
          weekdays: choice.weekdays ?? [weekdayOf(numberOfDay(day))],
        }),
    }),
    ...(!repeat && { zone }),
  }
  const kept = read(parts)
  const ends = endsOf(kept)
  const { shown } = ends
  const { start } = kept
  const end = values.end ?? (shown ? { by: "date", day: shown } : NEVER)
  const picked = values.end ? readEnd(values.end, start) : { change: {} }
  const wrongEnd = "error" in picked ? picked.error : null
  const change = "error" in picked ? parts : { ...parts, ...picked.change }
  const typed = wrongEnd ? null : read(change).left
  const typedUntil = change.until ?? typed?.series.repeat.until ?? null
  const isEndChanged =
    wrongEnd !== null ||
    (values.end !== undefined &&
      !isSameEnd(values.end, typedUntil, ends, kept.left?.dates?.count))
  // The same end keeps the dates that are there, with those that moved after it.
  const left = isEndChanged ? typed : kept.left
  const isTyped = isEndChanged || values.end?.by === "date"
  const until = wrongEnd ? null : isTyped ? typedUntil : shown
  const rule = kept.rule && { ...kept.rule, until }
  // In a series, the open date stays where it is. Said also while the end is typed.
  const isFirstLater = !repeat && rule !== null && rule.from !== kept.day
  const [first = null] = isFirstLater ? ((left ?? kept.left)?.next ?? []) : []
  const isChanged = !isSameChoice(choice, had) || isEndChanged

  const errorWithoutDates = (): RepeatFormError => {
    // Once is the open date alone, when the picked days leave it out.
    const isMore = end.by === "times" && end.times > 1
    if (isMore && read({ ...parts, until: null }).left) return "tooManyTimes"
    return end.by === "date" && end.day !== null && end.day < start
      ? "endBeforeStart"
      : "noDates"
  }
  const error = wrongEnd ?? (left ? null : errorWithoutDates())
  const saved = isEndChanged ? change : parts
  return {
    ...nothing,
    start,
    next: left?.next ?? [],
    dates: left?.dates
      ? {
          count: left.dates.count,
          last: left.dates.last,
          isLastOnEnd: left.dates.lastDay === until,
        }
      : null,
    choice,
    end,
    ownEnd: shown,
    rule,
    first,
    skips: rule && skipsOf(rule),
    error,
    isChanged,
    edit: isChanged && !error ? saved : undefined,
    created:
      left && !found
        ? {
            repeat: left.series.repeat,
            time: timeOf(left.series.event.time),
          }
        : null,
  }
}

/**
 * The same for an event that was deleted with its series while its form is open. `content`
 * and `open` are what the form had last. It is saved as a new event, with all that the form
 * shows of it. `ownEnd` stays the end that it had: a new event has none of its own.
 */
export function readDeletedRepeat(input: RepeatFormInput): RepeatForm {
  const { choice, end, ownEnd, isChanged } = readRepeatForm(input)
  const asNew = { ...input, open: null, repeat: { choice, end } }
  return { ...readRepeatForm(asNew), ownEnd, isChanged }
}

function skipsOf({ unit, from }: Repeat): RepeatForm["skips"] {
  const number = numberOfDay(from)
  const date = dayOfMonth(number)
  if (unit === "month" && date > 28) return { unit, date }
  const isLeapDay = date === 29 && monthOf(number) % 12 === 1
  return unit === "year" && isLeapDay ? { unit, date } : null
}

/**
 * What a page says of a rule that is still tried there, without its end, which has its own
 * fields. The next dates stop with the event, but an end that is wrong hides none of them.
 */
export function readTriedRepeat(
  read: (repeat: RepeatValues) => RepeatForm,
  repeat: RepeatValues,
): RepeatForm {
  const form = read(repeat)
  const { error, rule } = form
  if (error !== null && error !== "noDates")
    return read({ ...repeat, end: NEVER })
  return { ...form, rule: rule && { ...rule, until: null } }
}
