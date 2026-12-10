import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native"
import { router } from "expo-router"
import { Dimensions, Platform, StyleSheet } from "react-native"

import type { ActivityLog, ActivityState } from "@/features/activity/data"
import i18n from "@/i18n"
import { usePlatform } from "@/test-support/platform"
import { Colors, Spacing, TypeRamp } from "@/theme"

import { buildActivitySections } from "./activity-items"
import { ActivityScreen } from "./activity-screen"

const mockUseActivityLogs = jest.fn()
const mockUseActivityState = jest.fn()
const mockUseActivityScreenRefresh = jest.fn()
const mockScreenRefresh = jest.fn()
const mockLoadOlderPage = jest.fn()
const mockMarkActivityReadFromCache = jest.fn()
const mockMarkActivityRead = jest.fn()

jest.mock("@/features/activity/data", () => {
  const actual = jest.requireActual("@/features/activity/data")
  return {
    ...actual,
    useActivityLogs: () => mockUseActivityLogs(),
    useActivityState: () => mockUseActivityState(),
    useActivityScreenRefresh: () => mockUseActivityScreenRefresh(),
    loadOlderPage: (...args: unknown[]) => mockLoadOlderPage(...args),
    markActivityReadFromCache: (...args: unknown[]) =>
      mockMarkActivityReadFromCache(...args),
    markActivityRead: (...args: unknown[]) => mockMarkActivityRead(...args),
  }
})

const mockIsFocused = jest.fn(() => true)

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Stack: { Screen: () => null },
  useIsFocused: () => mockIsFocused(),
}))

const event = (uid: string, overrides = {}) => ({
  uid,
  title: `Event ${uid}`,
  startsAt: "2026-08-30T10:00:00.000Z",
  endsAt: "2026-08-30T11:00:00.000Z",
  location: "Room A",
  ...overrides,
})

const populatedLog = (overrides: Partial<ActivityLog> = {}): ActivityLog => ({
  id: "log-1",
  calendarId: "calendar-1",
  calendarName: "Computer Science",
  createdAt: new Date("2026-08-30T12:00:00.000Z"),
  updatedAt: new Date("2026-08-30T12:00:00.000Z"),
  change: {
    newItems: [event("new")],
    changedItems: [
      {
        previousItem: event("changed-old", { location: "Room A" }),
        newItem: event("changed-new", { location: "Room B" }),
      },
    ],
    oldItems: [event("cancelled")],
  },
  ...overrides,
})

const state = (overrides: Partial<ActivityState> = {}): ActivityState => ({
  lastReadAt: null,
  unreadCount: 0,
  lastSuccessfulRefreshAt: null,
  olderPageCursor: "cursor",
  olderPageComplete: false,
  ...overrides,
})

const mockPush = router.push as jest.Mock

async function triggerRefresh() {
  const list = screen.getByTestId("activity-section-list")
  await act(async () => {
    await list.props.refreshControl.props.onRefresh()
  })
}

beforeEach(async () => {
  await i18n.changeLanguage("en")
  mockUseActivityLogs.mockReturnValue({ logs: [], loaded: true })
  mockUseActivityState.mockReturnValue(state())
  mockUseActivityScreenRefresh.mockReturnValue({
    outcome: null,
    isRefreshing: false,
    refresh: mockScreenRefresh,
  })
  mockLoadOlderPage.mockResolvedValue({ status: "loaded" })
  mockMarkActivityReadFromCache.mockResolvedValue(undefined)
  mockMarkActivityRead.mockResolvedValue(undefined)
  mockIsFocused.mockReturnValue(true)
  mockPush.mockReset()
})

afterEach(() => {
  mockUseActivityLogs.mockReset()
  mockUseActivityState.mockReset()
  mockUseActivityScreenRefresh.mockReset()
  mockScreenRefresh.mockReset()
  mockLoadOlderPage.mockReset()
  mockMarkActivityReadFromCache.mockReset()
  mockMarkActivityRead.mockReset()
})

describe.each([
  [
    "en",
    "No recent changes",
    "Timetable updates will appear here.",
    "Loading recent changes",
  ],
  [
    "fr",
    "Aucune modification récente",
    "Les changements d'emploi du temps apparaîtront ici.",
    "Chargement des modifications récentes",
  ],
] as const)(
  "ActivityScreen states in %s",
  (locale, emptyTitle, emptyCaption, loadingTitle) => {
    beforeEach(async () => {
      await i18n.changeLanguage(locale)
    })

    it("renders loading", async () => {
      mockUseActivityLogs.mockReturnValue({ logs: [], loaded: false })
      await render(<ActivityScreen />)
      const loading = within(screen.getByTestId("activity-loading")).getByRole(
        "progressbar",
        { name: loadingTitle },
      )
      expect(loading).toBeBusy()
      expect(within(loading).getByText(loadingTitle)).toBeTruthy()
    })

    it("renders the exact illustrated empty title and caption", async () => {
      const window = jest
        .spyOn(Dimensions, "get")
        .mockReturnValue({ width: 750, height: 1334, scale: 2, fontScale: 1 })
      await render(<ActivityScreen />)
      window.mockRestore()
      expect(screen.getByText(emptyTitle)).toBeTruthy()
      expect(screen.getByText(emptyCaption)).toBeTruthy()
      expect(
        screen.getByTestId("activity-empty-artwork", {
          includeHiddenElements: true,
        }),
      ).toHaveProp("accessible", false)
      expect(screen.getByTestId("activity-section-list")).toHaveProp(
        "contentInsetAdjustmentBehavior",
        "never",
      )
    })

    it("renders populated history", async () => {
      mockUseActivityLogs.mockReturnValue({
        logs: [populatedLog()],
        loaded: true,
      })
      await render(<ActivityScreen />)
      expect(screen.getByText("Computer Science")).toBeTruthy()
      expect(screen.getByText("Event new")).toBeTruthy()
      expect(screen.getByTestId("activity-section-list")).toHaveProp(
        "contentInsetAdjustmentBehavior",
        "automatic",
      )
    })

    it("keeps cached history when refresh fails", async () => {
      mockUseActivityLogs.mockReturnValue({
        logs: [populatedLog()],
        loaded: true,
      })
      mockUseActivityScreenRefresh.mockReturnValue({
        outcome: { status: "failed", reason: "network" },
        isRefreshing: false,
        refresh: mockScreenRefresh,
      })
      await render(<ActivityScreen />)
      expect(
        StyleSheet.flatten(
          screen.getByTestId("activity-cached-error").props.style,
        ).marginBottom,
      ).toBe(Spacing.four)
      expect(screen.getByText("Event new")).toBeTruthy()
    })

    it("renders a full empty failure without the empty sentence", async () => {
      mockUseActivityScreenRefresh.mockReturnValue({
        outcome: { status: "failed", reason: "network" },
        isRefreshing: false,
        refresh: mockScreenRefresh,
      })
      await render(<ActivityScreen />)
      expect(screen.getByTestId("activity-empty-error")).toBeTruthy()
      expect(screen.queryByText(emptyTitle)).toBeNull()
      expect(screen.queryByText(emptyCaption)).toBeNull()
    })
  },
)

describe("ActivityScreen behavior", () => {
  it.each([
    [390, 24, 848],
    [834, 64, 928],
  ])(
    "keeps the virtualized list in one measured standard lane at %ipx",
    async (width, gutter, maxWidth) => {
      mockUseActivityLogs.mockReturnValue({
        logs: [populatedLog()],
        loaded: true,
      })
      const view = await render(<ActivityScreen />)
      await act(() =>
        fireEvent(view.getByTestId("activity-layout-owner"), "layout", {
          nativeEvent: { layout: { width, height: 0, x: 0, y: 0 } },
        }),
      )
      expect(
        StyleSheet.flatten(
          view.getByTestId("activity-layout-owner").props.style,
        ).paddingTop ?? 0,
      ).toBe(0)
      expect(
        StyleSheet.flatten(
          view.getByTestId("activity-section-list").props.contentContainerStyle,
        ),
      ).toMatchObject({ paddingTop: Spacing.four })
      const list = view.getByTestId("activity-section-list")
      expect(
        StyleSheet.flatten(list.props.contentContainerStyle),
      ).toMatchObject({
        maxWidth,
        paddingHorizontal: gutter,
      })
    },
  )

  it("composes the screen refresh hook into pull-to-refresh", async () => {
    mockUseActivityScreenRefresh.mockReturnValue({
      outcome: null,
      isRefreshing: true,
      refresh: mockScreenRefresh,
    })
    await render(<ActivityScreen />)
    expect(mockUseActivityScreenRefresh).toHaveBeenCalledTimes(1)
    expect(
      screen.getByTestId("activity-section-list").props.refreshControl.props
        .refreshing,
    ).toBe(true)
    await triggerRefresh()
    expect(mockScreenRefresh).toHaveBeenCalledTimes(1)
  })

  it("loads older pages from end reached and the footer retry only", async () => {
    mockUseActivityLogs.mockReturnValue({
      logs: [populatedLog()],
      loaded: true,
    })
    mockLoadOlderPage
      .mockResolvedValueOnce({ status: "failed", reason: "network" })
      .mockResolvedValueOnce({ status: "loaded" })
    await render(<ActivityScreen />)
    const list = screen.getByTestId("activity-section-list")
    await fireEvent(list, "endReached")
    await waitFor(() =>
      expect(screen.getByTestId("activity-older-retry")).toBeTruthy(),
    )
    await fireEvent.press(screen.getByTestId("activity-older-retry"))
    expect(mockLoadOlderPage).toHaveBeenCalledTimes(2)
    expect(mockScreenRefresh).not.toHaveBeenCalled()
  })

  it("does not re-fire end reached while the older page is failing", async () => {
    mockUseActivityLogs.mockReturnValue({
      logs: [populatedLog()],
      loaded: true,
    })
    mockLoadOlderPage.mockResolvedValue({ status: "failed", reason: "network" })
    await render(<ActivityScreen />)
    await fireEvent(screen.getByTestId("activity-section-list"), "endReached")
    await waitFor(() =>
      expect(screen.getByTestId("activity-older-retry")).toBeTruthy(),
    )
    expect(
      screen.getByTestId("activity-section-list").props.onEndReached,
    ).toBeUndefined()
    expect(mockLoadOlderPage).toHaveBeenCalledTimes(1)
  })

  it("restarts a reset cursor chain with one refresh, then shows the footer error", async () => {
    mockUseActivityLogs.mockReturnValue({
      logs: [populatedLog()],
      loaded: true,
    })
    mockLoadOlderPage.mockResolvedValue({ status: "cursor-reset" })
    await render(<ActivityScreen />)
    await fireEvent(screen.getByTestId("activity-section-list"), "endReached")
    await waitFor(() => expect(mockScreenRefresh).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId("activity-older-retry")).toBeNull()

    await fireEvent(screen.getByTestId("activity-section-list"), "endReached")
    await waitFor(() =>
      expect(screen.getByTestId("activity-older-retry")).toBeTruthy(),
    )
    expect(mockScreenRefresh).toHaveBeenCalledTimes(1)
  })

  it("does not load beyond a completed older-page chain", async () => {
    mockUseActivityLogs.mockReturnValue({
      logs: [populatedLog()],
      loaded: true,
    })
    mockUseActivityState.mockReturnValue(state({ olderPageComplete: true }))
    await render(<ActivityScreen />)
    await fireEvent(screen.getByTestId("activity-section-list"), "endReached")
    expect(mockLoadOlderPage).not.toHaveBeenCalled()
  })

  it("routes new and changed items with their new UIDs, while cancelled stays inert", async () => {
    mockUseActivityLogs.mockReturnValue({
      logs: [populatedLog()],
      loaded: true,
    })
    await render(<ActivityScreen />)
    await fireEvent.press(screen.getByTestId("activity-new-new"))
    await fireEvent.press(screen.getByTestId("activity-changed-changed-new"))
    expect(mockPush).toHaveBeenNthCalledWith(1, "/event-details/new")
    expect(mockPush).toHaveBeenNthCalledWith(2, "/event-details/changed-new")
    const cancelled = screen.getByTestId("activity-cancelled-cancelled")
    expect(cancelled.props.onPress).toBeUndefined()
    expect(cancelled.props.accessibilityRole).toBeUndefined()
    const changed = screen.getByTestId("activity-changed-changed-new")
    expect(changed.props.accessibilityLabel).toMatch(
      /^Changed event Event changed-new, [^.]+, .+ changed from .+ to /,
    )
    expect(changed.props.accessibilityHint).toBe("Opens event details")
    const added = screen.getByTestId("activity-new-new")
    expect(added.props.accessibilityLabel).toMatch(
      /^New event Event new, [^.]+$/,
    )
    expect(added.props.accessibilityHint).toBe("Opens event details")
    expect(
      screen.getByLabelText(/^Cancelled event Event cancelled, [^.]+$/),
    ).toBeOnTheScreen()
    expect(
      screen
        .getAllByRole("button")
        .map((button) => String(button.props.testID))
        .filter((id) => id.startsWith("activity-")),
    ).toEqual(["activity-new-new", "activity-changed-changed-new"])
  })

  it.each(["no-calendars", "cursor-reset"] as const)(
    "%s does not surface an error",
    async (status) => {
      if (status === "no-calendars") {
        mockUseActivityScreenRefresh.mockReturnValue({
          outcome: { status },
          isRefreshing: false,
          refresh: mockScreenRefresh,
        })
        await render(<ActivityScreen />)
      } else {
        mockUseActivityLogs.mockReturnValue({
          logs: [populatedLog()],
          loaded: true,
        })
        mockLoadOlderPage.mockResolvedValue({ status })
        await render(<ActivityScreen />)
        await fireEvent(
          screen.getByTestId("activity-section-list"),
          "endReached",
        )
      }
      await waitFor(() => {
        expect(screen.queryByRole("alert")).toBeNull()
      })
    },
  )

  it.each([false, true])(
    "disables refresh recovery while refreshing (cached: %s)",
    async (cached) => {
      mockUseActivityLogs.mockReturnValue({
        logs: cached ? [populatedLog()] : [],
        loaded: true,
      })
      mockUseActivityScreenRefresh.mockReturnValue({
        outcome: { status: "failed", reason: "network" },
        isRefreshing: true,
        refresh: mockScreenRefresh,
      })
      await render(<ActivityScreen />)
      const retry = screen.getByTestId(
        cached ? "activity-refresh-retry" : "activity-empty-retry",
      )
      expect(retry).toBeDisabled()
      await fireEvent.press(retry)
      expect(mockScreenRefresh).not.toHaveBeenCalled()
      if (cached) expect(screen.getByText("Event new")).toBeTruthy()
    },
  )

  it("marks cached Activity read on mount and when unread becomes non-zero", async () => {
    const { rerender } = await render(<ActivityScreen />)
    await waitFor(() =>
      expect(mockMarkActivityReadFromCache).toHaveBeenCalledTimes(1),
    )
    mockUseActivityState.mockReturnValue(state({ unreadCount: 4 }))
    await rerender(<ActivityScreen />)
    await waitFor(() =>
      expect(mockMarkActivityReadFromCache).toHaveBeenCalledTimes(2),
    )
    expect(mockMarkActivityRead).not.toHaveBeenCalled()
  })

  // Regression (G3-M14): markActivityRead(asOf) was never called, so the
  // watermark never took the server's snapshot time.
  it("marks the refreshed page read at its server asOf while focused", async () => {
    mockUseActivityScreenRefresh.mockReturnValue({
      outcome: { status: "updated", asOf: "2026-08-30T12:30:00.000Z" },
      isRefreshing: false,
      refresh: mockScreenRefresh,
    })
    await render(<ActivityScreen />)
    await waitFor(() =>
      expect(mockMarkActivityRead).toHaveBeenCalledWith(
        "2026-08-30T12:30:00.000Z",
      ),
    )
  })

  it("does not mark a refreshed page read while the screen is unfocused", async () => {
    mockIsFocused.mockReturnValue(false)
    mockUseActivityScreenRefresh.mockReturnValue({
      outcome: { status: "updated", asOf: "2026-08-30T12:30:00.000Z" },
      isRefreshing: false,
      refresh: mockScreenRefresh,
    })
    const { rerender } = await render(<ActivityScreen />)
    expect(mockMarkActivityRead).not.toHaveBeenCalled()
    mockIsFocused.mockReturnValue(true)
    await rerender(<ActivityScreen />)
    await waitFor(() => expect(mockMarkActivityRead).toHaveBeenCalledTimes(1))
  })

  it("exposes group headers as headings and errors as live alerts", async () => {
    mockUseActivityLogs.mockReturnValue({
      logs: [populatedLog()],
      loaded: true,
    })
    mockUseActivityScreenRefresh.mockReturnValue({
      outcome: { status: "failed", reason: "network" },
      isRefreshing: false,
      refresh: mockScreenRefresh,
    })
    await render(<ActivityScreen />)
    expect(
      screen.getByRole("header", { name: /Computer Science/ }),
    ).toBeTruthy()
    const alert = screen.getByRole("alert")
    expect(alert.props.accessibilityLiveRegion).toBe(
      Platform.OS === "android" ? "polite" : undefined,
    )
    expect(
      screen.getByRole("button", { name: "Retry loading recent changes" }),
    ).toBeTruthy()
  })

  it("keeps long content and hundreds of changed children flattened and unclipped", async () => {
    const long = "Long value ".repeat(30)
    const changes = Array.from({ length: 300 }, (_, index) => ({
      previousItem: event(`old-${index}`, { title: long, location: long }),
      newItem: event(`new-${index}`, {
        title: long,
        location: `${long}${index}`,
      }),
    }))
    mockUseActivityLogs.mockReturnValue({
      loaded: true,
      logs: [
        populatedLog({
          calendarName: long,
          change: { newItems: [], oldItems: [], changedItems: changes },
        }),
      ],
    })
    await render(<ActivityScreen />)
    expect(
      buildActivitySections([
        populatedLog({
          calendarName: long,
          change: { newItems: [], oldItems: [], changedItems: changes },
        }),
      ])[0]?.data,
    ).toHaveLength(300)
    const calendarName = screen.getAllByText(long)[0]
    expect(calendarName?.props.numberOfLines).toBeGreaterThan(1)
  })
})

describe("ActivityScreen older-page footer", () => {
  it("shows an inline loading state while an older page loads", async () => {
    mockUseActivityLogs.mockReturnValue({
      logs: [populatedLog()],
      loaded: true,
    })
    let resolve: (value: { status: "loaded" }) => void = () => {}
    mockLoadOlderPage.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done
      }),
    )
    await render(<ActivityScreen />)
    const list = screen.getByTestId("activity-section-list")
    await act(async () => {
      void list.props.onEndReached()
    })
    const footer = within(
      screen.getByTestId("activity-older-loading"),
    ).getByRole("progressbar", { name: "Loading older changes" })
    expect(footer).toBeBusy()
    expect(within(footer).getByText("Loading older changes")).toBeTruthy()
    await act(async () => {
      resolve({ status: "loaded" })
    })
    expect(screen.queryByTestId("activity-older-loading")).toBeNull()
  })
})

describe.each(["ios", "android"] as const)(
  "ActivityScreen group headers on %s",
  (platform) => {
    usePlatform(platform)
    const ios = platform === "ios"

    it("titles each group with one list-section header", async () => {
      mockUseActivityLogs.mockReturnValue({
        logs: [
          populatedLog(),
          populatedLog({
            id: "log-2",
            createdAt: new Date("2026-08-29T12:00:00.000Z"),
          }),
        ],
        loaded: true,
      })
      await render(<ActivityScreen />)
      const headers = screen.getAllByRole("header", {
        name: /^Computer Science, changed /,
      })
      expect(headers).toHaveLength(2)
      const [first, second] = headers
      expect(StyleSheet.flatten(first!.props.style).marginTop).toBeUndefined()
      expect(StyleSheet.flatten(second!.props.style).marginTop).toBe(
        Spacing.four,
      )
      const title = screen.getAllByText("Computer Science")[0]!
      expect(title.props.accessibilityRole).toBeUndefined()
      expect(StyleSheet.flatten(title.props.style)).toMatchObject({
        fontSize: TypeRamp[ios ? "footnote" : "label"].style.fontSize,
        color: ios ? Colors.light.textSecondary : Colors.light.actionText,
      })
    })
  },
)
