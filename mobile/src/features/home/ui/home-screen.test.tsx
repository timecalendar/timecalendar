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
import type { TestInstance } from "test-renderer"

import { useIsOnline } from "@/api/query-managers"
import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import {
  useCalendarEventsSnapshot,
  useSyncCalendars,
} from "@/features/calendar/data"
import { useChecklistProgress } from "@/features/event-checklists"
import { useTasksHub } from "@/features/tasks-hub/data"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import i18n from "@/i18n"
import {
  Layout,
  resolveEventAppearance,
  resolveResponsiveLayout,
} from "@/theme"

import { HomeScreen } from "./home-screen"

// Presentational screen: renders through the real theme + i18n trees. The
// events, calendars, sync, network, checklist and tasks-hub seams are mocked
// to drive each Home state deterministically; the home selectors run for real
// (pure). Navigation and pull-to-refresh are asserted against the mocks.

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

jest.mock("@/features/tasks-hub/data", () => ({
  ...jest.requireActual("@/features/tasks-hub/data"),
  useTasksHub: jest.fn(),
}))

jest.mock("@/features/activity/data", () => ({
  ...jest.requireActual("@/features/activity/data"),
  useActivityState: () => ({
    lastReadAt: null,
    unreadCount: 0,
    lastSuccessfulRefreshAt: null,
    olderPageCursor: null,
    olderPageComplete: false,
  }),
}))

jest.mock("@/api/query-managers", () => ({
  ...jest.requireActual("@/api/query-managers"),
  useIsOnline: jest.fn(),
}))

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

// The server-typed exam uids live in the SQLite cache; the keyword half of the
// canonical detector runs for real.
let mockExamTypeUids: ReadonlySet<string> = new Set()
jest.mock("@/features/home/data/use-exam-type-uids", () => ({
  useExamTypeUids: () => mockExamTypeUids,
}))

let mockReduceMotion: boolean | null = false
jest.mock("@/hooks/use-reduced-motion", () => ({
  useReducedMotion: () => mockReduceMotion,
}))

jest.mock("@/hooks/use-uses-24-hour-clock", () => ({
  useUses24HourClock: jest.fn(),
}))

let mockFontScale = 1
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 402,
    height: 874,
    scale: 3,
    fontScale: mockFontScale,
  }),
}))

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

const mockUseCalendarEvents = jest.fn()
let mockEventsReady = true
let mockEventsRevision = "r1"
const mockUseCalendarEventsSnapshot = useCalendarEventsSnapshot as jest.Mock
const mockUseSyncCalendars = useSyncCalendars as jest.Mock
const mockUseChecklistProgress = useChecklistProgress as jest.Mock
const mockUseUserCalendarsSnapshot = useUserCalendarsSnapshot as jest.Mock
const mockUseUses24HourClock = useUses24HourClock as jest.Mock
const mockUseIsOnline = useIsOnline as jest.Mock
const mockUseTasksHub = useTasksHub as jest.Mock
const mockSync = jest.fn()
const mockPush = router.push as jest.Mock

const heldCalendars = {
  calendars: [{ id: "cal-1", lastUpdatedAt: new Date(2026, 5, 16, 9, 12) }],
  ready: true,
  revision: "1",
}
const noCalendars = { calendars: [], ready: true, revision: "1" }

type HeaderOptions = {
  title?: string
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

// Tuesday 16 June 2026, 12:00 (device zone, which is also the display zone).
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

function tasksHub(overrides = {}) {
  return {
    ready: true,
    now: new Date(2026, 5, 16, 12, 0),
    zone: "Europe/Paris",
    groups: { open: [], completed: [] },
    summary: { open: 0, overdue: 0, today: 0, nextExam: undefined },
    ...overrides,
  }
}

// A device-local instant on 16 June 2026, `days` later when given.
const at = (hour: number, minute = 0, days = 0) =>
  new Date(2026, 5, 16 + days, hour, minute)

// A timed event. A userCalendarId marks a synced event, none a personal one
// (the merged source's rule).
function makeEvent({
  id = "ev-1",
  title = "Algorithms",
  startsAt = at(13),
  endsAt = at(14),
  synced = true,
  ...rest
}: {
  id?: string
  title?: string
  startsAt?: Date
  endsAt?: Date
  synced?: boolean
  location?: string | undefined
  canceled?: boolean
  allDay?: boolean
  color?: string
} = {}) {
  return {
    version: 1 as const,
    kind: rest.allDay === true ? ("date-only" as const) : ("timed" as const),
    id,
    title,
    color: "#1E88E5",
    startsAt,
    endsAt,
    location: "Room A1",
    allDay: false,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: synced ? "cal-1" : undefined,
    identity: { source: synced ? "synced" : "personal", uid: id },
    ...rest,
  }
}

function allDayToday(overrides = {}) {
  return makeEvent({
    id: "all-day",
    title: "Erasmus info day",
    allDay: true,
    startsAt: new Date(Date.UTC(2026, 5, 16)),
    endsAt: new Date(Date.UTC(2026, 5, 17)),
    location: undefined,
    ...overrides,
  })
}

// The host elements with one of `ids`, in screen (tree) order.
function inTreeOrder(ids: readonly string[]): string[] {
  const found: string[] = []
  const visit = (node: TestInstance | string) => {
    if (typeof node === "string") return
    const id = node.props.testID
    if (typeof id === "string" && ids.includes(id) && !found.includes(id)) {
      found.push(id)
    }
    node.children.forEach(visit)
  }
  visit(screen.getByTestId("home-scroll"))
  return found
}

const rowStyle = (id: string) =>
  StyleSheet.flatten(screen.getByTestId(`home-row-${id}`).props.style)

const lightAppearance = resolveEventAppearance({
  color: "#1E88E5",
  scheme: "light",
  increasedContrast: false,
})

beforeEach(async () => {
  await i18n.changeLanguage("en")
  mockSync.mockReset()
  mockPush.mockReset()
  mockHideByUid.mockReset()
  mockScreenOptions.mockClear()
  mockFontScale = 1
  mockReduceMotion = false
  mockExamTypeUids = new Set()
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
  mockUseUses24HourClock.mockReturnValue(true)
  mockUseIsOnline.mockReturnValue(true)
  mockUseTasksHub.mockReturnValue(tasksHub())
})

describe("HomeScreen header", () => {
  it("titles the page with today's date and keeps the native actions", async () => {
    await render(<HomeScreen />)
    expect(headerOptions().title).toBe("Tue 16 Jun")
    const items = headerOptions().unstable_headerRightItems?.() ?? []
    expect(items.map((item) => item.identifier)).toEqual([
      "home-search",
      "home-add-personal-event",
    ])
    expect(items[0]?.accessibilityLabel).toBe("Search")
    items[0]?.onPress()
    expect(mockPush).toHaveBeenCalledWith("/search")
    expect(items[1]?.accessibilityLabel).toBe("Add personal event")
    items[1]?.onPress()
    expect(mockPush).toHaveBeenCalledWith("/personal-event-form")
    // No in-content add control on iOS.
    expect(screen.queryByTestId("home-add-personal-event")).toBeNull()
  })

  it("titles the page in French", async () => {
    await i18n.changeLanguage("fr")
    await render(<HomeScreen />)
    expect(headerOptions().title).toBe("mar. 16 juin")
  })

  it("never greets: the content states facts only", async () => {
    mockUseCalendarEvents.mockReturnValue([makeEvent()])
    await render(<HomeScreen />)
    expect(
      screen.queryByText(
        /good (morning|afternoon|evening)|enjoy|day is yours|have a|lovely/i,
      ),
    ).toBeNull()
    expect(screen.getByTestId("home-summary")).toHaveTextContent("1 class")
  })

  it("uses the FAB as Android's add affordance and clears it", async () => {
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
      await fireEvent.press(screen.getByTestId("home-add-personal-event"))
      expect(mockPush).toHaveBeenCalledWith("/personal-event-form")
    } finally {
      Platform.OS = original
    }
  })

  it.each([390, 768, 1024])(
    "keeps the content in the responsive lane at %ipx",
    async (width) => {
      mockUseCalendarEvents.mockReturnValue([makeEvent()])
      await render(<HomeScreen />)
      await fireEvent(screen.getByTestId("home-responsive-owner"), "layout", {
        nativeEvent: { layout: { width, height: 0 } },
      })
      let lane = screen.getByTestId("home-agenda").parent
      while (
        lane !== null &&
        StyleSheet.flatten(lane.props.style).maxWidth === undefined
      ) {
        lane = lane.parent
      }
      const metrics = resolveResponsiveLayout(width, "standard")
      expect(StyleSheet.flatten(lane?.props.style)).toMatchObject({
        maxWidth: (metrics.maxContentWidth ?? 0) + 2 * metrics.gutter,
        paddingHorizontal: metrics.gutter,
      })
    },
  )
})

describe("HomeScreen — busy school day", () => {
  const past = makeEvent({
    id: "past",
    title: "Statistics",
    startsAt: at(8),
    endsAt: at(9),
  })
  const past2 = makeEvent({
    id: "past-2",
    title: "Probability",
    startsAt: at(9),
    endsAt: at(10, 15),
  })
  const live = makeEvent({
    id: "live",
    title: "Linear Algebra",
    startsAt: at(11),
    endsAt: at(12, 30),
    location: "Amphi B",
  })
  const lunch = makeEvent({
    id: "lunch",
    title: "Lunch with Léa",
    synced: false,
    startsAt: at(12, 45),
    endsAt: at(13, 30),
    location: undefined,
  })
  const canceled = makeEvent({
    id: "canceled",
    title: "Economics seminar",
    startsAt: at(16),
    endsAt: at(17, 30),
    location: "Room A-112",
    canceled: true,
  })

  beforeEach(() => {
    mockUseCalendarEvents.mockReturnValue([
      past,
      past2,
      live,
      lunch,
      canceled,
      allDayToday(),
    ])
    mockUseChecklistProgress.mockReturnValue(
      new Map([["live", { completed: 2, total: 3, isComplete: false }]]),
    )
  })

  it("summarizes the classes and personal events that take place", async () => {
    await render(<HomeScreen />)
    // The canceled seminar does not count.
    expect(screen.getByTestId("home-summary")).toHaveTextContent(
      "3 classes, 1 personal event",
    )
  })

  it("lists all-day, earlier, live and later events in one column", async () => {
    await render(<HomeScreen />)
    expect(
      inTreeOrder([
        "home-event-all-day",
        "home-earlier",
        "home-event-live",
        "home-event-lunch",
        "home-event-canceled",
        "home-coming-up",
      ]),
    ).toEqual([
      "home-event-all-day",
      "home-earlier",
      "home-event-live",
      "home-event-lunch",
      "home-event-canceled",
      "home-coming-up",
    ])
    // The finished classes fold away mid-day until asked for.
    expect(screen.queryByTestId("home-event-past")).toBeNull()
    expect(screen.queryByTestId("home-event-past-2")).toBeNull()
    expect(
      screen.getByText("All day", { includeHiddenElements: true }),
    ).toBeTruthy()
    expect(screen.getByText("Personal")).toBeTruthy()
  })

  it("puts the live class in focus with its time left and elapsed bar", async () => {
    await render(<HomeScreen />)
    expect(rowStyle("live").backgroundColor).toBe(lightAppearance.surface)
    expect(rowStyle("lunch").backgroundColor).toBeUndefined()
    expect(
      screen.getByTestId("home-focus-pill", { includeHiddenElements: true }),
    ).toHaveTextContent("30 min left")
    expect(
      StyleSheet.flatten(
        screen.getByTestId("home-row-live-bar-fill", {
          includeHiddenElements: true,
        }).props.style,
      ).height,
    ).toBe(`${(60 / 90) * 100}%`)
    // The room is what a student looks for in the hallway: primary contrast,
    // and room for a long ADE string to wrap instead of clipping.
    const room = screen.getByText("Amphi B")
    expect(StyleSheet.flatten(room.props.style).color).toBe(
      lightAppearance.foreground,
    )
    expect(room.parent?.props.numberOfLines).toBe(2)
    const row = screen.getByTestId("home-event-live")
    expect(row.props.accessibilityLabel).toBe(
      "30 min left, Linear Algebra, 11:00 – 12:30 Amphi B. 2 of 3 checklist items completed",
    )
    expect(row.props.accessibilityHint).toBe("View event details")
    expect(
      screen.getByText("2/3", { includeHiddenElements: true }),
    ).toBeTruthy()
  })

  it("reads a canceled event as canceled", async () => {
    await render(<HomeScreen />)
    expect(screen.getByText("Cancelled")).toBeTruthy()
    // The status leads the detail line, before the room, in red.
    expect(screen.getByTestId("home-event-canceled")).toHaveTextContent(
      /Cancelled, Room A-112/,
    )
    expect(
      StyleSheet.flatten(screen.getByText("Economics seminar").props.style)
        .textDecorationLine,
    ).toBe("line-through")
    expect(
      StyleSheet.flatten(
        screen.getByTestId("home-row-canceled-bar", {
          includeHiddenElements: true,
        }).props.style,
      ).opacity,
    ).toBeLessThan(1)
    expect(
      screen.getByTestId("home-event-canceled").props.accessibilityLabel,
    ).toMatch(/^Cancelled, Economics seminar, 16:00 – 17:30/)
  })

  it("expands and folds the earlier events", async () => {
    await render(<HomeScreen />)
    const earlier = screen.getByTestId("home-earlier")
    expect(earlier.props.accessibilityLabel).toBe("2 earlier events")
    expect(earlier.props.accessibilityState).toMatchObject({ expanded: false })
    await fireEvent.press(earlier)
    expect(screen.getByTestId("home-event-past")).toBeTruthy()
    expect(screen.getByTestId("home-event-past-2")).toBeTruthy()
    expect(
      screen.getByTestId("home-earlier").props.accessibilityState,
    ).toMatchObject({ expanded: true })
    await fireEvent.press(screen.getByTestId("home-earlier"))
    expect(screen.queryByTestId("home-event-past")).toBeNull()
  })

  it("draws a personal event's bar hollow and tags it Personal", async () => {
    await render(<HomeScreen />)
    expect(
      StyleSheet.flatten(
        screen.getByTestId("home-row-lunch-bar", {
          includeHiddenElements: true,
        }).props.style,
      ),
    ).toMatchObject({ borderWidth: 1, borderColor: lightAppearance.accent })
    expect(
      StyleSheet.flatten(
        screen.getByTestId("home-row-live-bar", {
          includeHiddenElements: true,
        }).props.style,
      ).borderWidth,
    ).toBeUndefined()
    expect(screen.getByTestId("home-event-lunch")).toHaveTextContent(/Personal/)
    expect(
      screen.getByTestId("home-event-lunch").props.accessibilityLabel,
    ).toMatch(/^Personal, Lunch with Léa/)
  })

  it("opens every event in Event Details", async () => {
    await render(<HomeScreen />)
    await fireEvent.press(screen.getByTestId("home-event-live"))
    expect(mockPush).toHaveBeenCalledWith("/event-details/live")
    await fireEvent.press(screen.getByTestId("home-event-lunch"))
    expect(mockPush).toHaveBeenCalledWith("/event-details/lunch")
  })
})

// The live dot's breathing loop, read off its animated opacity.
async function dotOpacityAfter(ms: number): Promise<number | undefined> {
  await act(async () => {
    jest.advanceTimersByTime(ms)
    await Promise.resolve()
  })
  return StyleSheet.flatten(
    screen.getByTestId("home-focus-dot", { includeHiddenElements: true }).props
      .style,
  ).opacity
}

describe("HomeScreen — motion", () => {
  const live = () => makeEvent({ id: "live", startsAt: at(11), endsAt: at(13) })

  it("breathes the live dot", async () => {
    mockUseCalendarEvents.mockReturnValue([live()])
    await render(<HomeScreen />)
    expect(await dotOpacityAfter(600)).toBeLessThan(1)
  })

  it.each([true, null])(
    "keeps the live dot still under Reduce Motion (%p)",
    async (reduceMotion) => {
      mockReduceMotion = reduceMotion
      mockUseCalendarEvents.mockReturnValue([live()])
      await render(<HomeScreen />)
      expect(await dotOpacityAfter(600)).toBe(1)
    },
  )

  it("keeps the next class's dot still", async () => {
    mockUseCalendarEvents.mockReturnValue([makeEvent({ id: "next" })])
    await render(<HomeScreen />)
    expect(await dotOpacityAfter(600)).toBe(1)
  })
})

describe("HomeScreen — between classes", () => {
  it("moves the focus to the next class with when it starts", async () => {
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({ id: "done", startsAt: at(10), endsAt: at(11, 45) }),
      makeEvent({
        id: "next",
        title: "Databases",
        startsAt: at(12, 12),
        endsAt: at(14),
      }),
      makeEvent({ id: "later", startsAt: at(15), endsAt: at(16) }),
    ])
    await render(<HomeScreen />)
    expect(rowStyle("next").backgroundColor).toBe(lightAppearance.surface)
    expect(rowStyle("later").backgroundColor).toBeUndefined()
    expect(
      screen.getByTestId("home-focus-pill", { includeHiddenElements: true }),
    ).toHaveTextContent("Starts in 12 min")
    // Only a running class fills its bar.
    expect(
      screen.queryByTestId("home-row-next-bar-fill", {
        includeHiddenElements: true,
      }),
    ).toBeNull()
  })

  it("never counts down to a canceled class", async () => {
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({
        id: "dropped",
        title: "Economics",
        startsAt: at(12, 30),
        endsAt: at(13),
        canceled: true,
      }),
      makeEvent({ id: "next", startsAt: at(13), endsAt: at(14) }),
    ])
    await render(<HomeScreen />)
    expect(rowStyle("dropped").backgroundColor).toBeUndefined()
    expect(rowStyle("next").backgroundColor).toBe(lightAppearance.surface)
    expect(
      screen.getByTestId("home-focus-pill", { includeHiddenElements: true }),
    ).toHaveTextContent("Starts in 1 h")
  })

  it("keeps a single finished class listed, muted, instead of folding it", async () => {
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({
        id: "done",
        title: "Statistics",
        startsAt: at(9),
        endsAt: at(10),
      }),
      makeEvent({ id: "next", startsAt: at(13), endsAt: at(14) }),
    ])
    await render(<HomeScreen />)
    expect(screen.queryByTestId("home-earlier")).toBeNull()
    expect(screen.getByTestId("home-event-done")).toBeTruthy()
    expect(
      StyleSheet.flatten(screen.getByText("Statistics").props.style).color,
    ).not.toBe(lightAppearance.foreground)
    // The gap that already began is the focus pill's to speak.
    expect(screen.queryByTestId("home-gap-next")).toBeNull()
  })

  it("keeps the next class's room in primary contrast, other rooms quiet", async () => {
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({
        id: "next",
        startsAt: at(12, 30),
        endsAt: at(13, 30),
        location:
          "Bâtiment Esclangon - Amphi 25 (RDC) - Campus Pierre et Marie Curie",
      }),
      makeEvent({
        id: "later",
        startsAt: at(14),
        endsAt: at(15),
        location: "Room C-204",
      }),
    ])
    await render(<HomeScreen />)
    const room = screen.getByText(/Amphi 25/)
    expect(StyleSheet.flatten(room.props.style).color).toBe(
      lightAppearance.foreground,
    )
    expect(room.parent?.props.numberOfLines).toBe(2)
    const quiet = screen.getByText("Room C-204")
    expect(quiet.props.numberOfLines).toBe(1)
  })

  it("speaks longer waits in hours and minutes", async () => {
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({ id: "next", startsAt: at(13, 20), endsAt: at(14) }),
    ])
    await render(<HomeScreen />)
    expect(
      screen.getByTestId("home-focus-pill", { includeHiddenElements: true }),
    ).toHaveTextContent("Starts in 1 h 20 min")
  })

  it("speaks the focus in French", async () => {
    await i18n.changeLanguage("fr")
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({ id: "live", startsAt: at(11), endsAt: at(12, 18) }),
    ])
    await render(<HomeScreen />)
    expect(
      screen.getByTestId("home-focus-pill", { includeHiddenElements: true }),
    ).toHaveTextContent("Encore 18 min")
    expect(screen.getByTestId("home-summary")).toHaveTextContent("1 cours")
  })
})

describe("HomeScreen — row details", () => {
  it("names an exam in words, by keyword or by the server's type", async () => {
    mockExamTypeUids = new Set(["typed"])
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({
        id: "partiel",
        title: "Partiel Droit civil",
        startsAt: at(13),
        endsAt: at(15),
        location: "Amphi B",
      }),
      makeEvent({
        id: "typed",
        title: "Droit des contrats",
        startsAt: at(16),
        endsAt: at(17),
        location: "Salle 12",
      }),
      makeEvent({ id: "class", startsAt: at(17), endsAt: at(18) }),
    ])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-event-partiel")).toHaveTextContent(
      /Exam, Amphi B/,
    )
    expect(screen.getByTestId("home-event-typed")).toHaveTextContent(
      /Exam, Salle 12/,
    )
    expect(screen.getByTestId("home-event-class")).not.toHaveTextContent(/Exam/)
    expect(
      screen.getByTestId("home-event-typed").props.accessibilityLabel,
    ).toMatch(/^Exam, Droit des contrats/)
  })

  it("names an exam in French", async () => {
    await i18n.changeLanguage("fr")
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({
        id: "ds",
        title: "DS Analyse",
        startsAt: at(13),
        endsAt: at(15),
        location: "Amphi B",
      }),
    ])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-event-ds")).toHaveTextContent(
      /Examen, Amphi B/,
    )
  })

  it("keeps a personal event's real place before its Personal tag", async () => {
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({
        id: "shift",
        title: "Library shift",
        synced: false,
        startsAt: at(14),
        endsAt: at(16),
        location: "BU Sciences",
      }),
    ])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-event-shift")).toHaveTextContent(
      /BU Sciences, Personal/,
    )
    expect(
      StyleSheet.flatten(
        screen.getByTestId("home-row-shift-bar", {
          includeHiddenElements: true,
        }).props.style,
      ).borderWidth,
    ).toBe(1)
  })

  it("names an hour or more of free time between two events", async () => {
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({ id: "a", startsAt: at(13), endsAt: at(14) }),
      makeEvent({ id: "b", startsAt: at(15, 45), endsAt: at(16, 30) }),
      makeEvent({ id: "c", startsAt: at(17), endsAt: at(18) }),
      makeEvent({
        id: "dropped",
        startsAt: at(18),
        endsAt: at(19),
        canceled: true,
      }),
      makeEvent({ id: "d", startsAt: at(20), endsAt: at(21) }),
    ])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-gap-b")).toHaveTextContent("1 h 45 free")
    // 30 minutes is not worth a line.
    expect(screen.queryByTestId("home-gap-c")).toBeNull()
    // A canceled class is free time: the gap runs to the next event.
    expect(screen.getByTestId("home-gap-d")).toHaveTextContent("2 h free")
    expect(screen.queryByTestId("home-gap-dropped")).toBeNull()
    expect(inTreeOrder(["home-event-a", "home-gap-b", "home-event-b"])).toEqual(
      ["home-event-a", "home-gap-b", "home-event-b"],
    )
    expect(
      inTreeOrder(["home-event-dropped", "home-gap-d", "home-event-d"]),
    ).toEqual(["home-event-dropped", "home-gap-d", "home-event-d"])
  })

  it("names free time in French", async () => {
    await i18n.changeLanguage("fr")
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({ id: "a", startsAt: at(13), endsAt: at(14) }),
      makeEvent({ id: "b", startsAt: at(15, 45), endsAt: at(16, 30) }),
      makeEvent({ id: "c", startsAt: at(18, 30), endsAt: at(19) }),
    ])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-gap-b")).toHaveTextContent(
      "1 h 45 de libre",
    )
    expect(screen.getByTestId("home-gap-c")).toHaveTextContent("2 h de libre")
  })
})

describe("HomeScreen — end of day", () => {
  it("folds the finished day and lists the next active day on top", async () => {
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({ id: "a", startsAt: at(8), endsAt: at(9) }),
      makeEvent({ id: "b", startsAt: at(9), endsAt: at(11) }),
      makeEvent({
        id: "tomorrow",
        title: "Droit civil",
        startsAt: at(8, 0, 1),
        endsAt: at(10, 0, 1),
        location: "Amphi Cassin",
      }),
    ])
    await render(<HomeScreen />)
    expect(
      inTreeOrder(["home-next-day-agenda", "home-coming-up", "home-agenda"]),
    ).toEqual(["home-next-day-agenda", "home-coming-up", "home-agenda"])
    expect(screen.getByRole("header", { name: "Today" })).toBeTruthy()
    expect(screen.getByText("2 earlier")).toBeTruthy()
    expect(screen.queryByTestId("home-event-a")).toBeNull()
    expect(screen.queryByTestId("home-focus-pill")).toBeNull()
    // Listed in full instead of folded into one row: 08:00 and the room show
    // with no tap.
    expect(screen.queryByTestId("home-next-day")).toBeNull()
    expect(
      screen.getByRole("header", {
        name: "Wednesday 17 Jun, 1 class until 10:00",
      }),
    ).toBeTruthy()
    const tomorrow = screen.getByTestId("home-next-event-tomorrow")
    expect(tomorrow).toHaveTextContent(/Droit civil/)
    expect(tomorrow).toHaveTextContent(/Amphi Cassin/)
    expect(
      screen.getByText("08:00", { includeHiddenElements: true }),
    ).toBeTruthy()
    await fireEvent.press(tomorrow)
    expect(mockPush).toHaveBeenCalledWith("/event-details/tomorrow")
    await fireEvent.press(screen.getByTestId("home-next-day-open"))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/calendar",
      params: { focusDate: "2026-06-17" },
    })
  })

  it("ends the day at the last class: a late personal event stays listed above", async () => {
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({ id: "a", startsAt: at(8), endsAt: at(10) }),
      makeEvent({
        id: "gym",
        title: "Gym",
        synced: false,
        startsAt: at(19),
        endsAt: at(20),
        location: undefined,
      }),
      makeEvent({
        id: "tomorrow",
        startsAt: at(8, 0, 1),
        endsAt: at(10, 0, 1),
      }),
    ])
    await render(<HomeScreen />)
    expect(
      inTreeOrder(["home-event-gym", "home-next-day-agenda", "home-coming-up"]),
    ).toEqual(["home-event-gym", "home-next-day-agenda", "home-coming-up"])
    expect(screen.getByTestId("home-next-event-tomorrow")).toBeTruthy()
    expect(screen.queryByTestId("home-next-day")).toBeNull()
  })

  it("lists four of a long next day and leaves the rest to the Calendar", async () => {
    mockUseCalendarEvents.mockReturnValue(
      [8, 9, 10, 11, 13, 15].map((hour) =>
        makeEvent({
          id: `mon-${hour}`,
          startsAt: at(hour, 0, 1),
          endsAt: at(hour + 1, 0, 1),
        }),
      ),
    )
    await render(<HomeScreen />)
    for (const hour of [8, 9, 10, 11]) {
      expect(screen.getByTestId(`home-next-event-mon-${hour}`)).toBeTruthy()
    }
    expect(screen.queryByTestId("home-next-event-mon-13")).toBeNull()
    const open = screen.getByTestId("home-next-day-open")
    expect(open).toHaveTextContent(/Open in Calendar/)
    expect(open).toHaveTextContent(/2 more/)
    expect(open.props.accessibilityLabel).toBe("Open in Calendar, 2 more")
  })

  it("rolls finished classes into the earlier row at the next minute", async () => {
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({ id: "done", startsAt: at(9), endsAt: at(10) }),
      makeEvent({ id: "ending", startsAt: at(11), endsAt: at(12, 1) }),
    ])
    await render(<HomeScreen />)
    expect(
      screen.getByTestId("home-focus-pill", { includeHiddenElements: true }),
    ).toHaveTextContent("1 min left")
    expect(screen.queryByTestId("home-earlier")).toBeNull()
    await act(async () => {
      jest.advanceTimersByTime(60_100)
      await Promise.resolve()
    })
    expect(screen.queryByTestId("home-focus-pill")).toBeNull()
    expect(screen.getByText("2 earlier")).toBeTruthy()
  })
})

describe("HomeScreen — free day", () => {
  const operatingSystems = makeEvent({
    id: "os",
    title: "Operating Systems",
    startsAt: at(8, 30, 2),
    endsAt: at(10, 0, 2),
    color: "#8C9BFF",
  })
  const networks = makeEvent({
    id: "net",
    title: "Networks",
    startsAt: at(15, 0, 2),
    endsAt: at(17, 0, 2),
  })

  it("says there are no classes once and lists the next active day", async () => {
    mockUseCalendarEvents.mockReturnValue([networks, operatingSystems])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-summary")).toHaveTextContent(
      "No classes today",
    )
    expect(screen.getAllByText(/no classes|nothing/i)).toHaveLength(1)
    expect(screen.queryByTestId("home-agenda")).toBeNull()
    expect(screen.queryByTestId("home-next-day")).toBeNull()
    expect(
      screen.getByRole("header", {
        name: "Thursday 18 Jun, 2 classes until 17:00",
      }),
    ).toBeTruthy()
    expect(inTreeOrder(["home-next-event-os", "home-next-event-net"])).toEqual([
      "home-next-event-os",
      "home-next-event-net",
    ])
    expect(screen.getByTestId("home-next-event-os")).toHaveTextContent(
      /Operating Systems/,
    )
    // Tasks & exams stays in Coming up below the listed day.
    expect(inTreeOrder(["home-next-day-agenda", "home-tasks"])).toEqual([
      "home-next-day-agenda",
      "home-tasks",
    ])
    await fireEvent.press(screen.getByTestId("home-next-day-open"))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/calendar",
      params: { focusDate: "2026-06-18" },
    })
  })

  it("keeps today's all-day items below Coming up", async () => {
    mockUseCalendarEvents.mockReturnValue([allDayToday(), operatingSystems])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-summary")).toHaveTextContent(
      "No classes today",
    )
    expect(
      inTreeOrder([
        "home-next-day-agenda",
        "home-coming-up",
        "home-event-all-day",
      ]),
    ).toEqual(["home-next-day-agenda", "home-coming-up", "home-event-all-day"])
  })

  it("confirms a connected timetable with an empty window landed", async () => {
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-summary")).toHaveTextContent(
      "No classes in the next 14 days",
    )
    expect(screen.getByTestId("home-updated")).toHaveTextContent(
      "Updated 09:12",
    )
    expect(screen.queryByTestId("home-next-day")).toBeNull()
    expect(screen.queryByTestId("home-next-day-agenda")).toBeNull()
    expect(screen.queryByTestId("home-setup")).toBeNull()
    expect(screen.getByTestId("home-tasks")).toBeTruthy()
  })

  it("confirms the empty window in French", async () => {
    await i18n.changeLanguage("fr")
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-summary")).toHaveTextContent(
      "Aucun cours dans les 14 prochains jours",
    )
    expect(screen.getByTestId("home-updated")).toHaveTextContent(
      "Mis à jour à 09:12",
    )
  })
})

describe("HomeScreen — Coming up next day", () => {
  // Today still has a class, so the next active day stays one row.
  const today = makeEvent({ id: "today", startsAt: at(13), endsAt: at(14) })
  const wednesday = [
    makeEvent({
      id: "civil",
      title: "Droit civil",
      startsAt: at(8, 0, 1),
      endsAt: at(10, 0, 1),
      location: "Amphi Cassin",
      color: "#8C9BFF",
    }),
    makeEvent({ id: "w2", startsAt: at(10, 15, 1), endsAt: at(12, 0, 1) }),
    makeEvent({ id: "w3", startsAt: at(13, 30, 1), endsAt: at(15, 0, 1) }),
    makeEvent({ id: "w4", startsAt: at(15, 15, 1), endsAt: at(17, 0, 1) }),
  ]

  it("leads the row with a compact day badge and names the day's span", async () => {
    mockUseCalendarEvents.mockReturnValue([today, ...wednesday])
    await render(<HomeScreen />)
    const nextDay = screen.getByTestId("home-next-day")
    expect(nextDay).toHaveTextContent(/4 classes, 08:00 – 17:00/)
    expect(nextDay).toHaveTextContent(/First: Droit civil, Amphi Cassin/)
    // The badge names the day, so the label does not repeat it.
    expect(nextDay).not.toHaveTextContent(/Wednesday/)
    const badge = screen.getByTestId("home-next-day-badge", {
      includeHiddenElements: true,
    })
    expect(badge).toHaveTextContent("Wed17")
    expect(
      screen.getByTestId("home-next-day-date", { includeHiddenElements: true }),
    ).toHaveTextContent("17")
    // Distinct course colors: Droit civil's and the default event color.
    expect(
      screen.getByTestId("home-next-day-dots", { includeHiddenElements: true })
        .children,
    ).toHaveLength(2)
    expect(nextDay.props.accessibilityLabel).toBe(
      "Wednesday, June 17th, 2026, 4 classes, 08:00 – 17:00, First: Droit civil, Amphi Cassin",
    )
    // Folded: its events are not listed on Home yet.
    expect(screen.queryByTestId("home-next-day-agenda")).toBeNull()
    await fireEvent.press(nextDay)
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/calendar",
      params: { focusDate: "2026-06-17" },
    })
  })

  it("names the row in French", async () => {
    await i18n.changeLanguage("fr")
    mockUseCalendarEvents.mockReturnValue([today, ...wednesday])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-next-day")).toHaveTextContent(
      /4 cours, 08:00 – 17:00/,
    )
    expect(
      screen.getByTestId("home-next-day-badge", {
        includeHiddenElements: true,
      }),
    ).toHaveTextContent("mer.17")
  })

  it("dates a next active day past the coming week", async () => {
    mockUseCalendarEvents.mockReturnValue([
      today,
      makeEvent({ id: "far", startsAt: at(9, 0, 8), endsAt: at(10, 0, 8) }),
    ])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-next-day")).toHaveTextContent(
      /1 class, 09:00 – 10:00/,
    )
    expect(
      screen.getByTestId("home-next-day-badge", {
        includeHiddenElements: true,
      }),
    ).toHaveTextContent("Wed24")
    expect(
      screen.getByTestId("home-next-day").props.accessibilityLabel,
    ).toMatch(/^Wednesday, June 24th, 2026, 1 class/)
  })

  it("keeps both Coming up rows on one tight leading slot", async () => {
    mockUseCalendarEvents.mockReturnValue([today, ...wednesday])
    await render(<HomeScreen />)
    const badge = screen.getByTestId("home-next-day-badge", {
      includeHiddenElements: true,
    })
    const badgeWidth = StyleSheet.flatten(badge.props.style).width
    // As tight as a native grouped row's leading image, not the agenda's
    // time column plus its bar.
    expect(badgeWidth).toBe(44)
    const glyph = screen.getByTestId("home-tasks-glyph", {
      includeHiddenElements: true,
    })
    expect(StyleSheet.flatten(glyph.props.style).width).toBe(badgeWidth)
  })
})

describe("HomeScreen — Coming up tasks", () => {
  it("summarizes open tasks and the next exam, and opens the hub", async () => {
    const exam = makeEvent({
      id: "exam",
      title: "Partiel",
      startsAt: at(9, 0, 2),
      endsAt: at(11, 0, 2),
    })
    mockUseTasksHub.mockReturnValue(
      tasksHub({
        summary: {
          open: 4,
          overdue: 1,
          today: 0,
          nextExam: { event: exam, countdown: { kind: "days", days: 2 } },
        },
      }),
    )
    await render(<HomeScreen />)
    const tasks = screen.getByTestId("home-tasks")
    expect(tasks).toHaveTextContent(/Tasks & exams/)
    expect(tasks).toHaveTextContent(/4 to do, 1 overdue, Exam in 2 days/)
    await fireEvent.press(tasks)
    expect(mockPush).toHaveBeenCalledWith("/tasks")
  })

  it.each([
    [{ kind: "today" }, "en", "Exam today"],
    [{ kind: "tomorrow" }, "en", "Exam tomorrow"],
    [{ kind: "days", days: 1 }, "en", "Exam in 1 day"],
    [{ kind: "days", days: 3 }, "fr", "Examen dans 3 jours"],
    [{ kind: "tomorrow" }, "fr", "Examen demain"],
  ])(
    "counts down to the next exam (%p, %s)",
    async (countdown, language, expected) => {
      await i18n.changeLanguage(language)
      mockUseTasksHub.mockReturnValue(
        tasksHub({
          summary: {
            open: 0,
            overdue: 0,
            today: 0,
            nextExam: { event: makeEvent({ id: "exam" }), countdown },
          },
        }),
      )
      await render(<HomeScreen />)
      expect(screen.getByTestId("home-tasks")).toHaveTextContent(
        new RegExp(`${expected}$`),
      )
    },
  )

  it("adds no second empty message when nothing is due", async () => {
    await render(<HomeScreen />)
    const tasks = screen.getByTestId("home-tasks")
    expect(tasks).toHaveTextContent("Tasks & exams")
    expect(tasks).not.toHaveTextContent(/nothing/i)
    // The day summary is the screen's one zero-data message.
    expect(screen.getAllByText(/nothing|no classes/i)).toHaveLength(1)
  })

  it("waits for the hub's first read before summarizing", async () => {
    mockUseTasksHub.mockReturnValue(
      tasksHub({ ready: false, summary: { open: 3, overdue: 0, today: 0 } }),
    )
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-tasks")).not.toHaveTextContent(/to do/)
  })
})

describe("HomeScreen — no timetable", () => {
  it("morphs into one centered, non-scrolling setup canvas", async () => {
    mockUseUserCalendarsSnapshot.mockReturnValue(noCalendars)
    await render(<HomeScreen />)
    expect(screen.getByText("Connect your timetable")).toBeTruthy()
    expect(
      screen.getByText("Search your school, scan a QR code, or paste a link."),
    ).toBeTruthy()
    // Plain words for a first-year student: no vendor names.
    expect(screen.queryByText(/ADE|Celcat|Hyperplanning|iCal/)).toBeNull()
    const scroll = screen.getByTestId("home-scroll")
    expect(scroll.props.scrollEnabled).toBe(false)
    expect(scroll.props.bounces).toBe(false)
    expect(scroll.props.refreshControl).toBeUndefined()
    for (const id of [
      "home-summary",
      "home-agenda",
      "home-coming-up",
      "home-import",
    ]) {
      expect(screen.queryByTestId(id)).toBeNull()
    }
    await fireEvent.press(screen.getByTestId("home-import-calendar"))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/onboarding/school",
      params: { source: "home" },
    })
    await fireEvent.press(screen.getByTestId("home-setup-add-personal-event"))
    expect(mockPush).toHaveBeenCalledWith("/personal-event-form")
  })

  it("invites the import in plain French", async () => {
    await i18n.changeLanguage("fr")
    mockUseUserCalendarsSnapshot.mockReturnValue(noCalendars)
    await render(<HomeScreen />)
    expect(screen.getByText("Connectez votre emploi du temps")).toBeTruthy()
    expect(
      screen.getByText(
        "Recherchez votre école, scannez un QR code ou collez un lien.",
      ),
    ).toBeTruthy()
  })

  it("shrinks the import offer to one row above personal events", async () => {
    mockUseUserCalendarsSnapshot.mockReturnValue(noCalendars)
    mockUseIsOnline.mockReturnValue(false)
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({
        id: "gym",
        title: "Gym",
        synced: false,
        location: undefined,
      }),
    ])
    await render(<HomeScreen />)
    expect(screen.queryByTestId("home-setup")).toBeNull()
    expect(screen.getByTestId("home-summary")).toHaveTextContent(
      "1 personal event",
    )
    expect(inTreeOrder(["home-import", "home-event-gym"])).toEqual([
      "home-import",
      "home-event-gym",
    ])
    expect(screen.getAllByText("Import timetable")).toHaveLength(1)
    // Offline and freshness do not matter without a timetable to refresh.
    expect(screen.queryByTestId("home-offline")).toBeNull()
    expect(screen.queryByTestId("home-updated")).toBeNull()
    await fireEvent.press(screen.getByTestId("home-import-calendar"))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/onboarding/school",
      params: { source: "home" },
    })
  })

  it.each([
    [
      "before the first calendar read lands",
      { calendars: [], ready: false, revision: "pending" },
      true,
    ],
    ["before the first events read lands", noCalendars, false],
  ])("shows only the title %s", async (_, snapshot, eventsReady) => {
    mockUseUserCalendarsSnapshot.mockReturnValue(snapshot)
    mockEventsReady = eventsReady
    await render(<HomeScreen />)
    expect(headerOptions().title).toBe("Tue 16 Jun")
    for (const id of [
      "home-setup",
      "home-summary",
      "home-agenda",
      "home-coming-up",
      "home-import",
    ]) {
      expect(screen.queryByTestId(id)).toBeNull()
    }
  })

  it("never offers setup after a failed calendar read", async () => {
    mockUseUserCalendarsSnapshot.mockReturnValue({
      calendars: [],
      ready: true,
      error: new Error("read"),
      revision: "error",
    })
    await render(<HomeScreen />)
    expect(screen.queryByTestId("home-setup")).toBeNull()
    expect(screen.queryByTestId("home-import")).toBeNull()
    expect(screen.getByTestId("home-coming-up")).toBeTruthy()
    // Nothing says a timetable is held, so the empty window names no classes.
    expect(screen.getByTestId("home-summary")).toHaveTextContent(
      "Nothing scheduled in the next 14 days",
    )
  })
})

describe("HomeScreen — offline and sync errors", () => {
  it("replaces the summary with the offline line and keeps the events", async () => {
    mockUseIsOnline.mockReturnValue(false)
    mockUseCalendarEvents.mockReturnValue([makeEvent()])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-offline")).toHaveTextContent(
      "Offline, updated 09:12",
    )
    expect(screen.queryByTestId("home-summary")).toBeNull()
    expect(screen.getByTestId("home-event-ev-1")).toBeTruthy()
    // The offline line already names the update: no second one.
    expect(screen.queryByTestId("home-updated")).toBeNull()
  })

  it("confirms the timetable is fresh under the day's events", async () => {
    mockUseCalendarEvents.mockReturnValue([makeEvent()])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-updated")).toHaveTextContent(
      "Updated 09:12",
    )
    expect(inTreeOrder(["home-coming-up", "home-updated"])).toEqual([
      "home-coming-up",
      "home-updated",
    ])
  })

  it("dates a freshness confirmation from before today", async () => {
    mockUseUserCalendarsSnapshot.mockReturnValue({
      ...heldCalendars,
      calendars: [{ id: "cal-1", lastUpdatedAt: at(18, 0, -1) }],
    })
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-updated")).toHaveTextContent(
      "Updated 15 Jun",
    )
  })

  it("names the update day when it was before today", async () => {
    mockUseIsOnline.mockReturnValue(false)
    mockUseUserCalendarsSnapshot.mockReturnValue({
      ...heldCalendars,
      calendars: [{ id: "cal-1", lastUpdatedAt: at(18, 0, -1) }],
    })
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-offline")).toHaveTextContent(
      "Offline, updated 15 Jun",
    )
  })

  it("offers Retry inline after a failed refresh", async () => {
    mockUseSyncCalendars.mockReturnValue(syncState({ isError: true }))
    mockUseCalendarEvents.mockReturnValue([makeEvent()])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-sync-error")).toHaveTextContent(
      "Couldn't refresh. Retry",
    )
    const retry = screen.getByTestId("home-sync-retry")
    expect(retry.props.accessibilityLabel).toBe("Couldn't refresh, Retry")
    expect(retry.props.accessibilityHint).toBe("Retry refreshing your calendar")
    // A real 44pt row, not a link inside a line of text.
    expect(StyleSheet.flatten(retry.props.style)).toMatchObject({
      minHeight: 44,
      alignSelf: "stretch",
    })
    expect(retry.props.hitSlop).toBeUndefined()
    expect(screen.queryByTestId("home-updated")).toBeNull()
    await fireEvent.press(retry)
    expect(mockSync).toHaveBeenCalled()
    expect(screen.getByTestId("home-event-ev-1")).toBeTruthy()
  })

  it("disables Retry while a refresh is running", async () => {
    mockUseSyncCalendars.mockReturnValue(
      syncState({ isError: true, isSyncing: true }),
    )
    await render(<HomeScreen />)
    const retry = screen.getByTestId("home-sync-retry")
    expect(retry).toBeDisabled()
    expect(screen.getByTestId("home-sync-error")).toHaveTextContent(
      "Refreshing…",
    )
    await fireEvent.press(retry)
    expect(mockSync).not.toHaveBeenCalled()
  })

  it("pull-to-refresh calls sync()", async () => {
    await render(<HomeScreen />)
    screen.getByTestId("home-scroll").props.refreshControl.props.onRefresh()
    expect(mockSync).toHaveBeenCalled()
  })
})

describe("HomeScreen — event menu", () => {
  it("offers open, share and hide on a synced row's long-press menu", async () => {
    const share = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: "sharedAction", activityType: undefined })
    mockUseCalendarEvents.mockReturnValue([makeEvent({ id: "sync-1" })])
    try {
      await render(<HomeScreen />)
      const openMenu = async () =>
        await fireEvent(screen.getByTestId("home-event-sync-1"), "longPress")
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
      mockUseCalendarEvents.mockReturnValue([makeEvent({ id: "sync-1" })])
      try {
        await render(<HomeScreen />)
        await fireEvent(screen.getByTestId("home-event-sync-1"), "longPress")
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

  it("offers edit instead of hide on a personal row's long-press menu", async () => {
    mockUseCalendarEvents.mockReturnValue([makeEvent({ synced: false })])
    await render(<HomeScreen />)
    await fireEvent(screen.getByTestId("home-event-ev-1"), "longPress")
    expect(screen.queryByTestId("menu-action-hide")).toBeNull()
    await fireEvent.press(screen.getByTestId("menu-action-edit"))
    expect(mockPush).toHaveBeenCalledWith("/personal-event-form?uid=ev-1")
  })

  it("gives an iOS row's context menu the lane's width (FullWidthMenuView)", async () => {
    mockUseCalendarEvents.mockReturnValue([makeEvent()])
    await render(<HomeScreen />)
    const slot = screen.getByTestId("home-menu-ev-1-slot")
    expect(StyleSheet.flatten(slot.props.style).alignSelf).toBe("stretch")
    // Before the first layout the trigger spans the slot; then it takes the
    // measured width in points instead of shrinking to its text.
    const trigger = screen.getByTestId("home-menu-ev-1-trigger")
    expect(StyleSheet.flatten(trigger.props.style).width).toBe("100%")
    await fireEvent(slot, "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 64 } },
    })
    expect(
      StyleSheet.flatten(
        screen.getByTestId("home-menu-ev-1-trigger").props.style,
      ).width,
    ).toBe(358)
    expect(
      within(screen.getByTestId("home-menu-ev-1-trigger")).getByTestId(
        "home-row-ev-1",
      ),
    ).toBeTruthy()
  })

  it("keeps an Android row full width and opens its menu from the long press", async () => {
    const original = Platform.OS
    Platform.OS = "android"
    try {
      mockUseCalendarEvents.mockReturnValue([makeEvent({ id: "sync-1" })])
      await render(<HomeScreen />)
      // No FullWidthMenuView on Android: the row sits in a plain stretched
      // view, with the dropdown anchored beside it.
      expect(screen.queryByTestId("home-menu-sync-1-slot")).toBeNull()
      const wrapper = screen.getByTestId("home-menu-sync-1")
      expect(StyleSheet.flatten(wrapper.props.style).alignSelf).toBe("stretch")
      expect(within(wrapper).getByTestId("home-row-sync-1")).toBeTruthy()
      await fireEvent(screen.getByTestId("home-event-sync-1"), "longPress")
      await fireEvent.press(screen.getByTestId("menu-action-hide"))
      expect(mockHideByUid).toHaveBeenCalledWith("sync-1")
    } finally {
      Platform.OS = original
    }
  })
})

describe("HomeScreen — data freshness", () => {
  it("never shows an event before its subject override is read", async () => {
    // Not ready: the snapshot's events still carry the raw feed title.
    mockEventsReady = false
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({ title: "INF3042_GR2_TD_S1" }),
    ])
    const view = await render(<HomeScreen />)
    expect(screen.queryByText("INF3042_GR2_TD_S1")).toBeNull()

    // Ready: the renamed course appears.
    mockEventsReady = true
    mockEventsRevision = "r2"
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({ title: "Algorithmique" }),
    ])
    await view.rerender(<HomeScreen />)
    expect(screen.getByText("Algorithmique")).toBeTruthy()

    // A later re-read in flight keeps the last ready list, not the raw one.
    mockEventsReady = false
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({ title: "INF3042_GR2_TD_S1" }),
    ])
    await view.rerender(<HomeScreen />)
    expect(screen.queryByText("INF3042_GR2_TD_S1")).toBeNull()
    expect(screen.getByText("Algorithmique")).toBeTruthy()
  })

  it("lists a >= 24h cross-midnight timed event with the all-day items", async () => {
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({
        id: "trip",
        title: "Field trip",
        startsAt: at(20, 0, -1),
        endsAt: at(8, 0, 1),
      }),
    ])
    await render(<HomeScreen />)
    expect(
      screen.getByTestId("home-event-trip").props.accessibilityLabel,
    ).toMatch(/^Field trip, All day/)
    expect(screen.queryByTestId("home-focus-pill")).toBeNull()
    expect(screen.getByTestId("home-summary")).toHaveTextContent(
      "No classes today",
    )
  })

  it("recomputes today on foreground resume after an overnight sleep (G3-M9)", async () => {
    // JS timers are suspended while the app is backgrounded: the minute tick
    // never fires overnight, so only the foreground transition can refresh now.
    let appStateListener: ((state: AppStateStatus) => void) | undefined
    // Swapped by hand, not spied: jest-expo's AppState listener is already a
    // mock, and restoring a spy on it would wipe its implementation for the
    // tests after this one.
    const originalAddListener = AppState.addEventListener
    AppState.addEventListener = ((
      _type: string,
      listener: (state: AppStateStatus) => void,
    ) => {
      appStateListener = listener
      return { remove: () => undefined }
    }) as typeof AppState.addEventListener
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
      expect(headerOptions().title).toBe("Wed 17 Jun")
    } finally {
      AppState.addEventListener = originalAddListener
      jest.setSystemTime(new Date(2026, 5, 16, 12, 0))
    }
  })
})

describe("HomeScreen — accessibility text sizes", () => {
  it("stacks the time above the title and names the next day in its text", async () => {
    mockFontScale = 2
    mockUseCalendarEvents.mockReturnValue([
      makeEvent({ id: "next" }),
      makeEvent({
        id: "tomorrow",
        startsAt: at(9, 0, 1),
        endsAt: at(10, 0, 1),
      }),
    ])
    await render(<HomeScreen />)
    expect(screen.getByText("13:00 – 14:00")).toBeTruthy()
    // The time column gives way, so the text names the whole span.
    expect(screen.getByTestId("home-next-day")).toHaveTextContent(
      /Wednesday, 1 class, 09:00 – 10:00/,
    )
  })
})
