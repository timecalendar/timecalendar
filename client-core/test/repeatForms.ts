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

const dayOf = (date: Date, zone: string): Day =>
  new Date(date.getTime() + (clock(zone)?.(date) ?? 0) * 60_000)
    .toISOString()
    .slice(0, 10)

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
  const rule = ({ unit, every, weekdays }: Repeat) =>
    [unit, every, weekdays].join()
  if (rule(old) === rule(repeat)) return name
  const day = Date.parse(dayOf(start, repeat.zone)) - repeat.shift * DAY_MS
  const onForm = new Date(day).toISOString().slice(0, 10)
  return onForm < name ? onForm : name
}

/** The dates of the open part from the open one on, once an answer is saved. */
function savedBy(
  input: RepeatFormInput,
  form: RepeatForm,
  answer: SeriesAnswer,
): Shown {
  const { content, open } = input
  if (!open) throw new Error("A new event has no answer")
  const { edit: repeat } = form
  const edit = {
    do: "change",
    form: input.form,
    ...(repeat && { repeat }),
  } as const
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
  if (dates && rule) {
    const isLast = dayOf(dates.last, rule.zone) === rule.until
    if (isLast !== dates.isLastOnEnd)
      faults.push(`the last date is on the end: ${isLast}`)
  }
  return { faults, answers }
}
