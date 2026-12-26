import { byStart, datesOf } from "./dates"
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
import { gives, openContent, type Series } from "./families"
import type { EventFormValues } from "./form"
import { openForEdit } from "./leavingPart"
import { type DateOfSeries, hasBefore } from "./openDate"
import {
  daysOfRule,
  type Repeat,
  REPEAT_LIMITS,
  untilAfterTimes,
} from "./repeat"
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
  changeSeries,
  dayOnForm,
  isShownBy,
  newNameOf,
  readFirstRule,
  ruleOnForm,
  type SeriesChange,
  timeAfter,
  timeOf,
} from "./typedChange"
import { openWallClock, type ZoneClock } from "./zones"

export type RepeatFormInput = {
  content: SeriesContent
  /** Null for a new event. */
  open: OpenDate | null
  form: Extract<SeriesEdit, { do: "change" }>["form"]
  repeat: RepeatValues
  /** The one of the student, for a rule that starts here. A series keeps its own. */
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
  /** The day that the choices name: the one of the other dates, when this one was moved. */
  day: Day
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
  /** Null when no date is left. */
  following: Series<SeriesEvent> | null
}

/** The series with the changed dates where `planSeriesEdit` leaves them. */
function withChangedDates(
  opened: DateOfSeries,
  change: SeriesChange,
  next: Series<SeriesEvent>,
): Series<SeriesEvent> {
  const { series, day, own } = opened
  const { onForm: time, isRepetitionNew } = change
  const changes = next.changes.map(({ event, day }) => ({
    event: {
      ...event,
      time: timeAfter(event, day, { series, next }) ?? event.time,
    },
    day,
  }))
  const isOnForm = isShownBy(next, time, isRepetitionNew ? undefined : day)
  if (!own && isOnForm) return { ...next, changes }
  const others = changes.filter(({ event }) => event.id !== own?.id)
  const hidden = new Set(next.hidden)
  if (own && newNameOf(opened, change, next)) {
    hidden.delete(day)
    return { ...next, changes: others, hidden }
  }
  // The day and the hour of the form always show.
  hidden.add(day)
  const event = { ...(own ?? series.event), time }
  return { ...next, changes: [...others, { event, day }], hidden }
}

/** A rule changed on a date of a series. */
const readerOfSeries =
  (
    opened: DateOfSeries,
    form: RepeatFormInput["form"],
    clock: ZoneClock,
  ): ReadRule =>
  (repeat) => {
    const change = changeSeries(opened, { form, repeat }, clock)
    const next = hasBefore(opened) ? change.following : change.all
    return {
      rule: ruleOnForm(opened, change),
      day: dayOfNumber(change.day),
      following: next && withChangedDates(opened, change, next),
    }
  }

/** A rule for an event that shows once. */
const readerOfLone =
  (event: SeriesEvent, time: EventTime, day: Day, clock: ZoneClock): ReadRule =>
  (change) => {
    const { until, ...endless } = change
    const words = readFirstRule(event, time, endless, clock)
    const whole = until ? readFirstRule(event, time, change, clock) : words
    const first = whole && { ...event, ...whole, partOf: null }
    const [following = null] = first
      ? openContent({ events: [first], marks: [] }, clock).series
      : []
    return { rule: words?.repeat ?? null, day, following }
  }

type Left = {
  next: Date[]
  dates: { count: number; last: Date; isLastOnEnd: boolean } | null
}

/** Whether a day of the rule is a date: one that shows, or that the student changed. */
function readerOfDays(series: Series<SeriesEvent>): (day: number) => boolean {
  const { shift } = series.repeat
  // A name is slow to write, and only a few days have one here.
  const numbersOf = (names: Iterable<Day>) =>
    new Set([...names].map((name) => numberOfDay(name) + shift))
  const hidden = numbersOf(series.hidden)
  const changed = numbersOf(series.changes.map(({ day }) => day))
  return (day) => !hidden.has(day) || changed.has(day)
}

function untilAfter(series: Series<SeriesEvent>, times: number): Day | null {
  const { repeat, first } = series
  const start = Math.max(first, numberOfDay(repeat.from))
  return untilAfterTimes(
    repeat,
    times,
    dayOfNumber(start),
    readerOfDays(series),
  )
}

/** What a rule leaves on screen, with the dates that the student changed. */
function datesLeft(series: Series<SeriesEvent>): Left {
  const { repeat, first, last, changes } = series
  const changed = changes
    .filter(({ day }) => gives(series, day))
    .map(({ event, day }) => ({ event, day, ...event.time }))
  const [least, most] = [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]
  const given: typeof changed = []
  for (const { event, day, startsAt, endsAt } of datesOf(series, least, most)) {
    given.push({ event, day: day ?? repeat.from, startsAt, endsAt })
    if (given.length === 3) break
  }
  const next = [...changed, ...given]
    .sort(byStart)
    .slice(0, 3)
    .map(({ startsAt }) => startsAt)

  const [end] = datesOf(series, least, most, "backwards")
  const latest = [...changed, ...(end ? [end] : [])].sort(byStart).at(-1)
  if (repeat.until === null || !latest) return { next, dates: null }
  const isDate = readerOfDays(series)
  let count = 0
  let lastDay = 0
  for (const day of daysOfRule(repeat, first, last)) {
    if (!isDate(day)) continue
    count += 1
    lastDay = day
  }
  const isLastOnEnd = lastDay === numberOfDay(repeat.until)
  return { next, dates: { count, last: latest.startsAt, isLastOnEnd } }
}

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
  const form = withWholeTime(input.form)
  const edit = { do: "change", form } as const
  const found = open && openForEdit({ content, open, edit, clock })?.found
  const opened = found?.opened
  if (opened && opened.series) {
    const day = dayOfNumber(dayOnForm(opened, form.saved))
    const read = readerOfSeries(opened, form, clock)
    return { form, found, repeat: opened.series.repeat, day, read }
  }
  const time = timeOf(form.saved)
  const instant = time.startsAt.getTime()
  const shown = openWallClock(zone, clock)?.shownAt(instant) ?? instant
  const day = dayOfNumber(Math.floor(shown / DAY_MS))
  const event = opened?.event ?? newEventOf(form.saved)
  const read = readerOfLone(event, time, day, clock)
  return { form, found: found ?? null, repeat: null, day, read }
}

/** What the end gives to the rule, or what is wrong with it. */
function readEnd(
  end: RepeatEnd,
  start: Day,
  endless: () => Series<SeriesEvent> | null,
): { until: Day | null } | { error: RepeatFormError } {
  if (end.by === "never") return { until: null }
  if (end.by === "date") {
    const { day } = end
    if (!isDay(day) || day > REPEAT_LIMITS.until) return { error: "endMissing" }
    return day < start ? { error: "endBeforeStart" } : { until: day }
  }
  const series = endless()
  if (!series) return { error: "noDates" }
  const until = untilAfter(series, end.times)
  return until === null ? { error: "tooManyTimes" } : { until }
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
      choice,
      end: values.end ?? NEVER,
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
  const keptUntil = kept.rule?.until ?? null
  const end = values.end ?? (keptUntil ? { by: "date", day: keptUntil } : NEVER)
  const readUntil = readEnd(
    end,
    kept.day,
    () => read({ ...parts, until: null }).following,
  )
  const isEndWrong = "error" in readUntil
  const until = isEndWrong ? null : readUntil.until
  const change = { ...parts, ...(values.end && { until }) }
  const following = isEndWrong ? null : read(change).following
  const rule = kept.rule && { ...kept.rule, until }
  const left = following && datesLeft(following)
  // In a series, the open date stays where it is.
  const isFirstLater = !repeat && rule !== null && rule.from !== kept.day
  // Said also while the end is typed.
  const [first = null] = isFirstLater
    ? ((left ?? (kept.following && datesLeft(kept.following)))?.next ?? [])
    : []
  const isChanged =
    !isSameChoice(choice, had) || isEndWrong || until !== keptUntil
  const error = isEndWrong ? readUntil.error : left ? null : "noDates"
  return {
    ...nothing,
    ...left,
    choice,
    end,
    rule,
    first,
    skips: rule && skipsOf(rule),
    error,
    isChanged,
    edit: isChanged && !error ? change : undefined,
    created:
      following && !found
        ? { repeat: following.repeat, time: timeOf(following.event.time) }
        : null,
  }
}

function skipsOf({ unit, from }: Repeat): RepeatForm["skips"] {
  const number = numberOfDay(from)
  const date = dayOfMonth(number)
  if (unit === "month" && date > 28) return { unit, date }
  const isLeapDay = date === 29 && monthOf(number) % 12 === 1
  return unit === "year" && isLeapDay ? { unit, date } : null
}
