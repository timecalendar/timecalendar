import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native"
import { router } from "expo-router"
import {
  AppState,
  type AppStateStatus,
  Platform,
  Share,
  StyleSheet,
} from "react-native"

import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import {
  useCalendarEventsSnapshot,
  useSyncCalendars,
} from "@/features/calendar/data"
import { useChecklistProgress } from "@/features/event-checklists"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import {
  Colors,
  Layout,
  resolveEventAppearance,
  resolveResponsiveLayout,
  TypeRamp,
} from "@/theme"

import { HomeScreen } from "./home-screen"

// Presentational screen (70% floor): renders through the real theme + i18n trees.
// The events-source seam + the sync orchestrator are mocked here to drive
// deterministic state without a SQLite/network dependency. Home's today timeline
// is its own custom overlap grid, so no Calendar renderer mock
// is needed. The home selectors run for real (pure). Tap routing + pull-to-refresh
// wiring are asserted against the mocked router/sync.

jest.mock("@/features/calendar/data", () => {
  const actual = jest.requireActual("@/features/calendar/data")
  return {
    ...actual,
    useCalendarEventsSnapshot: jest.fn(),
    useSyncCalendars: jest.fn(),
  }
})

jest.mock("@/features/calendar-sources/data", () => ({
  ...jest.requireActual("@/features/calendar-sources/data"),
  useUserCalendarsSnapshot: jest.fn(),
}))

jest.mock("@/features/event-checklists", () => {
  const actual = jest.requireActual("@/features/event-checklists")
  return { ...actual, useChecklistProgress: jest.fn() }
})

const mockHideByUid = jest.fn()
jest.mock("@/features/hidden-events/data", () => ({
  ...jest.requireActual("@/features/hidden-events/data"),
  useHideActions: () => ({
    hideByUid: mockHideByUid,
    hideByName: jest.fn(),
    unhideUid: jest.fn(),
    unhideName: jest.fn(),
    failed: false,
  }),
}))

// Wraps the real device-setting read so a test can pin the 12/24h clock.
jest.mock("@/hooks/use-uses-24-hour-clock", () => {
  const actual = jest.requireActual("@/hooks/use-uses-24-hour-clock")
  return { useUses24HourClock: jest.fn(actual.useUses24HourClock) }
})

const mockScreenOptions = jest.fn()
jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Stack: {
    Screen: ({ options }: { options?: unknown }) => {
      mockScreenOptions(options)
      return null
    },
  },
  useFocusEffect: (callback: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const React = require("react")
    React.useEffect(callback, [callback])
  },
}))

// Tests set the visible events (as Home's old list read returned them); the
// snapshot mock wraps them as a ready read unless `mockEventsReady` is false.
const mockUseCalendarEvents = jest.fn()
let mockEventsReady = true
let mockEventsRevision = "r1"
const mockUseCalendarEventsSnapshot = useCalendarEventsSnapshot as jest.Mock
const mockUseSyncCalendars = useSyncCalendars as jest.Mock
const mockUseChecklistProgress = useChecklistProgress as jest.Mock
const mockUseUserCalendarsSnapshot = useUserCalendarsSnapshot as jest.Mock
const mockUseUses24HourClock = useUses24HourClock as jest.Mock
const realUseUses24HourClock = jest.requireActual<
  typeof import("@/hooks/use-uses-24-hour-clock")
>("@/hooks/use-uses-24-hour-clock").useUses24HourClock
const heldCalendars = {
  calendars: [{ id: "cal-1" }],
  ready: true,
  revision: "1",
}
const mockSync = jest.fn()
const mockPush = router.push as jest.Mock

type HeaderOptions = {
  unstable_headerRightItems?: () => {
    identifier: string
    accessibilityLabel: string
    onPress: () => void
  }[]
}
const headerOptions = () =>
  mockScreenOptions.mock.lastCall?.[0] as HeaderOptions

// Home's clock (useCalendarClock) arms its minute tick only while the app is
// foreground — the device state while Home is on screen.
const initialAppState = AppState.currentState

beforeAll(() => {
  jest.useFakeTimers()
  jest.setSystemTime(new Date(2026, 5, 16, 12, 0))
  AppState.currentState = "active"
})

afterAll(() => {
  jest.useRealTimers()
  AppState.currentState = initialAppState
})

function syncState(overrides = {}) {
  return {
    sync: mockSync,
    isSyncing: false,
    isError: false,
    reset: jest.fn(),
    ...overrides,
  }
}

// An event TODAY (so displayedDay picks today and the timeline/now-indicator show).
// The identity source follows the fixture: a userCalendarId marks a synced
// event, none a personal one (the merged source's rule).
function todayEvent(overrides = {}) {
  const { id = "ev-1", userCalendarId } = overrides as {
    id?: string
    userCalendarId?: string
  }
  const source = userCalendarId === undefined ? "personal" : "synced"
  const start = new Date()
  start.setHours(start.getHours() + 1)
  const end = new Date(start)
  end.setHours(end.getHours() + 1)
  const event = {
    id: "ev-1",
    title: "Algorithms",
    color: "#1E88E5",
    startsAt: start,
    endsAt: end,
    location: "Room A1",
    allDay: false,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: undefined as string | undefined,
    identity: { source, uid: id },
    ...overrides,
  }
  return {
    version: 1 as const,
    kind: "timed" as const,
    ...event,
  }
}

const lightAppearance = resolveEventAppearance({
  color: "#1E88E5",
  scheme: "light",
  increasedContrast: false,
})

type HostNode = ReturnType<typeof screen.getByRole>

function expectEventSurface(tile: HostNode) {
  const [border, stripe] = tile.children as HostNode[]
  expect(StyleSheet.flatten(border!.props.style)).toMatchObject({
    position: "absolute",
    borderWidth: 1,
    borderStartWidth: 0,
    borderColor: lightAppearance.border,
  })
  expect(StyleSheet.flatten(stripe!.props.style)).toMatchObject({
    position: "absolute",
    width: 3,
    backgroundColor: lightAppearance.accent,
  })
  expect(StyleSheet.flatten(tile.props.style).backgroundColor).toBe(
    lightAppearance.surface,
  )
  for (const text of within(tile).getAllByText(/Algorithms|Room A1/)) {
    expect(StyleSheet.flatten(text.props.style).color).toBe(
      lightAppearance.foreground,
    )
  }
}

beforeEach(() => {
  mockSync.mockReset()
  mockPush.mockReset()
  mockHideByUid.mockReset()
  mockScreenOptions.mockClear()
  mockUseSyncCalendars.mockReturnValue(syncState())
  mockUseCalendarEvents.mockReturnValue([])
  mockEventsReady = true
  mockEventsRevision = "r1"
  mockUseCalendarEventsSnapshot.mockImplementation((range: unknown) => ({
    events: mockUseCalendarEvents(range),
    ready: mockEventsReady,
    revision: mockEventsRevision,
    error: undefined,
  }))
  mockUseChecklistProgress.mockReturnValue(new Map())
  mockUseUserCalendarsSnapshot.mockReturnValue(heldCalendars)
  mockUseUses24HourClock.mockImplementation(realUseUses24HourClock)
})

describe("HomeScreen", () => {
  it("caps the welcome summary at five ringed color dots and counts the rest", async () => {
    mockUseCalendarEvents.mockReturnValue(
      Array.from({ length: 7 }, (_, index) =>
        todayEvent({ id: `ev-${index}`, color: `#00000${index}` }),
      ),
    )
    await render(<HomeScreen />)

    const hidden = { includeHiddenElements: true }
    const dots = screen.getAllByTestId(/^home-welcome-dot-\d$/, hidden)
    expect(dots).toHaveLength(5)
    dots.forEach((dot, index) => {
      expect(StyleSheet.flatten(dot.props.style)).toMatchObject({
        backgroundColor: `#00000${index}`,
        borderWidth: 2,
        borderColor: Colors.light.homeHero,
        marginLeft: index === 0 ? 0 : -4,
      })
    })
    expect(
      screen.getByTestId("home-welcome-dots-overflow", hidden),
    ).toHaveTextContent("+2")
    expect(screen.queryByTestId("home-welcome-dots")).toBeNull()
    expect(
      screen.getByTestId("home-welcome-dots", hidden).props
        .importantForAccessibility,
    ).toBe("no-hide-descendants")
    expect(screen.getByText("7 events today")).toBeOnTheScreen()
  })

  it.each([390, 599, 600, 768, 800, 834, 1024])(
    "keeps section gutters inside a full-width scroll area at %ipx",
    async (width) => {
      mockUseCalendarEvents.mockReturnValue([todayEvent()])
      await render(<HomeScreen />)

      await fireEvent(screen.getByTestId("home-responsive-owner"), "layout", {
        nativeEvent: { layout: { width, height: 0 } },
      })

      let lane = screen.getByText("1 event today").parent
      while (
        lane !== null &&
        StyleSheet.flatten(lane.props.style).maxWidth === undefined
      ) {
        lane = lane.parent
      }
      expect(lane).not.toBeNull()
      const style = StyleSheet.flatten(lane?.props.style)
      const metrics = resolveResponsiveLayout(width, "standard")
      expect(style.maxWidth).toBe(
        (metrics.maxContentWidth ?? 0) + 2 * metrics.gutter,
      )
      expect(style.paddingHorizontal).toBe(metrics.gutter)
      const scroll = screen.getByTestId("home-scroll")
      const upcoming = screen.getByTestId("upcoming-scroller")
      expect(
        StyleSheet.flatten(upcoming.props.contentContainerStyle),
      ).toMatchObject({ paddingHorizontal: metrics.outerInset })
      for (const scroller of [scroll, upcoming]) {
        let ancestor = scroller.parent
        while (ancestor !== null) {
          const ancestorStyle = StyleSheet.flatten(ancestor.props.style) ?? {}
          expect(ancestorStyle.paddingHorizontal ?? 0).toBe(0)
          expect(ancestorStyle.maxWidth).toBeUndefined()
          ancestor = ancestor.parent
        }
      }
      expect(
        StyleSheet.flatten(screen.getByTestId("upcoming-card-ev-1").props.style)
          .width,
      ).toBe(200)
    },
  )

  it("offers the import journey when no calendar is held (G3-C1)", async () => {
    mockUseUserCalendarsSnapshot.mockReturnValue({
      calendars: [],
      ready: true,
      revision: "1",
    })
    await render(<HomeScreen />)
    expect(screen.getByText("No timetable yet")).toBeTruthy()
    await fireEvent.press(screen.getByTestId("home-import-calendar"))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/onboarding/school",
      params: { source: "home" },
    })
  })

  it.each([
    ["before the first calendar read lands", { calendars: [], ready: false }],
    [
      "when the calendar read failed",
      { calendars: [], ready: true, error: new Error("read") },
    ],
    ["once a calendar is held", heldCalendars],
  ])("hides the import callout %s", async (_, snapshot) => {
    mockUseUserCalendarsSnapshot.mockReturnValue({ revision: "1", ...snapshot })
    await render(<HomeScreen />)
    expect(screen.queryByTestId("home-import-callout")).toBeNull()
  })

  it("renders the greeting heading on the title step and the empty-day state when there are no events", async () => {
    await render(<HomeScreen />)
    // The native large title names the page; no in-content brand lockup.
    expect(screen.queryByText("TimeCalendar")).toBeNull()
    const greeting = screen.getByRole("header", {
      name: "Enjoy your midday break",
    })
    expect(StyleSheet.flatten(greeting.props.style)).toMatchObject(
      TypeRamp.title.style,
    )
    const upcoming = screen.getByTestId("home-upcoming-empty")
    const today = screen.getByTestId("home-today-empty")
    const liveRegion = Platform.OS === "android" ? "polite" : undefined
    expect(upcoming.props.accessibilityLiveRegion).toBe(liveRegion)
    expect(today.props.accessibilityLiveRegion).toBe(liveRegion)
    expect(StyleSheet.flatten(upcoming.props.style)).toMatchObject({
      alignItems: "flex-start",
      gap: 8,
    })
    expect(StyleSheet.flatten(today.props.style)).toMatchObject({
      alignItems: "flex-start",
      gap: 8,
    })
    expect(
      StyleSheet.flatten(screen.getByText("Up next").props.style),
    ).toMatchObject(TypeRamp.sectionTitle.style)
    expect(
      StyleSheet.flatten(screen.getByText("Today").props.style),
    ).toMatchObject(TypeRamp.sectionTitle.style)
    expect(screen.getByRole("header", { name: "Up next" })).toBeTruthy()
    expect(screen.getByRole("header", { name: "Today" })).toBeTruthy()
    expect(screen.getByText("Nothing coming up for now.")).toBeTruthy()
    expect(screen.getByText("No events today")).toBeTruthy()
    expect(screen.getByText("Enjoy the open day.")).toBeTruthy()
    // No scroller / timeline when the day is empty.
    expect(screen.queryByTestId("upcoming-scroller")).toBeNull()
    expect(screen.queryByTestId("today-timeline")).toBeNull()
  })

  it("never shows an event before its subject override is read", async () => {
    // Not ready: the snapshot's events still carry the raw feed title.
    mockEventsReady = false
    mockUseCalendarEvents.mockReturnValue([
      todayEvent({ title: "INF3042_GR2_TD_S1", userCalendarId: "cal-1" }),
    ])
    const view = await render(<HomeScreen />)
    expect(screen.queryByText("INF3042_GR2_TD_S1")).toBeNull()

    // Ready: the renamed course appears.
    mockEventsReady = true
    mockEventsRevision = "r2"
    mockUseCalendarEvents.mockReturnValue([
      todayEvent({ title: "Algorithmique", userCalendarId: "cal-1" }),
    ])
    await view.rerender(<HomeScreen />)
    expect(screen.getAllByText("Algorithmique").length).toBeGreaterThan(0)

    // A later re-read in flight keeps the last ready list, not the raw one.
    mockEventsReady = false
    mockUseCalendarEvents.mockReturnValue([
      todayEvent({ title: "INF3042_GR2_TD_S1", userCalendarId: "cal-1" }),
    ])
    await view.rerender(<HomeScreen />)
    expect(screen.queryByText("INF3042_GR2_TD_S1")).toBeNull()
    expect(screen.getAllByText("Algorithmique").length).toBeGreaterThan(0)
  })

  it("renders the scroller and timeline with the day's events", async () => {
    mockUseCalendarEvents.mockReturnValue([todayEvent()])
    await render(<HomeScreen />)
    expect(screen.getByTestId("upcoming-scroller")).toBeTruthy()
    expect(
      screen.queryByTestId("today-timeline") ??
        screen.getByTestId("today-timeline-list"),
    ).toBeTruthy()
    // The pluralized count line (one event).
    expect(screen.getByText("1 event today")).toBeTruthy()
    // The card + tile both render the title.
    expect(screen.getAllByText("Algorithms").length).toBeGreaterThan(0)
    expect(screen.queryByTestId("home-upcoming-empty")).toBeNull()
    expect(screen.queryByTestId("home-today-empty")).toBeNull()
    expect(screen.getByRole("header", { name: "Up next" })).toBeTruthy()
    expect(screen.getByRole("header", { name: "Today" })).toBeTruthy()
  })

  it("draws the upcoming card as an event surface with its label and hint", async () => {
    mockUseCalendarEvents.mockReturnValue([todayEvent()])
    await render(<HomeScreen />)
    const card = screen.getByTestId("upcoming-card-ev-1")
    expect(card.props.accessibilityRole).toBe("button")
    expect(card.props.accessibilityLabel).toMatch(/^Algorithms, .+ Room A1$/)
    expect(card.props.accessibilityHint).toBe("View event details")
    expectEventSurface(card)
  })

  it("top-aligns upcoming cards instead of stretching them to the tallest", async () => {
    mockUseCalendarEvents.mockReturnValue([todayEvent()])
    await render(<HomeScreen />)
    expect(
      StyleSheet.flatten(
        screen.getByTestId("upcoming-scroller").props.contentContainerStyle,
      ).alignItems,
    ).toBe("flex-start")
  })

  it("shows partial and complete progress for personal and synced upcoming/timed events", async () => {
    const personal = todayEvent({ id: "personal-1" })
    const synced = todayEvent({
      id: "synced-1",
      title: "Databases",
      userCalendarId: "calendar-1",
      startsAt: new Date(personal.startsAt.getTime() + 2 * 60 * 60 * 1000),
      endsAt: new Date(personal.endsAt.getTime() + 2 * 60 * 60 * 1000),
    })
    mockUseCalendarEvents.mockReturnValue([personal, synced])
    mockUseChecklistProgress.mockReturnValue(
      new Map([
        ["personal-1", { completed: 1, total: 3, isComplete: false }],
        ["synced-1", { completed: 2, total: 2, isComplete: true }],
      ]),
    )

    await render(<HomeScreen />)

    expect(mockUseChecklistProgress).toHaveBeenCalledWith([
      "personal-1",
      "synced-1",
    ])
    expect(
      screen.getAllByText("1/3", { includeHiddenElements: true }).length,
    ).toBeGreaterThanOrEqual(2)
    expect(
      screen.getAllByText("2/2", { includeHiddenElements: true }).length,
    ).toBeGreaterThanOrEqual(2)
    expect(
      screen.getAllByLabelText(/1 of 3 checklist items completed/)[0],
    ).toBeTruthy()
    expect(
      screen.getAllByLabelText(/2 of 2 checklist items completed/)[0],
    ).toBeTruthy()
  })

  it("routes a personal-event card to the unified event-details screen (ADR 024)", async () => {
    mockUseCalendarEvents.mockReturnValue([todayEvent()])
    await render(<HomeScreen />)
    fireEvent.press(screen.getByTestId("upcoming-card-ev-1"))
    expect(mockPush).toHaveBeenCalledWith("/event-details/ev-1")
  })

  it("routes a synced-event tile to the event-details screen", async () => {
    mockUseCalendarEvents.mockReturnValue([
      todayEvent({ id: "sync-1", userCalendarId: "cal-1" }),
    ])
    await render(<HomeScreen />)
    fireEvent.press(screen.getByTestId("today-tile-sync-1"))
    expect(mockPush).toHaveBeenCalledWith("/event-details/sync-1")
  })

  it("pull-to-refresh calls sync()", async () => {
    await render(<HomeScreen />)
    const scroll = screen.getByTestId("home-scroll")
    scroll.props.refreshControl.props.onRefresh()
    expect(mockSync).toHaveBeenCalled()
  })

  it("insets the scroll under the native large-title bar", async () => {
    await render(<HomeScreen />)
    const scroll = screen.getByTestId("home-scroll")
    expect(scroll.props.contentInsetAdjustmentBehavior).toBe("automatic")
    expect(
      StyleSheet.flatten(scroll.props.contentContainerStyle).paddingBottom,
    ).toBe(24)
  })

  it("shows the accessible error banner with a retry that re-syncs", async () => {
    mockUseSyncCalendars.mockReturnValue(syncState({ isError: true }))
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-sync-error")).toBeTruthy()
    fireEvent.press(screen.getByTestId("home-sync-retry"))
    expect(mockSync).toHaveBeenCalled()
  })

  it("disables sync recovery while a refresh is running", async () => {
    mockUseSyncCalendars.mockReturnValue(
      syncState({ isError: true, isSyncing: true }),
    )
    await render(<HomeScreen />)
    const retry = screen.getByTestId("home-sync-retry")
    expect(retry).toBeDisabled()
    await fireEvent.press(retry)
    expect(mockSync).not.toHaveBeenCalled()
  })

  it("adds through the native header item on iOS, with no in-content control", async () => {
    await render(<HomeScreen />)
    const items = headerOptions().unstable_headerRightItems?.() ?? []
    expect(items.map((item) => item.identifier)).toEqual([
      "home-search",
      "home-add-personal-event",
    ])
    const add = items[1]
    expect(add?.accessibilityLabel).toBe("Add personal event")
    add?.onPress()
    expect(mockPush).toHaveBeenCalledWith("/personal-event-form")
    expect(screen.queryByTestId("home-add-personal-event")).toBeNull()
  })

  it("opens offline search from the native header", async () => {
    await render(<HomeScreen />)
    const search = headerOptions()
      .unstable_headerRightItems?.()
      .find((item) => item.identifier === "home-search")
    expect(search?.accessibilityLabel).toBe("Search")
    search?.onPress()
    expect(mockPush).toHaveBeenCalledWith("/search")
  })

  it("offers open, share and hide on a synced tile's long-press menu", async () => {
    const share = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: "sharedAction", activityType: undefined })
    mockUseCalendarEvents.mockReturnValue([
      todayEvent({ id: "sync-1", userCalendarId: "cal-1" }),
    ])
    try {
      await render(<HomeScreen />)
      const openMenu = async () =>
        fireEvent(screen.getByTestId("upcoming-card-sync-1"), "longPress")
      await openMenu()
      expect(screen.getByTestId("menu-action-open")).toHaveTextContent(
        "Open details",
      )
      expect(screen.queryByTestId("menu-action-edit")).toBeNull()
      await fireEvent.press(screen.getByTestId("menu-action-hide"))
      expect(mockHideByUid).toHaveBeenCalledWith("sync-1")

      await openMenu()
      await fireEvent.press(screen.getByTestId("menu-action-share"))
      expect(share).toHaveBeenCalledWith({
        message: expect.stringMatching(/^Algorithms\n.+\nRoom A1$/),
      })

      await openMenu()
      await fireEvent.press(screen.getByTestId("menu-action-open"))
      expect(mockPush).toHaveBeenCalledWith("/event-details/sync-1")
    } finally {
      share.mockRestore()
    }
  })

  it.each([
    [true, /^Algorithms\n.*13:00.*\nRoom A1$/],
    [false, /^Algorithms\n.*1:00\sPM.*\nRoom A1$/],
  ])(
    "shares with the device clock preference (uses24HourClock=%p)",
    async (uses24HourClock, expected) => {
      mockUseUses24HourClock.mockReturnValue(uses24HourClock)
      const share = jest
        .spyOn(Share, "share")
        .mockResolvedValue({ action: "sharedAction", activityType: undefined })
      mockUseCalendarEvents.mockReturnValue([
        todayEvent({ id: "sync-1", userCalendarId: "cal-1" }),
      ])
      try {
        await render(<HomeScreen />)
        await fireEvent(screen.getByTestId("upcoming-card-sync-1"), "longPress")
        await fireEvent.press(screen.getByTestId("menu-action-share"))
        const message = (share.mock.lastCall?.[0] as { message: string })
          .message
        expect(message).toMatch(expected)
        if (uses24HourClock) expect(message).not.toMatch(/PM/)
      } finally {
        share.mockRestore()
      }
    },
  )

  it("offers edit instead of hide on a personal tile's long-press menu", async () => {
    mockUseCalendarEvents.mockReturnValue([todayEvent()])
    await render(<HomeScreen />)
    await fireEvent(screen.getByTestId("upcoming-card-ev-1"), "longPress")
    expect(screen.queryByTestId("menu-action-hide")).toBeNull()
    await fireEvent.press(screen.getByTestId("menu-action-edit"))
    expect(mockPush).toHaveBeenCalledWith("/personal-event-form?uid=ev-1")
  })

  it("snaps the upcoming shelf one card at a time", async () => {
    mockUseCalendarEvents.mockReturnValue([todayEvent()])
    await render(<HomeScreen />)
    const shelf = screen.getByTestId("upcoming-scroller")
    expect(shelf.props.snapToInterval).toBe(208)
    expect(shelf.props.decelerationRate).toBe("fast")
  })

  it("opens Calendar on today from See all", async () => {
    await render(<HomeScreen />)
    expect(
      within(screen.getByLabelText("See all")).getByText("See all"),
    ).toHaveStyle({ color: Colors.light.actionText })
    fireEvent.press(screen.getByLabelText("See all"))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/calendar",
      params: { focusDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    })
  })

  it("summarizes the next active day instead of showing its partial schedule", async () => {
    const tomorrow = todayEvent()
    tomorrow.startsAt.setDate(tomorrow.startsAt.getDate() + 1)
    tomorrow.endsAt.setDate(tomorrow.endsAt.getDate() + 1)
    mockUseCalendarEvents.mockReturnValue([tomorrow])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-next-day")).toBeTruthy()
    expect(screen.queryByTestId("upcoming-scroller")).toBeNull()
    fireEvent.press(screen.getByTestId("home-next-day"))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/calendar",
      params: { focusDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    })
  })

  it("renders all-day events separately from the timed grid", async () => {
    const today = new Date()
    const allDay = todayEvent({
      allDay: true,
      startsAt: new Date(
        Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()),
      ),
      endsAt: new Date(
        Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + 1),
      ),
    })
    mockUseCalendarEvents.mockReturnValue([allDay])
    mockUseChecklistProgress.mockReturnValue(
      new Map([["ev-1", { completed: 1, total: 1, isComplete: true }]]),
    )
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-all-day")).toBeTruthy()
    expect(screen.queryByTestId("today-timeline")).toBeNull()
    expect(screen.queryByText("Enjoy the open day.")).toBeNull()
    expect(screen.getAllByText("All day").length).toBeGreaterThan(0)
    expect(
      screen.getAllByLabelText(
        "Algorithms, All day Room A1. 1 of 1 checklist items completed",
      ),
    ).toHaveLength(1)
    const item = screen.getByRole("button", {
      name: "Algorithms, All day Room A1. 1 of 1 checklist items completed",
    })
    expect(item.props.accessibilityHint).toBe("View event details")
    expect(within(screen.getByTestId("home-all-day")).getByRole("button")).toBe(
      item,
    )
    expectEventSurface(item)
    expect(
      screen.getByText("1/1", { includeHiddenElements: true }),
    ).toBeTruthy()
    expect(screen.queryByTestId("upcoming-scroller")).toBeNull()
  })

  it("captions a >= 24h cross-midnight timed event as all-day, like its lane", async () => {
    // 36h crossing midnight: the all-day lane holds it, so the caption must
    // not call it ongoing (and the timeline must not draw it).
    const multiDay = todayEvent({
      startsAt: new Date(2026, 5, 15, 20),
      endsAt: new Date(2026, 5, 17, 8),
    })
    mockUseCalendarEvents.mockReturnValue([multiDay])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-all-day")).toBeTruthy()
    expect(screen.queryByTestId("today-timeline")).toBeNull()
    expect(
      screen.getByText("On the schedule all day, with no fixed time."),
    ).toBeTruthy()
  })

  it("still previews tomorrow on an all-day-only day instead of claiming it finished", async () => {
    const today = new Date()
    const allDay = todayEvent({
      allDay: true,
      startsAt: new Date(
        Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()),
      ),
      endsAt: new Date(
        Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + 1),
      ),
    })
    const tomorrow = todayEvent({ id: "ev-2" })
    tomorrow.startsAt.setDate(tomorrow.startsAt.getDate() + 1)
    tomorrow.endsAt.setDate(tomorrow.endsAt.getDate() + 1)
    mockUseCalendarEvents.mockReturnValue([allDay, tomorrow])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-all-day")).toBeTruthy()
    expect(screen.queryByText("Everything is finished for today.")).toBeNull()
    expect(screen.getByTestId("home-next-day")).toBeTruthy()
  })

  it("still previews tomorrow when today's only event is a >= 24h promoted one", async () => {
    const multiDay = todayEvent({
      startsAt: new Date(2026, 5, 15, 20),
      endsAt: new Date(2026, 5, 17, 8),
    })
    const tomorrow = todayEvent({ id: "ev-2" })
    tomorrow.startsAt.setDate(tomorrow.startsAt.getDate() + 1)
    tomorrow.endsAt.setDate(tomorrow.endsAt.getDate() + 1)
    mockUseCalendarEvents.mockReturnValue([multiDay, tomorrow])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-all-day")).toBeTruthy()
    expect(screen.queryByText("Everything is finished for today.")).toBeNull()
    expect(screen.getByTestId("home-next-day")).toBeTruthy()
  })

  it("says the day is finished once today's timed events are over", async () => {
    const past = todayEvent({
      startsAt: new Date(2026, 5, 16, 8),
      endsAt: new Date(2026, 5, 16, 9),
    })
    const tomorrow = todayEvent({ id: "ev-2" })
    tomorrow.startsAt.setDate(tomorrow.startsAt.getDate() + 1)
    tomorrow.endsAt.setDate(tomorrow.endsAt.getDate() + 1)
    mockUseCalendarEvents.mockReturnValue([past, tomorrow])
    await render(<HomeScreen />)
    expect(screen.getByText("Everything is finished for today.")).toBeTruthy()
    expect(screen.queryByTestId("home-next-day")).toBeNull()
  })

  it("uses the FAB as Android's add affordance", async () => {
    const original = Platform.OS
    Platform.OS = "android"
    try {
      await render(<HomeScreen />)
      expect(
        screen.getAllByLabelText("Add personal event", {
          includeHiddenElements: true,
        }),
      ).toHaveLength(1)
      expect(headerOptions().unstable_headerRightItems).toBeUndefined()
      expect(
        StyleSheet.flatten(
          screen.getByTestId("home-scroll").props.contentContainerStyle,
        ).paddingBottom,
      ).toBe(Layout.fabClearance)
      fireEvent.press(screen.getByTestId("home-add-personal-event"))
      expect(mockPush).toHaveBeenCalledWith("/personal-event-form")
    } finally {
      Platform.OS = original
    }
  })

  it("refreshes ongoing state at the next minute while Home stays focused", async () => {
    const ongoing = todayEvent({
      startsAt: new Date(2026, 5, 16, 11, 0),
      endsAt: new Date(2026, 5, 16, 12, 1),
    })
    mockUseCalendarEvents.mockReturnValue([ongoing])
    await render(<HomeScreen />)
    expect(screen.getByText("In progress until 12:01.")).toBeTruthy()
    await act(async () => {
      jest.advanceTimersByTime(60_100)
      await Promise.resolve()
    })
    expect(
      screen.getByText("Your schedule is finished for today."),
    ).toBeTruthy()
  })
  it("recomputes today on foreground resume after an overnight sleep (G3-M9)", async () => {
    // JS timers are suspended while the app is backgrounded: the minute tick
    // never fires overnight, so only the foreground transition can refresh now.
    let appStateListener: ((state: AppStateStatus) => void) | undefined
    const addListener = jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, listener) => {
        appStateListener = listener
        return { remove: jest.fn() }
      })
    try {
      await render(<HomeScreen />)
      const lastRange = () =>
        mockUseCalendarEvents.mock.calls.at(-1)?.[0] as {
          civilFromDay: string
        }
      expect(lastRange().civilFromDay).toBe("2026-06-16")

      await act(async () => {
        appStateListener?.("background")
        jest.setSystemTime(new Date(2026, 5, 17, 8, 0))
        appStateListener?.("active")
        await Promise.resolve()
      })

      expect(lastRange().civilFromDay).toBe("2026-06-17")
    } finally {
      addListener.mockRestore()
      jest.setSystemTime(new Date(2026, 5, 16, 12, 0))
    }
  })
})
