import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react-native"
import { AccessibilityInfo, StyleSheet } from "react-native"
import { cancelAnimation, withTiming } from "react-native-reanimated"

import { haptics } from "@/design"
import type { CalendarSyncOutcome } from "@/features/calendar/data"
import { useReducedMotion } from "@/hooks/use-reduced-motion"
import { usePlatform } from "@/test-support/platform"

import {
  CalendarRefreshBar,
  CalendarRefreshUpdatedPill,
} from "./calendar-refresh-feedback"
import {
  CALENDAR_REFRESH_FEEDBACK_MS,
  useManualCalendarRefresh,
} from "./use-manual-calendar-refresh"

jest.mock("@/hooks/use-reduced-motion", () => ({
  useReducedMotion: jest.fn(() => false),
}))

jest.mock("@/design/haptics", () => ({
  haptics: { selection: jest.fn(), success: jest.fn() },
}))

const mockUseReducedMotion = jest.mocked(useReducedMotion)
const announceOptions = jest.spyOn(
  AccessibilityInfo,
  "announceForAccessibilityWithOptions",
)

beforeEach(() => {
  mockUseReducedMotion.mockReturnValue(false)
  jest.mocked(haptics.selection).mockClear()
  jest.mocked(withTiming).mockClear()
  jest.mocked(cancelAnimation).mockClear()
  announceOptions.mockClear()
})

afterEach(() => {
  jest.useRealTimers()
})

describe("CalendarRefreshBar", () => {
  it("renders nothing when inactive", async () => {
    await render(<CalendarRefreshBar active={false} />)
    expect(screen.queryByTestId("calendar-refresh-bar")).toBeNull()
  })

  it("pins a non-blocking 3px indeterminate progress bar at the top edge", async () => {
    await render(<CalendarRefreshBar active />)

    const bar = screen.getByTestId("calendar-refresh-bar")
    expect(bar.props.pointerEvents).toBe("none")
    expect(bar.props.accessibilityRole).toBe("progressbar")
    expect(bar.props.accessibilityLabel).toBe("Refreshing your calendar")
    expect(bar.props.accessibilityState).toEqual({ busy: true })
    expect(StyleSheet.flatten(bar.props.style)).toMatchObject({
      position: "absolute",
      top: 0,
      height: 3,
    })

    expect(
      screen.getByTestId("calendar-refresh-bar-indicator"),
    ).toBeOnTheScreen()
    expect(screen.queryByTestId("calendar-refresh-bar-static")).toBeNull()
    expect(withTiming).toHaveBeenCalled()

    await fireEvent(bar, "layout", {
      nativeEvent: { layout: { width: 400, height: 3 } },
    })
    expect(
      screen.getByTestId("calendar-refresh-bar-indicator"),
    ).toBeOnTheScreen()
  })

  it("renders a static hairline and skips sweep animation under Reduce Motion", async () => {
    mockUseReducedMotion.mockReturnValue(true)
    await render(<CalendarRefreshBar active />)

    expect(screen.getByTestId("calendar-refresh-bar")).toBeOnTheScreen()
    expect(screen.getByTestId("calendar-refresh-bar-static")).toBeOnTheScreen()
    expect(screen.queryByTestId("calendar-refresh-bar-indicator")).toBeNull()
    expect(withTiming).not.toHaveBeenCalled()
    expect(cancelAnimation).toHaveBeenCalled()
  })
})

describe.each(["ios", "android"] as const)(
  "CalendarRefreshUpdatedPill on %s",
  (platform) => {
    usePlatform(platform)

    it("renders nothing when noticeKey is null", async () => {
      await render(<CalendarRefreshUpdatedPill noticeKey={null} />)
      expect(screen.queryByTestId("calendar-refresh-updated")).toBeNull()
    })

    it("shows the confirmation pill with platform-appropriate announcement", async () => {
      await render(<CalendarRefreshUpdatedPill noticeKey={1} />)

      const pill = screen.getByTestId("calendar-refresh-updated")
      expect(pill.props.pointerEvents).toBe("none")
      expect(screen.getByText("Calendar updated")).toBeOnTheScreen()

      const content = screen.getByTestId("calendar-refresh-updated-content")
      expect(content.props.accessibilityLabel).toBe("Calendar updated")
      if (platform === "ios") {
        expect(announceOptions).toHaveBeenCalledWith("Calendar updated", {
          queue: true,
        })
        expect(content.props.accessibilityLiveRegion).toBeUndefined()
      } else {
        expect(announceOptions).not.toHaveBeenCalled()
        expect(content.props.accessibilityLiveRegion).toBe("polite")
      }
    })
  },
)

describe("useManualCalendarRefresh", () => {
  it("tracks manual refresh, fires a light haptic, and auto-dismisses the pill on success", async () => {
    jest.useFakeTimers()
    let resolveSync!: (outcome: CalendarSyncOutcome) => void
    const sync = jest.fn(
      () =>
        new Promise<CalendarSyncOutcome>((resolve) => {
          resolveSync = resolve
        }),
    )

    const { result } = await renderHook(() =>
      useManualCalendarRefresh({ sync, isSyncing: false }),
    )

    expect(result.current.isRefreshing).toBe(false)
    expect(result.current.updatedNoticeKey).toBeNull()

    await act(async () => {
      result.current.triggerRefresh()
    })
    expect(sync).toHaveBeenCalledTimes(1)
    expect(result.current.isRefreshing).toBe(true)
    expect(result.current.updatedNoticeKey).toBeNull()

    // Duplicate taps while in flight are ignored.
    await act(async () => {
      result.current.triggerRefresh()
    })
    expect(sync).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveSync({
        status: "events-ready",
        metadata: "current",
        received: new Set(),
      })
    })
    expect(result.current.isRefreshing).toBe(false)
    expect(result.current.updatedNoticeKey).toBe(1)
    expect(haptics.selection).toHaveBeenCalledTimes(1)

    await act(async () => {
      jest.advanceTimersByTime(CALENDAR_REFRESH_FEEDBACK_MS)
    })
    expect(result.current.updatedNoticeKey).toBeNull()
  })

  it.each<CalendarSyncOutcome>([
    { status: "failed", reason: "remote-read" },
    { status: "failed", reason: "event-write" },
    { status: "events-ready", metadata: "stale", received: new Set() },
    { status: "no-calendars" },
  ])(
    "does not trigger success haptic or pill when sync settles with %o",
    async (outcome) => {
      const sync = jest.fn().mockResolvedValue(outcome)
      const { result } = await renderHook(() =>
        useManualCalendarRefresh({ sync, isSyncing: false }),
      )

      await act(async () => {
        result.current.triggerRefresh()
      })

      expect(result.current.isRefreshing).toBe(false)
      expect(result.current.updatedNoticeKey).toBeNull()
      expect(haptics.selection).not.toHaveBeenCalled()
    },
  )

  it("never flashes the confirmation pill when isSyncing flips without a manual trigger", async () => {
    const sync = jest.fn()
    const { result, rerender } = await renderHook(
      ({ isSyncing }: { isSyncing: boolean }) =>
        useManualCalendarRefresh({ sync, isSyncing }),
      { initialProps: { isSyncing: true } },
    )

    expect(result.current.isRefreshing).toBe(true)
    expect(result.current.updatedNoticeKey).toBeNull()

    await rerender({ isSyncing: false })
    expect(result.current.isRefreshing).toBe(false)
    expect(result.current.updatedNoticeKey).toBeNull()
    expect(haptics.selection).not.toHaveBeenCalled()
  })
})
