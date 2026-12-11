import { describe, expect, it, vi } from "vitest"
import type { CalendarEventData, SyncedCalendar } from "../types"
import {
  EMPTY_WORKSPACE,
  WORKSPACE_STORAGE_KEY,
  addCalendar,
  applySyncResults,
  createWorkspaceStore,
  extractCalendarToken,
  mergeVisibleEvents,
  parseWorkspace,
  removeCalendar,
  renameCalendar,
  toggleCalendar,
} from "./calendarStore"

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

const memoryStorage = (initial: Record<string, string> = {}) => {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value)
    }),
    removeItem: (key: string) => {
      data.delete(key)
    },
  }
}

describe("extractCalendarToken", () => {
  it("reads raw tokens and share links", () => {
    expect(extractCalendarToken("V1StGXR8_Z5jdHi6B-myT")).toBe(
      "V1StGXR8_Z5jdHi6B-myT",
    )
    expect(
      extractCalendarToken("https://timecalendar.app/c/V1StGXR8_Z5jdHi6B-myT"),
    ).toBe("V1StGXR8_Z5jdHi6B-myT")
    expect(extractCalendarToken("  /c/abcdef123/  ")).toBe("abcdef123")
    expect(extractCalendarToken("timecalendar.app/c/abcdef123?utm=x")).toBe(
      "abcdef123",
    )
    expect(extractCalendarToken("https://example.com/c/abcdef123#top")).toBe(
      "abcdef123",
    )
  })

  it("rejects anything else", () => {
    expect(extractCalendarToken("")).toBeNull()
    expect(extractCalendarToken("abc")).toBeNull()
    expect(extractCalendarToken("https://timecalendar.app/ecoles/x")).toBeNull()
    expect(extractCalendarToken("/c/../../etc")).toBeNull()
    expect(extractCalendarToken("token with spaces")).toBeNull()
  })
})

describe("workspace reducers", () => {
  it("adds, renames, toggles and removes calendars", () => {
    let { state, calendar } = addCalendar(EMPTY_WORKSPACE, {
      token: "token-one",
      name: "  L3 Info  ",
      schoolName: "Université X",
    })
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
    // Re-adding an existing token and adding the demo calendar still succeed.
    expect(
      addCalendar(state, { token: "token-0000", name: "Cal 0" }).calendar.token,
    ).toBe("token-0000")
    expect(
      addCalendar(state, { token: "demo", name: "Démo", isDemo: true }).calendar
        .isDemo,
    ).toBe(true)
  })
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
          { id: "4", token: "demo", name: "Démo", isDemo: true },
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
    expect(state.calendars.map((c) => c.id)).toEqual(["1", "4"])
    expect(state.calendars[0]).toMatchObject({
      color: "#E91E63",
      visible: false,
    })
    expect(state.preferences).toEqual({ view: "workWeek", sidebarOpen: false })
    expect(Object.keys(state.eventCache)).toEqual(["token-one"])
    expect(state.eventCache["token-one"]?.events).toEqual([event()])
  })

  it("enforces token === demo <-> isDemo and keeps demo outside the remote cap", () => {
    const rawCalendars = Array.from({ length: 13 }, (_, i) => ({
      id: `r-${i}`,
      token: `token-${String(i).padStart(4, "0")}`,
      name: `Remote ${i}`,
      isDemo: i === 0, // tampered flag on a real token
    }))
    rawCalendars.push({
      id: "d-1",
      token: "demo",
      name: "Démo",
      isDemo: false, // tampered missing flag on demo token
    })
    const parsed = parseWorkspace(JSON.stringify({ calendars: rawCalendars }))
    expect(parsed.calendars.filter((c) => !c.isDemo)).toHaveLength(12)
    expect(parsed.calendars.find((c) => c.id === "r-0")?.isDemo).toBeUndefined()
    expect(parsed.calendars.find((c) => c.id === "d-1")?.isDemo).toBe(true)
  })
})

describe("createWorkspaceStore", () => {
  it("persists every change and reads it back", () => {
    const storage = memoryStorage()
    const store = createWorkspaceStore(storage)
    const listener = vi.fn()
    store.subscribe(listener)
    const calendar = store.addCalendar({ token: "token-one", name: "A" })
    store.setPreferences({ view: "agenda" })
    expect(listener).toHaveBeenCalledTimes(2)

    const reopened = createWorkspaceStore(storage)
    expect(reopened.getSnapshot().calendars[0]?.id).toBe(calendar.id)
    expect(reopened.getSnapshot().preferences.view).toBe("agenda")
  })

  it("starts empty from a corrupted entry and survives a throwing storage", () => {
    const corrupted = memoryStorage({ [WORKSPACE_STORAGE_KEY]: "{oops" })
    expect(createWorkspaceStore(corrupted).getSnapshot()).toBe(EMPTY_WORKSPACE)

    const throwing = {
      getItem: () => {
        throw new Error("SecurityError")
      },
      setItem: () => {
        throw new Error("QuotaExceededError")
      },
      removeItem: () => {},
    }
    const store = createWorkspaceStore(throwing)
    expect(store.getSnapshot()).toBe(EMPTY_WORKSPACE)
    store.addCalendar({ token: "token-one", name: "A" })
    expect(store.getSnapshot().calendars).toHaveLength(1)
  })

  it("drops the event cache when the storage is over quota", () => {
    const storage = memoryStorage()
    let calls = 0
    storage.setItem.mockImplementation((key: string, value: string) => {
      calls += 1
      if (value.includes('"events":[{')) throw new Error("QuotaExceededError")
      storage.data.set(key, value)
    })
    const store = createWorkspaceStore(storage)
    store.addCalendar({ token: "token-one", name: "A" })
    const synced: SyncedCalendar = {
      calendar: {
        id: "srv",
        token: "token-one",
        name: "A",
        schoolId: null,
        schoolName: null,
        lastUpdatedAt: null,
      },
      events: [event()],
    }
    store.applySyncResults([synced], "2026-12-11T10:00:00.000Z")
    expect(calls).toBeGreaterThan(2)
    expect(store.getSnapshot().eventCache["token-one"]?.events).toHaveLength(1)
    const saved = parseWorkspace(
      storage.data.get(WORKSPACE_STORAGE_KEY) ?? null,
    )
    expect(saved.calendars).toHaveLength(1)
    expect(saved.eventCache).toEqual({})
  })
})
