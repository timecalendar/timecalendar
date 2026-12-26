import { describe, expect, it } from "vitest"
import {
  dateFormValuesOf,
  datesBetween,
  type EventFormValues,
  findDate,
  type OpenDate,
  planSeriesEdit,
  questionOfSeriesEdit,
  readRepeatForm,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEdit,
  shownAfter,
} from "../src/events"
import { BASKETS, days, RANGE } from "./basketDates"
import {
  calendarOf,
  clock,
  createIds,
  detailsOf,
  receiveAll,
} from "./seriesEdits"

// The open date has a day, a start and a length: what the student typed, or else what the
// date has when it is saved, also when it changed elsewhere while the form was open.

const HOUR = 3_600_000
type Change = Extract<SeriesEdit, { do: "change" }>
type Repeat = Change["repeat"]

/** What is typed: a day later or earlier, and hours that the start and the end move by. */
type Typed = {
  title?: string
  day?: number
  start?: number
  end?: number
  repeat?: Repeat
}

function typeIn(
  opened: EventFormValues,
  { title, day = 0, start = 0, end = 0, repeat }: Typed,
): Change {
  const move = (time: Date, hours: number) =>
    new Date(time.getTime() + (24 * day + hours) * HOUR)
  const saved = {
    ...opened,
    title: title ?? opened.title,
    startsAt: move(opened.startsAt, start),
    endsAt: move(opened.endsAt, end),
  }
  return {
    do: "change",
    form: { opened, saved },
    ...(repeat !== undefined && { repeat }),
  }
}

const answersTo = (
  question: ReturnType<typeof questionOfSeriesEdit>,
): SeriesAnswer[] => {
  if (!question) return []
  return question.ask === "choose"
    ? question.answers.map(({ answer }) => answer)
    : [question.answer]
}

function save(
  content: SeriesContent,
  open: OpenDate,
  edit: Change,
  answer: SeriesAnswer,
) {
  const input = { content, open, edit, clock }
  const question = questionOfSeriesEdit(input)
  const ids = createIds()
  const plan = question && planSeriesEdit({ ...input, question, answer, ids })
  if (!plan) throw new Error("Not written")
  return { plan, after: receiveAll(content, plan.writes) }
}

/** What the form shows of a date when it opens. */
function openIn(content: SeriesContent, open: OpenDate) {
  const date = findDate(content, open, clock)
  if (!date) throw new Error("No such date")
  return dateFormValuesOf(date)
}

const hours = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  hour: "2-digit",
  minute: "2-digit",
})
const lineOf = ({ startsAt, endsAt }: { startsAt: Date; endsAt: Date }) =>
  `${days.format(startsAt).slice(5)} ${hours.format(startsAt)}-${hours.format(endsAt)}`

const DATES = {
  "the first date": { event: "basket", day: "2026-10-15" },
  "a date": { event: "basket", day: "2026-11-05" },
  // Only that one changes elsewhere: it is on its own day and hour.
  "a changed date": { event: "date of basket 2026-11-05", day: "2026-11-05" },
} satisfies Record<string, OpenDate>
type Which = keyof typeof DATES

const ELSEWHERE = {
  "an hour later": { start: 1, end: 1 },
  "half an hour longer": { end: 0.5 },
  "two days later": { day: 2 },
} satisfies Record<string, Typed>
type Elsewhere = keyof typeof ELSEWHERE

/** The series, and what it became on another device while the form was open. */
function openThenChange(which: Which, elsewhere: Elsewhere) {
  const open = DATES[which]
  const isChanged = which === "a changed date"
  const first = { event: "basket", day: open.day }
  const text = typeIn(openIn(BASKETS, first), { title: "Finale" })
  const before = isChanged ? save(BASKETS, first, text, "this").after : BASKETS
  const opened = openIn(before, open)
  const edit = typeIn(opened, ELSEWHERE[elsewhere])
  const now = save(before, open, edit, isChanged ? "this" : "all").after
  return { open, opened, now }
}

const TYPED = {
  nothing: {},
  "a title": { title: "Match" },
  "the next day": { day: 1 },
  "a start": { start: -1.5, end: -1.5 },
  "an end": { end: 1 },
  "a start and an end": { start: -1.5, end: -0.5 },
  Jamais: { repeat: null },
  "every 2 weeks": { repeat: { every: 2 } },
  "the next day, on Tuesdays and Fridays": {
    day: 1,
    repeat: { weekdays: [2, 5] },
  },
} satisfies Record<string, Typed>
type What = keyof typeof TYPED

/** By how many days the open date moved, and its hours: it was at 18:30 to 20:00. */
const EXPECTED: Record<
  Elsewhere,
  Record<What, [day: number, hours: string]>
> = {
  "an hour later": {
    nothing: [0, "19:30-21:00"],
    "a title": [0, "19:30-21:00"],
    "the next day": [1, "19:30-21:00"],
    "a start": [0, "17:00-18:30"],
    "an end": [0, "19:30-22:00"],
    "a start and an end": [0, "17:00-19:30"],
    Jamais: [0, "19:30-21:00"],
    "every 2 weeks": [0, "19:30-21:00"],
    "the next day, on Tuesdays and Fridays": [1, "19:30-21:00"],
  },
  "half an hour longer": {
    nothing: [0, "18:30-20:30"],
    "a title": [0, "18:30-20:30"],
    "the next day": [1, "18:30-20:30"],
    "a start": [0, "17:00-19:00"],
    "an end": [0, "18:30-21:00"],
    "a start and an end": [0, "17:00-19:30"],
    Jamais: [0, "18:30-20:30"],
    "every 2 weeks": [0, "18:30-20:30"],
    "the next day, on Tuesdays and Fridays": [1, "18:30-20:30"],
  },
  "two days later": {
    nothing: [2, "18:30-20:00"],
    "a title": [2, "18:30-20:00"],
    "the next day": [1, "18:30-20:00"],
    "a start": [2, "17:00-18:30"],
    "an end": [2, "18:30-21:00"],
    "a start and an end": [2, "17:00-19:30"],
    Jamais: [2, "18:30-20:00"],
    // A new repetition starts on the day of the form.
    "every 2 weeks": [0, "18:30-20:00"],
    "the next day, on Tuesdays and Fridays": [1, "18:30-20:00"],
  },
}

const keysOf = <K extends string>(record: Record<K, unknown>) =>
  Object.keys(record) as K[]
const ROWS = keysOf(ELSEWHERE).flatMap((elsewhere) =>
  keysOf(TYPED).flatMap((what) =>
    keysOf(DATES).map((which) => [elsewhere, what, which] as const),
  ),
)

const linesIn = (content: SeriesContent) =>
  datesBetween(content, RANGE, clock).map(lineOf)
const isOnce = (lines: string[]) =>
  new Set(lines.map((line) => line.slice(0, 5))).size === lines.length

describe("a date that changed elsewhere while its form was open", () => {
  it("is tried 81 times", () => expect(ROWS).toHaveLength(81))

  it.each(ROWS)("%s, %s typed on %s", (elsewhere, what, which) => {
    const { open, opened, now } = openThenChange(which, elsewhere)
    const edit = typeIn(opened, TYPED[what])
    const [moved, wanted] =
      which === "a changed date" && what === "every 2 weeks"
        ? // A date that left the others keeps its own day.
          EXPECTED[elsewhere].nothing
        : EXPECTED[elsewhere][what]
    const day = new Date(opened.startsAt.getTime() + moved * 24 * HOUR)
    const line = `${days.format(day).slice(5)} ${wanted}`
    const question = questionOfSeriesEdit({ content: now, open, edit, clock })
    const answers = answersTo(question)
    expect(answers).not.toEqual([])
    for (const answer of answers) {
      const { plan, after } = save(now, open, edit, answer)
      const lines = linesIn(after)
      expect(lines, answer).toContain(line)
      // A date that left the others can go to a day where they are too.
      if (which !== "a changed date")
        expect(isOnce(lines), `${answer}: ${lines.join(", ")}`).toBe(true)
      const seen = shownAfter(after, plan, clock)
      expect(seen && days.format(seen.shownAt).slice(5), answer).toBe(
        line.slice(0, 5),
      )
      expect(seen && hours.format(seen.shownAt), answer).toBe(
        wanted.slice(0, 5),
      )
      const read = (content: SeriesContent) =>
        calendarOf(content, RANGE).map(detailsOf).toSorted()
      expect(read(receiveAll(after, plan.undo)), answer).toEqual(read(now))
    }
  })
})

const at = (time: string) => new Date(`2026-10-${time}Z`)
const timeFrom = (startsAt: string, endsAt: string) => ({
  startsAt: at(startsAt),
  endsAt: at(endsAt),
})
const [BASKET] = BASKETS.events

it("stays on the day of now with another end, which is no new repetition", () => {
  const { open, opened, now } = openThenChange("a date", "two days later")
  const edit = typeIn(opened, { repeat: { until: "2026-11-30" } })
  const { after } = save(now, open, edit, "following")
  expect(linesIn(after)).toContain("11-07 18:30-20:00")
})

describe("a changed date in the night when the clocks change", () => {
  // The clocks of Paris show 02:15 twice on 25 October: at 00:15 and at 01:15 in UTC.
  const own = {
    ...BASKET!,
    id: "own",
    time: timeFrom("25T01:15", "25T03:00"),
    repeat: null,
    partOf: { event: "basket", day: "2026-10-22" },
  }
  const date = { event: "basket", day: "2026-10-22" }
  const content = {
    events: [BASKET!, own],
    marks: [{ date, hidden: true }],
    tasks: [],
  }
  const open = { event: "own", day: "2026-10-22" }
  const opened = {
    ...openIn(content, open),
    ...timeFrom("22T16:30", "22T18:00"),
  }

  it.each<[string, Typed, string]>([
    ["a title", { title: "Match" }, "25T03:00"],
    ["an end", { end: 1 }, "25T03:45"],
  ])("keeps its start with %s", (_, typed, end) => {
    const { plan, after } = save(content, open, typeIn(opened, typed), "this")
    const time = after.events.find(({ id }) => id === "own")?.time
    expect(time).toEqual(timeFrom("25T01:15", end))
    expect(plan.startsAt).toEqual(at("25T01:15"))
  })
})

/** An event that shows once, and what its form showed. */
const alone = {
  ...BASKETS,
  events: [
    { ...BASKET!, time: timeFrom("17T17:30", "17T20:00"), repeat: null },
  ],
}
const openedAlone = {
  ...openIn(alone, { event: "basket", day: null }),
  ...timeFrom("15T16:30", "15T18:00"),
}

describe("an event that shows once, and changed while its form was open", () => {
  const open = { event: "basket", day: null }
  const repeat = { unit: "week", zone: "Europe/Paris" } as const

  it.each<[string, Typed, string]>([
    ["a title", { title: "Match" }, "10-17 19:30-22:00"],
    ["a day", { day: 1 }, "10-16 18:30-20:00"],
    ["a repetition", { repeat }, "10-15 19:30-22:00"],
    ["a repetition and a day", { day: 1, repeat }, "10-16 19:30-22:00"],
    ["a repetition and an end", { end: 0.5, repeat }, "10-15 19:30-21:30"],
  ])("shows after %s", (_, typed, line) => {
    const { plan, after } = save(
      alone,
      open,
      typeIn(openedAlone, typed),
      "this",
    )
    expect(linesIn(after)[0]).toBe(line)
    expect(shownAfter(after, plan, clock)?.shownAt).toEqual(plan.startsAt)
  })
})

describe("what the form says of a repetition, while the date changed elsewhere", () => {
  it("is what it saves, for an event that starts to repeat", () => {
    const said = readRepeatForm({
      content: alone,
      open: { event: "basket", day: null },
      form: typeIn(openedAlone, {}).form,
      repeat: { choice: { unit: "week", every: 1, weekdays: null } },
      zone: "Europe/Paris",
      clock,
    })
    expect(said.next[0]).toEqual(at("15T17:30"))
  })

  it.each(keysOf(DATES))("is what it saves, on %s", (which) => {
    for (const elsewhere of keysOf(ELSEWHERE)) {
      const { open, opened, now } = openThenChange(which, elsewhere)
      const { form } = typeIn(opened, {})
      const choice = { unit: "week", every: 2, weekdays: null } as const
      const said = readRepeatForm({
        content: now,
        open,
        form,
        repeat: { choice },
        zone: "Europe/Paris",
        clock,
      })
      const edit = { do: "change", form, repeat: said.edit! } as const
      const input = { content: now, open, edit, clock }
      const [answer] = answersTo(questionOfSeriesEdit(input))
      const { after } = save(now, open, edit, answer!)
      const next = datesBetween(after, RANGE, clock)
        .map(({ startsAt }) => startsAt)
        .filter((date) => date >= said.next[0]!)
      expect(next.slice(0, 3), elsewhere).toEqual(said.next)
    }
  })
})
