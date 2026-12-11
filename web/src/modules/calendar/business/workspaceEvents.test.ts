import { describe, expect, it } from "vitest"
import {
  EMPTY_WORKSPACE,
  addCalendar,
  toggleCalendar,
} from "../store/workspaceReducers"
import type { CalendarEventData } from "../types"
import { mergeVisibleEvents } from "./workspaceEvents"

const event = (
  overrides: Partial<CalendarEventData> = {},
): CalendarEventData => ({
  uid: "evt-1",
  title: "Réseaux",
  start: "2026-12-14T08:30:00.000Z",
  end: "2026-12-14T10:30:00.000Z",
  allDay: false,
  type: "cm",
  color: "#0EA5E9",
  location: "Amphi B",
  description: null,
  teachers: [],
  tags: [],
  canceled: false,
  ...overrides,
})

describe("mergeVisibleEvents", () => {
  it("merges visible calendars, tags each event and drops duplicates", () => {
    const a = addCalendar(EMPTY_WORKSPACE, { token: "token-one", name: "A" })
    const b = addCalendar(a.state, { token: "token-two", name: "B" })
    const c = addCalendar(b.state, { token: "token-six", name: "C" })
    const state = toggleCalendar(c.state, c.calendar.id)
    const events: Record<string, CalendarEventData[]> = {
      "token-one": [
        event({
          uid: "late",
          start: "2026-12-14T12:00:00.000Z",
          end: "2026-12-14T13:00:00.000Z",
        }),
        event(),
        event(),
      ],
      "token-two": [event()],
      "token-six": [event({ uid: "hidden" })],
    }
    const merged = mergeVisibleEvents(
      state.calendars,
      (calendar) => events[calendar.token] ?? [],
    )
    expect(merged.map((e) => [e.calendarName, e.uid])).toEqual([
      ["A", "evt-1"],
      ["B", "evt-1"],
      ["A", "late"],
    ])
    expect(new Set(merged.map((e) => e.key)).size).toBe(3)
    expect(merged[0]).toMatchObject({
      key: `${a.calendar.id}:evt-1:2026-12-14T08:30:00.000Z`,
      calendarColor: a.calendar.color,
    })
  })
})
