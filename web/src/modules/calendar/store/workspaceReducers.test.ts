import { describe, expect, it } from "vitest"
import type { CalendarEventData } from "../types"
import {
  EMPTY_WORKSPACE,
  addCalendar,
  applySyncResults,
  removeCalendar,
  renameCalendar,
  toggleCalendar,
} from "./workspaceReducers"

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

describe("workspace reducers", () => {
  it("adds, renames, toggles and removes calendars", () => {
    const added = addCalendar(EMPTY_WORKSPACE, {
      token: "token-one",
      name: "  L3 Info  ",
      schoolName: "Université X",
    })
    const { calendar } = added
    let { state } = added
    expect(calendar).toMatchObject({
      token: "token-one",
      name: "L3 Info",
      schoolName: "Université X",
      visible: true,
    })
    expect(calendar.color).toMatch(/^#[0-9A-F]{6}$/)

    state = renameCalendar(state, calendar.id, "Mon master")
    expect(state.calendars[0]?.name).toBe("Mon master")
    expect(renameCalendar(state, calendar.id, "   ")).toBe(state)

    state = toggleCalendar(state, calendar.id)
    expect(state.calendars[0]?.visible).toBe(false)

    state = applySyncResults(
      state,
      [
        {
          calendar: {
            id: "srv",
            token: "token-one",
            name: "Srv",
            schoolId: null,
            schoolName: null,
            lastUpdatedAt: null,
          },
          events: [event()],
        },
      ],
      "2026-12-11T10:00:00.000Z",
    )
    expect(state.eventCache["token-one"]?.events).toHaveLength(1)
    // A sync never overwrites the name the student chose.
    expect(state.calendars[0]?.name).toBe("Mon master")
    expect(state.calendars[0]?.lastSyncedAt).toBe("2026-12-11T10:00:00.000Z")

    state = removeCalendar(state, calendar.id)
    expect(state.calendars).toEqual([])
    expect(state.eventCache).toEqual({})
  })

  it("re-shows an existing calendar instead of duplicating its token", () => {
    const first = addCalendar(EMPTY_WORKSPACE, {
      token: "token-one",
      name: "A",
    })
    const hidden = toggleCalendar(first.state, first.calendar.id)
    const second = addCalendar(hidden, { token: "token-one", name: "B" })
    expect(second.state.calendars).toHaveLength(1)
    expect(second.calendar).toMatchObject({
      id: first.calendar.id,
      name: "A",
      visible: true,
    })
  })

  it("assigns distinct colours in turn", () => {
    const a = addCalendar(EMPTY_WORKSPACE, { token: "token-one", name: "A" })
    const b = addCalendar(a.state, { token: "token-two", name: "B" })
    expect(b.calendar.color).not.toBe(a.calendar.color)
  })

  it("enforces MAX_CALENDARS for remote calendars while still allowing demo and existing tokens", () => {
    let state = EMPTY_WORKSPACE
    for (let i = 0; i < 12; i += 1) {
      state = addCalendar(state, {
        token: `token-${String(i).padStart(4, "0")}`,
        name: `Cal ${i}`,
      }).state
    }
    expect(() =>
      addCalendar(state, { token: "token-extra-13", name: "Cal 13" }),
    ).toThrow(/12/)
    // Re-adding an existing token still succeeds.
    expect(
      addCalendar(state, { token: "token-0000", name: "Cal 0" }).calendar.token,
    ).toBe("token-0000")
  })
})
