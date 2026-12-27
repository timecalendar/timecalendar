import {
  type CalendarEvent,
  type DateOnlyCalendarEventV1,
  dayKey,
  dayKeyToDate,
  type TimedCalendarEventV1,
  utcDayKey,
} from "@/features/calendar/data"

import {
  agendaFocus,
  dayCounts,
  eventsForDay,
  freeGaps,
  lastSpannedDay,
  nextActiveDay,
  nextDayPreview,
  splitDayEvents,
  splitFinished,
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

  it("spans the next day's held schedule and leads with its first class", () => {
    const canceledEarly = event(
      "canceled-early",
      new Date(2026, 5, 18, 7),
      new Date(2026, 5, 18, 8),
      { canceled: true },
    )
    const first = event(
      "first",
      new Date(2026, 5, 18, 8, 30),
      new Date(2026, 5, 18, 10),
    )
    const lunch = event(
      "lunch",
      new Date(2026, 5, 18, 12),
      new Date(2026, 5, 18, 13),
      { identity: { source: "personal", uid: "lunch" } },
    )
    const last = event(
      "last",
      new Date(2026, 5, 18, 15),
      new Date(2026, 5, 18, 17),
    )
    const result = nextActiveDay([last, lunch, first, canceledEarly], now, ZONE)
    expect(result?.counts).toEqual({ classes: 2, personal: 1 })
    expect(result?.firstTimed?.id).toBe("first")
    expect(result?.firstTimedStart).toEqual(first.startsAt)
    expect(result?.lastTimedEnd).toEqual(last.endsAt)
    expect(result?.events).toHaveLength(4)
  })

  it("clamps the next day's last end to that day when an event runs on", () => {
    const overnight = event(
      "overnight",
      new Date(2026, 5, 17, 22),
      new Date(2026, 5, 18, 2),
    )
    const result = nextActiveDay([overnight], now, ZONE)
    expect(result?.lastTimedEnd).toEqual(new Date(2026, 5, 18, 0))
  })

  it("counts held classes and personal events, leaving canceled ones out", () => {
    const personal = { identity: { source: "personal" as const, uid: "p" } }
    expect(
      dayCounts([
        event("a", new Date(2026, 5, 16, 8), new Date(2026, 5, 16, 9)),
        event("b", new Date(2026, 5, 16, 9), new Date(2026, 5, 16, 10)),
        event("c", new Date(2026, 5, 16, 10), new Date(2026, 5, 16, 11), {
          canceled: true,
        }),
        event(
          "p",
          new Date(2026, 5, 16, 12),
          new Date(2026, 5, 16, 13),
          personal,
        ),
      ]),
    ).toEqual({ classes: 2, personal: 1 })
    expect(dayCounts([])).toEqual({ classes: 0, personal: 0 })
  })

  it("says until when an all-day event of today lasts", () => {
    const until = (from: number, to: number) => {
      const day = lastSpannedDay(
        event(
          "e",
          new Date(Date.UTC(2026, 5, from)),
          new Date(Date.UTC(2026, 5, to)),
          { allDay: true },
        ),
        now,
        ZONE,
      )
      return day === undefined ? undefined : dayKey(day, ZONE)
    }
    // The end of an all-day event is exclusive.
    expect(until(15, 20)).toBe("2026-06-19")
    expect(until(15, 17)).toBeUndefined()
    expect(until(16, 17)).toBeUndefined()
  })

  it("says until when an event of several whole days with hours lasts", () => {
    const internship = event(
      "internship",
      new Date(2026, 5, 15, 9),
      new Date(2026, 5, 18, 17),
    )
    const day = lastSpannedDay(internship, now, ZONE)
    expect(day && dayKey(day, ZONE)).toBe("2026-06-18")
  })

  it("splits today's timed events into finished and still ahead", () => {
    const past = event(
      "past",
      new Date(2026, 5, 16, 8),
      new Date(2026, 5, 16, 9),
    )
    const endsNow = event(
      "ends-now",
      new Date(2026, 5, 16, 11),
      new Date(2026, 5, 16, 12),
    )
    const ongoing = event(
      "ongoing",
      new Date(2026, 5, 16, 11, 30),
      new Date(2026, 5, 16, 13),
    )
    const later = event(
      "later",
      new Date(2026, 5, 16, 14),
      new Date(2026, 5, 16, 15),
    )
    const { finished, remaining } = splitFinished(
      [past, endsNow, ongoing, later],
      now,
    )
    expect(finished.map((item) => item.id)).toEqual(["past", "ends-now"])
    expect(remaining.map((item) => item.id)).toEqual(["ongoing", "later"])
  })

  it("focuses the class running now with its elapsed share and time left", () => {
    const live = event(
      "live",
      new Date(2026, 5, 16, 11),
      new Date(2026, 5, 16, 12, 30),
    )
    const later = event(
      "later",
      new Date(2026, 5, 16, 14),
      new Date(2026, 5, 16, 15),
    )
    expect(agendaFocus([later, live], now)).toEqual({
      kind: "live",
      event: live,
      elapsed: 60 / 90,
      minutesLeft: 30,
    })
  })

  it("focuses the next class between classes, skipping canceled ones", () => {
    const past = event(
      "past",
      new Date(2026, 5, 16, 9),
      new Date(2026, 5, 16, 10),
    )
    const canceled = event(
      "canceled",
      new Date(2026, 5, 16, 12, 5),
      new Date(2026, 5, 16, 13),
      { canceled: true },
    )
    const next = event(
      "next",
      new Date(2026, 5, 16, 12, 12),
      new Date(2026, 5, 16, 14),
    )
    expect(agendaFocus([past, canceled, next], now)).toEqual({
      kind: "next",
      event: next,
      minutesUntil: 12,
    })
    expect(
      agendaFocus(
        [
          event(
            "live-canceled",
            new Date(2026, 5, 16, 11),
            new Date(2026, 5, 16, 13),
            {
              canceled: true,
            },
          ),
        ],
        now,
      ),
    ).toBeUndefined()
  })

  it("has no focus once the day is over, and breaks start ties by id", () => {
    const past = event(
      "past",
      new Date(2026, 5, 16, 8),
      new Date(2026, 5, 16, 9),
    )
    expect(agendaFocus([past], now)).toBeUndefined()
    const start = new Date(2026, 5, 16, 11)
    const end = new Date(2026, 5, 16, 13)
    expect(
      agendaFocus([event("z", start, end), event("a", start, end)], now)?.event
        .id,
    ).toBe("a")
  })
})

// A device-local instant on 16 June 2026 (the fixtures' `now` day).
const june16 = (hour: number, minute = 0) => new Date(2026, 5, 16, hour, minute)

describe("freeGaps", () => {
  it("names a gap of an hour or more before the event that ends it", () => {
    const gaps = freeGaps(
      [
        event("a", june16(13), june16(14)),
        event("b", june16(15, 45), june16(17)),
        event("c", june16(17, 30), june16(18)),
      ],
      now,
    )
    expect([...gaps]).toEqual([["b", 105]])
  })

  it("counts a canceled class as free time and an overlap as none", () => {
    expect([
      ...freeGaps(
        [
          event("a", june16(13), june16(14)),
          event("x", june16(14), june16(15), { canceled: true }),
          event("b", june16(16), june16(17)),
        ],
        now,
      ),
    ]).toEqual([["b", 120]])
    // The short overlap inside the long class does not end its busy span.
    expect([
      ...freeGaps(
        [
          event("long", june16(13), june16(15)),
          event("inside", june16(14), june16(14, 30)),
          event("d", june16(16), june16(17)),
        ],
        now,
      ),
    ]).toEqual([["d", 60]])
  })

  it("leaves out a gap already begun: the focus pill speaks for it", () => {
    expect(
      freeGaps(
        [
          event("done", june16(9), june16(10)),
          event("next", june16(13), june16(14)),
        ],
        now,
      ).size,
    ).toBe(0)
    // A class running now opens the gap after it.
    expect([
      ...freeGaps(
        [
          event("live", june16(11), june16(12, 30)),
          event("next", june16(14), june16(15)),
        ],
        now,
      ),
    ]).toEqual([["next", 90]])
  })
})

describe("nextDayPreview", () => {
  const day = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      event(`e${index}`, june16(8 + index), june16(9 + index)),
    )

  it("lists the whole day up to five events", () => {
    const preview = nextDayPreview({ events: day(5) }, ZONE)
    expect(preview.timed.map((e) => e.id)).toEqual([
      "e0",
      "e1",
      "e2",
      "e3",
      "e4",
    ])
    expect(preview.hidden).toBe(0)
  })

  it("lists four, all-day items first, once a day holds more", () => {
    const allDay = event(
      "holiday",
      new Date(Date.UTC(2026, 5, 16)),
      new Date(Date.UTC(2026, 5, 17)),
      { allDay: true },
    )
    const preview = nextDayPreview({ events: [...day(5), allDay] }, ZONE)
    expect(preview.allDay.map((e) => e.id)).toEqual(["holiday"])
    expect(preview.timed.map((e) => e.id)).toEqual(["e0", "e1", "e2"])
    expect(preview.hidden).toBe(2)
  })
})

function dayKeyOf(date: Date | undefined): string | undefined {
  return date === undefined ? undefined : dayKey(date, "Pacific/Noumea")
}

// The non-device-zone proofs (spec: day bucketing follows the display zone). Fixtures are UTC instants; the zone is pinned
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

  it("passes over tomorrow when only an event already on today reaches it", () => {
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
    // June 19 Nouméa begins at 13:00Z June 18.
    expect(result?.day.toISOString()).toBe("2026-06-18T13:00:00.000Z")
    expect(result?.events.map((item) => item.id)).toEqual(["later"])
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

  it("does not repeat on the next day an all-day event already on today", () => {
    const holiday = event(
      "holiday",
      new Date(Date.UTC(2026, 5, 15)),
      new Date(Date.UTC(2026, 5, 19)),
      { allDay: true },
    )
    const noumeaNow = new Date("2026-06-16T02:00:00.000Z")
    // Alone, it makes no day active: today already shows it.
    expect(nextActiveDay([holiday], noumeaNow, NOUMEA)).toBeUndefined()
    const starting = event(
      "starting",
      new Date(Date.UTC(2026, 5, 18)),
      new Date(Date.UTC(2026, 5, 20)),
      { allDay: true },
    )
    const lecture = event(
      "lecture",
      new Date("2026-06-17T22:00:00.000Z"),
      new Date("2026-06-18T00:00:00.000Z"),
    )
    const next = nextActiveDay([holiday, starting, lecture], noumeaNow, NOUMEA)
    expect(dayKeyOf(next?.day)).toBe("2026-06-18")
    expect(next?.events.map((e) => e.id)).toEqual(
      expect.arrayContaining(["starting", "lecture"]),
    )
    expect(next?.events).toHaveLength(2)
    const ended = event(
      "ended",
      new Date(Date.UTC(2026, 5, 15)),
      new Date(Date.UTC(2026, 5, 17)),
      { allDay: true },
    )
    expect(nextActiveDay([ended], noumeaNow, NOUMEA)).toBeUndefined()
  })
})

// Day bucketing across DST transitions matches the Calendar timeline.
describe("home selectors across DST days", () => {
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
  })
})
