import { describe, expect, it } from "vitest"
import examples from "../examples/repeats.json"
import * as events from "../src/events"

/** The rule of the examples, every Thursday from 15 October 2026, but for some parts. */
const ruleOf = (parts: object): events.Repeat => {
  const repeat = events.readRepeat(
    { ...examples.rule, ...parts },
    events.intlClock,
  )
  if (!repeat) throw new Error("A rule that is not understood")
  return repeat
}

type Stored = Omit<events.DatedEvent, "id" | "time"> & {
  time: { startsAt: string; endsAt: string }
}

const stored: Record<string, Stored> = examples.events

const eventOf = (id: string): events.DatedEvent => {
  const event = stored[id]
  if (!event) throw new Error(`Unknown event ${id}`)
  const { startsAt, endsAt } = event.time
  return {
    ...event,
    id,
    time: { startsAt: new Date(startsAt), endsAt: new Date(endsAt) },
  }
}

const shown = ({
  event,
  day,
  startsAt,
  endsAt,
}: events.ShownDate<events.DatedEvent>) => ({
  event: event.id,
  day,
  startsAt: startsAt.toISOString(),
  endsAt: endsAt.toISOString(),
})

type Example = { events: string[]; marks: events.DateMark[] }

/** The content of an example, in both orders: a device keeps no order. */
const contentsOf = ({ events: ids, marks }: Example) => {
  const content = { events: ids.map(eventOf), marks }
  return [
    content,
    { events: content.events.toReversed(), marks: marks.toReversed() },
  ]
}

describe("the rule of an event that repeats", () => {
  it.each(examples.rules)("$name: $understood", ({ value, understood }) => {
    expect(events.readRepeat(value, events.intlClock)).toBe(
      understood ? value : null,
    )
  })

  // The account computes no date: it takes a zone that this machine does not know.
  it.each(examples.rules)("is stored or refused: $name", (example) => {
    const accepted = example.accepted ?? example.understood
    expect(events.readRepeat(example.value, () => ({}))).toBe(
      accepted ? example.value : null,
    )
  })

  it("takes every zone that this machine knows", () => {
    const zones = Intl.supportedValuesOf("timeZone")
    expect(zones.length).toBeGreaterThan(300)
    for (const zone of [...zones, "US/Eastern", "Etc/GMT+12", "EST5EDT"])
      expect(ruleOf({ zone }).zone).toBe(zone)
  })

  // Never in JSON, but a device and an account must not read them differently.
  it("is only made of parts of its own", () => {
    const { until, ...others } = examples.rule
    const inherited: object = Object.assign(
      Object.create({ until }) as object,
      others,
      {
        more: 1,
      },
    )
    expect(events.readRepeat(inherited, events.intlClock)).toBeNull()
    const weekdays = [1, 4]
    expect(ruleOf({ weekdays }).weekdays).toBe(weekdays)
    // A hole at the end.
    weekdays.length = 3
    expect(() => ruleOf({ weekdays })).toThrow()
    expect(() => ruleOf({ until: undefined })).toThrow()
  })

  it("is null for an event that has none", () => {
    expect(events.readRepeat(null, events.intlClock)).toBeNull()
    expect(events.readRepeat(undefined, events.intlClock)).toBeNull()
  })

  it.each(examples.summaries)("says $name", ({ parts, summary }) => {
    expect(events.summaryOfRepeat(ruleOf(parts))).toEqual(summary)
  })

  it.each(examples.ends)("ends $name", ({ parts, times, start, until }) => {
    expect(events.untilAfterTimes(ruleOf(parts), times, start)).toBe(until)
  })
})

describe("an end after a number of times", () => {
  // Alone on 15 October 2026, until 31 December 2026, and without an end.
  const ends = {
    "2026-10-15": [-2_912_155, 375_026],
    "2026-12-31": [-2_912_078, 375_026],
    never: [-2_848_891, 375_026],
  }
  const cases = ["day", "week", "month", "year"].flatMap((unit) =>
    Object.entries(ends).flatMap(([until, [least = 0, most = 0]]) =>
      [least, least + 1, least + 40, 0, most - 1, most].map((shift) => ({
        unit,
        until: until === "never" ? null : until,
        shift,
      })),
    ),
  )

  it.each(cases)("can be saved: $unit, $until, $shift", (parts) => {
    const repeat = ruleOf(parts)
    const answers = [1, 2, 3, 12, 13, 100, 365].map((times) =>
      events.untilAfterTimes(repeat, times),
    )
    expect(answers[0]).toBe("2026-10-15")
    for (const until of answers)
      if (until !== null) expect(ruleOf({ ...parts, until }).until).toBe(until)
  })

  it("is refused only when it cannot be saved", () => {
    const parts = { unit: "day", shift: -2_912_155 + 40, until: "2026-10-15" }
    const repeat = ruleOf(parts)
    expect(events.untilAfterTimes(repeat, 41)).toBe("2026-11-24")
    expect(events.untilAfterTimes(repeat, 42)).toBeNull()
    const later = { ...repeat, until: "2026-11-25" }
    expect(events.readRepeat(later, events.intlClock)).toBeNull()
  })
})

describe("the dates of the events", () => {
  it.each(examples.dates)("$name", ({ from, to, expected, ...example }) => {
    const range = { from: new Date(from), to: new Date(to) }
    for (const content of contentsOf(example))
      expect(
        events.datesBetween(content, range, events.intlClock).map(shown),
      ).toEqual(expected)
  })

  it.each(examples.next)("$name", ({ now, toCome, expected, ...example }) => {
    for (const content of contentsOf(example)) {
      const found = events.nextDate(
        content,
        new Date(now),
        events.intlClock,
        undefined,
        { toCome },
      )
      expect(
        Object.fromEntries([...found].map(([id, date]) => [id, shown(date)])),
      ).toEqual(expected)
    }
  })

  it("gives the event as it was given, with what it holds", () => {
    const event = { ...eventOf("basket"), title: "Basket" }
    const range = {
      from: new Date("2026-10-15T00:00:00.000Z"),
      to: new Date("2026-10-16T00:00:00.000Z"),
    }
    const [date] = events.datesBetween(
      { events: [event], marks: [] },
      range,
      events.intlClock,
    )
    expect(date?.event).toBe(event)
  })

  // A row of an app from before series has neither field.
  it("shows an event without `repeat` and `partOf`", () => {
    const event = { id: "old", time: eventOf("dentist").time }
    const range = { from: new Date(0), to: new Date("2027-01-01") }
    expect(
      events
        .datesBetween({ events: [event], marks: [] }, range, events.intlClock)
        .map(shown),
    ).toEqual([
      {
        event: "old",
        day: null,
        startsAt: "2026-10-20T09:00:00.000Z",
        endsAt: "2026-10-20T10:00:00.000Z",
      },
    ])
  })

  it.each(["startsAt", "endsAt"])("never shows a damaged `%s`", (part) => {
    const damage = (event: events.DatedEvent): events.DatedEvent => ({
      ...event,
      id: `damaged-${event.id}`,
      time: { ...event.time, [part]: new Date(Number.NaN) },
    })
    const basket = eventOf("basket")
    const content = {
      events: [
        basket,
        damage(basket),
        damage(eventOf("dentist")),
        damage(eventOf("newerRule")),
        // It still replaces the date of the 22nd.
        damage(eventOf("friday23")),
      ],
      marks: [],
    }
    const now = new Date("2026-10-20T00:00:00.000Z")
    const daysUntil = (from: Date, to: string) =>
      events
        .datesBetween(content, { from, to: new Date(to) }, events.intlClock)
        .map(({ event, day }) => `${event.id} ${day}`)
    expect(daysUntil(now, "2026-10-31")).toEqual(["basket 2026-10-29"])
    expect(daysUntil(new Date("2030-01-01"), "2030-02-01")).toEqual([])
    const next = events.nextDate(content, now, events.intlClock)
    expect([...next].map(([id, date]) => [id, date.day])).toEqual([
      ["basket", "2026-10-29"],
    ])
  })

  it("names each date once, until the last day of the calendar", () => {
    const { time, ...basket } = eventOf("basket")
    const repeat = { ...examples.rule, unit: "day", shift: -2 }
    const names = events
      .datesBetween(
        { events: [{ ...basket, time, repeat }], marks: [] },
        { from: new Date("9999-12-25"), to: new Date("+010000-02-01") },
        events.intlClock,
      )
      .map(({ day }) => day)
    expect(names).toEqual([
      "9999-12-27",
      "9999-12-28",
      "9999-12-29",
      "9999-12-30",
      "9999-12-31",
    ])
  })
})

describe("a changed date that a list shows apart", () => {
  // The date of 22 October moved to the 23rd, with a title of its own.
  const titles: Record<string, string> = {
    basket: "Basket",
    twin: "Training",
    friday23: "Match",
  }
  const titled = (id: string, event: events.DatedEvent) => ({
    ...event,
    id,
    title: titles[id],
  })
  const content = {
    events: [
      titled("basket", eventOf("basket")),
      titled("friday23", eventOf("friday23")),
    ],
    marks: [],
  }
  // Two devices without a connection each cut the series on the same day.
  const twice = {
    events: [
      ...content.events,
      titled("twin", {
        ...eventOf("basket"),
        partOf: { event: "basket", day: "2026-10-15" },
      }),
    ],
    marks: [],
  }
  const now = new Date("2026-10-20T00:00:00.000Z")
  const daysOf = (found: Map<string, events.ShownDate<events.DatedEvent>>) =>
    Object.fromEntries(
      [...found].map(([id, { startsAt }]) => [
        id,
        startsAt.toISOString().slice(0, 10),
      ]),
    )

  it("counts for the series that gives its name", () => {
    expect(daysOf(events.nextDate(content, now, events.intlClock))).toEqual({
      basket: "2026-10-23",
      friday23: "2026-10-23",
    })
  })

  it("counts for none when two series give its name", () => {
    expect(daysOf(events.nextDate(twice, now, events.intlClock))).toEqual({
      basket: "2026-10-29",
      twin: "2026-10-29",
      friday23: "2026-10-23",
    })
  })

  it("counts only for the series that the list says", () => {
    const next = events.nextDate(
      content,
      now,
      events.intlClock,
      (changed, series) => changed.title === series.title,
    )
    expect(daysOf(next)).toEqual({
      basket: "2026-10-29",
      friday23: "2026-10-23",
    })
  })

  it("is left out of the last date too", () => {
    const over = new Date("2027-06-01T00:00:00.000Z")
    const repeat = { ...examples.rule, until: "2026-10-22" }
    const ended = {
      events: content.events.map((event) =>
        event.repeat ? { ...event, repeat } : event,
      ),
      marks: [],
    }
    const next = events.nextDate(ended, over, events.intlClock, () => false)
    expect(daysOf(next)).toEqual({
      basket: "2026-10-15",
      friday23: "2026-10-23",
    })
  })
})

describe("the first date of each event", () => {
  it("is the one of a link without a day", () => {
    const ids = ["basket", "friday23", "yoga", "yogaFrom22", "dentist"]
    const day = "2026-10-15"
    const marks = [{ date: { event: "basket", day }, hidden: true }]
    for (const content of contentsOf({ events: ids, marks })) {
      const first = events.firstDate(content, events.intlClock)
      expect([...first.keys()].sort()).toEqual(ids.toSorted())
      for (const event of ids)
        expect(first.get(event)).toEqual(
          events.findDate(content, { event }, events.intlClock),
        )
      expect(first.get("basket")?.event.id).toBe("friday23")
    }
  })

  it("is missing when no date is left", () => {
    const repeat = { ...examples.rule, until: "2026-10-15" }
    const content = {
      events: [{ ...eventOf("basket"), repeat }],
      marks: [{ date: { event: "basket", day: "2026-10-15" }, hidden: true }],
    }
    expect(events.firstDate(content, events.intlClock).size).toBe(0)
  })
})

describe("what a series gives for a changed date", () => {
  const givenIn = (...changed: events.DatedEvent[]) => {
    const content = { events: [eventOf("basket"), ...changed], marks: [] }
    return Object.fromEntries(
      [...events.givenDates(content, events.intlClock)].map(([id, date]) => [
        id,
        shown(date),
      ]),
    )
  }
  const change = (id: string, day: string, hour = "17:00") => ({
    id,
    time: {
      startsAt: new Date(`${day}T${hour}:00.000Z`),
      endsAt: new Date(`${day}T19:00:00.000Z`),
    },
    partOf: { event: "basket", day },
  })

  it("is the day and the hours of its rule, on the clock of that day", () => {
    expect(
      givenIn(change("a", "2026-10-22"), change("b", "2026-10-29")),
    ).toEqual({
      a: {
        event: "basket",
        day: "2026-10-22",
        startsAt: "2026-10-22T16:30:00.000Z",
        endsAt: "2026-10-22T18:00:00.000Z",
      },
      b: {
        event: "basket",
        day: "2026-10-29",
        startsAt: "2026-10-29T17:30:00.000Z",
        endsAt: "2026-10-29T19:00:00.000Z",
      },
    })
  })

  it("is nothing for an ordinary event, and for a day that no rule gives", () => {
    const { partOf: _, ...alone } = change("alone", "2026-10-22")
    expect(givenIn(alone, change("friday", "2026-10-23"))).toEqual({})
  })

  it("is nothing when two series give it", () => {
    const twin = { ...eventOf("basket"), id: "a-twin" }
    const partOf = { event: "basket", day: "2026-10-15" }
    expect(givenIn(change("a", "2026-10-22"), { ...twin, partOf })).toEqual({})
  })
})

describe("a changed date whose series cannot be read here", () => {
  const BASKET = eventOf("basket")
  const part = (id: string, day: string | null, parts: object = {}) => ({
    ...BASKET,
    id,
    repeat: { ...examples.rule, from: day ?? "2026-10-15", ...parts },
    partOf: day === null ? null : { event: "basket", day },
  })
  const UNKNOWN = { zone: "Mars/Olympus" }
  const changed = (day: string) => ({
    ...BASKET,
    id: `changed ${day}`,
    repeat: null,
    partOf: { event: "basket", day },
  })
  const unsureIn = (...series: events.DatedEvent[]) => {
    const days = ["2026-10-08", "2026-10-15", "2026-10-29", "2026-11-05"]
    const all = [...series, ...days.map(changed)]
    return [all, all.toReversed()].map((content) =>
      [...events.unsureDates({ events: content, marks: [] }, events.intlClock)]
        .map((id) => id.replace("changed 2026-", ""))
        .sort(),
    )
  }
  const inBoth = (...days: string[]) => [days, days]

  it("is one that a later part covers", () => {
    expect(
      unsureIn(part("basket", null), part("mars", "2026-10-22", UNKNOWN)),
    ).toEqual(inBoth("10-29", "11-05"))
  })

  it("is one that the first series covers, until the next part", () => {
    expect(
      unsureIn(part("basket", null, UNKNOWN), part("next", "2026-10-22")),
    ).toEqual(inBoth("10-08", "10-15"))
  })

  it("is one of a part in the middle, and none of the parts around it", () => {
    expect(
      unsureIn(
        part("basket", null),
        part("mars", "2026-10-29", UNKNOWN),
        part("next", "2026-11-05"),
      ),
    ).toEqual(inBoth("10-29"))
  })

  it("is one of a part whose hours are damaged", () => {
    const time = { startsAt: new Date("no"), endsAt: new Date("no") }
    const damaged = { ...part("damaged", "2026-10-22"), time }
    expect(unsureIn(part("basket", null), damaged)).toEqual(
      inBoth("10-29", "11-05"),
    )
  })

  it("is none that another part of the same day gives", () => {
    expect(
      unsureIn(
        part("basket", null),
        part("mars", "2026-10-22", UNKNOWN),
        part("twin", "2026-10-22"),
      ),
    ).toEqual(inBoth())
  })

  it("is none of a series that is read, also after its end", () => {
    const until = "2026-10-20"
    expect(unsureIn(part("basket", null, { until }))).toEqual(inBoth())
    expect(unsureIn()).toEqual(inBoth())
  })
})

describe("the events that show a date, by its name", () => {
  const series = (id: string, partOf?: events.DateOf): events.DatedEvent => ({
    id,
    time: {
      startsAt: new Date("2026-10-15T16:30:00Z"),
      endsAt: new Date("2026-10-15T18:00:00Z"),
    },
    repeat: ruleOf({}),
    partOf,
  })
  const name = { event: "first", day: "2026-10-29" }
  const changed = (id: string) => ({ ...series(id, name), repeat: null })
  const idsOf = (
    all: events.DatedEvent[],
    marks: events.DateMark[] = [],
    date: events.DateOf = name,
  ) =>
    events
      .eventsOfDate({ events: all, marks }, date, events.intlClock)
      .map(({ id }) => id)

  it("are the series, or what replaced the date in it", () => {
    expect(idsOf([series("first")])).toEqual(["first"])
    expect(idsOf([series("first"), changed("own")])).toEqual(["own"])
    // No series gives it any more.
    expect(idsOf([changed("own")])).toEqual(["own"])
  })

  it("are none for a date that is hidden, or that the rule does not give", () => {
    expect(idsOf([series("first")], [{ date: name, hidden: true }])).toEqual([])
    const friday = { event: "first", day: "2026-10-30" }
    expect(idsOf([series("first")], [], friday)).toEqual([])
  })

  it("are several when two devices cut the series, or changed the date", () => {
    const partOf = { event: "first", day: "2026-10-15" }
    const both = ["a", "b"]
    expect(idsOf(both.map((id) => series(id, partOf)))).toEqual(both)
    expect(idsOf([series("first"), ...both.map(changed)])).toEqual(both)
  })
})

describe("the date that a link names", () => {
  const find = (
    ids: string[],
    date: { event: string; day?: string },
    hidden: events.DateOf[] = [],
  ) => {
    const marks = hidden.map((name) => ({ date: name, hidden: true }))
    const [found, inTheOtherOrder] = contentsOf({ events: ids, marks }).map(
      (content) => {
        const one = events.findDate(content, date, events.intlClock)
        return one && `${one.event.id} ${shown(one).startsAt.slice(0, 16)}`
      },
    )
    expect(inTheOtherOrder).toBe(found)
    return found
  }

  it("is a date of the series, at the hour of its own day", () => {
    const day = (value: string) =>
      find(["basket"], { event: "basket", day: value })
    expect(day("2026-10-22")).toBe("basket 2026-10-22T16:30")
    // Paris goes back to winter time on 25 October.
    expect(day("2026-10-29")).toBe("basket 2026-10-29T17:30")
  })

  it("is on another day once the series was moved", () => {
    const event = "basketMovedToFridays"
    expect(find([event], { event, day: "2026-10-22" })).toBe(
      "basketMovedToFridays 2026-10-23T16:30",
    )
  })

  it("is the event that replaced it since", () => {
    const both = ["basket", "friday23"]
    const expected = "friday23 2026-10-23T16:30"
    expect(find(both, { event: "basket", day: "2026-10-22" })).toBe(expected)
    expect(find(both, { event: "friday23", day: "2026-10-22" })).toBe(expected)
    expect(find(both, { event: "friday23" })).toBe(expected)
  })

  it("is in the series that goes on after a cut", () => {
    const day = (event: string, value: string) =>
      find(["yoga", "yogaFrom22"], { event, day: value })
    expect(day("yoga", "2026-10-15")).toBe("yoga 2026-10-15T16:30")
    expect(day("yoga", "2026-10-22")).toBe("yogaFrom22 2026-10-22T18:00")
    expect(day("yogaFrom22", "2026-10-15")).toBe("yoga 2026-10-15T16:30")
  })

  it("is in the series of the link when two show that day", () => {
    const twins = ["yoga", "yogaFrom15", "yogaAlsoFrom15"]
    for (const event of ["yogaFrom15", "yogaAlsoFrom15"])
      expect(find(twins, { event, day: "2026-10-22" })).toContain(`${event} `)
  })

  it("is nothing when it is not shown", () => {
    const removed = { event: "basket", day: "2026-10-22" }
    expect(find(["basket"], { ...removed, event: "gone" })).toBeUndefined()
    expect(find(["basket"], { event: "gone" })).toBeUndefined()
    expect(find(["basket"], removed, [removed])).toBeUndefined()
    for (const day of ["2026-10-23", "2026-12-24", "2026-02-30", "soon"])
      expect(find(["basket"], { event: "basket", day })).toBeUndefined()
  })

  it("without a day, is the first date of the series that still shows", () => {
    const first = { event: "basket", day: "2026-10-15" }
    const series = { event: "basket" }
    expect(find(["basket"], series)).toBe("basket 2026-10-15T16:30")
    expect(find(["basket"], series, [first])).toBe("basket 2026-10-22T16:30")
  })

  it("without a day, is a changed date when that one comes first", () => {
    const both = ["basket", "friday23"]
    const first = { event: "basket", day: "2026-10-15" }
    expect(find(both, { event: "basket" }, [first])).toBe(
      "friday23 2026-10-23T16:30",
    )
    expect(find(both, { event: "basket" })).toBe("basket 2026-10-15T16:30")
  })

  it("is one of two in the order of a range, whatever the order of the rows", () => {
    const partOf = { event: "basket", day: "2026-10-22" }
    const changedAt = (id: string, startsAt: string) => ({
      ...eventOf("friday23"),
      id,
      partOf,
      time: {
        startsAt: new Date(startsAt),
        endsAt: new Date("2026-10-23T20:00:00.000Z"),
      },
    })
    const found = (changed: events.DatedEvent[]) => {
      const content = { events: [eventOf("basket"), ...changed], marks: [] }
      return events.findDate(content, partOf, events.intlClock)?.event.id
    }
    const late = changedAt("a", "2026-10-23T18:00:00.000Z")
    const early = changedAt("c", "2026-10-23T12:00:00.000Z")
    const twin = changedAt("b", "2026-10-23T12:00:00.000Z")
    expect(found([late, early])).toBe("c")
    expect(found([early, late])).toBe("c")
    expect(found([early, twin])).toBe("b")
    expect(found([twin, early])).toBe("b")
    // The series that the link names is gone, and two others show that day.
    expect(
      find(["yogaFrom15", "yogaAlsoFrom15"], {
        event: "yoga",
        day: "2026-10-22",
      }),
    ).toContain("yogaAlsoFrom15 ")
  })

  it("without a day, is a changed date when the series has no other left", () => {
    const repeat = { ...examples.rule, until: "2026-10-22" }
    const content = {
      events: [{ ...eventOf("basket"), repeat }, eventOf("friday23")],
      marks: [{ date: { event: "basket", day: "2026-10-15" }, hidden: true }],
    }
    const found = events.findDate(
      content,
      { event: "basket" },
      events.intlClock,
    )
    expect(found?.event.id).toBe("friday23")
  })

  it.each(["dentist", "newerRule", "unknownZone"])(
    "is %s whatever the day says",
    (event) => {
      const expected = `${event} ${stored[event]?.time.startsAt.slice(0, 16)}`
      expect(find([event], { event })).toBe(expected)
      expect(find([event], { event, day: "2027-01-01" })).toBe(expected)
    },
  )
})
