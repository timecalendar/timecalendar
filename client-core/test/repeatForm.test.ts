import { describe, expect, it } from "vitest"
import {
  choiceOfDraft,
  type Day,
  draftOf,
  type EventFormValues,
  lastClassStart,
  offeredLastClass,
  type OpenDate,
  presetOf,
  presetsOn,
  readDeletedRepeat,
  readRepeatForm,
  readTriedRepeat,
  type Repeat,
  REPEAT_PRESETS,
  type RepeatChoice,
  type RepeatEnd,
  type RepeatForm,
  type RepeatValues,
  type SeriesContent,
  type SeriesEvent,
  type Weekday,
  withEndOfKind,
} from "../src/events"
import { faultsOf } from "./repeatForms"
import { clock } from "./seriesEdits"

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

/** Every Thursday from 1 October, in two parts: the second one starts on the 15th. */
const partedOn15 = (): SeriesContent => ({
  events: [
    eventOf("basket", "10-01", {
      repeat: { ...RULE, from: "2026-10-01", until: null },
    }),
    eventOf("next", "10-15", {
      repeat: { ...RULE, from: "2026-10-15", until: null },
      partOf: { event: "basket", day: "2026-10-15" },
    }),
  ],
  marks: [],
  tasks: [],
})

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
const until = (day: Day | null) => ({ by: "date", day }) as const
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

describe("a kind of end", () => {
  const never: RepeatEnd = { by: "never" }
  const until = (day: Day | null): RepeatEnd => ({ by: "date", day })
  const after = (times: number): RepeatEnd => ({ by: "times", times })
  type Step =
    /** Typed in the fields, or a kind that is picked. */
    | RepeatEnd
    | RepeatEnd["by"]
    | { start: Day }
    /** Another device gives this last day to the event. */
    | { own: Day | null }
  /** What the form shows after these steps, from the last day of the event. */
  const formAfter = (last: Day | null, ...steps: Step[]) => {
    let own = last
    let start = "2026-10-15"
    let values: RepeatValues = {}
    const shown = () => ({
      end: values.end ?? (own === null ? never : until(own)),
      ownEnd: own,
      start,
    })
    for (const step of steps)
      if (typeof step === "string")
        values = withEndOfKind(values, step, shown())
      else if ("start" in step) ({ start } = step)
      else if ("own" in step) ({ own } = step)
      else values = { ...values, end: step }
    return { ...shown(), values }
  }
  const endAfter = (...given: Parameters<typeof formAfter>) =>
    formAfter(...given).end

  it.each([
    ["2026-10-15", "2027-01-15"],
    ["2026-11-30", "2027-02-28"],
    ["2027-11-30", "2028-02-29"],
    ["2026-08-31", "2026-11-30"],
  ])("proposes three months after %s", (start, end) => {
    expect(endAfter(null, { start }, "date")).toEqual(until(end))
  })

  it("proposes ten times, and nothing for no end", () => {
    expect(endAfter(null, "times")).toEqual(after(10))
    expect(endAfter("2026-12-17", "never")).toEqual(never)
  })

  it("changes nothing when it is picked again", () => {
    const values = { choice: week }
    const last = "2026-12-17"
    const now = { end: until(last), ownEnd: last, start: "2026-10-15" }
    expect(withEndOfKind(values, "date", now)).toBe(values)
  })

  it("has again what the student gave it", () => {
    const day = until("2026-12-18")
    const times = after(4)
    expect(endAfter(null, "date", day, "never", "date")).toEqual(day)
    expect(endAfter(null, "times", times, "never", "times")).toEqual(times)
    const both = ["date", day, "times", times] as const
    expect(endAfter(null, ...both, "date")).toEqual(day)
    expect(endAfter(null, ...both, "never", "date", "times")).toEqual(times)
  })

  describe("that the event has already", () => {
    const [own, later] = ["2026-12-17", "2026-12-24"]

    it("is no pick when it comes back: it follows the event", () => {
      for (const kind of ["never", "times"] as const) {
        const back = formAfter(own, kind, "date")
        expect(back.end).toEqual(until(own))
        expect(back.values).not.toHaveProperty("end")
        expect(endAfter(own, kind, "date", { own: later })).toEqual(
          until(later),
        )
        // The other device was faster than the way back.
        expect(endAfter(own, kind, { own: later }, "date")).toEqual(
          until(later),
        )
      }
      const back = formAfter(null, "date", "never")
      expect(back.values).not.toHaveProperty("end")
    })

    it("follows the event also when the student had typed the same one", () => {
      const typed = [until(later), "times", { own: later }, "date"] as const
      expect(formAfter(own, ...typed).values).not.toHaveProperty("end")
      const last = "2027-01-07"
      expect(endAfter(own, ...typed, { own: last })).toEqual(until(last))
      expect(endAfter(own, ...typed, { own: last }, "never", "date")).toEqual(
        until(last),
      )
    })

    it("is no pick when the student left it as they had found it", () => {
      const back = [until("2026-12-10"), until(own), "times"] as const
      expect(endAfter(own, ...back, { own: later }, "date")).toEqual(
        until(later),
      )
      expect(endAfter(own, ...back, "date", { own: later })).toEqual(
        until(later),
      )
    })

    it("does not take the place of a date that is before the new start", () => {
      const typed = [until("2026-11-05"), "times"] as const
      const back = [{ start: "2026-11-06" }, "date"] as const
      expect(endAfter(own, ...typed, ...back)).toEqual(until("2027-02-06"))
    })

    it("does not take the place of another one that the student typed", () => {
      const mine = until("2026-12-10")
      const back = [mine, "times", "date"] as const
      expect(endAfter(own, ...back)).toEqual(mine)
      expect(endAfter(own, ...back, { own: later })).toEqual(mine)
      expect(endAfter(own, mine, "never", { own: later }, "date")).toEqual(mine)
      const count = [after(4), "date", "times"] as const
      expect(endAfter(own, ...count, { own: later })).toEqual(after(4))
    })

    it("comes back instead of a date that is no end any more", () => {
      expect(endAfter(own, until(null), "never", "date")).toEqual(until(own))
      expect(endAfter(own, "never", { start: later }, "date")).toEqual(
        until("2027-03-24"),
      )
    })
  })

  it("has the last thing that the student gave it", () => {
    const [day, later] = [until("2026-12-18"), until("2027-02-05")]
    const twice = ["date", day, "never", "date", later, "never"] as const
    expect(endAfter(null, ...twice, "date")).toEqual(later)
  })

  it("proposes a date again when the one it had is no end any more", () => {
    const back = ["never", "date"] as const
    expect(endAfter(null, "date", until(null), ...back)).toEqual(
      until("2027-01-15"),
    )
    const moved = (start: Day) =>
      endAfter(null, "date", until("2026-12-18"), { start }, ...back)
    expect(moved("2026-12-18")).toEqual(until("2026-12-18"))
    expect(moved("2026-12-19")).toEqual(until("2027-03-19"))
  })
})

describe("the last class", () => {
  const on = (start: string, parts: object = {}) => ({
    start,
    allDay: false,
    canceled: false,
    ...parts,
  })

  it("is the one that starts last, in any order", () => {
    const last = "2026-12-18T09:00:00.000Z"
    const classes = [
      on("2026-10-29T08:00:00.000Z"),
      on(last),
      on("2026-11-19T23:30:00.000Z"),
    ]
    expect(lastClassStart(classes)).toEqual(new Date(last))
    expect(lastClassStart([])).toBeNull()
  })

  it("is not a canceled one, nor a whole day", () => {
    const last = "2026-12-18T09:00:00.000Z"
    const classes = [
      on(last),
      on("2026-12-19T00:00:00.000Z", { allDay: true }),
      on("2026-12-21T08:00:00.000Z", { canceled: true }),
    ]
    expect(lastClassStart(classes)).toEqual(new Date(last))
    expect(lastClassStart(classes.slice(1))).toBeNull()
  })

  const start = "2026-10-15"
  const january = { by: "date", day: "2027-01-15" } as const
  const offered = (lastClass: Day | null, end: RepeatEnd) =>
    offeredLastClass({ end }, { end, start }, lastClass)

  it("is offered from four weeks after the start", () => {
    expect(offered("2026-11-12", january)).toBe("2026-11-12")
    expect(offered("2026-11-11", january)).toBeNull()
    expect(offered(null, january)).toBeNull()
  })

  it("is offered under a date that the student asked for", () => {
    const last = "2026-12-18"
    expect(offered(last, { by: "never" })).toBeNull()
    expect(offered(last, { by: "times", times: 10 })).toBeNull()
    expect(offered(last, { by: "date", day: null })).toBe(last)
    expect(offered(last, { by: "date", day: last })).toBeNull()
  })

  it("is offered under the end of a series once the student came back to it", () => {
    const last = "2026-12-18"
    const own = { end: january, ownEnd: january.day, start }
    expect(offeredLastClass({}, own, last)).toBeNull()
    const times = withEndOfKind({}, "times", own)
    const back = withEndOfKind(times, "date", { ...own, end: times.end! })
    expect(back.end).toBeUndefined()
    expect(offeredLastClass(back, own, last)).toBe(last)
    // Another device takes that end away.
    expect(
      offeredLastClass(back, { ...own, end: { by: "never" } }, last),
    ).toBeNull()
  })

  it("is not offered when only another device asked for a date", () => {
    const last = "2026-12-18"
    const endless = { end: { by: "never" }, ownEnd: null, start } as const
    const own = { end: january, ownEnd: january.day, start }
    const times = withEndOfKind({}, "times", endless)
    const never = withEndOfKind(times, "never", { ...endless, end: times.end! })
    expect(offeredLastClass(never, own, last)).toBeNull()
    // The student asks for it too, and gets the one that is there.
    const date = withEndOfKind(times, "date", { ...own, end: times.end! })
    expect(date.end).toBeUndefined()
    expect(offeredLastClass(date, own, last)).toBe(last)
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

describe("a rule that is tried on its page", () => {
  const tried = (repeat: RepeatValues) =>
    readTriedRepeat((values) => read(values), repeat)
  const names = ({ next }: RepeatForm) => next.map(dayOf)

  it("stops with the event, and does not say its end", () => {
    const form = tried({ choice: week, end: times(2) })
    expect(names(form)).toEqual(["2026-10-15", "2026-10-22"])
    expect(form.rule).toMatchObject({ unit: "week", until: null })
  })

  it.each([
    ["too many times", times(10)],
    ["a day before the start", until("2026-10-01")],
    ["half a day", { by: "date", day: null }],
  ] as const)("shows its next dates with %s for an end", (_, end) => {
    const every20 = { ...year, every: 20 }
    expect(read({ choice: every20, end }).next).toEqual([])
    const form = tried({ choice: every20, end })
    expect(names(form)).toEqual(["2026-10-15", "2046-10-15", "2066-10-15"])
    expect(form.error).toBeNull()
  })

  it("says that its days leave no date", () => {
    const choice = { ...week, weekdays: [1] } as const
    expect(tried({ choice, end: until("2026-10-17") })).toMatchObject({
      error: "noDates",
      next: [],
    })
  })

  it("is nothing without a choice", () => {
    expect(tried({})).toMatchObject({ choice: null, rule: null, next: [] })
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
    expect(form.edit).toEqual({ times: 10 })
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

  it("says its own end under any that is picked", () => {
    const ends = [times(3), until("2027-01-07"), until(null)]
    for (const end of [...ends, { by: "never" } as const])
      expect(onSeries({ end }).ownEnd).toBe("2026-12-17")
    expect(onSeries({}).ownEnd).toBe("2026-12-17")
    const endless = { content: seriesOf({ until: null }) }
    expect(onSeries({ end: times(3) }, endless).ownEnd).toBeNull()
    expect(onSeries({}, { saved: "10-16" }).ownEnd).toBe("2026-12-18")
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

  it.each([
    ["2026-10-21", "2026-10-20"],
    ["2026-10-23", "2026-10-22"],
    ["2026-11-04", "2026-11-03"],
  ] as const)(
    "ends on %s, where the date was moved, or later",
    (start, before) => {
      const where = {
        opened: "10-22",
        saved: start.slice(5),
        open: { event: "basket", day: "2026-10-22" },
        content: seriesOf({ until: null }),
      }
      expect(onSeries({}, where).start).toBe(start)
      expect(onSeries({ choice: null }, where).start).toBe(start)
      expect(onSeries({ end: until(start) }, where).error).toBeNull()
      expect(onSeries({ end: until(before) }, where).error).toBe(
        "endBeforeStart",
      )
    },
  )

  it("counts the days of the end in the zone of its rule", () => {
    // 23:30 on Thursday in Paris is Friday in Tokyo.
    const input = {
      ...inputOf(
        { choice: week },
        { content: seriesOf(), open: OPEN, saved: "10-15 23:30" },
      ),
      zone: "Asia/Tokyo",
    }
    expect(readRepeatForm(input).start).toBe("2026-10-15")
    const alone = { ...input, content: NOTHING, open: null }
    expect(readRepeatForm(alone).start).toBe("2026-10-16")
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

describe("an event that is deleted under its form", () => {
  const onDeleted = (repeat: RepeatValues, where: Read = {}) =>
    readDeletedRepeat(
      inputOf(repeat, { content: seriesOf(), open: OPEN, ...where }),
    )

  it("is a new one, with what the form shows of it", () => {
    const form = onDeleted({})
    expect(form).toMatchObject({
      choice: week,
      end: until("2026-12-17"),
      isChanged: false,
    })
    expect(form.created?.repeat).toEqual({ ...RULE, from: "2026-10-15" })
    const picked = onDeleted({ choice: day, end: times(3) })
    expect(picked).toMatchObject({ choice: day, isChanged: true })
    expect(picked.created?.repeat).toMatchObject({ until: "2026-10-17" })
  })

  it("has no end with Jamais, and its own again with a date", () => {
    const never = withEndOfKind({}, "never", onDeleted({}))
    expect(onDeleted(never)).toMatchObject({
      end: { by: "never" },
      created: { repeat: { until: null } },
    })
    const count = withEndOfKind(never, "times", onDeleted(never))
    const back = withEndOfKind(count, "date", onDeleted(count))
    expect(onDeleted(back)).toMatchObject({
      end: until("2026-12-17"),
      created: { repeat: { until: "2026-12-17" } },
      isChanged: false,
    })
  })

  it("has the end that it had on the new day of the form", () => {
    const form = onDeleted({ end: times(3) }, { saved: "10-16" })
    expect(form.ownEnd).toBe("2026-12-18")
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
    "a date that goes to a day before its week": {
      content: seriesOf(),
      open: OPEN,
      saved: "10-12",
    },
    "a date that goes before the one that comes first": {
      content: seriesOf(),
      open: OPEN,
      saved: "10-05",
    },
    "the first date of a later part": {
      content: partedOn15(),
      open: { event: "next", day: "2026-10-15" },
      saved: "10-12",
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
        const input = inputOf(repeat, where)
        if (!readRepeatForm(input).edit) continue
        const { faults } = faultsOf(input)
        expect(faults, JSON.stringify(repeat)).toEqual([])
        checked += 1
      }
    expect(checked).toBeGreaterThan(30)
  })
})

/** Every Thursday from 1 October 2026. */
const thursdays = (
  parts: Partial<Repeat> = {},
  others: SeriesEvent[] = [],
): SeriesContent => ({
  events: [
    eventOf("basket", "10-01", {
      repeat: { ...RULE, from: "2026-10-01", until: null, ...parts },
    }),
    ...others,
  ],
  marks: [],
  tasks: [],
})
const MONDAYS_AND_THURSDAYS = { weekdays: [1, 4] } as const

describe("an end that is true for each answer", () => {
  it("saves one date for one time, also for all the events", () => {
    const where = { content: thursdays(), open: OPEN }
    const input = inputOf({ choice: workdays, end: times(1) }, where)
    expect(readRepeatForm(input).dates).toEqual({
      count: 1,
      last: at("10-15"),
      isLastOnEnd: true,
    })
    expect(faultsOf(input)).toEqual({
      faults: [],
      answers: ["following", "all"],
    })
  })

  it("leaves the others where they are when only this event can move", () => {
    const content = thursdays({ ...MONDAYS_AND_THURSDAYS, until: "2026-10-22" })
    const input = inputOf({}, { content, open: OPEN, saved: "10-16 20:00" })
    const form = readRepeatForm(input)
    expect(form.next).toEqual([at("10-16 20:00"), at("10-19"), at("10-22")])
    expect(form.dates).toMatchObject({ count: 3, last: at("10-22") })
    expect(faultsOf(input)).toEqual({ faults: [], answers: ["this"] })
  })

  it("gives the number that was picked, and not the day that it made", () => {
    const where = { content: seriesOf(), open: OPEN }
    expect(read({ end: times(12) }, where).edit).toEqual({ times: 12 })
    const day = { end: until("2026-12-24") }
    expect(read(day, where).edit).toEqual({ until: "2026-12-24" })
  })
})

describe("a part that another one follows", () => {
  const next = eventOf("next", "10-15", {
    repeat: { ...RULE, from: "2026-10-15", until: null },
    partOf: { event: "basket", day: "2026-10-15" },
  })
  const cut = (parts?: Partial<Repeat>) => ({
    content: thursdays(parts, [next]),
    opened: "10-01",
    open: { event: "basket", day: "2026-10-01" },
  })

  it.each([[{}], [{ until: "2026-12-17" }]])(
    "ends on the last date that it shows, with %j",
    (parts) => {
      const form = read({}, cut(parts))
      expect(form).toMatchObject({
        end: until("2026-10-08"),
        rule: { until: "2026-10-08" },
        dates: { count: 2, last: at("10-08"), isLastOnEnd: true },
        isChanged: false,
        edit: undefined,
      })
      for (const end of [until("2026-10-08"), times(2)])
        expect(read({ end }, cut(parts))).toMatchObject({
          isChanged: false,
          edit: undefined,
        })
    },
  )

  it("keeps the end that it has before the next part", () => {
    const form = read({}, cut({ until: "2026-10-10" }))
    expect(form.end).toEqual(until("2026-10-10"))
    expect(form.dates?.isLastOnEnd).toBe(false)
  })

  it("keeps its dates when its end is typed again", () => {
    const partOf = { event: "basket", day: "2026-10-15" }
    const moved = eventOf("own", "10-13", { partOf })
    const after = {
      ...next,
      partOf: { event: "basket", day: "2026-10-22" },
      time: eventOf("next", "10-22").time,
      repeat: { ...RULE, from: "2026-10-22", until: null },
    }
    const where = { ...cut(), content: thursdays({}, [moved, after]) }
    const before = read({}, where)
    expect(before).toMatchObject({
      end: until("2026-10-13"),
      dates: { count: 3, last: at("10-13"), isLastOnEnd: true },
    })
    for (const end of [until("2026-10-13"), times(3)])
      expect(read({ end }, where)).toEqual({ ...before, end })
  })

  it("cannot happen more often than it has dates", () => {
    expect(read({ end: times(3) }, cut())).toMatchObject({
      error: "tooManyTimes",
      edit: undefined,
    })
  })

  it("takes a later day, and says its real last date", () => {
    expect(read({ end: until("2026-11-20") }, cut())).toMatchObject({
      error: null,
      edit: { until: "2026-11-20" },
      rule: { until: "2026-11-20" },
      dates: { count: 2, last: at("10-08"), isLastOnEnd: false },
    })
    expect(
      read({ end: { by: "never" } }, cut({ until: "2026-12-17" })),
    ).toMatchObject({
      edit: { until: null },
      dates: { count: 2, last: at("10-08"), isLastOnEnd: false },
    })
  })

  it("keeps its stored end under a new rule", () => {
    const form = read({ choice: day }, cut())
    expect(form.edit).toEqual({ every: 1, unit: "day" })
    expect(form.end).toEqual(until("2026-10-14"))
    expect(form.dates?.count).toBe(14)
  })
})

describe("the day on the form", () => {
  const where = {
    content: thursdays({ ...MONDAYS_AND_THURSDAYS, until: "2026-12-17" }),
    open: OPEN,
  }

  it("cannot come after the end, also when the others keep theirs", () => {
    const saved = { ...where, saved: "10-17" }
    expect(read({ end: until("2026-10-16") }, saved).error).toBe(
      "endBeforeStart",
    )
    expect(read({ end: until("2026-10-17") }, saved).error).toBeNull()
    // Nobody typed this end, and only the open date goes after it.
    const last = { ...OPEN, day: "2026-12-17" }
    expect(
      read({}, { ...where, open: last, opened: "12-17", saved: "12-19" }),
    ).toMatchObject({ error: null, dates: { count: 1, last: at("12-19") } })
  })

  it("stays when the others end before the old one", () => {
    const back = { ...where, saved: "10-13" }
    const input = inputOf({ end: until("2026-10-14") }, back)
    expect(readRepeatForm(input).dates).toEqual({
      count: 1,
      last: at("10-13"),
      isLastOnEnd: false,
    })
    expect(faultsOf(input)).toEqual({ faults: [], answers: ["all"] })
  })
})

describe("a new rule from an earlier day", () => {
  const onDays = (...weekdays: Weekday[]) => ({ ...week, weekdays })

  it.each([
    ["10-12", onDays(1, 4), ["10-12", "10-15", "10-19"], ["following", "all"]],
    ["10-13", workdays, ["10-13", "10-14", "10-15"], ["following", "all"]],
    // The 8th comes between: it stays, and only the open date goes before it.
    ["10-05", onDays(1, 4), ["10-05", "10-19", "10-22"], ["following"]],
  ] as const)("starts on %s", (saved, choice, dates, answers) => {
    const where = { content: thursdays(), open: OPEN, saved }
    const input = inputOf({ choice, end: times(3) }, where)
    expect(readRepeatForm(input).next).toEqual(dates.map((date) => at(date)))
    expect(faultsOf(input)).toEqual({ faults: [], answers })
  })

  it("does not take a date that the student changed between the two", () => {
    const partOf = { event: "basket", day: "2026-10-08" }
    const content = thursdays({}, [eventOf("own", "10-20", { partOf })])
    const where = { content, open: OPEN, saved: "10-05" }
    const input = inputOf({ choice: onDays(1, 4), end: times(3) }, where)
    const form = readRepeatForm(input)
    expect(form.next).toEqual([at("10-05"), at("10-19"), at("10-22")])
    expect(faultsOf(input)).toEqual({ faults: [], answers: ["following"] })
  })

  it("starts a later part there too, for its first date", () => {
    const open = { event: "next", day: "2026-10-15" }
    const where = { content: partedOn15(), open, saved: "10-12" }
    const input = inputOf({ choice: onDays(1, 4), end: times(3) }, where)
    const form = readRepeatForm(input)
    expect(form.next).toEqual([at("10-12"), at("10-15"), at("10-19")])
    expect(faultsOf(input)).toEqual({ faults: [], answers: ["all"] })
  })
})

describe("all the events, for a new rule from an earlier day", () => {
  const onSaturday = { open: OPEN, saved: "10-10" }
  const until29 = { ...MONDAYS_AND_THURSDAYS, until: "2026-10-29" }
  const own = (day: string) =>
    eventOf("own", day.slice(5), {
      title: "Match",
      partOf: { event: "basket", day },
    })

  it.each([
    // The new rule gives Thursday the 15th too, which this answer would leave there.
    ["the day that the open date leaves", [], [4, 6], ["10-17", "10-22"]],
    // Monday the 12th was changed: it belongs to the first part, or counts here.
    [
      "a changed date in between",
      [own("2026-10-12")],
      [1, 6],
      ["10-17", "10-19"],
    ],
  ] as const)("is not offered over %s", (_, others, weekdays, dates) => {
    const where = { ...onSaturday, content: thursdays(until29, [...others]) }
    const choice = { ...week, weekdays }
    const input = inputOf({ choice, end: times(3) }, where)
    expect(readRepeatForm(input).next).toEqual(
      ["10-10", ...dates].map((date) => at(date)),
    )
    expect(faultsOf(input)).toEqual({ faults: [], answers: ["following"] })
  })

  it("is not offered over the date that left the day of the form", () => {
    const left = eventOf("own", "10-20", {
      partOf: { event: "basket", day: "2026-10-12" },
    })
    const content = thursdays(until29, [left])
    const choice = { ...week, weekdays: [1, 6] } as const
    const where = { open: OPEN, saved: "10-12", content }
    const input = inputOf({ choice, end: times(3) }, where)
    // Only "all" would count the 20th among the three.
    expect(readRepeatForm(input).dates?.last).toEqual(at("10-19"))
    expect(faultsOf(input)).toEqual({ faults: [], answers: ["following"] })
  })

  it("is not offered on a date that was there before, which would show twice", () => {
    const moved = eventOf("own", "10-10", {
      partOf: { event: "basket", day: "2026-10-15" },
    })
    const where = {
      content: thursdays(until29, [moved]),
      open: { event: "own", day: "2026-10-15" },
      opened: "10-10",
      saved: "10-10",
    }
    const input = inputOf({ choice: { ...week, weekdays: [6] } }, where)
    expect(readRepeatForm(input).next).toEqual(
      ["10-10", "10-17", "10-24"].map((date) => at(date)),
    )
    expect(faultsOf(input)).toEqual({ faults: [], answers: ["following"] })
  })

  it("is offered when a date that was moved before still hides its old day", () => {
    const moved = eventOf("own", "10-13", {
      partOf: { event: "basket", day: "2026-10-15" },
    })
    const where = {
      content: thursdays({ until: "2026-10-29" }, [moved]),
      open: { event: "own", day: "2026-10-15" },
      opened: "10-13",
      saved: "10-13",
    }
    const choice = { ...week, weekdays: [1, 4] } as const
    const input = inputOf({ choice, end: times(3) }, where)
    expect(readRepeatForm(input).next).toEqual(
      ["10-13", "10-19", "10-22"].map((date) => at(date)),
    )
    expect(faultsOf(input)).toEqual({
      faults: [],
      answers: ["following", "all"],
    })
  })

  it("is offered when both give the same dates", () => {
    const where = { ...onSaturday, content: thursdays(until29) }
    const input = inputOf({ choice: { ...week, weekdays: [6] } }, where)
    expect(faultsOf(input)).toEqual({
      faults: [],
      answers: ["following", "all"],
    })
  })
})

describe("a part that shows no date, before the one that moves", () => {
  const partOf = (day: Day) => ({ event: "basket", day })
  const part = (id: string, day: Day, from: Day) =>
    eventOf(id, from.slice(5), {
      repeat: { ...RULE, from, until: null },
      partOf: partOf(day),
    })
  const choice = { ...week, weekdays: [1, 4] } as const
  const where = (...others: SeriesEvent[]) => ({
    content: thursdays({}, [
      part("moved", "2026-10-22", "2026-10-22"),
      ...others,
    ]),
    open: { event: "moved", day: "2026-10-22" },
    opened: "10-22",
    saved: "10-12",
  })

  // Two devices: one moved the 15th to the 29th, the other cut on the 22nd.
  it("stays without a date when it starts between the two days", () => {
    const silent = part("silent", "2026-10-15", "2026-10-29")
    const input = inputOf({ choice, end: times(3) }, where(silent))
    const form = readRepeatForm(input)
    expect(form.next).toEqual([at("10-12"), at("10-26"), at("10-29")])
    expect(faultsOf(input)).toEqual({ faults: [], answers: ["all"] })
  })

  it("does not cut the one that starts on the same day", () => {
    const silent = part("silent", "2026-10-22", "2026-11-12")
    const next = part("next", "2026-11-05", "2026-11-05")
    const input = inputOf(
      { choice, end: until("2026-12-17") },
      where(silent, next),
    )
    const form = readRepeatForm(input)
    expect(form.next).toEqual([at("10-12"), at("10-26"), at("10-29")])
    expect(form.dates).toMatchObject({ count: 4, last: at("11-02") })
    expect(faultsOf(input).faults).toEqual([])
  })
})

describe("the days that the series already has, picked again", () => {
  const onFriday = { open: OPEN, saved: "10-16" }

  it.each([
    ["Thursday", {}, [4], ["10-16", "10-22"]],
    ["Monday and Thursday", MONDAYS_AND_THURSDAYS, [1, 4], ["10-16", "10-19"]],
  ] as const)(
    "win over the day of the form: %s",
    (_, rule, weekdays, dates) => {
      const where = { ...onFriday, content: thursdays(rule) }
      const choice = { ...week, weekdays }
      const input = inputOf({ choice, end: times(2) }, where)
      const form = readRepeatForm(input)
      expect(form.next).toEqual(dates.map((date) => at(date)))
      expect(form.rule?.from).toBe("2026-10-15")
      expect(faultsOf(input)).toEqual({
        faults: [],
        answers: ["following", "all"],
      })
      expect(read({ choice, end: times(1) }, where)).toMatchObject({
        error: "noDates",
        edit: undefined,
      })
    },
  )

  it("leave the others where they are when no other end is typed", () => {
    const where = { ...onFriday, content: thursdays() }
    const input = inputOf({ choice: { ...week, weekdays: [4] } }, where)
    expect(readRepeatForm(input).next).toEqual([
      at("10-16"),
      at("10-22"),
      at("10-29"),
    ])
    expect(faultsOf(input)).toEqual({ faults: [], answers: ["this"] })
  })
})

describe("picked days that leave out the open date", () => {
  const choice = { ...week, weekdays: [2, 5] } as const

  it.each([
    ["a later date", ["10-08", "10-09", "10-13"], ["following", "all"]],
    ["the first date", ["10-01", "10-02", "10-06"], ["all"]],
  ] as const)("count it as the first one, on %s", (_name, dates, answers) => {
    const [opened, , last] = dates
    const open = { event: "basket", day: `2026-${opened}` }
    const where = { content: thursdays(), open, opened }
    const input = inputOf({ choice, end: times(3) }, where)
    const form = readRepeatForm(input)
    expect(form.next).toEqual(dates.map((date) => at(date)))
    expect(form.dates).toMatchObject({ count: 3, last: at(last) })
    expect(faultsOf(input)).toEqual({ faults: [], answers })
  })

  it("leave nothing to repeat for one time", () => {
    const where = { content: thursdays(), open: OPEN }
    expect(read({ choice, end: times(1) }, where)).toMatchObject({
      error: "noDates",
      edit: undefined,
    })
  })
})

describe("the last date", () => {
  it("is not on the end once it was moved after it", () => {
    const moved = eventOf("moved", "10-30", {
      partOf: { event: "basket", day: "2026-10-29" },
    })
    const content = thursdays({ until: "2026-10-29" }, [moved])
    expect(read({}, { content, open: OPEN }).dates).toEqual({
      count: 3,
      last: at("10-30"),
      isLastOnEnd: false,
    })
  })

  it("counts both events when two devices changed the same date", () => {
    const partOf = { event: "basket", day: "2026-10-29" }
    const content = thursdays({ until: "2026-11-12" }, [
      eventOf("one", "10-28", { partOf }),
      eventOf("two", "10-30", { partOf }),
    ])
    const where = { content, open: OPEN }
    expect(read({}, where).dates?.count).toBe(6)
    expect(read({ end: times(4) }, where).edit).toEqual({ times: 4 })
    expect(read({ end: times(4) }, where).dates).toMatchObject({
      count: 4,
      last: at("10-30"),
    })
  })
})
