import { describe, expect, it } from "vitest"
import type { CalendarEventData } from "../types"
import { parseWorkspace } from "./workspacePersistence"
import { EMPTY_WORKSPACE } from "./workspaceReducers"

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

describe("parseWorkspace", () => {
  it("recovers from corrupted or foreign JSON", () => {
    expect(parseWorkspace(null)).toBe(EMPTY_WORKSPACE)
    expect(parseWorkspace("{not json")).toBe(EMPTY_WORKSPACE)
    expect(parseWorkspace("[1,2,3]")).toBe(EMPTY_WORKSPACE)
    expect(parseWorkspace('"string"')).toBe(EMPTY_WORKSPACE)
  })

  it("keeps valid entries and sanitizes the rest", () => {
    const state = parseWorkspace(
      JSON.stringify({
        calendars: [
          {
            id: "1",
            token: "token-one",
            name: "A",
            color: "javascript:x",
            visible: false,
          },
          { id: "2", token: "token-one", name: "Duplicate" },
          { id: "3", token: "bad token!", name: "Invalid" },
          { id: "4", token: "demo", name: "Démo" },
          "garbage",
        ],
        preferences: { view: "month", sidebarOpen: false },
        eventCache: {
          "token-one": {
            syncedAt: "2026-12-11T10:00:00.000Z",
            events: [event(), { uid: "broken" }],
          },
          "orphan-token": {
            syncedAt: "2026-12-11T10:00:00.000Z",
            events: [event()],
          },
        },
      }),
    )
    expect(state.calendars.map((c) => c.id)).toEqual(["1"])
    expect(state.calendars[0]).toMatchObject({
      color: "#E91E63",
      visible: false,
    })
    expect(state.preferences).toEqual({ view: "workWeek", sidebarOpen: false })
    expect(Object.keys(state.eventCache)).toEqual(["token-one"])
    expect(state.eventCache["token-one"]?.events).toEqual([event()])
  })

  it("caps parsed calendars at MAX_CALENDARS", () => {
    const rawCalendars = Array.from({ length: 13 }, (_, i) => ({
      id: `r-${i}`,
      token: `token-${String(i).padStart(4, "0")}`,
      name: `Remote ${i}`,
    }))
    const parsed = parseWorkspace(JSON.stringify({ calendars: rawCalendars }))
    expect(parsed.calendars).toHaveLength(12)
  })
})
