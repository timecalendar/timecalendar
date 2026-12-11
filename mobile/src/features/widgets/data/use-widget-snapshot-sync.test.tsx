import { act, renderHook } from "@testing-library/react-native"
import { AppState, type AppStateStatus } from "react-native"

import {
  type CalendarEvent,
  type CalendarEventsSnapshot,
  useCalendarEventsSnapshot,
} from "@/features/calendar/data"
import { useChecklistProgress } from "@/features/event-checklists"
import i18n from "@/i18n"

import { useExamEventUids } from "./exam-uids"
import { WIDGET_PUBLISH_DEBOUNCE_MS } from "./publisher"
import type { WidgetSnapshotV1 } from "./snapshot"
import { useWidgetSnapshotSync } from "./use-widget-snapshot-sync"

jest.mock("@/features/calendar/data", () => ({
  ...jest.requireActual("@/features/calendar/data"),
  useCalendarEventsSnapshot: jest.fn(),
}))
jest.mock("@/features/event-checklists", () => ({
  useChecklistProgress: jest.fn(),
}))
const mockDisplayZone = { value: "Europe/Paris" }
jest.mock("@/features/settings/prefs", () => ({
  useDisplayZone: () => mockDisplayZone.value,
}))
jest.mock("./exam-uids", () => ({ useExamEventUids: jest.fn() }))
jest.mock("./native-bridge", () => ({ setSnapshot: jest.fn() }))

const NOW = new Date("2026-12-11T09:00:00.000Z")

function timed(
  id: string,
  startHours: number,
  endHours: number,
): CalendarEvent {
  return {
    version: 1,
    identity: { source: "synced", uid: id },
    id,
    title: id,
    color: "#1E88E5",
    location: undefined,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: "calendar-1",
    kind: "timed",
    allDay: false,
    startsAt: new Date(NOW.getTime() + startHours * 3_600_000),
    endsAt: new Date(NOW.getTime() + endHours * 3_600_000),
  }
}

const source = (
  events: CalendarEvent[],
  ready = true,
): CalendarEventsSnapshot => ({
  events,
  ready,
  error: undefined,
  revision: "r",
  rejectedCounts: {
    "invalid-identity": 0,
    "invalid-start": 0,
    "invalid-end": 0,
    "reversed-range": 0,
    "invalid-date-range": 0,
  },
  counts: {
    queriedSyncedTimed: events.length,
    queriedSyncedDateOnly: 0,
    queriedPersonal: 0,
    accepted: events.length,
    filtered: 0,
  },
})

const mockedSource = jest.mocked(useCalendarEventsSnapshot)
type RecordedSink = { mock: { calls: readonly (readonly [string])[] } }
const sentUids = (setSnapshot: RecordedSink) =>
  setSnapshot.mock.calls.map(([json]) =>
    (JSON.parse(json) as WidgetSnapshotV1).events.map((e) => e.uid),
  )

let appStateListeners: ((state: AppStateStatus) => void)[] = []
const emitAppState = (state: AppStateStatus) =>
  appStateListeners.forEach((listener) => listener(state))

beforeEach(() => {
  mockDisplayZone.value = "Europe/Paris"
  jest.useFakeTimers({ now: NOW })
  jest.mocked(useChecklistProgress).mockReturnValue(new Map())
  jest.mocked(useExamEventUids).mockReturnValue(new Set())
  appStateListeners = []
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    appStateListeners.push(listener as (state: AppStateStatus) => void)
    return { remove: jest.fn() }
  })
})

afterEach(async () => {
  jest.useRealTimers()
  jest.restoreAllMocks()
  await i18n.changeLanguage("en")
})

async function mount(events: CalendarEvent[], ready = true) {
  const setSnapshot = jest.fn((_json: string) => Promise.resolve())
  mockedSource.mockReturnValue(source(events, ready))
  const hook = await renderHook(() =>
    useWidgetSnapshotSync({ sink: { setSnapshot } }),
  )
  return { setSnapshot, hook }
}

describe("useWidgetSnapshotSync", () => {
  it("waits for the first reads before publishing anything", async () => {
    const { setSnapshot } = await mount([timed("a", 1, 2)], false)
    await act(() => jest.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS * 2))
    expect(setSnapshot).not.toHaveBeenCalled()
  })

  it("reads the day-anchored window from the events-source seam and publishes once", async () => {
    const { setSnapshot } = await mount([timed("a", 1, 2)])
    const range = mockedSource.mock.calls[0]?.[0]
    expect(range?.from).toEqual(new Date("2026-12-10T23:00:00.000Z"))
    expect(range?.to).toEqual(new Date("2026-12-19T23:00:00.000Z"))
    expect(range?.civilFromDay).toBe("2026-12-11")
    expect(range?.civilToDay).toBe("2026-12-20")
    await act(() => jest.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS))
    expect(sentUids(setSnapshot)).toEqual([["a"]])
    const sent = JSON.parse(
      setSnapshot.mock.calls[0]?.[0] ?? "{}",
    ) as WidgetSnapshotV1
    expect(sent).toMatchObject({ version: 1, timeZone: "Europe/Paris" })
  })

  it("does not republish a re-render that draws the same widget", async () => {
    const { setSnapshot, hook } = await mount([timed("a", 1, 2)])
    await act(() => jest.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS))
    mockedSource.mockReturnValue(source([timed("a", 1, 2)]))
    await hook.rerender({})
    await act(() => jest.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS))
    expect(setSnapshot).toHaveBeenCalledTimes(1)
  })

  it("republishes without an event the seam stops returning (hidden or deleted)", async () => {
    const { setSnapshot, hook } = await mount([
      timed("a", 1, 2),
      timed("b", 2, 3),
    ])
    await act(() => jest.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS))
    mockedSource.mockReturnValue(source([timed("b", 2, 3)]))
    await hook.rerender({})
    await act(() => jest.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS))
    expect(sentUids(setSnapshot)).toEqual([["a", "b"], ["b"]])
  })

  it("keeps the published widget when a read fails (no wipe on a user_calendars error)", async () => {
    const { setSnapshot, hook } = await mount([timed("a", 1, 2)])
    await act(() => jest.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS))
    // A failed user_calendars read filters every event out but stays ready.
    mockedSource.mockReturnValue({
      ...source([]),
      error: new Error("busy"),
    })
    await hook.rerender({})
    await act(() => {
      emitAppState("background")
      jest.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS * 2)
    })
    expect(sentUids(setSnapshot)).toEqual([["a"]])
  })

  it("asks checklist progress and exam flags for exactly the published uids", async () => {
    await mount([timed("b", 2, 3), timed("ended", -2, -1), timed("a", 1, 2)])
    expect(jest.mocked(useChecklistProgress)).toHaveBeenLastCalledWith([
      "a",
      "b",
    ])
    expect(jest.mocked(useExamEventUids)).toHaveBeenLastCalledWith(["a", "b"])
  })

  it("flushes the pending snapshot when the app leaves the foreground", async () => {
    const { setSnapshot } = await mount([timed("a", 1, 2)])
    await act(() => emitAppState("background"))
    expect(sentUids(setSnapshot)).toEqual([["a"]])
  })

  it("moves the read window forward on background-to-active across days, not on inactive blips", async () => {
    await mount([timed("a", 1, 2)])
    const initialFrom = mockedSource.mock.lastCall?.[0].from

    // Returning from an inactive overlay on the same day does not advance `now`.
    jest.setSystemTime(new Date(NOW.getTime() + 60_000))
    await act(() => {
      emitAppState("inactive")
      emitAppState("active")
    })
    expect(mockedSource.mock.lastCall?.[0].from).toEqual(initialFrom)

    const later = new Date(NOW.getTime() + 26 * 3_600_000)
    jest.setSystemTime(later)
    await act(() => {
      emitAppState("background")
      emitAppState("active")
    })
    expect(mockedSource.mock.lastCall?.[0].from).toEqual(
      new Date("2026-12-11T23:00:00.000Z"),
    )
  })

  it("republishes when the display time zone changes", async () => {
    const { setSnapshot, hook } = await mount([timed("a", 1, 2)])
    await act(() => jest.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS))
    mockDisplayZone.value = "America/Montreal"
    await hook.rerender({})
    await act(() => jest.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS))
    const zones = setSnapshot.mock.calls.map(
      ([json]) => (JSON.parse(json) as WidgetSnapshotV1).timeZone,
    )
    expect(zones).toEqual(["Europe/Paris", "America/Montreal"])
  })

  it("republishes in the new language when the app language changes", async () => {
    const { setSnapshot } = await mount([timed("a", 1, 2)])
    await act(() => jest.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS))
    // Same events: only the locale differs, and the widget copy follows it.
    await act(() => i18n.changeLanguage("fr"))
    await act(() => jest.advanceTimersByTime(WIDGET_PUBLISH_DEBOUNCE_MS))
    const sent = setSnapshot.mock.calls.map(
      ([json]) => JSON.parse(json) as WidgetSnapshotV1,
    )
    expect(sent.map((snapshot) => snapshot.locale)).toEqual(["en", "fr"])
    expect(sent.map((snapshot) => snapshot.events.map((e) => e.uid))).toEqual([
      ["a"],
      ["a"],
    ])
  })
})
