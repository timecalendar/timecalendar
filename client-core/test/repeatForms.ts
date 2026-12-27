import {
  type Day,
  datesBetween,
  familyOf,
  firstNameOf,
  planSeriesEdit,
  questionOfSeriesEdit,
  readDateOf,
  readRepeatForm,
  type Repeat,
  type RepeatForm,
  type RepeatFormInput,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEvent,
  type ShownDate,
  type Weekday,
} from "../src/events"
import { clock, createIds, receiveAll } from "./seriesEdits"

// What the form says, against what the calendar shows once each answer is saved. The
// dates are read again from what is stored, and never from the code of the form.

const DAY_MS = 24 * 60 * 60 * 1000

const dayOf = (date: Date, zone: string): Day =>
  new Date(date.getTime() + (clock(zone)?.(date) ?? 0) * 60_000)
    .toISOString()
    .slice(0, 10)

/** 1 January 1970 was a Thursday. */
const weekdayOf = (time: number) =>
  (((Math.floor(time / DAY_MS) + 3) % 7) + 1) as Weekday

type Row = ShownDate<SeriesEvent>
type Shown = Pick<RepeatForm, "next"> & {
  count: number
  last: Date | undefined
}

const nameOfStart = (event: SeriesEvent): Day =>
  readDateOf(event.partOf)?.day ?? firstNameOf(event.repeat as Repeat)

/** Whether the rule of a part gives this name, on a day near it. */
const isNameOf = (part: SeriesEvent, day: Day) => {
  const at = Date.parse(day)
  const range = {
    from: new Date(at - 40 * DAY_MS),
    to: new Date(at + 40 * DAY_MS),
  }
  const alone = { events: [part], marks: [] }
  return datesBetween(alone, range, clock).some((row) => row.day === day)
}

/** The part of its family that a name belongs to: the last one that starts by then. */
function partWith(content: SeriesContent, family: string, day: Day) {
  const parts = content.events.filter(
    (event) =>
      event.repeat && familyOf(event) === family && nameOfStart(event) <= day,
  )
  const start = parts.map(nameOfStart).sort().at(-1)
  const last = parts.filter((event) => nameOfStart(event) === start)
  // Two devices can each start one on the same date.
  return last.length > 1
    ? (last.find((part) => isNameOf(part, day)) ?? last[0])
    : last[0]
}

const isIn =
  (content: SeriesContent, part: SeriesEvent) =>
  ({ event, day }: Row) => {
    const family = familyOf(part)
    return (
      event.id === part.id ||
      (!event.repeat &&
        day !== null &&
        familyOf(event) === family &&
        partWith(content, family, day)?.id === part.id)
    )
  }

const read = (rows: readonly Row[]): Shown => ({
  count: rows.length,
  last: rows.at(-1)?.startsAt,
  next: rows.slice(0, 3).map(({ startsAt }) => startsAt),
})

/** Wide enough for a date moved by hand, and for one too many after the last. */
function rangeOf({ dates, next }: RepeatForm, start: Date) {
  const last = dates?.last ?? next.at(-1) ?? start
  return {
    from: new Date(start.getTime() - 60 * DAY_MS),
    to: new Date(last.getTime() + (dates ? 400 : 1) * DAY_MS),
  }
}

/**
 * With another repetition, the dates count from the day of the form: one that was moved
 * from there counts too. Its name may be that of the open date, or an earlier one.
 */
function firstCounted(
  name: Day | null,
  start: Date,
  [before, after]: readonly (SeriesEvent | undefined)[],
): Day | null {
  if (!name || !before?.repeat || !after?.repeat) return name
  const [old, repeat] = [before.repeat, after.repeat] as [Repeat, Repeat]
  const rule = ({ unit, every, weekdays, from, shift }: Repeat) => {
    const own = weekdayOf(Date.parse(from) - shift * DAY_MS)
    return [unit, every, weekdays ?? (unit === "week" && own)].join()
  }
  if (rule(old) === rule(repeat)) return name
  const day = Date.parse(dayOf(start, repeat.zone)) - repeat.shift * DAY_MS
  const onForm = new Date(day).toISOString().slice(0, 10)
  return onForm < name ? onForm : name
}

/** What is stored once an answer is saved, and the writes that did it. */
function savedWith(
  input: RepeatFormInput,
  { edit: repeat }: RepeatForm,
  answer: SeriesAnswer,
) {
  const { content, open, zone } = input
  if (!open) throw new Error("A new event has no answer")
  const edit = {
    do: "change",
    form: { ...input.form, zone },
    ...(repeat && { repeat }),
  } as const
  const asked = { content, open, edit, clock }
  const question = questionOfSeriesEdit(asked)
  const ids = createIds()
  const plan = question && planSeriesEdit({ ...asked, question, answer, ids })
  if (!plan) throw new Error(`${answer} writes nothing`)
  return { open, plan, after: receiveAll(content, plan.writes) }
}

/** The dates of the open part from the open one on, once an answer is saved. */
function savedBy(
  input: RepeatFormInput,
  form: RepeatForm,
  answer: SeriesAnswer,
): Shown {
  const { content } = input
  const { open, plan, after } = savedWith(input, form, answer)
  const find = (id: string | null | undefined) =>
    after.events.find((event) => event.id === id)
  const opened = content.events.find(({ id }) => id === open.event)
  const own = find(plan.event)
  const cut = plan.writes.find(
    (write) =>
      answer === "following" &&
      write.do === "create" &&
      write.kind === "personalEvent" &&
      write.fields.repeat !== null,
  )
  const part =
    find(cut?.record) ??
    (opened?.repeat || open.day === null
      ? find(open.event)
      : partWith(content, familyOf(opened as SeriesEvent), open.day))
  if (!part) throw new Error("The part of the open date is gone")
  const start = input.form.saved.startsAt
  const rows = datesBetween(after, rangeOf(form, start), clock)
  const opening = rows.find(
    ({ event, startsAt }) =>
      event === own && startsAt.getTime() === start.getTime(),
  )
  const from = firstCounted(opening?.day ?? open.day, start, [
    content.events.find(({ id }) => id === part.id),
    find(part.id),
  ])
  const isLeft = isIn(after, find(part.id) as SeriesEvent)
  return read(
    rows.filter(
      (row) =>
        // Also when the picked days leave it out: it stays, and is the first one.
        row === opening ||
        (isLeft(row) &&
          (cut || !from || (row.day !== null && row.day >= from))),
    ),
  )
}

function savedNew(input: RepeatFormInput, form: RepeatForm): Shown | null {
  if (!form.created) return null
  const { title, color } = input.form.saved
  const event = { id: "new", title, color, location: null, description: null }
  const content = {
    events: [{ ...event, ...form.created, partOf: null }],
    marks: [],
  }
  const start = form.created.time.startsAt
  return read(datesBetween(content, rangeOf(form, start), clock))
}

/** The answers that say more than "this event". */
export function answersOf(
  { content, open, zone, ...input }: RepeatFormInput,
  { edit }: RepeatForm,
): SeriesAnswer[] {
  if (!open || edit === null) return []
  const form = { ...input.form, zone }
  const change = { do: "change", form, ...(edit && { repeat: edit }) } as const
  const question = questionOfSeriesEdit({ content, open, edit: change, clock })
  if (!question) return []
  const answers =
    question.ask === "choose"
      ? question.answers.map(({ answer }) => answer)
      : [question.answer]
  const others = answers.filter((answer) => answer !== "this")
  return others.length > 0 ? others : answers
}

/**
 * With the rule as it is, "the following ones" are for a date between two others: on the
 * last one they are this date alone, and on the first one all of them.
 */
function faultsOfAnswers(
  { content, open, form }: RepeatFormInput,
  { edit }: RepeatForm,
  answers: readonly SeriesAnswer[],
): string[] {
  const opened = content.events.find(({ id }) => id === open?.event)
  const day = open?.day
  if (edit !== undefined || !day || !opened) return []
  const part = opened.repeat ? opened : partWith(content, familyOf(opened), day)
  if (!part) return []
  const { startsAt } = form.opened
  const from = new Date(startsAt.getTime() - 400 * DAY_MS)
  const to = new Date(startsAt.getTime() + 1200 * DAY_MS)
  const names = datesBetween(content, { from, to }, clock)
    .filter(isIn(content, part))
    .map((row) => row.day ?? "")
  const isBetween =
    names.some((name) => name < day) && names.some((name) => name > day)
  const isOffered = answers.includes("following")
  // A day that the others cannot follow is for this date only.
  const isMoved = form.saved.startsAt.getTime() !== startsAt.getTime()
  return isOffered === isBetween || (!isOffered && isMoved)
    ? []
    : [`the following ones are ${isOffered ? "" : "not "}offered on ${day}`]
}

/**
 * For a date that was moved before, when only "the following ones" are offered: whether the
 * same repetition, counted from the first date of the series, gives it the same dates from
 * the one of the form on. "All" is then missing.
 */
function faultsOfMissingAll(
  input: RepeatFormInput,
  form: RepeatForm,
  answers: readonly SeriesAnswer[],
): string[] {
  const { content, open } = input
  const { edit } = form
  const opened = content.events.find(({ id }) => id === open?.event)
  const isOnlyFollowing = answers.join() === "following"
  if (!isOnlyFollowing || !edit || !open?.day || !opened?.partOf) return []
  if (opened.repeat) return []
  const part = partWith(content, familyOf(opened), open.day)
  if (!part?.repeat) return []
  const { plan, after } = savedWith(input, form, "following")
  const cut = plan.writes.find(
    (write) => write.do === "create" && write.kind === "personalEvent",
  )
  const next = after.events.find(({ id }) => id === cut?.record)
  if (!next?.repeat) return []
  const [old, { until }] = [part.repeat, next.repeat] as [Repeat, Repeat]
  const { every, unit, weekdays } = { ...old, ...edit }
  const picked = unit === "week" ? (weekdays ?? []) : []
  let from = Date.parse(old.from)
  while (picked.length > 0 && !picked.includes(weekdayOf(from))) from += DAY_MS
  const repeat: Repeat = {
    ...old,
    from: new Date(from).toISOString().slice(0, 10),
    every,
    unit,
    weekdays: picked.length > 1 ? picked : null,
    until,
  }
  const whole = { ...part, repeat }
  const all = {
    ...content,
    events: content.events.map((event) => (event === part ? whole : event)),
  }
  const { startsAt } = input.form.saved
  const range = rangeOf(form, startsAt)
  const onForm = dayOf(startsAt, repeat.zone)
  const [day, end] = [onForm, open.day].sort() as [Day, Day]
  // Another date that the student changed between the two keeps "all" away, to be safe.
  const isBetween = content.events.some((event) => {
    const name = readDateOf(event.partOf)?.day
    return event !== opened && name && name >= day && name <= end
  })
  if (isBetween) return []
  const shownIn = (one: SeriesContent, series: SeriesEvent) =>
    datesBetween(one, range, clock)
      .filter(isIn(one, series))
      .filter((row) => dayOf(row.startsAt, repeat.zone) >= day)
      .map((row) => row.startsAt.toISOString())
      .join()
  return shownIn(all, whole) === shownIn(after, next)
    ? ["all is not offered"]
    : []
}

const textOf = ({ count, last, next }: Shown) =>
  `${count} until ${last?.toISOString()}: ${next.map((date) => date.toISOString()).join()}`

/** Where the form and the calendar differ, for each answer that is offered. */
export function faultsOf(input: RepeatFormInput): {
  faults: string[]
  answers: SeriesAnswer[]
} {
  const form = readRepeatForm(input)
  const { dates, next, error, rule } = form
  if (error || !form.choice) return { faults: [], answers: [] }
  const answers = answersOf(input, form)
  const saved = input.open
    ? answers.map((answer) => ({ answer, ...savedBy(input, form, answer) }))
    : [{ answer: "new", ...(savedNew(input, form) as Shown) }]
  const faults = saved.flatMap(({ answer, ...shown }) => {
    const said = { ...shown, next, ...dates }
    return textOf(said) === textOf(shown)
      ? []
      : [`${answer}: says ${textOf(said)}, and shows ${textOf(shown)}`]
  })
  if (input.open && answers.length === 0) faults.push("no answer is offered")
  faults.push(...faultsOfAnswers(input, form, answers))
  faults.push(...faultsOfMissingAll(input, form, answers))
  if (dates && rule) {
    const isLast = dayOf(dates.last, rule.zone) === rule.until
    if (isLast !== dates.isLastOnEnd)
      faults.push(`the last date is on the end: ${isLast}`)
  }
  return { faults, answers }
}
