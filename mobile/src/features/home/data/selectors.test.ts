import {
  type CalendarEvent,
  type DateOnlyCalendarEventV1,
  dayKey,
  dayKeyToDate,
  type TimedCalendarEventV1,
  utcDayKey,
} from "@/features/calendar/data"

import {
  dayCaption,
  dynamicHourRange,
  eventsForDay,
  greetingSelection,
  nextActiveDay,
  remainingEvents,
  splitDayEvents,
  wallClockSpanInDay,
} from "./selectors"

function event(
  id: string,
  startsAt: Date,
  endsAt: Date,
  overrides: Partial<CalendarEvent> = {},
): CalendarEvent {
  const common = {
    version: 1 as const,
    identity: { source: "synced" as const, uid: id },
    id,
    title: id,
    color: "#1E88E5",
    startsAt,
    endsAt,
    location: undefined,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: undefined,
  }
  if (overrides.allDay === true) {
    return {
      ...common,
      ...overrides,
      kind: "date-only",
      allDay: true,
      startDay: utcDayKey(startsAt),
      endDay: utcDayKey(endsAt),
    } as DateOnlyCalendarEventV1
  }
  return {
    ...common,
    ...overrides,
    kind: "timed",
    allDay: false,
  } as TimedCalendarEventV1
}

const now = new Date(2026, 5, 16, 12, 0)

// The machine's own zone: fixtures below are device-local Dates, so passing the
// machine zone preserves their intent on any CI host. The non-device-zone
// proofs live in the dedicated describe at the bottom.
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

describe("home selectors", () => {
  it("keeps Home on today and sorts that day's events", () => {
    const later = event(
      "z",
      new Date(2026, 5, 16, 14),
      new Date(2026, 5, 16, 15),
    )
    const earlier = event(
      "a",
      new Date(2026, 5, 16, 9),
      new Date(2026, 5, 16, 10),
    )
    const tomorrow = event(
      "b",
      new Date(2026, 5, 17, 9),
      new Date(2026, 5, 17, 10),
    )
    expect(
      eventsForDay([later, tomorrow, earlier], now, ZONE).map(
        (item) => item.id,
      ),
    ).toEqual(["a", "z"])
  })

  it("tie-breaks equal event starts by id", () => {
    const start = new Date(2026, 5, 16, 9)
    const end = new Date(2026, 5, 16, 10)
    expect(
      eventsForDay(
        [event("z", start, end), event("a", start, end)],
        now,
        ZONE,
      ).map((item) => item.id),
    ).toEqual(["a", "z"])
  })

  it("includes events that intersect today from either midnight boundary", () => {
    const overnight = event(
      "overnight",
      new Date(2026, 5, 15, 23, 30),
      new Date(2026, 5, 16, 0, 30),
    )
    const multiDay = event(
      "multi-day",
      new Date(Date.UTC(2026, 5, 15)),
      new Date(Date.UTC(2026, 5, 18)),
      { allDay: true },
    )
    expect(
      eventsForDay([overnight, multiDay], now, ZONE).map((item) => item.id),
    ).toEqual(["multi-day", "overnight"])
  })

  it("returns only ongoing, future, and all-day events as remaining", () => {
    const past = event(
      "past",
      new Date(2026, 5, 16, 8),
      new Date(2026, 5, 16, 9),
    )
    const ongoing = event(
      "ongoing",
      new Date(2026, 5, 16, 11),
      new Date(2026, 5, 16, 13),
    )
    const allDay = event("all", new Date(2026, 5, 16), new Date(2026, 5, 17), {
      allDay: true,
    })
    expect(
      remainingEvents([past, ongoing, allDay], now).map((item) => item.id),
    ).toEqual(["ongoing", "all"])
  })

  it("splits all-day events out of the timed timeline", () => {
    const timed = event(
      "timed",
      new Date(2026, 5, 16, 9),
      new Date(2026, 5, 16, 10),
    )
    const allDay = event("all", new Date(2026, 5, 16), new Date(2026, 5, 17), {
      allDay: true,
    })
    expect(splitDayEvents([timed, allDay], ZONE)).toEqual({
      allDay: [allDay],
      timed: [timed],
    })
  })

  it("summarizes the first future active day", () => {
    const first = event(
      "first",
      new Date(2026, 5, 18, 8, 30),
      new Date(2026, 5, 18, 10),
    )
    const second = event(
      "second",
      new Date(2026, 5, 18, 14),
      new Date(2026, 5, 18, 15),
    )
    const result = nextActiveDay([second, first], now, ZONE)
    expect(result?.events).toHaveLength(2)
    expect(result?.firstTimedStart).toEqual(first.startsAt)
    expect(nextActiveDay([], now, ZONE)).toBeUndefined()
    const allDay = event(
      "all",
      new Date(Date.UTC(2026, 5, 17)),
      new Date(Date.UTC(2026, 5, 18)),
      { allDay: true },
    )
    expect(nextActiveDay([allDay], now, ZONE)?.firstTimedStart).toBeUndefined()
    const allDayResult = nextActiveDay([allDay], now, ZONE)
    expect(allDayResult?.day).not.toBe(allDay.startsAt)
    expect(allDayResult?.day.getFullYear()).toBe(2026)
    expect(allDayResult?.day.getMonth()).toBe(5)
    expect(allDayResult?.day.getDate()).toBe(17)
    expect(allDayResult?.day.getHours()).toBe(0)
  })

  it("selects stable weekday and weekend greetings by time period", () => {
    const weekday = greetingSelection(new Date(2026, 5, 16, 10))
    expect(weekday).toEqual({ period: "morning", weekend: false, variant: 0 })
    const weekend = greetingSelection(new Date(2026, 5, 20, 22))
    expect(weekend).toEqual({ period: "night", weekend: true, variant: 0 })
    expect(
      [6, 10, 12, 15, 19, 23].map(
        (hour) => greetingSelection(new Date(2026, 5, 17, hour)).period,
      ),
    ).toEqual(["early", "morning", "midday", "afternoon", "evening", "night"])
    expect(greetingSelection(new Date(2026, 5, 17, 10)).variant).toBe(1)
  })

  it("describes empty, all-day, ongoing, future, and finished schedules", () => {
    expect(dayCaption([], now, ZONE)).toEqual({ kind: "empty" })
    const allDay = event("all", new Date(2026, 5, 16), new Date(2026, 5, 17), {
      allDay: true,
    })
    expect(dayCaption([allDay], now, ZONE)).toEqual({ kind: "allDayOnly" })
    const ongoing = event(
      "ongoing",
      new Date(2026, 5, 16, 11),
      new Date(2026, 5, 16, 13),
    )
    expect(dayCaption([ongoing], now, ZONE)).toEqual({
      kind: "ongoing",
      end: ongoing.endsAt,
    })
    const future = event(
      "future",
      new Date(2026, 5, 16, 14),
      new Date(2026, 5, 16, 15),
    )
    expect(dayCaption([future], now, ZONE)).toEqual({
      kind: "singleFuture",
      start: future.startsAt,
      end: future.endsAt,
    })
    const later = event(
      "later",
      new Date(2026, 5, 16, 16),
      new Date(2026, 5, 16, 18),
    )
    expect(dayCaption([future, later], now, ZONE)).toEqual({
      kind: "futureSpan",
      start: future.startsAt,
      end: later.endsAt,
    })
    const shorter = event(
      "shorter",
      new Date(2026, 5, 16, 17),
      new Date(2026, 5, 16, 17, 30),
    )
    expect(dayCaption([future, later, shorter], now, ZONE)).toEqual({
      kind: "futureSpan",
      start: future.startsAt,
      end: later.endsAt,
    })
    const past = event(
      "past",
      new Date(2026, 5, 16, 8),
      new Date(2026, 5, 16, 9),
    )
    expect(dayCaption([past], now, ZONE)).toEqual({ kind: "finished" })
  })

  it("builds a timed-only dynamic range and handles cross-midnight", () => {
    const timed = event(
      "timed",
      new Date(2026, 5, 16, 9, 15),
      new Date(2026, 5, 16, 17, 30),
    )
    const allDay = event("all", new Date(2026, 5, 16), new Date(2026, 5, 17), {
      allDay: true,
    })
    expect(dynamicHourRange([timed, allDay], now, ZONE)).toEqual({
      startHour: 9,
      endHour: 18,
    })
    const late = event(
      "late",
      new Date(2026, 5, 16, 23, 30),
      new Date(2026, 5, 17, 0, 30),
    )
    expect(dynamicHourRange([late], now, ZONE)).toEqual({
      startHour: 23,
      endHour: 24,
    })
    expect(dynamicHourRange([allDay], now, ZONE)).toEqual({
      startHour: 8,
      endHour: 18,
    })
    const exactHour = event(
      "exact",
      new Date(2026, 5, 16, 9),
      new Date(2026, 5, 16, 10),
    )
    expect(dynamicHourRange([exactHour], now, ZONE)).toEqual({
      startHour: 9,
      endHour: 10,
    })
    const fromYesterday = event(
      "from-yesterday",
      new Date(2026, 5, 15, 23),
      new Date(2026, 5, 16, 2),
    )
    expect(dynamicHourRange([fromYesterday], now, ZONE)).toEqual({
      startHour: 0,
      endHour: 2,
    })
  })

  it("leaves >= 24h cross-midnight timed events out of the caption and range", () => {
    // 36h, crossing midnight: placed in the all-day lane like the Calendar.
    const multiDay = event(
      "multi-day",
      new Date(2026, 5, 15, 20),
      new Date(2026, 5, 17, 8),
    )
    expect(dayCaption([multiDay], now, ZONE)).toEqual({ kind: "allDayOnly" })
    expect(dynamicHourRange([multiDay], now, ZONE)).toEqual({
      startHour: 8,
      endHour: 18,
    })
    const future = event(
      "future",
      new Date(2026, 5, 16, 14),
      new Date(2026, 5, 16, 15),
    )
    expect(dayCaption([multiDay, future], now, ZONE)).toEqual({
      kind: "singleFuture",
      start: future.startsAt,
      end: future.endsAt,
    })
    expect(dynamicHourRange([multiDay, future], now, ZONE)).toEqual({
      startHour: 14,
      endHour: 15,
    })
    // A long same-day timed event is still timed (no midnight crossing).
    const longSameDay = event(
      "long",
      new Date(2026, 5, 16, 1),
      new Date(2026, 5, 16, 23),
    )
    expect(dayCaption([longSameDay], now, ZONE)).toEqual({
      kind: "ongoing",
      end: longSameDay.endsAt,
    })
  })
})

function dayKeyOf(date: Date | undefined): string | undefined {
  return date === undefined ? undefined : dayKey(date, "Pacific/Noumea")
}

// The non-device-zone proofs (spec: day bucketing follows the display zone;
// greeting stays device-local). Fixtures are UTC instants; the zone is pinned
// to Nouméa (UTC+11), never the machine TZ.
describe("home selectors under a non-device display zone", () => {
  const NOUMEA = "Pacific/Noumea"

  it("buckets a 23:30Z event on the ZONE's next day", () => {
    // 23:30Z June 15 = 10:30 June 16 in Nouméa.
    const lateUtc = event(
      "late-utc",
      new Date("2026-06-15T23:30:00.000Z"),
      new Date("2026-06-16T00:30:00.000Z"),
    )
    // "Today" is Nouméa June 16 (02:00Z on the 16th = 13:00 local).
    const noumeaNow = new Date("2026-06-16T02:00:00.000Z")
    expect(
      eventsForDay([lateUtc], noumeaNow, NOUMEA).map((item) => item.id),
    ).toEqual(["late-utc"])
    // Tahiti (UTC−10) still has that instant on ITS June 15 — its June 16
    // (20:00Z on the 16th = 10:00 local) does not contain the event.
    const tahitiJune16 = new Date("2026-06-16T20:00:00.000Z")
    expect(eventsForDay([lateUtc], tahitiJune16, "Pacific/Tahiti")).toEqual([])
  })

  it("keeps an all-day event on its floating UTC day in any zone", () => {
    const allDay = event(
      "all",
      new Date(Date.UTC(2026, 5, 16)),
      new Date(Date.UTC(2026, 5, 17)),
      { allDay: true },
    )
    // Each zone's OWN June 16 shows the floating June 16 all-day event.
    const noumeaJune16 = new Date("2026-06-16T02:00:00.000Z")
    expect(
      eventsForDay([allDay], noumeaJune16, NOUMEA).map((item) => item.id),
    ).toEqual(["all"])
    const tahitiJune16 = new Date("2026-06-16T20:00:00.000Z")
    expect(
      eventsForDay([allDay], tahitiJune16, "Pacific/Tahiti").map(
        (item) => item.id,
      ),
    ).toEqual(["all"])
  })

  it("computes the dynamic hour range on the zone's wall clock", () => {
    // 22:00Z–23:30Z = 09:00–10:30 in Nouméa.
    const morning = event(
      "morning",
      new Date("2026-06-15T22:00:00.000Z"),
      new Date("2026-06-15T23:30:00.000Z"),
    )
    const noumeaNow = new Date("2026-06-16T02:00:00.000Z")
    expect(dynamicHourRange([morning], noumeaNow, NOUMEA)).toEqual({
      startHour: 9,
      endHour: 11,
    })
  })

  it("keeps an exact-midnight point event on the day it starts", () => {
    // 13:00Z June 15 = 00:00 June 16 in Nouméa.
    const point = event(
      "point",
      new Date("2026-06-15T13:00:00.000Z"),
      new Date("2026-06-15T13:00:00.000Z"),
    )
    const noumeaNow = new Date("2026-06-16T02:00:00.000Z")
    expect(
      eventsForDay([point], noumeaNow, NOUMEA).map((item) => item.id),
    ).toEqual(["point"])
    // …and not on the day before.
    expect(
      eventsForDay([point], new Date("2026-06-15T02:00:00.000Z"), NOUMEA),
    ).toEqual([])
  })

  it("routes a ≥24h cross-midnight timed event to the all-day lane", () => {
    const long = event(
      "long",
      new Date("2026-06-15T20:00:00.000Z"),
      new Date("2026-06-16T22:00:00.000Z"),
    )
    const overnight = event(
      "overnight",
      new Date("2026-06-15T12:00:00.000Z"),
      new Date("2026-06-15T14:00:00.000Z"),
    )
    expect(splitDayEvents([long, overnight], NOUMEA)).toEqual({
      allDay: [long],
      timed: [overnight],
    })
  })

  it("makes tomorrow active for an event continuing from today", () => {
    // 10:00 June 16 → 10:00 June 18 Nouméa; today is June 16.
    const continuing = event(
      "continuing",
      new Date("2026-06-15T23:00:00.000Z"),
      new Date("2026-06-17T23:00:00.000Z"),
    )
    const later = event(
      "later",
      new Date("2026-06-18T22:00:00.000Z"),
      new Date("2026-06-18T23:00:00.000Z"),
    )
    const noumeaNow = new Date("2026-06-16T02:00:00.000Z")
    const result = nextActiveDay([later, continuing], noumeaNow, NOUMEA)
    // June 17 Nouméa begins at 13:00Z June 16.
    expect(result?.day.toISOString()).toBe("2026-06-16T13:00:00.000Z")
    expect(result?.events.map((item) => item.id)).toEqual(["continuing"])
    // ≥24h → all-day lane, so it is not a timed start.
    expect(result?.firstTimedStart).toBeUndefined()
  })

  it("clamps a continuing overnight event's first start to the day start", () => {
    // 22:00 June 16 → 02:00 June 17 Nouméa.
    const overnight = event(
      "overnight",
      new Date("2026-06-16T11:00:00.000Z"),
      new Date("2026-06-16T15:00:00.000Z"),
    )
    const noumeaNow = new Date("2026-06-16T02:00:00.000Z")
    const result = nextActiveDay([overnight], noumeaNow, NOUMEA)
    expect(result?.day.toISOString()).toBe("2026-06-16T13:00:00.000Z")
    expect(result?.firstTimedStart?.toISOString()).toBe(
      "2026-06-16T13:00:00.000Z",
    )
  })

  it("expands a multi-day all-day event across its covered days", () => {
    const allDay = event(
      "all",
      new Date(Date.UTC(2026, 5, 15)),
      new Date(Date.UTC(2026, 5, 19)),
      { allDay: true },
    )
    const noumeaNow = new Date("2026-06-16T02:00:00.000Z")
    expect(dayKeyOf(nextActiveDay([allDay], noumeaNow, NOUMEA)?.day)).toBe(
      "2026-06-17",
    )
    const ended = event(
      "ended",
      new Date(Date.UTC(2026, 5, 15)),
      new Date(Date.UTC(2026, 5, 17)),
      { allDay: true },
    )
    expect(nextActiveDay([ended], noumeaNow, NOUMEA)).toBeUndefined()
  })

  it("greeting stays on the DEVICE clock regardless of the display zone", () => {
    // greetingSelection takes no zone: the device-local hour decides. 10:00
    // device-local is "morning" even though Nouméa's wall clock differs.
    const deviceMorning = new Date(2026, 5, 16, 10)
    expect(greetingSelection(deviceMorning).period).toBe("morning")
  })
})

// Wall-clock day spans across DST transitions match the Calendar timeline.
describe("home selectors across DST days", () => {
  it("starts a midnight-gap day's range at its first real hour", () => {
    // America/Santiago 2026-09-06 has no 00:00: the day begins at 01:00.
    const zone = "America/Santiago"
    const day = dayKeyToDate("2026-09-06", zone)
    const fromYesterday = event(
      "from-yesterday",
      new Date("2026-09-06T02:00:00.000Z"),
      new Date("2026-09-06T06:00:00.000Z"),
    )
    expect(dynamicHourRange([fromYesterday], day, zone)).toEqual({
      startHour: 1,
      endHour: 3,
    })
  })

  it("projects fall-back repeated-hour events onto the same wall clock", () => {
    const zone = "Europe/Paris"
    const day = dayKeyToDate("2026-10-25", zone)
    const dayEnd = dayKeyToDate("2026-10-26", zone)
    const before = event(
      "before",
      new Date("2026-10-25T00:00:00.000Z"),
      new Date("2026-10-25T01:00:00.000Z"),
    )
    const after = event(
      "after",
      new Date("2026-10-25T01:00:00.000Z"),
      new Date("2026-10-25T02:00:00.000Z"),
    )
    expect(wallClockSpanInDay(before, day, dayEnd, zone)).toEqual({
      startMinute: 120,
      endMinute: 180,
    })
    expect(wallClockSpanInDay(after, day, dayEnd, zone)).toEqual({
      startMinute: 120,
      endMinute: 180,
    })
    // Across the fold: 02:30 CEST → 02:30 CET draws its real hour.
    const across = event(
      "across",
      new Date("2026-10-25T00:30:00.000Z"),
      new Date("2026-10-25T01:30:00.000Z"),
    )
    expect(wallClockSpanInDay(across, day, dayEnd, zone)).toEqual({
      startMinute: 150,
      endMinute: 210,
    })
  })

  it("keeps an Azores midnight-fold event in the fold day's first hour", () => {
    const zone = "Atlantic/Azores"
    const day = dayKeyToDate("2026-10-25", zone)
    const early = event(
      "early",
      new Date("2026-10-25T00:15:00.000Z"),
      new Date("2026-10-25T00:45:00.000Z"),
    )
    expect(eventsForDay([early], day, zone).map((item) => item.id)).toEqual([
      "early",
    ])
    expect(dynamicHourRange([early], day, zone)).toEqual({
      startHour: 0,
      endHour: 1,
    })
  })
})
