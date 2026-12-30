import { act, renderHook } from "@testing-library/react-native"
import { useRouter } from "expo-router"
import { AppState, type AppStateStatus } from "react-native"

import {
  type CalendarEvent,
  type DateRange,
  eventRoute,
  useCalendarEventsSnapshot,
} from "@/features/calendar/data"
import { intersectsRange } from "@/features/calendar/data/events"
import { useNotificationPermissionStatus } from "@/features/notifications/data"
import { recordUnknownError } from "@/firebase"
import i18n from "@/i18n"

import {
  cancelClassReminder,
  ensureClassReminderChannel,
  getInitialClassReminderResponse,
  listScheduledClassReminderIds,
  type NotificationResponse,
  onClassReminderResponse,
  scheduleClassReminder,
} from "./native"
import { updateClassReminderPrefs } from "./prefs"
import {
  cancelAllClassReminders,
  resetClassReminderRuntimeState,
  settleClassReminderRuntime,
  useClassReminderTapRouting,
  useClassRemindersDisabledSync,
  useClassRemindersSync,
} from "./runtime"
import { useExamEventUids } from "./sources"
import { CLASS_REMINDER_DEFAULTS } from "./types"

jest.mock("@/features/class-marks/data", () =>
  jest.requireActual<object>("@/test-support/class-marks"),
)
jest.mock("expo-router", () => ({ useRouter: jest.fn() }))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
jest.mock("@/features/calendar/data", () => ({
  ...jest.requireActual("@/features/calendar/data"),
  useCalendarEventsSnapshot: jest.fn(),
}))
jest.mock("@/features/hidden-events/data", () => ({
  useHiddenEvents: () => ({ uidHiddenEvents: [], namedHiddenEvents: [] }),
}))
jest.mock("@/features/notifications/data", () => ({
  useNotificationPermissionStatus: jest.fn(),
}))
jest.mock("@/features/settings/prefs", () => ({
  useDisplayZone: () => "Europe/Paris",
}))
jest.mock("./sources", () => ({
  useUncheckedChecklistItems: () => ({ byEventUid: new Map(), ready: true }),
  useExamEventUids: jest.fn(() => ({ uids: new Set(), ready: true })),
}))
jest.mock("./native", () => ({
  ...jest.requireActual("./native"),
  cancelClassReminder: jest.fn(() => Promise.resolve()),
  ensureClassReminderChannel: jest.fn(() => Promise.resolve()),
  getInitialClassReminderResponse: jest.fn(() => Promise.resolve(null)),
  installClassReminderPresentation: jest.fn(),
  listScheduledClassReminderIds: jest.fn(() => Promise.resolve([])),
  onClassReminderResponse: jest.fn(() => () => {}),
  scheduleClassReminder: jest.fn(() => Promise.resolve()),
}))

const NOW = new Date("2026-12-14T07:00:00+01:00")
const mockSnapshot = jest.mocked(useCalendarEventsSnapshot)
const mockPermission = jest.mocked(useNotificationPermissionStatus)
const mockList = jest.mocked(listScheduledClassReminderIds)
const mockSchedule = jest.mocked(scheduleClassReminder)
const mockCancel = jest.mocked(cancelClassReminder)

// Monday 08:00 Paris: a first-class reminder at 07:30.
const firstClass: CalendarEvent = {
  version: 1,
  identity: { source: "synced", uid: "tp" },
  id: "tp",
  title: "TP Systèmes",
  color: "#E91E63",
  location: "Salle 206",
  description: undefined,
  teachers: [],
  tags: [],
  canceled: false,
  userCalendarId: "cal-1",
  kind: "timed",
  allDay: false,
  startsAt: new Date("2026-12-14T08:00:00+01:00"),
  endsAt: new Date("2026-12-14T10:00:00+01:00"),
}

function snapshot(events: CalendarEvent[], ready: boolean) {
  return {
    events,
    ready,
    error: undefined,
    revision: ready ? "ready" : "pending",
    rejectedCounts: {},
    counts: {},
  } as unknown as ReturnType<typeof useCalendarEventsSnapshot>
}

/** Let the debounce fire and the serialized apply settle. */
async function flushApply(): Promise<void> {
  await act(async () => {
    jest.advanceTimersByTime(1_000)
    await settleClassReminderRuntime()
  })
}

let appStateListener: ((state: AppStateStatus) => void) | undefined

beforeEach(() => {
  jest.useFakeTimers({ now: NOW })
  jest.clearAllMocks()
  resetClassReminderRuntimeState()
  updateClassReminderPrefs({ ...CLASS_REMINDER_DEFAULTS, enabled: true })
  mockPermission.mockReturnValue("authorized")
  mockSnapshot.mockReturnValue(snapshot([firstClass], true))
  mockList.mockResolvedValue([])
  appStateListener = undefined
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, fn) => {
    appStateListener = fn as (state: AppStateStatus) => void
    return { remove: jest.fn() } as never
  })
})

afterEach(async () => {
  jest.useRealTimers()
  await i18n.changeLanguage("en")
})

describe("useClassRemindersSync", () => {
  it("schedules the plan once every source has loaded", async () => {
    await renderHook(() => useClassRemindersSync())
    await flushApply()
    expect(mockSchedule).toHaveBeenCalledTimes(1)
    expect(mockSchedule.mock.calls[0]![0]).toMatchObject({
      kind: "first-class",
      fireAt: new Date("2026-12-14T07:30:00+01:00"),
    })
  })

  it("reads the display zone's civil days, keeping a day +11 all-day exam", async () => {
    await renderHook(() => useClassRemindersSync())
    const range = mockSnapshot.mock.lastCall![0] as DateRange
    // Paris midnight is 23:00Z the day before: the UTC day of each bound
    // would end the window a day early.
    expect(range.civilFromDay).toBe("2026-12-14")
    expect(range.civilToDay).toBe("2026-12-26")
    const exam: CalendarEvent = {
      ...firstClass,
      identity: { source: "synced", uid: "exam" },
      id: "exam",
      title: "Partiel Réseaux",
      kind: "date-only",
      allDay: true,
      startDay: "2026-12-25",
      endDay: "2026-12-26",
      startsAt: new Date("2026-12-25T00:00:00Z"),
      endsAt: new Date("2026-12-26T00:00:00Z"),
    }
    expect(intersectsRange(exam, range)).toBe(true)
    // Without the civil bounds the same exam would be dropped.
    expect(intersectsRange(exam, { from: range.from, to: range.to })).toBe(
      false,
    )
  })

  it("cancels nothing while the events are only half loaded", async () => {
    mockSnapshot.mockReturnValue(snapshot([], false))
    mockList.mockResolvedValue(["tc-class-reminder:kept"])
    await renderHook(() => useClassRemindersSync())
    await flushApply()
    expect(mockList).not.toHaveBeenCalled()
    expect(mockCancel).not.toHaveBeenCalled()
  })

  it("cancels nothing when the events snapshot reports a read error", async () => {
    // A failed user_calendars read empties the snapshot but leaves it ready:
    // reconciling that empty plan would cancel every scheduled reminder.
    mockSnapshot.mockReturnValue({
      ...snapshot([], true),
      error: new Error("busy"),
    })
    mockList.mockResolvedValue(["tc-class-reminder:kept"])
    await renderHook(() => useClassRemindersSync())
    await flushApply()
    expect(mockList).not.toHaveBeenCalled()
    expect(mockCancel).not.toHaveBeenCalled()
    expect(mockSchedule).not.toHaveBeenCalled()
  })

  it("reads server-typed exams over the same instant and civil window", async () => {
    await renderHook(() => useClassRemindersSync())
    expect(jest.mocked(useExamEventUids)).toHaveBeenLastCalledWith({
      fromIso: "2026-12-13T23:00:00.000Z",
      toIso: "2026-12-25T23:00:00.000Z",
      fromDay: "2026-12-14",
      toDay: "2026-12-26",
    })
  })

  it("applies nothing while the permission is still unknown", async () => {
    mockPermission.mockReturnValue("unknown")
    updateClassReminderPrefs({ enabled: false })
    await renderHook(() => useClassRemindersSync())
    await flushApply()
    expect(mockList).not.toHaveBeenCalled()
  })

  it("cancels every pending reminder once switched off", async () => {
    updateClassReminderPrefs({ enabled: false })
    mockList.mockResolvedValue(["tc-class-reminder:a"])
    await renderHook(() => useClassRemindersSync())
    await flushApply()
    expect(mockCancel).toHaveBeenCalledWith("tc-class-reminder:a")
    expect(mockSchedule).not.toHaveBeenCalled()
  })

  it("re-plans from a fresh clock at apply time", async () => {
    await renderHook(() => useClassRemindersSync())
    // The 07:30 reminder went by between the render and the apply.
    jest.setSystemTime(new Date("2026-12-14T07:40:00+01:00"))
    await flushApply()
    expect(mockSchedule).not.toHaveBeenCalled()
  })

  it("retries a failed reconcile when the app returns to the foreground", async () => {
    mockList.mockRejectedValueOnce(new Error("native failure"))
    await renderHook(() => useClassRemindersSync())
    await flushApply()
    expect(recordUnknownError).toHaveBeenCalledWith(
      expect.any(Error),
      "class-reminders/reconcile",
    )
    expect(mockSchedule).not.toHaveBeenCalled()

    jest.setSystemTime(new Date("2026-12-14T07:05:00+01:00"))
    await act(async () => {
      appStateListener?.("active")
    })
    await flushApply()
    expect(mockSchedule).toHaveBeenCalledTimes(1)
  })

  it("does not re-apply an unchanged plan on the next foreground", async () => {
    await renderHook(() => useClassRemindersSync())
    await flushApply()
    jest.setSystemTime(new Date("2026-12-14T07:05:00+01:00"))
    await act(async () => {
      appStateListener?.("active")
    })
    await flushApply()
    expect(mockList).toHaveBeenCalledTimes(1)
  })

  it("re-localizes the Android channel when the language changes", async () => {
    const mockChannel = jest.mocked(ensureClassReminderChannel)
    await renderHook(() => useClassRemindersSync())
    expect(mockChannel).toHaveBeenLastCalledWith({
      name: "Class reminders",
      description: expect.any(String),
    })

    await act(() => i18n.changeLanguage("fr"))
    expect(mockChannel).toHaveBeenLastCalledWith({
      name: "Rappels de cours",
      description: expect.stringContaining("avant vos cours"),
    })
    // A language change re-plans the same reminders: only the channel moved.
    expect(mockChannel).toHaveBeenCalledTimes(2)
  })

  it("creates no notification channel before the opt-in", async () => {
    updateClassReminderPrefs({ enabled: false })
    await renderHook(() => useClassRemindersSync())
    await act(() => i18n.changeLanguage("fr"))
    await flushApply()
    expect(ensureClassReminderChannel).not.toHaveBeenCalled()
  })
})

describe("useClassRemindersDisabledSync", () => {
  it("cancels scheduled reminders without subscribing to calendar or exam live queries", async () => {
    mockList.mockResolvedValue(["tc-class-reminder:stale"])
    await renderHook(() => useClassRemindersDisabledSync())
    await flushApply()
    expect(mockSnapshot).not.toHaveBeenCalled()
    expect(useExamEventUids).not.toHaveBeenCalled()
    expect(mockCancel).toHaveBeenCalledWith("tc-class-reminder:stale")
    expect(mockSchedule).not.toHaveBeenCalled()
  })

  it("does nothing while OS permission is still unknown", async () => {
    mockPermission.mockReturnValue("unknown")
    mockList.mockResolvedValue(["tc-class-reminder:kept"])
    await renderHook(() => useClassRemindersDisabledSync())
    await flushApply()
    expect(mockList).not.toHaveBeenCalled()
    expect(mockCancel).not.toHaveBeenCalled()
  })

  it("retries cancellation on foreground after a failed native listing or cancellation", async () => {
    mockList.mockRejectedValueOnce(new Error("native list failure"))
    await renderHook(() => useClassRemindersDisabledSync())
    await flushApply()
    expect(mockSnapshot).not.toHaveBeenCalled()
    expect(useExamEventUids).not.toHaveBeenCalled()
    expect(recordUnknownError).toHaveBeenCalledWith(
      expect.any(Error),
      "class-reminders/reconcile",
    )
    expect(mockCancel).not.toHaveBeenCalled()

    // Listing recovers, but cancellation fails transiently once.
    mockList.mockResolvedValue(["tc-class-reminder:stale"])
    mockCancel.mockRejectedValueOnce(new Error("native cancel failure"))
    await act(async () => {
      appStateListener?.("active")
    })
    await flushApply()
    expect(mockCancel).toHaveBeenCalledTimes(1)
    expect(recordUnknownError).toHaveBeenCalledTimes(2)

    // Next foreground retries and succeeds; further foregrounds are no-ops.
    await act(async () => {
      appStateListener?.("active")
    })
    await flushApply()
    expect(mockCancel).toHaveBeenCalledTimes(2)
    expect(mockCancel).toHaveBeenLastCalledWith("tc-class-reminder:stale")

    const listCallsAfterSuccess = mockList.mock.calls.length
    await act(async () => {
      appStateListener?.("active")
    })
    await flushApply()
    expect(mockList).toHaveBeenCalledTimes(listCallsAfterSuccess)
  })

  it("retries a failed cancellation on the fallback timer even without backgrounding", async () => {
    mockList.mockRejectedValueOnce(new Error("native failure"))
    await renderHook(() => useClassRemindersDisabledSync())
    await flushApply()
    expect(mockCancel).not.toHaveBeenCalled()

    mockList.mockResolvedValue(["tc-class-reminder:stale"])
    await act(async () => {
      jest.advanceTimersByTime(15 * 60_000)
      await settleClassReminderRuntime()
    })
    expect(mockCancel).toHaveBeenCalledWith("tc-class-reminder:stale")

    const listCallsAfterSuccess = mockList.mock.calls.length
    await act(async () => {
      jest.advanceTimersByTime(15 * 60_000)
      await settleClassReminderRuntime()
    })
    expect(mockList).toHaveBeenCalledTimes(listCallsAfterSuccess)
  })
})

describe("cancelAllClassReminders", () => {
  it("runs after an in-flight reconcile, so nothing it scheduled survives the reset", async () => {
    let releaseSchedule: () => void = () => undefined
    mockSchedule.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          releaseSchedule = resolve
        }),
    )
    const hook = await renderHook(() => useClassRemindersSync())
    // The debounce fires: the reconcile is now blocked inside schedule().
    await act(async () => {
      jest.advanceTimersByTime(1_000)
    })
    expect(mockSchedule).toHaveBeenCalledTimes(1)
    const scheduledId = mockSchedule.mock.calls[0]![0].id

    // The environment reset unmounts the runtime, then cancels.
    await hook.unmount()
    const cancelled = cancelAllClassReminders()
    await act(async () => {
      await Promise.resolve()
    })
    expect(mockCancel).not.toHaveBeenCalled()

    mockList.mockResolvedValue([scheduledId])
    releaseSchedule()
    await cancelled
    expect(mockCancel).toHaveBeenCalledWith(scheduledId)
  })

  it("re-applies the full plan on the next trigger after a cancel-all", async () => {
    await renderHook(() => useClassRemindersSync())
    await flushApply()
    expect(mockSchedule).toHaveBeenCalledTimes(1)

    await cancelAllClassReminders()
    jest.setSystemTime(new Date("2026-12-14T07:05:00+01:00"))
    await act(async () => {
      appStateListener?.("active")
    })
    await flushApply()
    // Unchanged plan content, but the OS no longer holds it.
    expect(mockSchedule).toHaveBeenCalledTimes(2)
  })

  it("rejects when the OS list fails, without wedging later applies", async () => {
    mockList.mockRejectedValueOnce(new Error("native failure"))
    await expect(cancelAllClassReminders()).rejects.toThrow("native failure")

    await renderHook(() => useClassRemindersSync())
    await flushApply()
    expect(mockSchedule).toHaveBeenCalledTimes(1)
  })
})

describe("useClassReminderTapRouting", () => {
  const push = jest.fn()
  const navigate = jest.fn()

  function response(identifier: string, data: unknown): NotificationResponse {
    return {
      notification: {
        date: 1_765_695_000_000,
        request: { identifier, content: { data } },
      },
    } as unknown as NotificationResponse
  }
  const classTap = response("tc-class-reminder:first-class:tp:1:x", {
    source: "tc-class-reminder",
    target: { kind: "event", uid: "tp" },
  })

  let listener: ((r: NotificationResponse) => void) | undefined

  beforeEach(() => {
    jest.mocked(useRouter).mockReturnValue({ push, navigate } as never)
    jest.mocked(getInitialClassReminderResponse).mockResolvedValue(null)
    listener = undefined
    jest.mocked(onClassReminderResponse).mockImplementation((fn) => {
      listener = fn
      return () => {}
    })
  })

  it("opens the class details and the briefing opens Home", async () => {
    await renderHook(() => useClassReminderTapRouting())
    await act(async () => {
      listener?.(classTap)
      listener?.(
        response("tc-class-reminder:briefing:2026-12-15:1:y", {
          source: "tc-class-reminder",
          target: { kind: "home" },
        }),
      )
    })
    expect(push).toHaveBeenCalledWith(eventRoute({ uid: "tp" }))
    expect(navigate).toHaveBeenCalledWith("/")
  })

  it("navigates once when the cold-start read and the listener see one tap", async () => {
    jest.mocked(getInitialClassReminderResponse).mockResolvedValue(classTap)
    await renderHook(() => useClassReminderTapRouting())
    await act(async () => {
      listener?.(classTap)
      await Promise.resolve()
    })
    expect(push).toHaveBeenCalledTimes(1)
  })

  it("ignores taps on FCM and other notifications", async () => {
    await renderHook(() => useClassReminderTapRouting())
    await act(async () => {
      listener?.(
        response("0:1765695000%abcdef", {
          action: "calendar_changed",
          payload: "{}",
        }),
      )
      listener?.(
        response("tc-class-reminder:spoof", { source: "other", target: {} }),
      )
    })
    expect(push).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })
})
