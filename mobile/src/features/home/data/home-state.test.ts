import type { CalendarEvent } from "@/features/calendar/data"

import {
  classesRemain,
  homeMode,
  homeSyncStatus,
  homeUpdatedAt,
  latestCalendarUpdate,
} from "./home-state"

const loaded = {
  calendarsReady: true,
  calendarsFailed: false,
  calendarCount: 1,
  eventsLoaded: true,
  eventCount: 3,
}

describe("homeMode", () => {
  it("shows only the title until both the calendars and the events are read", () => {
    expect(homeMode({ ...loaded, calendarsReady: false })).toBe("loading")
    expect(homeMode({ ...loaded, eventsLoaded: false })).toBe("loading")
    expect(
      homeMode({
        ...loaded,
        calendarCount: 0,
        eventCount: 0,
        eventsLoaded: false,
      }),
    ).toBe("loading")
  })

  it("offers setup only with no timetable and nothing in the event window", () => {
    expect(homeMode({ ...loaded, calendarCount: 0, eventCount: 0 })).toBe(
      "setup",
    )
    // Personal events without a timetable keep the agenda.
    expect(homeMode({ ...loaded, calendarCount: 0, eventCount: 2 })).toBe(
      "agenda",
    )
    // A connected timetable with an empty window is a quiet agenda, not setup.
    expect(homeMode({ ...loaded, eventCount: 0 })).toBe("agenda")
  })

  it("never offers setup after a failed calendar read", () => {
    expect(
      homeMode({
        ...loaded,
        calendarsFailed: true,
        calendarCount: 0,
        eventCount: 0,
      }),
    ).toBe("agenda")
  })
})

describe("homeSyncStatus", () => {
  it("reports offline before a failed refresh, and nothing without a timetable", () => {
    expect(
      homeSyncStatus({ isOnline: false, isError: true, calendarCount: 1 }),
    ).toBe("offline")
    expect(
      homeSyncStatus({ isOnline: true, isError: true, calendarCount: 1 }),
    ).toBe("sync-error")
    expect(
      homeSyncStatus({ isOnline: true, isError: false, calendarCount: 1 }),
    ).toBeUndefined()
    expect(
      homeSyncStatus({ isOnline: false, isError: true, calendarCount: 0 }),
    ).toBeUndefined()
  })
})

describe("latestCalendarUpdate", () => {
  it("picks the newest valid update", () => {
    const older = new Date("2026-12-10T08:00:00.000Z")
    const newer = new Date("2026-12-11T08:12:00.000Z")
    expect(
      latestCalendarUpdate([
        { lastUpdatedAt: older },
        { lastUpdatedAt: new Date(Number.NaN) },
        { lastUpdatedAt: newer },
      ]),
    ).toBe(newer)
    expect(latestCalendarUpdate([])).toBeUndefined()
  })
})

function remainingEvent(
  source: "synced" | "personal",
  canceled = false,
): CalendarEvent {
  return {
    version: 1,
    kind: "timed",
    id: `${source}-${canceled}`,
    identity: { source, uid: `${source}-${canceled}` },
    title: "Event",
    color: "#1E88E5",
    startsAt: new Date("2026-12-11T17:00:00.000Z"),
    endsAt: new Date("2026-12-11T18:00:00.000Z"),
    allDay: false,
    location: undefined,
    description: undefined,
    teachers: [],
    tags: [],
    canceled,
    userCalendarId: undefined,
  } as CalendarEvent
}

describe("classesRemain", () => {
  it("holds the day open only for a class that takes place", () => {
    expect(classesRemain([remainingEvent("synced")])).toBe(true)
    // A late personal event stays listed but never delays the end of day.
    expect(classesRemain([remainingEvent("personal")])).toBe(false)
    // A canceled class does not take place.
    expect(classesRemain([remainingEvent("synced", true)])).toBe(false)
    expect(classesRemain([])).toBe(false)
  })
})

describe("homeUpdatedAt", () => {
  const updatedAt = new Date("2026-12-11T08:38:00.000Z")

  it("confirms a held timetable is fresh, even with nothing ahead", () => {
    expect(
      homeUpdatedAt({ syncStatus: undefined, calendarCount: 1, updatedAt }),
    ).toBe(updatedAt)
  })

  it("leaves the stale statuses and a missing timetable to speak alone", () => {
    expect(
      homeUpdatedAt({ syncStatus: "offline", calendarCount: 1, updatedAt }),
    ).toBeUndefined()
    expect(
      homeUpdatedAt({ syncStatus: "sync-error", calendarCount: 1, updatedAt }),
    ).toBeUndefined()
    expect(
      homeUpdatedAt({ syncStatus: undefined, calendarCount: 0, updatedAt }),
    ).toBeUndefined()
    expect(
      homeUpdatedAt({
        syncStatus: undefined,
        calendarCount: 1,
        updatedAt: undefined,
      }),
    ).toBeUndefined()
  })
})
