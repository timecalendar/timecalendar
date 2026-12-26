import { describe, expect, it } from "vitest"
import {
  choiceOfDraft,
  type Day,
  datesBetween,
  defaultRepeatEnd,
  draftOf,
  type EventFormValues,
  isUsefulRepeatEnd,
  type OpenDate,
  planSeriesEdit,
  presetOf,
  presetsOn,
  questionOfSeriesEdit,
  readRepeatForm,
  type Repeat,
  REPEAT_PRESETS,
  type RepeatChoice,
  type RepeatForm,
  type RepeatValues,
  type SeriesContent,
  type SeriesEvent,
} from "../src/events"
import { clock, createIds, receiveAll } from "./seriesEdits"

const ZONE = "Europe/Paris"
const { day, workdays, week, twoWeeks, month, year } = REPEAT_PRESETS

/** An hour of a day of 2026 in Paris, "10-15 18:00". */
const at = (text: string) => {
  const [date = "", time = "18:00"] = text.split(" ")
  const day = date.length === 5 ? `2026-${date}` : date
  const utc = new Date(`${day}T${time}:00Z`)
  return new Date(utc.getTime() - (clock(ZONE)?.(utc) ?? 0) * 60_000)
}

const formOn = (start: string, hours = 2): EventFormValues => ({
  title: "Basket",
  startsAt: at(start),
  endsAt: new Date(at(start).getTime() + hours * 3_600_000),
  color: "#4CAF50",
  location: "Gymnase",
  description: "",
})

const RULE: Repeat = {
  from: "2026-09-17",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: "2026-12-17",
  zone: ZONE,
}

const eventOf = (
  id: string,
  start: string,
  fields: Partial<SeriesEvent> = {},
): SeriesEvent => {
  const { title, color, startsAt, endsAt } = formOn(start)
  const time = { startsAt, endsAt }
  return {
    id,
    title,
    color,
    time,
    location: "Gymnase",
    description: null,
    ...fields,
  }
}

/** Every Thursday until 17 December: one is deleted, one renamed, one on another day. */
const seriesOf = (parts: Partial<Repeat> = {}): SeriesContent => ({
  events: [
    eventOf("basket", "09-17", { repeat: { ...RULE, ...parts } }),
    eventOf("renamed", "10-22", {
      title: "Match",
      partOf: { event: "basket", day: "2026-10-22" },
    }),
    eventOf("moved", "11-06", {
      partOf: { event: "basket", day: "2026-11-05" },
    }),
  ],
  marks: [{ date: { event: "basket", day: "2026-10-29" }, hidden: true }],
  tasks: [],
})
const NOTHING: SeriesContent = { events: [], marks: [], tasks: [] }

type Read = {
  /** The day of the form when it opened, and now. */
  opened?: string
  saved?: string
  content?: SeriesContent
  open?: OpenDate | null
}

const inputOf = (
  repeat: RepeatValues,
  { opened = "10-15", saved = opened, content = NOTHING, open = null }: Read,
) => ({
  content,
  open,
  form: { opened: formOn(opened), saved: formOn(saved) },
  repeat,
  zone: ZONE,
  clock,
})

const read = (repeat: RepeatValues, where: Read = {}): RepeatForm =>
  readRepeatForm(inputOf(repeat, where))

/** The day of a date in Paris, "2026-10-15". */
const dayOf = (date: Date | null | undefined) =>
  date && new Intl.DateTimeFormat("sv-SE", { timeZone: ZONE }).format(date)
const until = (day: Day) => ({ by: "date", day }) as const
const times = (times: number) => ({ by: "times", times }) as const

describe("the choices of the menu", () => {
  it("offers Monday to Friday from one of these days", () => {
    expect(presetsOn("2026-10-15")).toEqual([
      "day",
      "workdays",
      "week",
      "twoWeeks",
      "month",
      "year",
    ])
    for (const weekend of ["2026-10-17", "2026-10-18"])
      expect(presetsOn(weekend)).not.toContain("workdays")
  })

  it("knows which one is picked", () => {
    expect(presetOf(twoWeeks, "2026-10-15")).toBe("twoWeeks")
    expect(presetOf(workdays, "2026-10-15")).toBe("workdays")
    expect(presetOf(workdays, "2026-10-17")).toBeNull()
    expect(presetOf({ ...week, every: 3 }, "2026-10-15")).toBeNull()
    expect(presetOf({ ...week, weekdays: [1, 4] }, "2026-10-15")).toBeNull()
  })
})

describe("the custom panel", () => {
  it("opens on the day of the start, or on what is picked", () => {
    expect(draftOf(null, "2026-10-15")).toEqual({
      every: 1,
      unit: "week",
      weekdays: [4],
    })
    expect(draftOf(year, "2026-10-15").weekdays).toEqual([4])
    const choice: RepeatChoice = { every: 2, unit: "week", weekdays: [1, 4] }
    expect(draftOf(choice, "2026-10-15")).toEqual(choice)
  })

  it("holds days for weeks only, and none for the day of the start alone", () => {
    const draft = { every: 2, unit: "week", weekdays: [4, 1] } as const
    expect(choiceOfDraft(draft, "2026-10-15").weekdays).toEqual([1, 4])
    expect(choiceOfDraft({ ...draft, unit: "month" }, "2026-10-15")).toEqual({
      every: 2,
      unit: "month",
      weekdays: null,
    })
    const alone = { ...draft, weekdays: [4] } as const
    expect(choiceOfDraft(alone, "2026-10-15").weekdays).toBeNull()
    expect(choiceOfDraft(alone, "2026-10-16").weekdays).toEqual([4])
  })
})

describe("the end that is proposed", () => {
  it.each([
    ["2026-10-15", "2027-01-15"],
    ["2026-11-30", "2027-02-28"],
    ["2027-11-30", "2028-02-29"],
    ["2026-08-31", "2026-11-30"],
  ])("for %s is %s", (start, end) => {
    expect(defaultRepeatEnd(start)).toBe(end)
  })

  it("is the last class only when it is four weeks away", () => {
    expect(isUsefulRepeatEnd("2026-10-15", "2026-11-12")).toBe(true)
    expect(isUsefulRepeatEnd("2026-10-15", "2026-11-11")).toBe(false)
  })
})

describe("a new event", () => {
  it("does not repeat until something is picked", () => {
    expect(read({})).toMatchObject({
      choice: null,
      end: { by: "never" },
      day: "2026-10-15",
      rule: null,
      isChanged: false,
      edit: undefined,
      created: null,
    })
    expect(read({ choice: null, end: times(3) }).isChanged).toBe(false)
  })

  it("is saved with its rule, in the zone of the student", () => {
    const form = read({ choice: week })
    expect(form.created).toEqual({
      repeat: { ...RULE, from: "2026-10-15", until: null },
      time: { startsAt: at("10-15"), endsAt: at("10-15 20:00") },
    })
    expect(form).toMatchObject({ isChanged: true, dates: null, error: null })
    expect(form.next.map(dayOf)).toEqual([
      "2026-10-15",
      "2026-10-22",
      "2026-10-29",
    ])
  })

  it("names one day that follows the start, and keeps those picked by hand", () => {
    expect(read({ choice: week }, { saved: "10-16" }).rule?.from).toBe(
      "2026-10-16",
    )
    const byHand = { ...twoWeeks, weekdays: [1, 4] } as const
    const form = read({ choice: byHand }, { saved: "10-16" })
    expect(form.rule?.weekdays).toEqual([1, 4])
    // The week of the 19th is not one of its weeks: it starts there.
    expect(dayOf(form.first)).toBe("2026-10-19")
    expect(form.created?.time.startsAt).toEqual(at("10-19"))
    expect(form.created?.repeat.from).toBe("2026-10-19")
    expect(read({ choice: byHand }).first).toBeNull()
  })

  it("happens every two weeks on Monday and Thursday, ten times", () => {
    const choice = { ...twoWeeks, weekdays: [1, 4] } as const
    const form = read({ choice, end: times(10) })
    expect(form.next.map(dayOf)).toEqual([
      "2026-10-15",
      "2026-10-26",
      "2026-10-29",
    ])
    expect(form.dates).toMatchObject({ count: 10, isLastOnEnd: true })
    expect(dayOf(form.dates?.last)).toBe("2026-12-21")
    expect(form.created?.repeat.until).toBe("2026-12-21")
  })

  it("counts the dates until a day, which is included", () => {
    const on = read({ choice: week, end: until("2026-12-17") })
    expect(on.dates).toEqual({
      count: 10,
      last: at("12-17"),
      isLastOnEnd: true,
    })
    const after = read({ choice: week, end: until("2026-12-20") })
    expect(after.dates).toEqual({ ...on.dates, isLastOnEnd: false })
    expect(read({ choice: week, end: until("2026-10-15") }).dates?.count).toBe(
      1,
    )
  })

  it("keeps its hour when the clocks change", () => {
    const form = read({ choice: week, end: times(3) })
    // The clocks go back on 25 October.
    expect(form.dates?.last.toISOString()).toBe("2026-10-29T17:00:00.000Z")
    expect(form.next[0]?.toISOString()).toBe("2026-10-15T16:00:00.000Z")
  })

  it.each([
    ["10-29", month, { unit: "month", date: 29 }, "2027-01-29"],
    ["10-30", month, { unit: "month", date: 30 }, "2027-01-30"],
    ["10-31", month, { unit: "month", date: 31 }, "2027-03-31"],
    ["10-28", month, null, "2027-01-28"],
    ["2028-02-29", year, { unit: "year", date: 29 }, "2040-02-29"],
    ["2028-02-28", year, null, "2031-02-28"],
  ] as const)("from %s says what is skipped", (saved, choice, skips, last) => {
    const form = read({ choice, end: times(4) }, { saved })
    expect(form.skips).toEqual(skips)
    expect(dayOf(form.dates?.last)).toBe(last)
  })

  it.each([
    ["no whole date", { by: "date", day: null }, "endMissing"],
    ["a year with two digits", until("0026-12-17"), "endMissing"],
    ["a day after 2199", until("2200-01-01"), "endMissing"],
    ["a day before the start", until("2026-10-14"), "endBeforeStart"],
  ] as const)("is not saved with an end that is %s", (_name, end, error) => {
    const form = read({ choice: week, end })
    expect(form).toMatchObject({ error, created: null, edit: undefined })
    expect(form.dates).toBeNull()
    // Its words stay, and closing the form asks.
    expect(form.rule).toMatchObject({ unit: "week", until: null })
    expect(form.isChanged).toBe(true)
  })

  it("is not saved when the end comes before the first picked day", () => {
    const choice = { ...week, weekdays: [1] } as const
    const form = read({ choice, end: until("2026-10-17") })
    expect(form).toMatchObject({ error: "noDates", created: null })
    expect(dayOf(form.first)).toBe("2026-10-19")
  })

  it("does not happen after 2199", () => {
    const every99 = { ...year, every: 99 }
    expect(read({ choice: every99, end: times(2) }).dates?.count).toBe(2)
    expect(read({ choice: every99, end: times(3) })).toMatchObject({
      error: "tooManyTimes",
      created: null,
    })
  })

  it("is as quick with 365 times as with 2", () => {
    const start = performance.now()
    for (let count = 1; count <= 365; count += 1)
      expect(read({ choice: day, end: times(count) }).dates?.count).toBe(count)
    expect((performance.now() - start) / 365).toBeLessThan(10)
  })

  it("keeps its words while the start is typed", () => {
    const input = inputOf({ choice: week }, {})
    const typed = [
      { startsAt: new Date(Number.NaN), endsAt: new Date(Number.NaN) },
      { startsAt: at("10-15"), endsAt: at("10-15 12:00") },
    ]
    for (const time of typed) {
      const form = {
        ...input.form,
        saved: { ...input.form.saved, ...time },
      }
      expect(readRepeatForm({ ...input, form }).rule?.from).toBe("2026-10-15")
    }
  })

  it("says nothing false when its zone is not known", () => {
    const input = { ...inputOf({ choice: week }, {}), zone: "Mars/Olympus" }
    expect(readRepeatForm(input)).toMatchObject({
      rule: null,
      error: "noDates",
      created: null,
    })
  })
})

const OPEN: OpenDate = { event: "basket", day: "2026-10-15" }
const onSeries = (repeat: RepeatValues, where: Read = {}) =>
  read(repeat, { content: seriesOf(), open: OPEN, ...where })

describe("an event that repeats", () => {
  it("shows its rule, and counts from the open date without the deleted one", () => {
    expect(onSeries({})).toMatchObject({
      choice: week,
      end: until("2026-12-17"),
      day: "2026-10-15",
      // From 15 October to 17 December there are 10 Thursdays.
      dates: { count: 9, last: at("12-17"), isLastOnEnd: true },
      isChanged: false,
      edit: undefined,
      created: null,
      error: null,
    })
  })

  it("shows the date that the student moved where it is", () => {
    const where = { opened: "10-22", open: { ...OPEN, day: "2026-10-22" } }
    expect(onSeries({}, where).next.map(dayOf)).toEqual([
      "2026-10-22",
      "2026-11-06",
      "2026-11-12",
    ])
  })

  it("passes over the deleted date to reach a number of times", () => {
    const form = onSeries({ end: times(10) })
    expect(form.edit).toEqual({ until: "2026-12-24" })
    expect(form.dates).toMatchObject({ count: 10, last: at("12-24") })
  })

  it("moves its end with its day, unless the student set it", () => {
    const moved = { saved: "10-16" }
    const kept = onSeries({}, moved)
    expect(kept.end).toEqual(until("2026-12-18"))
    expect(kept).toMatchObject({ isChanged: false, edit: undefined })
    expect(kept.rule?.from).toBe("2026-10-16")
    const set = onSeries({ end: until("2026-12-17") }, moved)
    expect(set.end).toEqual(until("2026-12-17"))
    expect(set).toMatchObject({
      isChanged: true,
      edit: { until: "2026-12-17" },
    })
  })

  it("is not changed by what it already has", () => {
    for (const repeat of [
      { choice: week },
      { end: until("2026-12-17") },
      { choice: { ...week }, end: times(9) },
    ])
      expect(onSeries(repeat)).toMatchObject({
        isChanged: false,
        edit: undefined,
      })
  })

  it("names the day of the others on a date that was moved", () => {
    const where = {
      opened: "11-06",
      open: { event: "moved", day: "2026-11-05" },
    }
    const form = onSeries({}, where)
    expect(form).toMatchObject({ choice: week, day: "2026-11-05" })
    expect(form.rule?.from).toBe("2026-11-05")
    expect(onSeries({ choice: twoWeeks }, where).rule?.from).toBe("2026-11-05")
  })

  it("names the day of the form for a new repetition", () => {
    const content = seriesOf({ weekdays: [1, 4] })
    const form = read(
      { choice: week },
      { content, open: OPEN, saved: "10-16", opened: "10-15" },
    )
    expect(form).toMatchObject({ day: "2026-10-16", choice: week })
    expect(form.edit).toEqual({ every: 1, unit: "week", weekdays: [5] })
    expect(form.rule).toMatchObject({ from: "2026-10-16", weekdays: null })
  })

  it("says what Jamais deletes, and only when a date follows", () => {
    expect(onSeries({ choice: null })).toMatchObject({
      choice: null,
      stops: { hasDatesThatStay: true },
      isChanged: true,
      edit: null,
    })
    const last = { opened: "12-17", open: { ...OPEN, day: "2026-12-17" } }
    expect(onSeries({ choice: null }, last)).toMatchObject({
      stops: null,
      isChanged: true,
      edit: null,
    })
  })

  it("is not saved when the new rule leaves no date from the open one on", () => {
    const form = onSeries({
      choice: { ...week, weekdays: [1] },
      end: until("2026-10-17"),
    })
    expect(form).toMatchObject({ error: "noDates", edit: undefined })
  })

  it("is a new event once it is gone", () => {
    const gone = { content: NOTHING, open: OPEN }
    expect(read({}, gone)).toMatchObject({ choice: null, created: null })
    expect(read({ choice: week }, gone).created?.repeat.from).toBe("2026-10-15")
  })
})

describe("what the form says is what the calendar shows", () => {
  const CHOICES: RepeatChoice[] = [
    day,
    workdays,
    week,
    twoWeeks,
    month,
    year,
    { every: 3, unit: "day", weekdays: null },
    { every: 2, unit: "week", weekdays: [1, 4] },
    { every: 1, unit: "week", weekdays: [1] },
  ]
  const ENDS = [
    undefined,
    until("2026-10-30"),
    until("2027-02-10"),
    times(1),
    times(7),
    times(12),
  ]
  const lone: SeriesContent = {
    ...NOTHING,
    events: [eventOf("basket", "10-15")],
  }
  const WHERE: Record<string, Read> = {
    "an event that shows once": {
      content: lone,
      open: { event: "basket", day: null },
    },
    "the first date": {
      content: seriesOf(),
      opened: "09-17",
      open: { ...OPEN, day: "2026-09-17" },
    },
    "a later date": { content: seriesOf(), open: OPEN },
    "a later date that goes to another day": {
      content: seriesOf(),
      open: OPEN,
      saved: "10-13",
    },
    "a date that already had its own day": {
      content: seriesOf(),
      opened: "11-06",
      open: { event: "moved", day: "2026-11-05" },
    },
    "a date that is an event of its own at the hour of the others": {
      content: seriesOf(),
      opened: "10-22",
      open: { event: "renamed", day: "2026-10-22" },
      saved: "10-21",
    },
    "a series that goes to another day and hour": {
      content: seriesOf(),
      opened: "10-15",
      open: OPEN,
      saved: "10-16 19:00",
    },
    "a date after the deleted one": {
      content: seriesOf(),
      opened: "11-12",
      open: { ...OPEN, day: "2026-11-12" },
    },
  }

  it.each(Object.keys(WHERE))("from %s", (name) => {
    const where = WHERE[name] ?? {}
    let checked = 0
    for (const choice of [undefined, ...CHOICES])
      for (const end of ENDS) {
        const repeat = {
          ...(choice && { choice }),
          ...(end && { end }),
        }
        const { edit, dates, next, error } = read(repeat, where)
        const { content, open, form } = inputOf(repeat, where)
        if (!edit || !open || error) continue
        const input = {
          content,
          open,
          clock,
          edit: { do: "change", form, repeat: edit } as const,
        }
        const question = questionOfSeriesEdit(input)
        if (!question) throw new Error("No question for a rule that was read")
        const offered =
          question.ask === "choose"
            ? question.answers.map(({ answer }) => answer)
            : [question.answer]
        const answer =
          (["following", "all", "this"] as const).find((one) =>
            offered.includes(one),
          ) ?? "this"
        const ids = createIds()
        const plan = planSeriesEdit({ ...input, question, answer, ids })
        if (!plan) throw new Error("No plan for a rule that was read")
        const after = receiveAll(content, plan.writes)
        const from = form.saved.startsAt
        const isOfRule = new Set([
          "basket",
          plan.event,
          "new 1",
          "moved",
          "renamed",
        ])
        const range = {
          from: new Date(from.getTime() - 86_400_000),
          to: at("2040-01-01"),
        }
        const shown = datesBetween(after, range, clock).filter(
          // Those that stay after another rule are events of their own.
          ({ event, day }) => isOfRule.has(event.id) && day !== null,
        )
        const label = JSON.stringify({ repeat, answer })
        expect(
          shown.slice(0, next.length).map(({ startsAt }) => startsAt),
          label,
        ).toEqual(next)
        if (dates) {
          expect(shown.length, label).toBe(dates.count)
          expect(shown.at(-1)?.startsAt, label).toEqual(dates.last)
        }
        checked += 1
      }
    expect(checked).toBeGreaterThan(30)
  })
})
