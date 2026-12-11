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
    // A sync converges the calendar name from the server.
    expect(state.calendars[0]?.name).toBe("Srv")
    expect(state.calendars[0]?.lastSyncedAt).toBe("2026-12-11T10:00:00.000Z")

    state = removeCalendar(state, calendar.id)
    expect(state.calendars).toEqual([])
    expect(state.eventCache).toEqual({})
  })
})

describe("workspace reducers — sync convergence", () => {
  it("converges empty or blank synced names to the default display label", () => {
    const added = addCalendar(EMPTY_WORKSPACE, {
      token: "token-one",
      name: "Ancien nom",
    })
    const afterEmpty = applySyncResults(
      added.state,
      [
        {
          calendar: {
            id: "srv",
            token: "token-one",
            name: "",
            schoolId: null,
            schoolName: null,
            lastUpdatedAt: null,
          },
          events: [event()],
        },
      ],
      "2026-12-11T10:00:00.000Z",
    )
    expect(afterEmpty.calendars[0]?.name).toBe("Mon emploi du temps")

    const renamed = renameCalendar(
      afterEmpty,
      added.calendar.id,
      "Nom intermédiaire",
    )
    const afterWhitespace = applySyncResults(
      renamed,
      [
        {
          calendar: {
            id: "srv",
            token: "token-one",
            name: "   ",
            schoolId: null,
            schoolName: null,
            lastUpdatedAt: null,
          },
          events: [event()],
        },
      ],
      "2026-12-11T10:05:00.000Z",
    )
    expect(afterWhitespace.calendars[0]?.name).toBe("Mon emploi du temps")

    const afterRename = applySyncResults(
      afterWhitespace,
      [
        {
          calendar: {
            id: "srv",
            token: "token-one",
            name: "  L3 Info · Renommé  ",
            schoolId: null,
            schoolName: null,
            lastUpdatedAt: null,
          },
          events: [event()],
        },
      ],
      "2026-12-11T10:10:00.000Z",
    )
    expect(afterRename.calendars[0]?.name).toBe("L3 Info · Renommé")
  })

  it("ignores sync snapshots older than the last applied sync", () => {
    const added = addCalendar(EMPTY_WORKSPACE, {
      token: "token-one",
      name: "Initial",
    })
    const newer = applySyncResults(
      added.state,
      [
        {
          calendar: {
            id: "srv",
            token: "token-one",
            name: "Nom récent",
            schoolId: null,
            schoolName: null,
            lastUpdatedAt: null,
          },
          events: [event({ uid: "evt-new", title: "Cours récent" })],
        },
      ],
      "2026-12-11T10:05:00.000Z",
    )

    const replayedOlder = applySyncResults(
      newer,
      [
        {
          calendar: {
            id: "srv",
            token: "token-one",
            name: "Ancien nom",
            schoolId: null,
            schoolName: null,
            lastUpdatedAt: null,
          },
          events: [event({ uid: "evt-old", title: "Ancien cours" })],
        },
      ],
      "2026-12-11T10:00:00.000Z",
    )

    expect(replayedOlder).toBe(newer)
    expect(replayedOlder.calendars[0]?.name).toBe("Nom récent")
    expect(replayedOlder.calendars[0]?.lastSyncedAt).toBe(
      "2026-12-11T10:05:00.000Z",
    )
    expect(replayedOlder.eventCache["token-one"]?.events[0]?.uid).toBe(
      "evt-new",
    )
  })
})

describe("workspace reducers — limits and colours", () => {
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
