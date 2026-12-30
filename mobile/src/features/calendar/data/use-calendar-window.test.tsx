import { act, renderHook } from "@testing-library/react-native"

import { subscribeToTableChanges } from "@/db"
import { recordError } from "@/firebase"

import type { CalendarWindowRead } from "./calendar-window-store"
import { selectPageEvents } from "./calendar-window-store"
import { epochDayOfKey } from "./epoch-day"
import { pageIndexOfDay, type PageSpace } from "./page-index"
import { useCalendarWindow } from "./use-calendar-window"

const mockRead = jest.fn()
const mockReadChecklists = jest.fn()
const mockUnsubscribeCalendar = jest.fn()
const mockUnsubscribeChecklist = jest.fn()

jest.mock("@/db", () => ({
  calendarEvents: { table: "calendar_events" },
  personalEvents: { table: "personal_events" },
  dateMarks: { table: "date_marks" },
  checklistItems: { table: "checklist_items" },
  userCalendars: { table: "user_calendars" },
  subscribeToTableChanges: jest.fn(),
}))
jest.mock("./calendar-window-reader", () => ({
  readCalendarWindow: (request: unknown) => mockRead(request),
  readCalendarWindowChecklists: (keys: readonly string[]) =>
    mockReadChecklists(keys),
}))
jest.mock("@/firebase", () => ({ recordError: jest.fn() }))

const mockSubscribe = subscribeToTableChanges as jest.Mock
const mockRecordError = recordError as jest.Mock
const WEEKS: PageSpace = { mode: "week", firstWeekday: 1 }
const CENTER = pageIndexOfDay(WEEKS, epochDayOfKey("2026-10-01"))

function emptyRead(): CalendarWindowRead {
  return {
    chunks: new Map(),
    visibleCalendarIds: new Set(),
    rejectedCounts: {
      "invalid-identity": 0,
      "invalid-start": 3,
      "invalid-end": 0,
      "reversed-range": 0,
      "invalid-date-range": 0,
    },
  }
}

beforeEach(() => {
  mockRead.mockReset()
  mockRead.mockResolvedValue(emptyRead())
  mockReadChecklists.mockReset()
  mockReadChecklists.mockReturnValue(new Map())
  mockSubscribe.mockReset()
  mockSubscribe
    .mockReturnValueOnce(mockUnsubscribeCalendar)
    .mockReturnValueOnce(mockUnsubscribeChecklist)
    .mockReturnValue(mockUnsubscribeCalendar)
  mockUnsubscribeCalendar.mockClear()
  mockUnsubscribeChecklist.mockClear()
  mockRecordError.mockClear()
})

describe("useCalendarWindow", () => {
  it("keeps one store per screen, isolating checklist changes from full calendar reads", async () => {
    const { result, rerender, unmount } = await renderHook(
      (props: { displayZone: string }) =>
        useCalendarWindow({ displayZone: props.displayZone, firstWeekday: 1 }),
      { initialProps: { displayZone: "UTC" } },
    )
    const store = result.current.store
    expect(mockSubscribe).toHaveBeenCalledTimes(2)
    expect(mockSubscribe.mock.calls[0]?.[0]).toHaveLength(4)
    expect(mockSubscribe.mock.calls[1]?.[0]).toHaveLength(1)

    await act(async () => {
      store.ensure(WEEKS, CENTER)
    })
    expect(mockRead).toHaveBeenCalledTimes(1)
    expect(
      selectPageEvents(result.current.snapshot, WEEKS, CENTER, {
        hiddenUids: new Set(),
        hiddenNames: new Set(),
      }).status,
    ).toBe("ready")

    await rerender({ displayZone: "Europe/Paris" })
    expect(result.current.store).toBe(store)
    expect(result.current.snapshot.displayZone).toBe("Europe/Paris")
    expect(mockRead).toHaveBeenCalledTimes(2)

    await act(async () => {
      mockSubscribe.mock.calls[0]?.[1]()
    })
    expect(mockRead).toHaveBeenCalledTimes(3)
    expect(mockRecordError).toHaveBeenCalledTimes(1)

    // Checklist table change refreshes checklists only, never re-reading calendar chunks.
    await act(async () => {
      mockSubscribe.mock.calls[1]?.[1]()
    })
    expect(mockRead).toHaveBeenCalledTimes(3)
    expect(mockReadChecklists).toHaveBeenCalledTimes(1)

    await unmount()
    expect(mockUnsubscribeCalendar).toHaveBeenCalledTimes(1)
    expect(mockUnsubscribeChecklist).toHaveBeenCalledTimes(1)
  })

  it("reads through a provided reader instead of the database reader", async () => {
    const reader = jest.fn().mockResolvedValue(emptyRead())
    const { result, unmount } = await renderHook(() =>
      useCalendarWindow({ displayZone: "UTC", firstWeekday: 1, reader }),
    )

    await act(async () => {
      result.current.store.ensure(WEEKS, CENTER)
    })
    expect(reader).toHaveBeenCalledTimes(1)
    expect(reader.mock.calls[0]?.[0]).toMatchObject({ displayZone: "UTC" })
    expect(mockRead).not.toHaveBeenCalled()
    await unmount()
  })

  it("starts a new store when the reader changes", async () => {
    const reader = jest.fn().mockResolvedValue(emptyRead())
    const { result, rerender, unmount } = await renderHook(
      (props: { reader?: typeof reader }) =>
        useCalendarWindow({
          displayZone: "UTC",
          firstWeekday: 1,
          reader: props.reader,
        }),
      { initialProps: {} },
    )
    const first = result.current.store

    await rerender({ reader })
    await act(async () => {
      result.current.store.ensure(WEEKS, CENTER)
    })

    expect(result.current.store).not.toBe(first)
    expect(reader).toHaveBeenCalledTimes(1)
    expect(mockRead).not.toHaveBeenCalled()
    await unmount()
  })
})
