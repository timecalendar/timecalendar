import { describe, expect, it, vi } from "vitest"
import type { CalendarEventData, SyncedCalendar } from "../types"
import { createWorkspaceStore, selectWorkspaceState } from "./calendarStore"
import { parseWorkspace } from "./workspacePersistence"
import { EMPTY_WORKSPACE, WORKSPACE_STORAGE_KEY } from "./workspaceReducers"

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

describe("createWorkspaceStore", () => {
  it("persists every change and reads it back", () => {
    const storage = memoryStorage()
    const store = createWorkspaceStore(storage)
    const listener = vi.fn()
    store.subscribe(listener)
    const { actions } = store.getState()
    const calendar = actions.addCalendar({ token: "token-one", name: "A" })
    actions.setPreferences({ view: "agenda" })
    expect(listener).toHaveBeenCalledTimes(2)

    const reopened = createWorkspaceStore(storage)
    expect(reopened.getState().calendars[0]?.id).toBe(calendar.id)
    expect(reopened.getState().preferences.view).toBe("agenda")
  })

  it("loads a workspace saved before the Zustand store as it is", () => {
    const legacy = {
      calendars: [{ id: "1", token: "token-one", name: "A", color: "#3B82F6" }],
      preferences: { view: "day", sidebarOpen: false },
      eventCache: {},
    }
    const storage = memoryStorage({
      [WORKSPACE_STORAGE_KEY]: JSON.stringify(legacy),
    })
    const state = createWorkspaceStore(storage).getState()
    expect(state.calendars[0]).toMatchObject({ id: "1", name: "A" })
    expect(state.preferences).toEqual({ view: "day", sidebarOpen: false })
    // The stored JSON keeps its bare shape: no persist envelope.
    const saved: unknown = JSON.parse(
      storage.data.get(WORKSPACE_STORAGE_KEY) ?? "{}",
    )
    expect(saved).toHaveProperty("calendars")
    expect(saved).not.toHaveProperty("state")
  })

  it("starts empty from a corrupted entry and survives a throwing storage", () => {
    const corrupted = memoryStorage({ [WORKSPACE_STORAGE_KEY]: "{oops" })
    expect(
      selectWorkspaceState(createWorkspaceStore(corrupted).getState()),
    ).toEqual(EMPTY_WORKSPACE)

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
    expect(selectWorkspaceState(store.getState())).toEqual(EMPTY_WORKSPACE)
    store.getState().actions.addCalendar({ token: "token-one", name: "A" })
    expect(store.getState().calendars).toHaveLength(1)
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
    store.getState().actions.addCalendar({ token: "token-one", name: "A" })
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
    store
      .getState()
      .actions.applySyncResults([synced], "2026-12-11T10:00:00.000Z")
    expect(calls).toBeGreaterThan(2)
    expect(store.getState().eventCache["token-one"]?.events).toHaveLength(1)
    const saved = parseWorkspace(
      storage.data.get(WORKSPACE_STORAGE_KEY) ?? null,
    )
    expect(saved.calendars).toHaveLength(1)
    expect(saved.eventCache).toEqual({})
  })

  it("persists synced calendar name convergence and maps cleared server names to the default label", () => {
    const storage = memoryStorage()
    const store = createWorkspaceStore(storage)
    store.getState().actions.addCalendar({ token: "token-one", name: "L3" })

    store.getState().actions.applySyncResults(
      [
        {
          calendar: {
            id: "srv",
            token: "token-one",
            name: "Master 1",
            schoolId: null,
            schoolName: null,
            lastUpdatedAt: null,
          },
          events: [event()],
        },
      ],
      "2026-12-11T10:00:00.000Z",
    )
    expect(store.getState().calendars[0]?.name).toBe("Master 1")

    store.getState().actions.applySyncResults(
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
    expect(store.getState().calendars[0]?.name).toBe("Mon emploi du temps")

    const reopened = createWorkspaceStore(storage)
    expect(reopened.getState().calendars[0]?.name).toBe("Mon emploi du temps")
  })
})
