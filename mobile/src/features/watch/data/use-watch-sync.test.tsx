import { act, renderHook } from "@testing-library/react-native"
import { AppState, type AppStateStatus } from "react-native"

import { subscribeToTableChanges } from "@/db"
import i18n from "@/i18n"
import { usePlatform } from "@/test-support/platform"

import { followWatch, updateWatch } from "./send"
import { useWatchSync, WATCH_DELAY_MS } from "./use-watch-sync"

// When the hook asks for a sending. What is sent then: send.test.ts.

const mockEnd = jest.fn()
jest.mock("./send", () => ({
  followWatch: jest.fn(() => mockEnd),
  updateWatch: jest.fn(() => Promise.resolve()),
}))
let mockTableListeners: (() => void)[] = []
jest.mock("@/db", () => ({
  ...jest.requireActual<object>("@/db"),
  subscribeToTableChanges: jest.fn((_tables: unknown, listener: () => void) => {
    mockTableListeners.push(listener)
    return () => {
      mockTableListeners = mockTableListeners.filter((it) => it !== listener)
    }
  }),
}))
let mockZone = "Europe/Paris"
jest.mock("@/features/settings/prefs", () => ({
  useDisplayZone: () => mockZone,
}))

let appStateListeners: ((state: AppStateStatus) => void)[] = []
const appGoes = (state: AppStateStatus) =>
  act(() => appStateListeners.forEach((listener) => listener(state)))
const changeTable = () =>
  act(() => mockTableListeners.forEach((listener) => listener()))
const pass = (milliseconds: number) =>
  act(() => jest.advanceTimersByTime(milliseconds))
const updates = () => jest.mocked(updateWatch).mock.calls.length

beforeEach(() => {
  jest.useFakeTimers()
  jest.clearAllMocks()
  mockZone = "Europe/Paris"
  mockTableListeners = []
  appStateListeners = []
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    const it = listener as (state: AppStateStatus) => void
    appStateListeners.push(it)
    return {
      remove: () => {
        appStateListeners = appStateListeners.filter((other) => other !== it)
      },
    }
  })
})
afterEach(async () => {
  jest.useRealTimers()
  jest.restoreAllMocks()
  await i18n.changeLanguage("en")
})

/** The app is open, and its first sending is done. */
async function open() {
  const hook = await renderHook(() => useWatchSync())
  await pass(WATCH_DELAY_MS)
  jest.mocked(updateWatch).mockClear()
  return hook
}

it("sends at the opening, a moment after the first screen", async () => {
  await renderHook(() => useWatchSync())
  expect(updates()).toBe(0)
  await pass(WATCH_DELAY_MS)
  expect(updates()).toBe(1)
  expect(followWatch).toHaveBeenCalledTimes(1)
})

it("sends once for a change that writes several tables", async () => {
  await open()
  await changeTable()
  await pass(WATCH_DELAY_MS / 2)
  await changeTable()
  await pass(WATCH_DELAY_MS)
  expect(updates()).toBe(1)
  await pass(10 * 60 * 1000)
  expect(updates()).toBe(1)
})

it("sends at once when the app leaves the screen before the end of the delay", async () => {
  await open()
  await changeTable()
  await appGoes("inactive")
  expect(updates()).toBe(1)
  await appGoes("background")
  await pass(WATCH_DELAY_MS)
  expect(updates()).toBe(1)
})

it("sends when the student comes back", async () => {
  await open()
  await appGoes("active")
  await pass(WATCH_DELAY_MS)
  expect(updates()).toBe(1)
})

it("sends after a change of the language, and of the time zone", async () => {
  const hook = await open()
  await act(() => i18n.changeLanguage("fr"))
  await pass(WATCH_DELAY_MS)
  expect(updates()).toBe(1)
  mockZone = "America/Montreal"
  await hook.rerender({})
  await pass(WATCH_DELAY_MS)
  expect(updates()).toBe(2)
  expect(followWatch).toHaveBeenCalledTimes(1)
})

it("leaves nothing behind", async () => {
  const hook = await open()
  await changeTable()
  await hook.unmount()
  await pass(WATCH_DELAY_MS)
  expect(updates()).toBe(0)
  expect([...mockTableListeners, ...appStateListeners]).toEqual([])
  expect(mockEnd).toHaveBeenCalledTimes(1)
})

describe("on Android", () => {
  usePlatform("android")
  it("listens to nothing", async () => {
    await open()
    expect(subscribeToTableChanges).not.toHaveBeenCalled()
    expect(updates()).toBe(0)
  })
})
