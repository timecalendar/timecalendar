import { afterEach, describe, expect, it, vi } from "vitest"
import type { CalendarEventData } from "../types"
import {
  parseWorkspace,
  requestPersistentStorage,
} from "./workspacePersistence"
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

describe("requestPersistentStorage", () => {
  const originalStorageDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    "storage",
  )

  afterEach(() => {
    if (originalStorageDescriptor) {
      Object.defineProperty(navigator, "storage", originalStorageDescriptor)
    } else {
      Reflect.deleteProperty(navigator, "storage")
    }
  })

  it("calls navigator.storage.persist with navigator.storage as receiver", () => {
    let receiver: unknown = null
    const persist = vi.fn(function (this: unknown) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      receiver = this
      return Promise.resolve(true)
    })
    const storage = { persist }
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: storage,
    })

    requestPersistentStorage()

    expect(persist).toHaveBeenCalledTimes(1)
    expect(receiver).toBe(storage)
  })

  it("is a silent no-op when storage or persist is unavailable, throws, or rejects", async () => {
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: undefined,
    })
    expect(() => requestPersistentStorage()).not.toThrow()

    Object.defineProperty(navigator, "storage", {
      configurable: true,
      get() {
        throw new Error("SecurityError")
      },
    })
    expect(() => requestPersistentStorage()).not.toThrow()

    const persist = vi.fn(() => Promise.reject(new Error("Denied")))
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: { persist },
    })
    expect(() => requestPersistentStorage()).not.toThrow()
    expect(persist).toHaveBeenCalledTimes(1)
    // Flush microtasks so an unhandled rejection would fail the test.
    await Promise.resolve()
  })
})
