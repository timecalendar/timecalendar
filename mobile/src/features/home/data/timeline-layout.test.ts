import type { CalendarEvent } from "@/features/calendar/data"

import {
  buildHomeTimelineLayout,
  formatEventDuration,
  HOME_TIMELINE_MAX_HOURS,
  HOME_TIMELINE_MIN_TILE_HEIGHT,
  HOME_TIMELINE_PX_PER_HOUR,
} from "./timeline-layout"

const ZONE = "Europe/Paris"
// Friday 11 December 2026, 15:06 Paris (CET = UTC+1).
const NOW = new Date("2026-12-11T14:06:00Z")

function event(
  id: string,
  startIso: string,
  endIso: string,
  title = id,
): CalendarEvent {
  return {
    version: 1,
    kind: "timed",
    id,
    identity: { uid: id, source: "synced" },
    title,
    color: "#2563EB",
    allDay: false,
    startsAt: new Date(startIso),
    endsAt: new Date(endIso),
    location: undefined,
    description: undefined,
    userCalendarId: undefined,
    teachers: [],
    tags: [],
    canceled: false,
  }
}

describe("formatEventDuration", () => {
  it("formats hours, mixed hours+minutes, and sub-hour spans cleanly", () => {
    expect(
      formatEventDuration(
        new Date("2026-12-11T13:00:00Z"),
        new Date("2026-12-11T14:30:00Z"),
      ),
    ).toBe("1h30")
    expect(
      formatEventDuration(
        new Date("2026-12-11T13:00:00Z"),
        new Date("2026-12-11T15:00:00Z"),
      ),
    ).toBe("2h")
    expect(
      formatEventDuration(
        new Date("2026-12-11T13:00:00Z"),
        new Date("2026-12-11T13:45:00Z"),
      ),
    ).toBe("45 min")
    expect(
      formatEventDuration(
        new Date("2026-12-11T13:00:00Z"),
        new Date("2026-12-11T13:00:00Z"),
      ),
    ).toBeUndefined()
  })
})

describe("buildHomeTimelineLayout", () => {
  it("returns undefined for an empty list", () => {
    expect(buildHomeTimelineLayout([], NOW, ZONE)).toBeUndefined()
  })

  it("frames the afternoon slice with proportional tiles and live now rule", () => {
    const physics = event(
      "phys",
      "2026-12-11T13:00:00Z", // 14:00 Paris
      "2026-12-11T14:30:00Z", // 15:30 Paris
    )
    const web = event(
      "web",
      "2026-12-11T15:00:00Z", // 16:00 Paris
      "2026-12-11T16:15:00Z", // 17:15 Paris
    )

    const layout = buildHomeTimelineLayout([physics, web], NOW, ZONE)
    expect(layout).toBeDefined()
    expect(layout?.startHour).toBe(14)
    expect(layout?.endHour).toBe(18)
    expect(layout?.hours).toEqual([14, 15, 16, 17, 18])
    expect(layout?.hiddenLaterCount).toBe(0)
    // 15:06 is 1.1h past 14:00.
    expect(layout?.nowTop).toBeCloseTo(1.1 * HOME_TIMELINE_PX_PER_HOUR, 3)
    expect(layout?.tiles).toHaveLength(2)
    expect(layout?.tiles[0]?.columnCount).toBe(1)
    expect(layout?.tiles[0]?.top).toBe(0)
    expect(layout?.tiles[0]?.height).toBeCloseTo(
      1.5 * HOME_TIMELINE_PX_PER_HOUR,
      3,
    )
  })

  it("packs overlapping events into side-by-side columns", () => {
    const a = event("a", "2026-12-11T13:00:00Z", "2026-12-11T14:30:00Z")
    const b = event("b", "2026-12-11T13:30:00Z", "2026-12-11T15:00:00Z")
    const layout = buildHomeTimelineLayout([a, b], NOW, ZONE)

    expect(layout?.tiles).toHaveLength(2)
    expect(layout?.tiles[0]?.column).toBe(0)
    expect(layout?.tiles[0]?.columnCount).toBe(2)
    expect(layout?.tiles[1]?.column).toBe(1)
    expect(layout?.tiles[1]?.columnCount).toBe(2)
  })

  it("caps long days to HOME_TIMELINE_MAX_HOURS and counts hidden later events", () => {
    const morning = event("m", "2026-12-11T07:00:00Z", "2026-12-11T09:00:00Z") // 08:00-10:00
    const evening = event("e", "2026-12-11T16:00:00Z", "2026-12-11T18:00:00Z") // 17:00-19:00
    const layout = buildHomeTimelineLayout(
      [morning, evening],
      new Date("2026-12-11T07:30:00Z"),
      ZONE,
    )

    expect(layout?.startHour).toBe(8)
    expect(layout?.endHour).toBe(8 + HOME_TIMELINE_MAX_HOURS)
    expect(layout?.tiles).toHaveLength(1)
    expect(layout?.hiddenLaterCount).toBe(1)
  })

  it("enforces minimum tile height for short events", () => {
    const short = event("s", "2026-12-11T13:00:00Z", "2026-12-11T13:15:00Z")
    const layout = buildHomeTimelineLayout([short], NOW, ZONE)
    expect(layout?.tiles[0]?.height).toBe(HOME_TIMELINE_MIN_TILE_HEIGHT)
  })
})
