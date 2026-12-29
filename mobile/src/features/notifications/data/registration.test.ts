import { onlineManager } from "@tanstack/react-query"
import { act, renderHook } from "@testing-library/react-native"
import { AppState, type AppStateStatus } from "react-native"

import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { onFcmTokenRefresh } from "@/firebase"
import i18n from "@/i18n"

import { getEffectiveLocale } from "./localization"
import {
  promptNotificationPermission,
  refreshNotificationPermission,
  useNotificationPermissionStatus,
} from "./permission"
import {
  getRegisteredFcmTokens,
  isLegacyTokenCleanupDone,
  isPendingNativeTokenDelete,
  useIsActive,
} from "./prefs"
import { useNotificationSyncRuntime } from "./registration"
import { notificationSyncRuntime } from "./runtime-instance"

jest.mock("@/features/calendar-sources/data", () => ({
  useUserCalendarsSnapshot: jest.fn(),
}))
jest.mock("@/features/settings/prefs", () => ({ useDisplayZone: jest.fn() }))
jest.mock("@/firebase", () => ({ onFcmTokenRefresh: jest.fn() }))
jest.mock("./permission", () => ({
  promptNotificationPermission: jest.fn(),
  refreshNotificationPermission: jest.fn(),
  useNotificationPermissionStatus: jest.fn(),
}))
jest.mock("./prefs", () => ({
  useIsActive: jest.fn(),
  getRegisteredFcmTokens: jest.fn(),
  isPendingNativeTokenDelete: jest.fn(),
  isLegacyTokenCleanupDone: jest.fn(),
}))
jest.mock("@/i18n", () => ({
  __esModule: true,
  default: { language: "fr", on: jest.fn(), off: jest.fn() },
}))
jest.mock("./localization", () => ({ getEffectiveLocale: jest.fn() }))
jest.mock("./runtime-instance", () => ({
  notificationSyncRuntime: {
    updateCalendars: jest.fn(),
    updateTimezone: jest.fn(),
    updateLocale: jest.fn(),
    updatePermission: jest.fn(),
    updateToken: jest.fn(),
    setActive: jest.fn(),
    foreground: jest.fn(),
    retry: jest.fn(),
    start: jest.fn(),
    dispose: jest.fn(),
  },
}))

const mockCalendars = jest.mocked(useUserCalendarsSnapshot)
const mockZone = jest.mocked(useDisplayZone)
const mockOnTokenRefresh = jest.mocked(onFcmTokenRefresh)
const mockPrompt = jest.mocked(promptNotificationPermission)
const mockRefresh = jest.mocked(refreshNotificationPermission)
const mockPermission = jest.mocked(useNotificationPermissionStatus)
const mockRegisteredTokens = jest.mocked(getRegisteredFcmTokens)
const mockPendingNativeDelete = jest.mocked(isPendingNativeTokenDelete)
const mockLegacyCleanupDone = jest.mocked(isLegacyTokenCleanupDone)
const mockLocale = jest.mocked(getEffectiveLocale)
const runtime = jest.mocked(notificationSyncRuntime)
let tokenListener: ((token: string) => void) | undefined
let appStateListener: ((state: AppStateStatus) => void) | undefined
let languageListener: (() => void) | undefined
const unsubscribeToken = jest.fn()
const removeAppState = jest.fn()

beforeEach(() => {
  jest.clearAllMocks()
  mockCalendars.mockReturnValue({ calendars: [], ready: false, revision: "p" })
  mockZone.mockReturnValue("Europe/Paris")
  mockLocale.mockReturnValue("fr")
  mockPrompt.mockResolvedValue("authorized")
  mockRefresh.mockResolvedValue("authorized")
  mockPermission.mockReturnValue("unknown")
  mockRegisteredTokens.mockReturnValue([])
  mockPendingNativeDelete.mockReturnValue(false)
  mockLegacyCleanupDone.mockReturnValue(true)
  jest.mocked(useIsActive).mockReturnValue(true)
  mockOnTokenRefresh.mockImplementation((listener) => {
    tokenListener = listener
    return unsubscribeToken
  })
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    appStateListener = listener
    return { remove: removeAppState }
  })
  jest.mocked(i18n.on).mockImplementation((_, listener) => {
    languageListener = listener as () => void
    return i18n
  })
})

afterEach(() => {
  jest.mocked(AppState.addEventListener).mockRestore()
})

const oneCalendar = {
  calendars: [{ id: "calendar-a" }] as never,
  ready: true,
  revision: "1",
}

it("owns one lifecycle runtime and feeds every current-input trigger", async () => {
  mockPermission.mockReturnValue("authorized")
  const view = await renderHook(() => useNotificationSyncRuntime())
  await act(async () => {})

  expect(mockOnTokenRefresh).toHaveBeenCalledTimes(1)
  expect(runtime.start).toHaveBeenCalledTimes(1)
  expect(runtime.updateCalendars).toHaveBeenCalledWith({
    calendars: [],
    ready: false,
    revision: "p",
  })
  expect(runtime.updateTimezone).toHaveBeenCalledWith("Europe/Paris")
  expect(runtime.updateLocale).toHaveBeenCalledWith("fr")

  tokenListener?.("rotated-token")
  expect(runtime.updateToken).toHaveBeenCalledWith("rotated-token")
  mockLocale.mockReturnValue("en")
  languageListener?.()
  expect(runtime.updateLocale).toHaveBeenLastCalledWith("en")
  appStateListener?.("background")
  expect(runtime.setActive).toHaveBeenLastCalledWith(false)
  appStateListener?.("active")
  await act(async () => {})
  expect(mockRefresh).toHaveBeenCalledTimes(1)
  expect(runtime.foreground).toHaveBeenCalledTimes(1)

  mockCalendars.mockReturnValue({
    calendars: [{ id: "calendar-b" }] as never,
    ready: true,
    revision: "2",
  })
  mockZone.mockReturnValue("Asia/Kathmandu")
  await view.rerender(undefined)
  expect(runtime.updateCalendars).toHaveBeenLastCalledWith(
    expect.objectContaining({ ready: true, revision: "2" }),
  )
  expect(runtime.updateTimezone).toHaveBeenLastCalledWith("Asia/Kathmandu")

  await view.unmount()
  expect(unsubscribeToken).toHaveBeenCalledTimes(1)
  expect(removeAppState).toHaveBeenCalledTimes(1)
  expect(runtime.dispose).toHaveBeenCalledTimes(1)
})

it("never prompts for OS permission automatically on mount, calendar import, or foreground", async () => {
  mockPermission.mockReturnValue("not_determined")
  mockRefresh.mockResolvedValue("not_determined")
  const view = await renderHook(() => useNotificationSyncRuntime())
  await act(async () => {})

  expect(mockPrompt).not.toHaveBeenCalled()
  expect(runtime.start).not.toHaveBeenCalled()

  // Importing a calendar must not trigger an unsolicited OS permission prompt.
  mockCalendars.mockReturnValue(oneCalendar)
  await view.rerender(undefined)
  await act(async () => {})
  expect(mockPrompt).not.toHaveBeenCalled()
  expect(runtime.start).not.toHaveBeenCalled()

  // Returning to the foreground refreshes status passively without prompting.
  appStateListener?.("background")
  appStateListener?.("active")
  await act(async () => {})
  expect(mockRefresh).toHaveBeenCalledTimes(1)
  expect(mockPrompt).not.toHaveBeenCalled()
  expect(runtime.start).not.toHaveBeenCalled()
  await view.unmount()
})

it.each(["unknown", "not_determined", "denied"] as const)(
  "never starts or subscribes to token refresh when permission is %s and no prior token exists",
  async (state) => {
    mockPermission.mockReturnValue(state)
    const view = await renderHook(() => useNotificationSyncRuntime())
    await act(async () => {})
    expect(runtime.updatePermission).toHaveBeenCalledWith(state)
    expect(runtime.start).not.toHaveBeenCalled()
    expect(mockOnTokenRefresh).not.toHaveBeenCalled()
    await view.unmount()
  },
)

it("starts on not_determined (Android 13+ cold-start revocation) when a registered token exists", async () => {
  mockRegisteredTokens.mockReturnValue(["prior-android-token"])
  mockPermission.mockReturnValue("not_determined")
  const view = await renderHook(() => useNotificationSyncRuntime())
  await act(async () => {})
  expect(runtime.updatePermission).toHaveBeenCalledWith("not_determined")
  expect(runtime.start).toHaveBeenCalledTimes(1)
  expect(mockOnTokenRefresh).not.toHaveBeenCalled()
  await view.unmount()
})

it("starts on denied when one-shot legacy token cleanup has not yet completed", async () => {
  mockLegacyCleanupDone.mockReturnValue(false)
  mockPermission.mockReturnValue("denied")
  const view = await renderHook(() => useNotificationSyncRuntime())
  await act(async () => {})
  expect(runtime.start).toHaveBeenCalledTimes(1)
  expect(mockOnTokenRefresh).not.toHaveBeenCalled()
  await view.unmount()
})

it("refreshes OS permission before resuming foreground drain so revoked settings cannot upload", async () => {
  mockPermission.mockReturnValue("authorized")
  mockRefresh.mockResolvedValueOnce("denied")
  const view = await renderHook(() => useNotificationSyncRuntime())
  await act(async () => {})
  runtime.updatePermission.mockClear()
  runtime.foreground.mockClear()

  appStateListener?.("active")
  await act(async () => {})

  expect(runtime.updatePermission).toHaveBeenCalledWith("denied")
  expect(runtime.foreground).toHaveBeenCalledTimes(1)
  expect(runtime.updatePermission.mock.invocationCallOrder[0]!).toBeLessThan(
    runtime.foreground.mock.invocationCallOrder[0]!,
  )
  await view.unmount()
})

it("starts on denied ONLY when a previously registered token must be unsubscribed", async () => {
  mockRegisteredTokens.mockReturnValue(["prior-fcm-token"])
  const view = await renderHook(() => useNotificationSyncRuntime())
  appStateListener?.("background")
  expect(runtime.start).not.toHaveBeenCalled()

  mockPermission.mockReturnValue("denied")
  await view.rerender(undefined)
  expect(runtime.updatePermission).toHaveBeenLastCalledWith("denied")
  expect(runtime.start).toHaveBeenCalledTimes(1)
  expect(mockOnTokenRefresh).not.toHaveBeenCalled()
  expect(runtime.foreground).not.toHaveBeenCalled()
  expect(runtime.setActive.mock.invocationCallOrder.at(-1)).toBeLessThan(
    runtime.start.mock.invocationCallOrder[0]!,
  )

  mockPermission.mockReturnValue("authorized")
  await view.rerender(undefined)
  expect(runtime.updatePermission).toHaveBeenLastCalledWith("authorized")
  expect(runtime.start).toHaveBeenCalledTimes(2)
  expect(mockOnTokenRefresh).toHaveBeenCalledTimes(1)
  await view.unmount()
})

// Regression (G3-M15): a sync that failed or waited offline only resumed at the
// next foreground; it now resumes when the network returns.
it("retries the sync when the network comes back, and stops listening on unmount", async () => {
  onlineManager.setOnline(true)
  const { unmount } = await renderHook(() => useNotificationSyncRuntime())
  await act(async () => onlineManager.setOnline(false))
  expect(runtime.retry).not.toHaveBeenCalled()
  await act(async () => onlineManager.setOnline(true))
  expect(runtime.retry).toHaveBeenCalledTimes(1)
  await act(async () => onlineManager.setOnline(true))
  expect(runtime.retry).toHaveBeenCalledTimes(1)

  await unmount()
  await act(async () => onlineManager.setOnline(false))
  await act(async () => onlineManager.setOnline(true))
  expect(runtime.retry).toHaveBeenCalledTimes(1)
})

it("never forwards a failed user_calendars read (no unsubscribe-all POST)", async () => {
  mockPermission.mockReturnValue("authorized")
  mockCalendars.mockReturnValue(oneCalendar)
  const view = await renderHook(() => useNotificationSyncRuntime())
  await act(async () => {})
  expect(runtime.updateCalendars).toHaveBeenCalledTimes(1)
  expect(runtime.updateCalendars).toHaveBeenLastCalledWith(oneCalendar)

  // A transient SQLite failure reads as a "ready" empty list: forwarding it
  // would sync `calendarIds: []` and unsubscribe the device from every push.
  mockCalendars.mockReturnValue({
    calendars: [],
    ready: true,
    error: new Error("busy"),
    revision: "error",
  })
  await view.rerender(undefined)
  expect(runtime.updateCalendars).toHaveBeenCalledTimes(1)
  expect(runtime.updateCalendars).not.toHaveBeenCalledWith(
    expect.objectContaining({ ready: true, calendars: [] }),
  )

  // The next clean read resumes normal forwarding.
  const recovered = { ...oneCalendar, revision: "3" }
  mockCalendars.mockReturnValue(recovered)
  await view.rerender(undefined)
  expect(runtime.updateCalendars).toHaveBeenLastCalledWith(recovered)
  await view.unmount()
})

it("refreshes OS permission on foreground without prompting even when undecided or denied", async () => {
  mockCalendars.mockReturnValue(oneCalendar)
  mockPermission.mockReturnValue("not_determined")
  mockRefresh.mockResolvedValueOnce("not_determined")
  const view = await renderHook(() => useNotificationSyncRuntime())
  await act(async () => {})

  appStateListener?.("background")
  appStateListener?.("active")
  await act(async () => {})
  expect(mockRefresh).toHaveBeenCalledTimes(1)
  expect(mockPrompt).not.toHaveBeenCalled()

  mockPermission.mockReturnValue("denied")
  mockRefresh.mockResolvedValueOnce("denied")
  await view.rerender(undefined)
  appStateListener?.("active")
  await act(async () => {})
  expect(mockRefresh).toHaveBeenCalledTimes(2)
  expect(mockPrompt).not.toHaveBeenCalled()

  await view.unmount()
})

it("does not consume token refreshes with only a local permission grant", async () => {
  mockPermission.mockReturnValue("authorized")
  jest.mocked(useIsActive).mockReturnValue(false)
  const view = await renderHook(() => useNotificationSyncRuntime())
  expect(mockOnTokenRefresh).not.toHaveBeenCalled()
  jest.mocked(useIsActive).mockReturnValue(true)
  await view.rerender(undefined)
  expect(mockOnTokenRefresh).toHaveBeenCalledTimes(1)
  await view.unmount()
})
