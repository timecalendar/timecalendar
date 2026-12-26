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
} from "../src/events"
import { clock, createIds, receiveAll } from "./seriesEdits"

// What the form says, against what the calendar shows once each answer is saved. The
// dates are read again from what is stored, and never from the code of the form.

const DAY_MS = 24 * 60 * 60 * 1000

type Row = ShownDate<SeriesEvent>
type Shown = Pick<RepeatForm, "next"> & {
  count: number
  last: Date | undefined
}

const nameOfStart = (event: SeriesEvent): Day =>
  readDateOf(event.partOf)?.day ?? firstNameOf(event.repeat as Repeat)

/** The part of its family that a name belongs to: the last one that starts by then. */
const partWith = (content: SeriesContent, family: string, day: Day) =>
  content.events
    .filter((event) => event.repeat && familyOf(event) === family)
    .sort((a, b) => (nameOfStart(a) < nameOfStart(b) ? -1 : 1))
    .findLast((event) => nameOfStart(event) <= day)

function rowsOf(
  content: SeriesContent,
  part: SeriesEvent,
  range: { from: Date; to: Date },
): Row[] {
  const family = familyOf(part)
  return datesBetween(content, range, clock).filter(
    ({ event, day }) =>
      event.id === part.id ||
      (!event.repeat &&
        day !== null &&
        familyOf(event) === family &&
        partWith(content, family, day)?.id === part.id),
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

/** The dates of the open part from the open one on, once an answer is saved. */
function savedBy(
  input: RepeatFormInput,
  form: RepeatForm,
  answer: SeriesAnswer,
): Shown {
  const { content, open } = input
  if (!open) throw new Error("A new event has no answer")
  const edit = { do: "change", form: input.form, repeat: form.edit } as const
  const asked = { content, open, edit, clock }
  const question = questionOfSeriesEdit(asked)
  const ids = createIds()
  const plan = question && planSeriesEdit({ ...asked, question, answer, ids })
  if (!plan) throw new Error(`${answer} is offered and writes nothing`)
  const after = receiveAll(content, plan.writes)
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
  const rows = rowsOf(after, find(part.id) as SeriesEvent, rangeOf(form, start))
  // The date that is open now: an event of its own, or one that the series gives.
  const isStart = ({ startsAt }: Row) => startsAt.getTime() === start.getTime()
  const from =
    (own?.repeat
      ? rows.find((row) => row.event === own && isStart(row))?.day
      : readDateOf(own?.partOf)?.day) ?? open.day
  const left = rows.filter(
    ({ day }) => cut || !from || (day !== null && day >= from),
  )
  if (left.length > 0) return read(left)
  // The others end before it: it stays, once.
  return { count: 1, last: start, next: [start] }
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
  { content, open, form }: RepeatFormInput,
  { edit }: RepeatForm,
): SeriesAnswer[] {
  if (!open || edit === null) return []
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

const dayOf = (date: Date, zone: string): Day =>
  new Date(date.getTime() + (clock(zone)?.(date) ?? 0) * 60_000)
    .toISOString()
    .slice(0, 10)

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
  if (dates && rule) {
    const isLast = dayOf(dates.last, rule.zone) === rule.until
    if (isLast !== dates.isLastOnEnd)
      faults.push(`the last date is on the end: ${isLast}`)
  }
  return { faults, answers }
}

/**
 * The one family where the two answers show other dates: the open date goes to an earlier
 * day in the same save as new days of the week.
 */
export function isMovedBack(input: RepeatFormInput): boolean {
  const { opened, saved } = input.form
  const { edit } = readRepeatForm(input)
  return (
    input.open?.day != null &&
    (edit?.weekdays ?? []).length > 0 &&
    saved.startsAt < opened.startsAt
  )
}
