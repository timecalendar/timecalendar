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

import * as screenshotMode from "@/config/screenshot-mode"
import { haptics, PaneProvider } from "@/design"
import type { ActivityLog, ActivityState } from "@/features/activity/data"
import i18n from "@/i18n"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock, typeInSearchBar } from "@/test-support/stack-toolbar"
import { Colors, Spacing, TypeRamp } from "@/theme"

import { buildActivitySections } from "./activity-items"
import { ActivityScreen, ActivityView } from "./activity-screen"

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

const mockUseUserCalendarsSnapshot = jest.fn()
jest.mock("@/features/calendar-sources/data", () => ({
  ...jest.requireActual<object>("@/features/calendar-sources/data"),
  useUserCalendarsSnapshot: () => mockUseUserCalendarsSnapshot(),
}))

const mockIsFocused = jest.fn(() => true)

// The device's 12/24-hour preference; 24-hour unless a case flips it.
const mockUses24HourClock = jest.fn<boolean | null, []>(() => true)
jest.mock("@/hooks/use-uses-24-hour-clock", () => ({
  useUses24HourClock: () => mockUses24HourClock(),
}))

// A fixed display zone keeps the 12-hour clock assertions stable across the
// CI time-zone matrix.
jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual("@/features/settings/prefs"),
  useDisplayZone: () => "UTC",
}))

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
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
  mockUseUserCalendarsSnapshot.mockReturnValue({ calendars: [], ready: true })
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
  mockUses24HourClock.mockReturnValue(true)
  mockPush.mockReset()
})

afterEach(() => {
  stackToolbarMock.reset()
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
    "When a class in your timetable changes, you’ll see it here.",
    "Loading recent changes",
  ],
  [
    "fr",
    "Aucune modification récente",
    "Quand un cours de votre emploi du temps change, vous le verrez ici.",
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
        screen.getByTestId("activity-empty-symbol", {
          includeHiddenElements: true,
        }),
      ).toBeTruthy()
      expect(screen.queryByTestId("activity-filter")).toBeNull()
      expect(stackToolbarMock.searchBar).toBeNull()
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

describe("the name of the calendar above its changes", () => {
  const openLog = async (calendarName: string, calendars: object[]) => {
    mockUseActivityLogs.mockReturnValue({
      logs: [populatedLog({ calendarName })],
      loaded: true,
    })
    mockUseUserCalendarsSnapshot.mockReturnValue({ calendars, ready: true })
    await render(<ActivityScreen />)
  }
  const mine = { id: "calendar-1", name: "Mine" }
  const other = { id: "calendar-2", name: "Another one" }

  it.each([
    ["imported in an account", "", [other, mine], "Mine"],
    ["renamed in an account", "Computer Science", [other, mine], "Mine"],
    [
      "removed from this phone",
      "Computer Science",
      [other],
      "Computer Science",
    ],
    ["whose name was emptied", "Old", [{ ...mine, name: " " }], "My timetable"],
    ["removed, without a name", "", [other], "My timetable"],
  ])("a calendar %s", async (_, onServer, calendars, shown) => {
    await openLog(onServer, calendars)
    expect(screen.getByText(shown)).toBeTruthy()
    expect(
      screen.getByTestId("activity-group-log-1").props.accessibilityLabel,
    ).toContain(shown)
  })

  it("says it in French when there is none", async () => {
    await i18n.changeLanguage("fr")
    await openLog("", [])
    expect(screen.getByText("Mon emploi du temps")).toBeTruthy()
  })

  it("waits for the calendars, so that no other name shows first", async () => {
    mockUseActivityLogs.mockReturnValue({
      logs: [populatedLog()],
      loaded: true,
    })
    mockUseUserCalendarsSnapshot.mockReturnValue({
      calendars: [],
      ready: false,
    })
    await render(<ActivityScreen />)
    expect(screen.getByTestId("activity-loading")).toBeTruthy()
    expect(screen.queryByText("Computer Science")).toBeNull()
  })
})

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

  it("formats the group and item times on a 12-hour device clock", async () => {
    mockUses24HourClock.mockReturnValue(false)
    mockUseActivityLogs.mockReturnValue({
      logs: [populatedLog()],
      loaded: true,
    })
    const view = await render(<ActivityScreen />)
    expect(view.getByText(/^Sun 30 Aug(?: 2026)? at 12:00\sPM$/)).toBeTruthy()
    expect(view.getAllByText(/10:00\sAM – 11:00\sAM/).length).toBeGreaterThan(0)
    expect(view.queryByText(/\b10:00 – 11:00\b/)).toBeNull()
  })

  it("keeps 24-hour times when the device clock is 24-hour", async () => {
    mockUseActivityLogs.mockReturnValue({
      logs: [populatedLog()],
      loaded: true,
    })
    const view = await render(<ActivityScreen />)
    expect(view.getByText(/^Sun 30 Aug(?: 2026)? at 12:00$/)).toBeTruthy()
    expect(view.queryByText(/\sAM|\sPM/)).toBeNull()
  })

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
      /^Changed event Event changed-new, Title and room changed, Sun 30 Aug(?: 2026)?, 10:00 – 11:00, Room changed from Room A to Room B, Title changed from Event changed-old to Event changed-new$/,
    )
    expect(changed.props.accessibilityHint).toBe("Opens event details")
    const added = screen.getByTestId("activity-new-new")
    expect(added.props.accessibilityLabel).toMatch(
      /^Added event Event new, Added, Sun 30 Aug(?: 2026)?, 10:00 – 11:00, Room A$/,
    )
    expect(added.props.accessibilityHint).toBe("Opens event details")
    expect(
      screen.getByLabelText(
        /^Cancelled event Event cancelled, Cancelled, Sun 30 Aug(?: 2026)?, 10:00 – 11:00, Room A$/,
      ),
    ).toBeOnTheScreen()
    expect(
      screen
        .getAllByRole("button")
        .map((button) => String(button.props.testID))
        .filter((id) => id.startsWith("activity-")),
    ).toEqual(["activity-new-new", "activity-changed-changed-new"])
  })

  it("shows trimmed location on new, cancelled, and unchanged-location changed rows without duplicating location diffs", async () => {
    mockUseActivityLogs.mockReturnValue({
      loaded: true,
      logs: [
        populatedLog({
          change: {
            newItems: [
              event("new-room", { location: "  Room 101  " }),
              event("new-blank", { location: "   " }),
              event("new-null", { location: null }),
            ],
            changedItems: [
              {
                previousItem: event("time-old", {
                  title: "Algorithms",
                  startsAt: "2026-08-30T10:00:00.000Z",
                  endsAt: "2026-08-30T11:00:00.000Z",
                  location: "Room 202",
                }),
                newItem: event("time-new", {
                  title: "Algorithms",
                  startsAt: "2026-08-30T12:00:00.000Z",
                  endsAt: "2026-08-30T13:00:00.000Z",
                  location: "Room 202",
                }),
              },
              {
                previousItem: event("loc-old", {
                  title: "Databases",
                  location: "Room 303",
                }),
                newItem: event("loc-new", {
                  title: "Databases",
                  location: "Room 404",
                }),
              },
            ],
            oldItems: [
              event("cancelled-room", { location: "Room 505" }),
              event("cancelled-empty", { location: "" }),
            ],
          },
        }),
      ],
    })
    await render(<ActivityScreen />)

    const addedRoom = screen.getByTestId("activity-new-new-room")
    expect(within(addedRoom).getByText("Room 101")).toBeTruthy()
    expect(addedRoom.props.accessibilityLabel).toMatch(
      /^Added event Event new-room, Added, Sun 30 Aug(?: 2026)?, 10:00 – 11:00, Room 101$/,
    )

    const addedBlank = screen.getByTestId("activity-new-new-blank")
    expect(addedBlank.props.accessibilityLabel).toMatch(
      /^Added event Event new-blank, Added, Sun 30 Aug(?: 2026)?, 10:00 – 11:00$/,
    )
    const addedNull = screen.getByTestId("activity-new-new-null")
    expect(addedNull.props.accessibilityLabel).toMatch(
      /^Added event Event new-null, Added, Sun 30 Aug(?: 2026)?, 10:00 – 11:00$/,
    )

    const changedTime = screen.getByTestId("activity-changed-time-new")
    expect(within(changedTime).getByText("Time moved")).toBeTruthy()
    expect(within(changedTime).getByText("Room 202")).toBeTruthy()
    expect(within(changedTime).getByText("10:00 – 11:00")).toBeTruthy()
    expect(within(changedTime).getByText("12:00 – 13:00")).toBeTruthy()
    expect(changedTime.props.accessibilityLabel).toMatch(
      /^Changed event Algorithms, Time moved, Sun 30 Aug(?: 2026)?, 12:00 – 13:00, Room 202, Time changed from 10:00 – 11:00 to 12:00 – 13:00$/,
    )

    const changedLocation = screen.getByTestId("activity-changed-loc-new")
    expect(within(changedLocation).getByText("Room changed")).toBeTruthy()
    expect(within(changedLocation).getByText("Room 303")).toBeTruthy()
    expect(within(changedLocation).getAllByText("Room 404")).toHaveLength(1)
    expect(changedLocation.props.accessibilityLabel).toMatch(
      /^Changed event Databases, Room changed, Sun 30 Aug(?: 2026)?, 10:00 – 11:00, Room changed from Room 303 to Room 404$/,
    )

    const cancelledRoom = screen.getByTestId(
      "activity-cancelled-cancelled-room",
    )
    expect(within(cancelledRoom).getByText("Room 505")).toBeTruthy()
    expect(
      screen.getByLabelText(
        /^Cancelled event Event cancelled-room, Cancelled, Sun 30 Aug(?: 2026)?, 10:00 – 11:00, Room 505$/,
      ),
    ).toBeOnTheScreen()

    expect(
      screen.getByLabelText(
        /^Cancelled event Event cancelled-empty, Cancelled, Sun 30 Aug(?: 2026)?, 10:00 – 11:00$/,
      ),
    ).toBeOnTheScreen()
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
      const first = screen.getByTestId("activity-group-log-1")
      const second = screen.getByTestId("activity-group-log-2")
      // Sticky headers carry the canvas and their gap as padding, so rows
      // never show through a pinned header.
      expect(StyleSheet.flatten(first.props.style).paddingTop).toBeUndefined()
      expect(StyleSheet.flatten(second.props.style)).toMatchObject({
        paddingTop: Spacing.four,
        backgroundColor: Colors.light.backgroundGrouped,
      })
      const calendarTitle = screen.getAllByText("Computer Science")[0]!
      expect(calendarTitle.props.accessibilityRole).toBeUndefined()
      expect(StyleSheet.flatten(calendarTitle.props.style)).toMatchObject({
        fontSize: TypeRamp.footnote.style.fontSize,
        color: Colors.light.textSecondary,
      })
    })
  },
)

describe("ActivityScreen search and filter", () => {
  usePlatform("ios")

  beforeEach(() => {
    mockUseActivityLogs.mockReturnValue({
      logs: [populatedLog()],
      loaded: true,
    })
  })

  it("pins the group headers while the timeline scrolls", async () => {
    await render(<ActivityScreen />)
    // SectionList hands its sticky headers to the host scroll view as indices.
    expect(
      screen.getByTestId("activity-section-list").props.stickyHeaderIndices,
    ).not.toHaveLength(0)
  })

  it("strikes through and mutes a cancelled event title", async () => {
    await render(<ActivityScreen />)
    expect(
      StyleSheet.flatten(screen.getByText("Event cancelled").props.style),
    ).toMatchObject({
      textDecorationLine: "line-through",
      color: Colors.light.textSecondary,
    })
    expect(
      StyleSheet.flatten(screen.getByText("Event new").props.style)
        .textDecorationLine,
    ).toBeUndefined()
  })

  it("filters by kind from the header menu with a checked option", async () => {
    const selection = jest.spyOn(haptics, "selection")
    await render(<ActivityScreen />)
    const menu = within(screen.getByTestId("toolbar-menu"))
    expect(screen.getByTestId("toolbar-menu").props.icon).toBe(
      "line.3.horizontal.decrease",
    )
    expect(
      menu.getByRole("menuitem", { name: "All changes" }).props
        .accessibilityState?.checked,
    ).toBe(true)

    await fireEvent.press(menu.getByRole("menuitem", { name: "Cancelled" }))
    expect(selection).toHaveBeenCalledTimes(1)
    expect(screen.getByText("Event cancelled")).toBeTruthy()
    expect(screen.queryByText("Event new")).toBeNull()
    expect(screen.queryByText("Event changed-new")).toBeNull()
    expect(
      within(screen.getByTestId("toolbar-menu")).getByRole("menuitem", {
        name: "Cancelled",
      }).props.accessibilityState?.checked,
    ).toBe(true)

    await fireEvent.press(
      within(screen.getByTestId("toolbar-menu")).getByRole("menuitem", {
        name: "Added",
      }),
    )
    expect(screen.getByText("Event new")).toBeTruthy()
    expect(screen.queryByText("Event cancelled")).toBeNull()
    selection.mockRestore()
  })

  it("searches titles and locations and shows a no-results state", async () => {
    await render(<ActivityScreen />)
    expect(stackToolbarMock.searchBar?.placeholder).toBe("Search changes")

    await act(() => typeInSearchBar("room b"))
    expect(screen.getByText("Event changed-new")).toBeTruthy()
    expect(screen.queryByText("Event new")).toBeNull()

    await act(() => typeInSearchBar("nothing like this"))
    expect(screen.getByText("No matching changes")).toBeTruthy()
    expect(screen.queryByText("No recent changes")).toBeNull()
  })

  it("ticks a selection haptic on pull-to-refresh", async () => {
    const selection = jest.spyOn(haptics, "selection")
    await render(<ActivityScreen />)
    await triggerRefresh()
    expect(selection).toHaveBeenCalledTimes(1)
    expect(mockScreenRefresh).toHaveBeenCalledTimes(1)
    selection.mockRestore()
  })
})

describe("ActivityView in pane presentation", () => {
  usePlatform("ios")

  it("renders PaneHeader with close action and skips native stack chrome", async () => {
    const onClose = jest.fn()
    mockUseActivityLogs.mockReturnValue({
      logs: [populatedLog()],
      loaded: true,
    })
    await render(
      <PaneProvider presentation="pane" role="companion" onClose={onClose}>
        <ActivityView />
      </PaneProvider>,
    )
    expect(screen.getByTestId("activity-pane-header")).toBeTruthy()
    expect(stackToolbarMock.searchBar).toBeNull()
    expect(screen.getByTestId("activity-section-list")).toHaveProp(
      "contentInsetAdjustmentBehavior",
      "never",
    )
    await fireEvent.press(screen.getByTestId("activity-pane-header-close"))
    expect(onClose).toHaveBeenCalledTimes(1)
    await fireEvent.press(screen.getByTestId("activity-new-new"))
    expect(mockPush).toHaveBeenCalledWith("/event-details/new")
  })
})

describe("ActivityScreen scannable subtypes, unread pills, and French localization", () => {
  usePlatform("ios")

  it("renders explicit subtype eyebrows, Formerly subtitle on rename, and unread batch pill", async () => {
    const clockSpy = jest
      .spyOn(screenshotMode, "getScreenshotClockOverride")
      .mockReturnValue(new Date("2026-12-18T14:00:00.000Z"))

    mockUseActivityState.mockReturnValue(
      state({
        unreadCount: 3,
        lastReadAt: new Date("2026-12-18T10:00:00.000Z"),
      }),
    )
    mockUseActivityLogs.mockReturnValue({
      loaded: true,
      logs: [
        populatedLog({
          id: "log-unread",
          calendarName: "Psycho",
          createdAt: new Date("2026-12-18T13:25:00.000Z"),
          change: {
            newItems: [],
            oldItems: [],
            changedItems: [
              {
                previousItem: event("room-add", {
                  title: "TD Social",
                  location: null,
                }),
                newItem: event("room-add", {
                  title: "TD Social",
                  location: "Salle B204",
                }),
              },
              {
                previousItem: event("room-rem", {
                  title: "TD Stats",
                  location: "Amphi A",
                }),
                newItem: event("room-rem", {
                  title: "TD Stats",
                  location: null,
                }),
              },
              {
                previousItem: event("renamed", { title: "Option clinique" }),
                newItem: event("renamed", { title: "Séminaire clinique" }),
              },
            ],
          },
        }),
        populatedLog({
          id: "log-read",
          calendarName: "Examens",
          createdAt: new Date("2026-12-17T09:00:00.000Z"),
          change: {
            newItems: [],
            oldItems: [],
            changedItems: [
              {
                previousItem: event("combo", {
                  title: "Partiel S5",
                  startsAt: "2026-12-16T09:00:00.000Z",
                  endsAt: "2026-12-16T11:00:00.000Z",
                  location: "Amphi Ribot",
                }),
                newItem: event("combo", {
                  title: "Partiel S5",
                  startsAt: "2026-12-16T14:00:00.000Z",
                  endsAt: "2026-12-16T16:00:00.000Z",
                  location: "Amphi Piaget",
                }),
              },
            ],
          },
        }),
      ],
    })

    await render(<ActivityScreen />)

    expect(screen.getByText("Today at 13:25")).toBeTruthy()
    expect(screen.getByText("Yesterday at 09:00")).toBeTruthy()
    expect(screen.getByText("3 new")).toBeTruthy()
    expect(screen.getByText("Room added")).toBeTruthy()
    expect(screen.getByText("Room removed")).toBeTruthy()
    expect(screen.getByText("Renamed")).toBeTruthy()
    expect(screen.getAllByText("Séminaire clinique")).toHaveLength(1)
    expect(screen.getByText("Formerly: Option clinique")).toBeTruthy()
    expect(screen.getByText("Time and room changed")).toBeTruthy()

    clockSpy.mockRestore()
  })

  it("renders natural French copy with zero median dots", async () => {
    const clockSpy = jest
      .spyOn(screenshotMode, "getScreenshotClockOverride")
      .mockReturnValue(new Date("2026-12-18T14:00:00.000Z"))
    await i18n.changeLanguage("fr")

    mockUseActivityState.mockReturnValue(
      state({
        unreadCount: 2,
        lastReadAt: new Date("2026-12-18T10:00:00.000Z"),
      }),
    )
    mockUseActivityLogs.mockReturnValue({
      loaded: true,
      logs: [
        populatedLog({
          id: "log-fr",
          calendarName: "Psycho",
          createdAt: new Date("2026-12-18T13:25:00.000Z"),
          change: {
            newItems: [
              event("fr-add", {
                title: "Psychologie cognitive",
                startsAt: "2026-12-18T15:00:00.000Z",
                endsAt: "2026-12-18T17:00:00.000Z",
                location: "Amphi Ribot",
              }),
            ],
            oldItems: [],
            changedItems: [
              {
                previousItem: event("fr-renamed", {
                  title: "Option clinique",
                  startsAt: "2026-12-17T13:30:00.000Z",
                  endsAt: "2026-12-17T15:30:00.000Z",
                }),
                newItem: event("fr-renamed", {
                  title: "Séminaire clinique",
                  startsAt: "2026-12-17T13:30:00.000Z",
                  endsAt: "2026-12-17T15:30:00.000Z",
                }),
              },
            ],
          },
        }),
      ],
    })

    const view = await render(<ActivityScreen />)

    expect(view.getByText("Aujourd’hui à 13:25")).toBeTruthy()
    expect(view.getByText("2 nouveaux")).toBeTruthy()
    expect(view.getByText("Ajouté")).toBeTruthy()
    expect(view.getByText("Renommé")).toBeTruthy()
    expect(view.getByText("Anciennement : Option clinique")).toBeTruthy()
    expect(view.getByText("ven. 18 déc.")).toBeTruthy()
    expect(view.getByText("15:00 – 17:00")).toBeTruthy()
    expect(view.queryAllByText(/·/)).toHaveLength(0)
    expect(
      view.getByTestId("activity-new-fr-add").props.accessibilityLabel,
    ).not.toContain("·")
    expect(
      view.getByTestId("activity-changed-fr-renamed").props.accessibilityLabel,
    ).not.toContain("·")

    clockSpy.mockRestore()
  })

  it("latches the unread watermark once SQLite hydrates and retains the pill after clearing unreadCount", async () => {
    const clockSpy = jest
      .spyOn(screenshotMode, "getScreenshotClockOverride")
      .mockReturnValue(new Date("2026-12-18T14:00:00.000Z"))

    const hydratedLogs = [
      populatedLog({
        id: "log-hydrated",
        calendarName: "Psycho",
        createdAt: new Date("2026-12-18T13:25:00.000Z"),
        change: {
          newItems: [
            event("h1", { title: "Cours 1" }),
            event("h2", { title: "Cours 2" }),
          ],
          oldItems: [event("h3", { title: "Cours 3" })],
          changedItems: [
            {
              previousItem: event("h4", { location: "Salle A" }),
              newItem: event("h4", { location: "Salle B" }),
            },
          ],
        },
      }),
    ]

    // Render #1 before useLiveQuery hydrates from SQLite
    mockUseActivityState.mockReturnValue(
      state({ unreadCount: 0, lastReadAt: null }),
    )
    mockUseActivityLogs.mockReturnValue({ loaded: false, logs: [] })

    const view = await render(<ActivityScreen />)
    expect(view.queryByText("4 new")).toBeNull()

    // Hydrated emission: unreadCount = 4 with pre-visit lastReadAt watermark
    mockUseActivityState.mockReturnValue(
      state({
        unreadCount: 4,
        lastReadAt: new Date("2026-12-18T10:00:00.000Z"),
      }),
    )
    mockUseActivityLogs.mockReturnValue({ loaded: true, logs: hydratedLogs })
    await view.rerender(<ActivityScreen />)

    expect(view.getByText("4 new")).toBeTruthy()

    // Simulate markActivityReadFromCache clearing unreadCount to 0 on this visit
    mockUseActivityState.mockReturnValue(
      state({
        unreadCount: 0,
        lastReadAt: new Date("2026-12-18T13:30:00.000Z"),
      }),
    )
    await view.rerender(<ActivityScreen />)

    expect(view.getByText("4 new")).toBeTruthy()

    clockSpy.mockRestore()
  })
})
