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
  receiveBoth,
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

/** Every Sunday, in the zone and at the hours of its first date. */
function sundays(from: string, hours: readonly [string, string], zone: string) {
  const [startsAt, endsAt] = hours.map((hour) => new Date(`${from}T${hour}Z`))
  const repeat = { ...BASKET!.repeat, from, until: null, zone }
  const time = { startsAt: startsAt!, endsAt: endsAt! }
  return { ...BASKETS, events: [{ ...BASKET!, time, repeat }] }
}

const linesFrom = (content: SeriesContent, from: string, zone: string) => {
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    dateStyle: "short",
    timeStyle: "short",
    hourCycle: "h23",
  })
  const read = (date: Date) => format.format(date).replace(",", "")
  const range = { from: new Date(from), to: new Date(Date.parse(from) + 4e9) }
  return datesBetween(content, range, clock).map(
    ({ startsAt, endsAt }) => `${read(startsAt)}-${read(endsAt).slice(11)}`,
  )
}

describe("a date that the clocks make shorter or longer", () => {
  // Its hours are 02:15 to 03:45, but this Sunday has no 02:15: it is on at 03:15.
  const PARIS = {
    zone: "Europe/Paris",
    day: "2027-03-28",
    before: ["18:30", "20:00"],
    now: ["01:15", "02:45"],
    ends: ["14:30", "15:30"],
  } as const
  const SAINT_JOHNS = {
    zone: "America/St_Johns",
    day: "2027-03-14",
    before: ["23:00", "23:30"],
    now: ["05:45", "07:15"],
    ends: ["14:30", "15:30"],
  } as const
  const shift = (day: string, days: number) =>
    new Date(Date.parse(day) + days * 24 * HOUR).toISOString().slice(0, 10)

  /** Monday at 14:00, on the Mondays and Wednesdays, from a form opened before that. */
  function onMondays(
    { zone, day, before, now }: typeof PARIS | typeof SAINT_JOHNS,
    isChanged: boolean,
  ) {
    const from = shift(day, -21)
    const open: OpenDate = { event: "basket", day }
    const opened = openIn(sundays(from, before, zone), open)
    const content = sundays(from, now, zone)
    const typed = typeIn(opened, {})
    const next = shift(day, 1)
    const hour = zone === "Europe/Paris" ? "12:00" : "16:30"
    const startsAt = new Date(`${next}T${hour}Z`)
    const length = opened.endsAt.getTime() - opened.startsAt.getTime()
    const endsAt = new Date(startsAt.getTime() + length)
    const edit: Change = {
      ...typed,
      form: { opened, saved: { ...opened, startsAt, endsAt } },
      repeat: { weekdays: [1, 3] },
    }
    if (!isChanged) return { content, open, edit }
    const room = openIn(content, open)
    const form = { opened: room, saved: { ...room, location: "Gym" } }
    const own = save(content, open, { do: "change", form }, "this")
    return {
      content: own.after,
      open: { event: own.plan.event!, day },
      edit,
    }
  }

  it.each(
    [PARIS, SAINT_JOHNS].flatMap((place) =>
      (["following", "all"] as const).flatMap((answer) =>
        [false, true].map(
          (isChanged) => [place.zone, answer, isChanged, place] as const,
        ),
      ),
    ),
  )(
    "takes the place of the Monday of a new rule: %s, %s, changed: %s",
    (zone, answer, isChanged, place) => {
      const { content, open, edit } = onMondays(place, isChanged)
      const input = { content, open, edit, clock }
      expect(answersTo(questionOfSeriesEdit(input))).toContain(answer)
      const { plan, after } = save(content, open, edit, answer)
      const [monday, wednesday] = [shift(place.day, 1), shift(place.day, 3)]
      expect(linesFrom(after, monday, zone).slice(0, 2)).toEqual([
        `${monday} 14:00-${place.ends[0]}`,
        `${wednesday} 14:00-${place.ends[1]}`,
      ])
      expect(shownAfter(after, plan, clock)?.shownAt).toEqual(
        edit.form.saved.startsAt,
      )
      const said = readRepeatForm({
        ...input,
        form: edit.form,
        repeat: { choice: { unit: "week", every: 1, weekdays: [1, 3] } },
        zone,
      })
      const range = {
        from: new Date(monday),
        to: new Date(shift(place.day, 15)),
      }
      const starts = datesBetween(after, range, clock).map(
        ({ startsAt }) => startsAt,
      )
      expect(said.next).toEqual(starts.slice(0, 3))
      const from = shift(place.day, -21)
      expect(
        linesFrom(receiveAll(after, plan.undo), from, zone).toSorted(),
      ).toEqual(linesFrom(content, from, zone).toSorted())
    },
  )

  const ANSWERS = ["following", "all"] as const
  const mondayIn = (content: SeriesContent) =>
    linesFrom(content, "2027-03-29", PARIS.zone).filter((line) =>
      line.startsWith("2027-03-29"),
    )
  const MONDAY = "2027-03-29 14:00-14:30"

  it.each(ANSWERS)("is one Monday when two devices do it: %s", (answer) => {
    const { content, open, edit } = onMondays(PARIS, false)
    const { plan } = save(content, open, edit, answer)
    const other = createIds()
    const input = { content, open, edit, clock }
    const elsewhere = planSeriesEdit({
      ...input,
      question: questionOfSeriesEdit(input)!,
      answer,
      ids: { ...other, newId: () => `there ${other.newId()}` },
    })!
    const both = receiveBoth(content, [plan.writes, elsewhere.writes])
    expect(mondayIn(both)).toEqual([MONDAY])
  })

  it.each(ANSWERS)("is gone once its event alone is: %s", (answer) => {
    const { content, open, edit } = onMondays(PARIS, false)
    const { plan, after } = save(content, open, edit, answer)
    expect(mondayIn(after)).toEqual([MONDAY])
    const events = after.events.filter(({ id }) => id !== plan.event)
    expect(mondayIn({ ...after, events })).toEqual([])
  })

  it.each(ANSWERS)("comes once more after an undo: %s", (answer) => {
    const { content, open, edit } = onMondays(PARIS, false)
    const first = save(content, open, edit, answer)
    const undone = receiveAll(first.after, first.plan.undo)
    const again = save(undone, open, edit, answer)
    // A deleted id never comes back.
    expect(again.plan.event).not.toBe(first.plan.event)
    expect(mondayIn(again.after)).toEqual([MONDAY])
  })

  it("takes the tasks of the first date, and an undo gives them back", () => {
    const { content: weeks, open, edit } = onMondays(PARIS, false)
    // The series starts on the open date, which shows its tasks.
    const basket = "basket"
    const events = weeks.events.map((event) => ({
      ...event,
      repeat: { ...event.repeat!, from: PARIS.day },
    }))
    const task = {
      id: "task",
      owner: { personalEvent: basket },
      text: "Racket",
      position: "a",
      done: false,
    }
    const content = { ...weeks, events, tasks: [task] } as SeriesContent
    const { plan, after } = save(content, open, edit, "all")
    expect(after.tasks[0]!.owner).toEqual({ personalEvent: plan.event })
    const undone = receiveAll(after, plan.undo)
    expect(undone.tasks).toEqual(content.tasks)
  })
})

describe("an event that starts to repeat in the hour when the clocks change", () => {
  it.each([
    // No 02:15 on 28 March: that Sunday is at 03:15, and the others at 02:15.
    {
      name: "on its first date, at an hour that this day does not have",
      time: ["2027-03-27T01:15Z", "2027-03-27T02:45Z"],
      zone: "Europe/Paris",
      rule: { unit: "week", weekdays: [7] },
      first: "2027-03-28T01:15Z",
      lines: ["2027-03-28 03:15-03:45", "2027-04-04 02:15-03:45"],
    },
    {
      name: "on its first date, at an hour that this day does not have",
      time: ["2027-03-13T05:45Z", "2027-03-13T07:15Z"],
      zone: "America/St_Johns",
      rule: { unit: "week", weekdays: [7] },
      first: "2027-03-14T05:45Z",
      lines: ["2027-03-14 03:15-03:45", "2027-03-21 02:15-03:45"],
    },
    // A rule gives the first of the two.
    {
      name: "at the second of two equal hours",
      time: ["2026-10-25T01:15Z", "2026-10-25T02:15Z"],
      zone: "Europe/Paris",
      rule: { unit: "week" },
      first: "2026-10-25T00:15Z",
      lines: ["2026-10-25 02:15-03:15", "2026-11-01 02:15-03:15"],
    },
    {
      name: "at the second of two equal hours",
      time: ["2026-11-01T04:45Z", "2026-11-01T05:45Z"],
      zone: "America/St_Johns",
      rule: { unit: "week" },
      first: "2026-11-01T03:45Z",
      lines: ["2026-11-01 01:15-02:15", "2026-11-08 01:15-02:15"],
    },
  ] as const)("is found $name: $zone", ({ time, zone, rule, first, lines }) => {
    const [startsAt, endsAt] = time.map((text) => new Date(text))
    const content = {
      ...BASKETS,
      events: [
        {
          ...BASKET!,
          time: { startsAt: startsAt!, endsAt: endsAt! },
          repeat: null,
        },
      ],
    }
    const open: OpenDate = { event: "basket", day: null }
    const opened = openIn(content, open)
    const { unit, ...parts } = rule
    const edit = typeIn(opened, { repeat: { unit, zone, ...parts } })
    const { plan, after } = save(content, open, edit, "this")
    expect(plan.startsAt).toEqual(new Date(first))
    expect(shownAfter(after, plan, clock)?.shownAt).toEqual(new Date(first))
    const from = new Date(Date.parse(first) - HOUR).toISOString()
    expect(linesFrom(after, from, zone).slice(0, 2)).toEqual(lines)
  })
})
