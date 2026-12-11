import { describe, expect, it } from "vitest"
import {
  computeWorkWeekHiddenDays,
  eventInterval,
  overlaps,
  weekRange,
} from "../helpers/dateHelpers"
import { generateDemoEvents } from "./demoCalendar"
import { parseCalendarEvent } from "./parseSyncedCalendars"

const NOW = new Date(2026, 11, 11, 12, 0)

describe("generateDemoEvents", () => {
  const events = generateDemoEvents(NOW)
  const thisWeek = weekRange(NOW)
  const nextWeek = weekRange(new Date(2026, 11, 18))

  it("fills the current week and the next one", () => {
    const inThisWeek = events.filter((e) =>
      overlaps(eventInterval(e), thisWeek),
    )
    const inNextWeek = events.filter((e) =>
      overlaps(eventInterval(e), nextWeek),
    )
    expect(inThisWeek.length).toBeGreaterThanOrEqual(15)
    expect(inThisWeek.length).toBeLessThanOrEqual(20)
    expect(inNextWeek.length).toBeGreaterThanOrEqual(15)
    expect(inThisWeek.length + inNextWeek.length).toBe(events.length)
  })

  it("produces events the sync parser accepts unchanged, with unique uids", () => {
    for (const event of events) {
      expect(
        parseCalendarEvent({
          ...event,
          startsAt: event.start,
          endsAt: event.end,
          fields: { canceled: event.canceled },
        }),
      ).toEqual(event)
    }
    expect(new Set(events.map((e) => e.uid)).size).toBe(events.length)
  })

  it("includes an all-day banner, an exam and overlapping TD groups", () => {
    expect(events.some((e) => e.allDay)).toBe(true)
    expect(events.some((e) => e.type === "exam")).toBe(true)
    const timedThisWeek = events.filter(
      (e) => !e.allDay && overlaps(eventInterval(e), thisWeek),
    )
    const hasOverlap = timedThisWeek.some((a, i) =>
      timedThisWeek
        .slice(i + 1)
        .some((b) => overlaps(eventInterval(a), eventInterval(b))),
    )
    expect(hasOverlap).toBe(true)
    expect(new Set(events.map((e) => e.color)).size).toBeGreaterThan(6)
  })

  it("keeps this week Monday–Friday and shows Saturday next week", () => {
    expect(computeWorkWeekHiddenDays(events, NOW)).toEqual([0, 6])
    expect(computeWorkWeekHiddenDays(events, nextWeek.start)).toEqual([0])
  })

  it("follows the date it is generated for", () => {
    const later = generateDemoEvents(new Date(2027, 2, 3))
    expect(new Date(later[0]!.start).getMonth()).toBe(2)
  })
})
