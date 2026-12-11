import { describe, expect, it } from "vitest"
import { createWorkspaceStore } from "@/modules/calendar/store/calendarStore"
import {
  MAX_CALENDARS,
  WORKSPACE_STORAGE_KEY,
} from "@/modules/calendar/store/workspaceReducers"
import type { SyncedCalendar } from "@/modules/calendar/types"
import { detectMobilePlatform } from "./platform"
import { saveSharedCalendar } from "./saveToWorkspace"

const memoryStorage = () => {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  }
}

const synced = (token = "sharedtoken123"): SyncedCalendar => ({
  calendar: {
    id: "c1",
    token,
    name: "L3 Informatique",
    schoolId: "s1",
    schoolName: "Université d'exemple",
    lastUpdatedAt: null,
  },
  events: [
    {
      uid: "algo",
      title: "Algorithmique",
      start: "2026-12-14T08:30:00.000Z",
      end: "2026-12-14T10:00:00.000Z",
      allDay: false,
      type: "cm",
      color: "#3B82F6",
      location: "Amphi A",
      description: null,
      teachers: [],
      tags: [],
      canceled: false,
    },
  ],
})

const SYNCED_AT = "2026-12-11T09:00:00.000Z"

describe("saveSharedCalendar", () => {
  it("adds the calendar and its events to the stored workspace", () => {
    const storage = memoryStorage()
    const result = saveSharedCalendar(
      synced(),
      SYNCED_AT,
      createWorkspaceStore(storage),
      storage,
    )
    expect(result.existed).toBe(false)
    const state = createWorkspaceStore(storage).getState()
    expect(state.calendars).toHaveLength(1)
    expect(state.calendars[0]).toMatchObject({
      token: "sharedtoken123",
      name: "L3 Informatique",
      schoolName: "Université d'exemple",
      visible: true,
      lastSyncedAt: SYNCED_AT,
    })
    expect(state.eventCache.sharedtoken123?.events).toHaveLength(1)
    expect(storage.data.has(WORKSPACE_STORAGE_KEY)).toBe(true)
  })

  it("reports a calendar that is already saved without duplicating it", () => {
    const storage = memoryStorage()
    const store = createWorkspaceStore(storage)
    saveSharedCalendar(synced(), SYNCED_AT, store, storage)
    expect(
      saveSharedCalendar(synced(), SYNCED_AT, store, storage).existed,
    ).toBe(true)
    expect(createWorkspaceStore(storage).getState().calendars).toHaveLength(1)
  })

  it("refuses a new calendar once the workspace is full", () => {
    const storage = memoryStorage()
    const store = createWorkspaceStore(storage)
    for (let index = 0; index < MAX_CALENDARS; index += 1)
      saveSharedCalendar(
        synced(`token-${index}-abc`),
        SYNCED_AT,
        store,
        storage,
      )
    expect(() =>
      saveSharedCalendar(synced(), SYNCED_AT, store, storage),
    ).toThrow(/Limite de 12 calendriers/)
  })

  it("fails loudly when the browser storage is blocked", () => {
    expect(() =>
      saveSharedCalendar(synced(), SYNCED_AT, createWorkspaceStore(null), null),
    ).toThrow(/bloque l’enregistrement/)
  })
})

describe("detectMobilePlatform", () => {
  it("recognises phones and tablets", () => {
    expect(
      detectMobilePlatform(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",
      ),
    ).toBe("ios")
    expect(
      detectMobilePlatform(
        "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131 Mobile",
      ),
    ).toBe("android")
    // iPadOS reports a Mac with touch points.
    expect(
      detectMobilePlatform(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
        5,
      ),
    ).toBe("ios")
  })

  it("treats desktops as desktops", () => {
    expect(
      detectMobilePlatform(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
        0,
      ),
    ).toBeNull()
    expect(
      detectMobilePlatform(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131",
      ),
    ).toBeNull()
  })
})
