import { classifyTimedEventSupport } from "./timed-support"
import type { CalendarEvent, TimedCalendarEventV1 } from "./types"

function timed(startsAt: string, endsAt: string): TimedCalendarEventV1 {
  return {
    version: 1,
    kind: "timed",
    allDay: false,
    identity: { source: "synced", uid: "event-1" },
    id: "event-1",
    title: "Maths",
    color: "#112233",
    startsAt: new Date(startsAt),
    endsAt: new Date(endsAt),
    location: "B12",
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: "cal-1",
  }
}

describe("classifyTimedEventSupport", () => {
  it("supports a same-day interval and the exact exclusive midnight boundary", () => {
    expect(
      classifyTimedEventSupport(
        timed("2026-09-14T08:00:00Z", "2026-09-14T09:00:00Z"),
        "Europe/Paris",
      ).supported,
    ).toBe(true)
    expect(
      classifyTimedEventSupport(
        timed("2026-09-14T21:00:00Z", "2026-09-14T22:00:00Z"),
        "Europe/Paris",
      ).supported,
    ).toBe(true)
  })

  it("classifies points, date-only events and the overnight placement", () => {
    const dateOnly: CalendarEvent = {
      ...timed("2026-09-14T00:00:00Z", "2026-09-15T00:00:00Z"),
      kind: "date-only",
      allDay: true,
      startDay: "2026-09-14",
      endDay: "2026-09-15",
    }
    expect(classifyTimedEventSupport(dateOnly, "UTC")).toEqual({
      supported: false,
      reason: "date-only",
    })
    expect(
      classifyTimedEventSupport(
        timed("2026-09-14T08:00:00Z", "2026-09-14T08:00:00Z"),
        "UTC",
      ),
    ).toMatchObject({ supported: true, shape: "point", placement: "timeline" })
    // Overnight and shorter than a day: split on the timeline.
    expect(
      classifyTimedEventSupport(
        timed("2026-09-14T22:00:00Z", "2026-09-15T01:00:00Z"),
        "UTC",
      ),
    ).toMatchObject({ supported: true, placement: "timeline" })
    // A whole display-zone day ending at midnight stays one timeline tile.
    expect(
      classifyTimedEventSupport(
        timed("2026-09-14T00:00:00Z", "2026-09-15T00:00:00Z"),
        "UTC",
      ),
    ).toMatchObject({ supported: true, placement: "timeline" })
    // 24 hours or more across midnight: the all-day lane.
    expect(
      classifyTimedEventSupport(
        timed("2026-09-14T10:00:00Z", "2026-09-15T10:00:00Z"),
        "UTC",
      ),
    ).toMatchObject({ supported: true, placement: "all-day" })
    expect(
      classifyTimedEventSupport(
        timed("2026-09-14T10:00:00Z", "2026-09-17T08:00:00Z"),
        "UTC",
      ),
    ).toMatchObject({ supported: true, placement: "all-day" })
  })

  it("keeps events across a DST transition on the timeline", () => {
    for (const [start, end] of [
      ["2026-03-29T00:30:00Z", "2026-03-29T02:30:00Z"],
      ["2026-10-25T00:30:00Z", "2026-10-25T02:30:00Z"],
      ["2026-10-25T00:30:00Z", "2026-10-25T01:30:00Z"],
    ] as const) {
      expect(
        classifyTimedEventSupport(timed(start, end), "Europe/Paris"),
      ).toMatchObject({ supported: true, placement: "timeline" })
    }
  })

  it("classifies a 23-hour overnight event on the 25-hour autumn day by duration", () => {
    // Paris 2026-10-25 01:00 CEST → 2026-10-26 00:00 CET is 24 real hours on
    // one display day; 10:00 CET → next day 09:00 CET is 23 hours overnight.
    expect(
      classifyTimedEventSupport(
        timed("2026-10-25T09:00:00Z", "2026-10-26T08:00:00Z"),
        "Europe/Paris",
      ),
    ).toMatchObject({ supported: true, placement: "timeline" })
  })

  it("returns a stable unsupported reason for an invalid zone", () => {
    expect(
      classifyTimedEventSupport(
        timed("2026-09-14T08:00:00Z", "2026-09-14T09:00:00Z"),
        "Not/AZone",
      ),
    ).toEqual({ supported: false, reason: "invalid-zone" })
  })
})
