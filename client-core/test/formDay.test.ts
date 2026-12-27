import { describe, expect, it } from "vitest"
import {
  type EventFormValues,
  type EventTime,
  type FormClock,
  intlClock,
  isOfSeries,
  onDayOf,
  openFormTime,
  replacedDayAfter,
  timeTypedOver,
  type TypedDays,
  withDayOf,
  withEventMoved,
} from "../src/events"

const paris: FormClock = { zone: "Europe/Paris", clock: intlClock }
const stJohns: FormClock = { zone: "America/St_Johns", clock: intlClock }

const time = (start: string, end: string): EventTime => ({
  startsAt: new Date(start),
  endsAt: new Date(end),
})

describe("the same hours on another day", () => {
  it.each([
    {
      name: "the change to summer time in Paris",
      formClock: paris,
      from: time("2026-03-27T18:00+01:00", "2026-03-27T19:30+01:00"),
      to: time("2026-03-30T18:00+02:00", "2026-03-30T19:30+02:00"),
    },
    {
      name: "the change to winter time in Paris",
      formClock: paris,
      from: time("2026-10-23T18:00+02:00", "2026-10-23T19:30+02:00"),
      to: time("2026-10-26T18:00+01:00", "2026-10-26T19:30+01:00"),
    },
    {
      name: "the change to summer time in St John's",
      formClock: stJohns,
      from: time("2026-03-06T23:15-03:30", "2026-03-07T01:00-03:30"),
      to: time("2026-03-10T23:15-02:30", "2026-03-11T01:00-02:30"),
    },
    {
      name: "the change to winter time in St John's",
      formClock: stJohns,
      from: time("2026-10-30T23:15-02:30", "2026-10-31T01:00-02:30"),
      to: time("2026-11-03T23:15-03:30", "2026-11-04T01:00-03:30"),
    },
  ])("keeps them over $name, both ways", ({ formClock, from, to }) => {
    expect(onDayOf(from, to.startsAt, formClock)).toEqual(to)
    expect(onDayOf(to, from.startsAt, formClock)).toEqual(from)
  })

  it.each([
    {
      name: "the skipped one in Paris",
      formClock: paris,
      from: time("2026-03-27T02:15+01:00", "2026-03-27T04:00+01:00"),
      to: time("2026-03-29T03:15+02:00", "2026-03-29T04:00+02:00"),
    },
    {
      name: "the first of the two in Paris",
      formClock: paris,
      from: time("2026-10-23T02:15+02:00", "2026-10-23T04:00+02:00"),
      to: time("2026-10-25T02:15+02:00", "2026-10-25T04:00+01:00"),
    },
    {
      name: "the skipped one in St John's",
      formClock: stJohns,
      from: time("2026-03-06T02:15-03:30", "2026-03-06T04:00-03:30"),
      to: time("2026-03-08T03:15-02:30", "2026-03-08T04:00-02:30"),
    },
    {
      name: "the first of the two in St John's",
      formClock: stJohns,
      from: time("2026-10-30T01:15-02:30", "2026-10-30T04:00-02:30"),
      to: time("2026-11-01T01:15-02:30", "2026-11-01T04:00-03:30"),
    },
  ])("gives for an hour of the change $name", ({ formClock, from, to }) => {
    expect(onDayOf(from, to.startsAt, formClock)).toEqual(to)
  })

  it("keeps the hour of the end of a night, and not its duration", () => {
    const night = time("2026-10-23T23:00+02:00", "2026-10-24T04:00+02:00")
    expect(onDayOf(night, new Date("2026-10-24T12:00+02:00"), paris)).toEqual(
      time("2026-10-24T23:00+02:00", "2026-10-25T04:00+01:00"),
    )
  })

  it("keeps the duration when the end would be before the start", () => {
    const short = time("2026-03-27T02:30+01:00", "2026-03-27T03:00+01:00")
    expect(onDayOf(short, new Date("2026-03-29T12:00+02:00"), paris)).toEqual(
      time("2026-03-29T03:30+02:00", "2026-03-29T04:00+02:00"),
    )
  })

  it("leaves as it is an end that was already before the start", () => {
    const wrong = time("2026-10-25T04:00+01:00", "2026-10-25T01:00+02:00")
    expect(onDayOf(wrong, new Date("2026-10-26T12:00+01:00"), paris)).toEqual(
      time("2026-10-26T04:00+01:00", "2026-10-26T01:00+01:00"),
    )
  })

  it("keeps the second of two hours on its own day", () => {
    const second = time("2026-10-25T02:15+01:00", "2026-10-25T03:00+01:00")
    expect(onDayOf(second, new Date("2026-10-25T12:00+01:00"), paris)).toBe(
      second,
    )
  })

  it("counts the days in the zone of the form", () => {
    // It is already the 20th in Kiritimati, and still the 18th in Pago Pago.
    const course = time("2026-10-19T10:30Z", "2026-10-19T11:30Z")
    const day = new Date("2026-10-19T12:00Z")
    const zones = ["UTC", "Pacific/Kiritimati", "Pacific/Pago_Pago"]
    expect(
      zones.map((zone) =>
        onDayOf(course, day, { zone, clock: intlClock }).startsAt.toISOString(),
      ),
    ).toEqual([
      "2026-10-19T10:30:00.000Z",
      "2026-10-19T10:30:00.000Z",
      "2026-10-20T10:30:00.000Z",
    ])
  })

  it("reads UTC in a zone that the device does not know", () => {
    const course = time("2026-10-19T10:30Z", "2026-10-19T11:30Z")
    const unknown = { zone: "Etc/Unknown", clock: intlClock }
    expect(onDayOf(course, new Date("2026-10-26T23:00Z"), unknown)).toEqual(
      time("2026-10-26T10:30Z", "2026-10-26T11:30Z"),
    )
  })
})

describe("the form of a date that goes to another day", () => {
  const opened: EventFormValues = {
    ...time("2026-10-23T18:00+02:00", "2026-10-23T19:30+02:00"),
    title: "Escalade",
    color: "#E91E63",
    location: "",
    description: "",
  }
  const day = new Date("2026-10-26T18:00+01:00")
  const { zone } = paris

  it("goes there with the hours that are typed", () => {
    const typed = time("2026-10-23T20:00+02:00", "2026-10-23T21:30+02:00")
    expect(
      withDayOf({ opened, saved: { ...opened, ...typed }, zone }, day, paris),
    ).toEqual({
      zone,
      opened: {
        ...opened,
        ...time("2026-10-26T18:00+01:00", "2026-10-26T19:30+01:00"),
      },
      saved: {
        ...opened,
        ...time("2026-10-26T20:00+01:00", "2026-10-26T21:30+01:00"),
      },
    })
  })

  it("stays on the day that is typed", () => {
    const typed = time("2026-10-24T18:00+02:00", "2026-10-24T19:30+02:00")
    const form = { opened, saved: { ...opened, ...typed }, zone }
    expect(withDayOf(form, day, paris)).toEqual(form)
  })
})

describe("what is typed by hand when the event goes to another day", () => {
  const night = time("2026-10-23T23:00+02:00", "2026-10-24T01:00+02:00")
  const day = new Date("2026-10-26T12:00+01:00")
  const after = (typed: Partial<TypedDays>) =>
    withEventMoved(
      night,
      { replacedDay: null, isEndDayTyped: false, ...typed },
      day,
      paris,
    )

  it("takes there both days that nobody typed", () => {
    expect(after({})).toEqual(
      time("2026-10-26T23:00+01:00", "2026-10-27T01:00+01:00"),
    )
  })

  it("keeps a start day that is typed, and the end with it", () => {
    expect(after({ replacedDay: "2026-10-22" })).toEqual(night)
  })

  it("keeps an end day that is typed", () => {
    expect(after({ isEndDayTyped: true })).toEqual(
      time("2026-10-26T23:00+01:00", "2026-10-24T01:00+02:00"),
    )
  })
})

describe("an hour that the clocks skip on the day between", () => {
  // No 02:15 on Sunday 28 March 2027 in Paris.
  const first = time("2027-03-26T02:15+01:00", "2027-03-26T03:45+01:00")
  const show = (
    typed: ReturnType<typeof time>,
    day: string,
    isEndDayTyped = false,
  ) =>
    withEventMoved(
      typed,
      { replacedDay: null, isEndDayTyped },
      new Date(`2027-03-${day}T12:00Z`),
      paris,
    )

  it("is there again on the next one", () => {
    expect(show(first, "28")).toEqual(
      time("2027-03-28T03:15+02:00", "2027-03-28T03:45+02:00"),
    )
    expect(show(first, "29")).toEqual(
      time("2027-03-29T02:15+02:00", "2027-03-29T03:45+02:00"),
    )
  })

  it("keeps the start and the end that were typed, one before that day and one on it", () => {
    const start = time("2027-03-26T03:15+01:00", "2027-03-26T04:45+01:00")
    expect(show(start, "28")).toEqual(
      time("2027-03-28T03:15+02:00", "2027-03-28T04:45+02:00"),
    )
    const both = { ...start, endsAt: new Date("2027-03-26T05:00+01:00") }
    expect(show(both, "29")).toEqual(
      time("2027-03-29T03:15+02:00", "2027-03-29T05:00+02:00"),
    )
  })

  it("is there again beside a day of the end that was typed meanwhile", () => {
    const typed = { ...first, endsAt: new Date("2027-03-28T05:00+02:00") }
    expect(show(typed, "29", true)).toEqual(
      time("2027-03-29T02:15+02:00", "2027-03-28T05:00+02:00"),
    )
  })

  it("keeps the duration of an event that the change of hour turned over", () => {
    const late = time("2027-03-26T02:50+01:00", "2027-03-26T03:45+01:00")
    expect(show(late, "28")).toEqual(
      time("2027-03-28T03:50+02:00", "2027-03-28T04:45+02:00"),
    )
  })
})

describe("the day that the student types over", () => {
  const [of23, of24, of25] = ["2026-10-23", "2026-10-24", "2026-10-25"]

  it("is the one of the event, whatever is typed next", () => {
    expect(replacedDayAfter(null, of24, of23)).toBe(of23)
    expect(replacedDayAfter(of23, of25, of23)).toBe(of23)
  })

  it("is none once it is typed back", () => {
    expect(replacedDayAfter(of23, of23, of23)).toBeNull()
    expect(replacedDayAfter(null, of23, of23)).toBeNull()
  })

  it("stays when the event comes to the typed day", () => {
    expect(replacedDayAfter(of23, of24, of24)).toBe(of23)
  })

  it("is the new one of an event that moved, once the first is typed back", () => {
    expect(replacedDayAfter(of23, of23, of25)).toBe(of25)
  })
})

describe("the time that the student types a day over", () => {
  const night = time("2026-10-23T23:30+02:00", "2026-10-24T01:00+02:00")
  const now = time("2026-10-16T22:00+02:00", "2026-10-16T23:00+02:00")

  it("is the one of the event, when no day is typed", () => {
    expect(timeTypedOver(openFormTime(night), now, paris)).toBe(now)
  })

  it("has the hours of now, on the day that was typed over", () => {
    const over23 = { ...openFormTime(night), replacedDay: "2026-10-23" }
    expect(timeTypedOver(over23, now, paris)).toEqual(
      time("2026-10-23T22:00+02:00", "2026-10-23T23:00+02:00"),
    )
  })

  it("keeps an hour that the day of the event does not have", () => {
    const early = time("2027-03-26T02:15+01:00", "2027-03-26T03:45+01:00")
    const over26 = { ...openFormTime(early), replacedDay: "2027-03-26" }
    const onSunday = time("2027-03-28T03:15+02:00", "2027-03-28T03:45+02:00")
    expect(timeTypedOver(over26, onSunday, paris)).toEqual(early)
  })
})

describe("a date of a series", () => {
  const seen = { event: "a", shownAt: new Date("2026-10-19T10:30Z") }
  const name = { event: "a", day: "2026-10-19" }

  it("is one that repeats, or that was changed alone", () => {
    expect(isOfSeries({ ...seen, isOnce: false, name })).toBe(true)
    expect(isOfSeries({ ...seen, isOnce: false, name: null })).toBe(true)
    expect(isOfSeries({ ...seen, isOnce: true, name })).toBe(true)
    expect(isOfSeries({ ...seen, isOnce: true, name: null })).toBe(false)
  })
})
