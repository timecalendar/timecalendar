import { onlineManager } from "@tanstack/react-query"
import {
  act,
  fireEvent,
  render as rtlRender,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native"
import * as Localization from "expo-localization"
import { router, useIsFocused, useLocalSearchParams } from "expo-router"
import { HeaderHeightContext } from "expo-router/react-navigation"
import type { ComponentRef, ReactElement } from "react"
import {
  AccessibilityInfo,
  AppState,
  Dimensions,
  Platform,
  type ScrollView,
  SectionList,
  StyleSheet,
} from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import * as Reanimated from "react-native-reanimated"

import { isDevVariant } from "@/config/variant"
import { haptics, PaneProvider } from "@/design"
import {
  useUserCalendars,
  useUserCalendarsLoaded,
} from "@/features/calendar-sources"
import {
  addDaysInZone,
  type CalendarEvent,
  type CalendarWindowReader,
  dayKey,
  formatFullDay,
  formatMonthYear,
  minuteOfDayInZone,
  nowAnchoredRawOffset,
  pageIndexOfInstant,
  pageKey,
  startOfDayInZone,
  startOfWeekInZone,
  type TimedCalendarEventV1,
  useCalendarClock,
  useCalendarEventsSnapshot,
  useSyncCalendars,
} from "@/features/calendar/data"
import { useChecklistProgress } from "@/features/event-checklists"
import {
  getCalendarView,
  getCalendarZoomPixelsPerHour,
  setCalendarView,
  setCalendarZoomPixelsPerHour,
  setShowWeekends,
  setTimezonePreference,
  SETTINGS_KEYS,
} from "@/features/settings/prefs"
import { remove } from "@/storage"
import {
  ACCESSIBILITY_PROBE_ANCHOR,
  recordAccessibilityProbeDiagnostic,
} from "@/test-support/owned-calendar/accessibility-probe"
import {
  flushUiThread,
  holdPagerSprings,
  pagerPanHandlers,
  placeCalendarPager,
} from "@/test-support/owned-calendar/pager-driver"
import {
  Colors,
  Layout,
  resolveEventAppearance,
  resolveResponsiveLayout,
} from "@/theme"
import { useWorkspaceActions, WorkspaceProvider } from "@/workspace"

import { CalendarScreen } from "./calendar-screen"
import * as titleFocusModule from "./calendar-screen/use-calendar-title-focus"
import { useCalendarTitleFocus } from "./calendar-screen/use-calendar-title-focus"

// The question has its own test.
jest.mock("@/features/personal-events/edits/use-personal-event-edit", () => ({
  usePersonalEventEdit: () => ({
    start: jest.fn(),
    question: null,
    failure: null,
  }),
}))
jest.mock("@/features/calendar/data", () => {
  const actual = jest.requireActual<typeof import("@/features/calendar/data")>(
    "@/features/calendar/data",
  )
  return {
    ...actual,
    useCalendarClock: jest.fn(),
    useCalendarEventsSnapshot: jest.fn(),
    useCalendarWindow: jest.fn(
      (environment: Parameters<typeof actual.useCalendarWindow>[0]) =>
        actual.useCalendarWindow({
          ...environment,
          reader: environment.reader ?? mockReadWindow,
        }),
    ),
    useSyncCalendars: jest.fn(),
  }
})

jest.mock("@/features/calendar-sources", () => ({
  useUserCalendars: jest.fn(),
  useUserCalendarsLoaded: jest.fn(),
}))

jest.mock("@/db", () => ({
  ...jest.requireActual("@/db"),
  subscribeToTableChanges: jest.fn(() => () => undefined),
}))

// The pages' subject overrides (none here) without the live SQLite read.
jest.mock("@/features/subject-customization/data", () => ({
  ...jest.requireActual("@/features/subject-customization/data/apply"),
  useSubjectOverrideSnapshot: () => ({
    map: new Map(),
    ready: true,
    signature: "",
  }),
}))

jest.mock("@/config/variant", () => ({
  isDevVariant: jest.fn(() => false),
  isPerfVariant: () => false,
}))

jest.mock("@/test-support/owned-calendar/accessibility-probe", () => {
  const actual = jest.requireActual<
    typeof import("@/test-support/owned-calendar/accessibility-probe")
  >("@/test-support/owned-calendar/accessibility-probe")
  return { ...actual, recordAccessibilityProbeDiagnostic: jest.fn() }
})

jest.mock("@/features/event-checklists", () => {
  const actual = jest.requireActual("@/features/event-checklists")
  return { ...actual, useChecklistProgress: jest.fn() }
})

jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require("react")
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text } = require("react-native")
  return {
    router: { push: jest.fn(), setParams: jest.fn() },
    useLocalSearchParams: jest.fn(() => ({})),
    useIsFocused: jest.fn(() => true),
    useFocusEffect: jest.fn(),
    Stack: {
      Screen: ({
        options,
      }: {
        options?: {
          headerTitle?: string | (() => unknown)
          headerLeft?: () => unknown
          headerRight?: () => unknown
        }
      }) => {
        if (!options) return null
        const title =
          typeof options.headerTitle === "function"
            ? options.headerTitle()
            : options.headerTitle
        return React.createElement(
          React.Fragment,
          null,
          title == null
            ? null
            : React.isValidElement(title)
              ? title
              : React.createElement(
                  Text,
                  { testID: "calendar-header-title" },
                  title,
                ),
          React.createElement(
            jest.requireActual("@/test-support/header-actions-preview")
              .HeaderActionsPreview,
            { options },
          ),
        )
      },
    },
  }
})

jest.mock(
  "react-native-safe-area-context",
  () =>
    jest.requireActual<{ default: unknown }>(
      "react-native-safe-area-context/jest/mock",
    ).default,
)

const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone
const HIDDEN = { includeHiddenElements: true }
const WEEK_DATE_ID = /^owned-calendar-date-\d{4}-\d{2}-\d{2}$/
let mockWindowEvents: readonly CalendarEvent[] = []
const mockReadWindow = jest.fn<
  ReturnType<CalendarWindowReader>,
  Parameters<CalendarWindowReader>
>(async ({ chunks }) => ({
  chunks: new Map(
    chunks.map((chunk) => [
      chunk.start,
      { events: mockWindowEvents, checklist: new Map() },
    ]),
  ),
  visibleCalendarIds: new Set(["calendar-1"]),
  rejectedCounts: {
    "invalid-identity": 0,
    "invalid-start": 0,
    "invalid-end": 0,
    "reversed-range": 0,
    "invalid-date-range": 0,
  },
}))
const mockUseCalendarEventsSnapshot = jest.mocked(useCalendarEventsSnapshot)
// The Agenda's read: the events for a range, and whether the read has settled.
const mockUseCalendarEvents = jest.fn<
  CalendarEvent[],
  [{ from: Date; to: Date }]
>()
let mockEventsReady = true
const mockUseCalendarClock = useCalendarClock as jest.Mock
const mockUseSyncCalendars = useSyncCalendars as jest.Mock
const mockUseChecklistProgress = useChecklistProgress as jest.Mock
const mockUseUserCalendars = jest.mocked(useUserCalendars)
const mockUseUserCalendarsLoaded = jest.mocked(useUserCalendarsLoaded)

// A Tuesday inside the fixtures' week, so the Agenda opens around them.
const AGENDA_CLOCK = new Date(2026, 5, 16, 8)

function userCalendar(id: string, visible: boolean) {
  return { id, visible } as ReturnType<typeof useUserCalendars>[number]
}
const mockUseLocalSearchParams = useLocalSearchParams as jest.Mock
const mockIsFocused = jest.mocked(useIsFocused)
const mockIsDevVariant = isDevVariant as jest.Mock
const mockRecordAccessibilityProbeDiagnostic =
  recordAccessibilityProbeDiagnostic as jest.Mock
const mockPush = router.push as jest.Mock
const mockSetParams = router.setParams as jest.Mock
const mockSync = jest.fn()
const mockAnnounce = jest.spyOn(AccessibilityInfo, "announceForAccessibility")
const mockUseCalendars = jest.spyOn(Localization, "useCalendars")
const mockScrollTo = jest.spyOn(Reanimated, "scrollTo")

function deviceCalendars(uses24hourClock: boolean | null) {
  return [
    {
      calendar: "gregory",
      uses24hourClock,
      firstWeekday: 1,
      timeZone: ZONE,
    },
  ] as unknown as ReturnType<typeof Localization.useCalendars>
}

function syncState(overrides = {}) {
  return {
    sync: mockSync,
    isSyncing: false,
    isError: false,
    reset: jest.fn(),
    ...overrides,
  }
}

function calendarEvent(
  overrides: Partial<TimedCalendarEventV1> = {},
): TimedCalendarEventV1 {
  const id = overrides.id ?? "synced-1"
  const userCalendarId =
    overrides.userCalendarId === undefined && overrides.id === "personal-1"
      ? undefined
      : (overrides.userCalendarId ?? "calendar-1")
  return {
    version: 1,
    kind: "timed",
    identity: {
      source: userCalendarId === undefined ? "personal" : "synced",
      uid: id,
    },
    id,
    title: "Algorithms",
    color: "#1E88E5",
    startsAt: new Date(2026, 5, 16, 9),
    endsAt: new Date(2026, 5, 16, 10, 30),
    location: "Room A1",
    allDay: false,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId,
    ...overrides,
  }
}

const render = (ui: ReactElement) =>
  rtlRender(ui, { wrapper: GestureHandlerRootView })

function weekPageId(date: Date) {
  const space = { mode: "week", firstWeekday: 1 } as const
  return `owned-calendar-page-${pageKey(space, pageIndexOfInstant(space, date, ZONE))}`
}

const MENU_ACTION_NAMES = {
  day: /^Day$/,
  week: /^Week$/,
  agenda: /^Agenda$/,
  refresh: /^Refresh/,
  "zoom-in": /^Zoom in/,
  "zoom-out": /^Zoom out/,
  "zoom-reset": /^Reset zoom/,
} as const

/**
 * An open view-menu action: the iOS navigation bar's native UIMenu item
 * (a `menuitem` in the header preview), or the in-content MenuView's action
 * (Android, the iPad pane).
 */
function menuAction(id: keyof typeof MENU_ACTION_NAMES) {
  return (
    screen.queryByRole("menuitem", { name: MENU_ACTION_NAMES[id] }) ??
    screen.getByTestId(`menu-action-${id}`)
  )
}

async function openCalendarMenu() {
  await fireEvent.press(screen.getByTestId("calendar-view"))
  await waitFor(() => {
    expect(menuAction("week")).toBeOnTheScreen()
  })
}

async function chooseCalendarView(view: "day" | "week" | "agenda") {
  await openCalendarMenu()
  await fireEvent.press(menuAction(view))
}

/** Lays the pager viewport out so pan swipes can drive it. */
async function settleCalendarPager() {
  const pager = await placeCalendarPager()
  const position = { current: 0 }
  const swipe = async (pages: number) => {
    await pager.swipe(position.current, position.current + pages)
    position.current += pages
  }
  return { ...pager, position, swipe }
}

beforeEach(() => {
  AppState.currentState = "active"
  mockWindowEvents = []
  mockReadWindow.mockClear()
  mockUseCalendarEvents.mockReset()
  mockUseCalendarEvents.mockReturnValue([calendarEvent()])
  mockEventsReady = true
  mockUseCalendarEventsSnapshot.mockImplementation(
    (range) =>
      ({
        events: mockUseCalendarEvents(range),
        ready: mockEventsReady,
      }) as unknown as ReturnType<typeof useCalendarEventsSnapshot>,
  )
  mockUseCalendarClock.mockReturnValue(new Date())
  mockUseSyncCalendars.mockReturnValue(syncState())
  mockUseChecklistProgress.mockReturnValue(new Map())
  mockUseUserCalendars.mockReturnValue([userCalendar("calendar-1", true)])
  mockUseUserCalendarsLoaded.mockReturnValue(true)
  mockUseLocalSearchParams.mockReturnValue({})
  mockIsFocused.mockReturnValue(true)
  mockIsDevVariant.mockReturnValue(false)
  mockRecordAccessibilityProbeDiagnostic.mockReset()
  mockSync.mockReset()
  mockPush.mockReset()
  mockSetParams.mockReset()
  mockAnnounce.mockClear()
  mockScrollTo.mockClear()
  mockUseCalendars.mockReturnValue(deviceCalendars(true))
  remove(SETTINGS_KEYS.showWeekends)
  remove(SETTINGS_KEYS.calendarView)
  remove(SETTINGS_KEYS.calendarZoomPixelsPerHour)
  remove(SETTINGS_KEYS.timezone)
})

describe("CalendarScreen owned shell", () => {
  it("runs the deterministic accessibility fixture only on the development route", async () => {
    setCalendarView("day")
    mockIsDevVariant.mockReturnValue(true)
    mockUseLocalSearchParams.mockReturnValue({
      accessibilityProbe: "timed-events",
      focusDate: "2026-06-15",
    })
    setTimezonePreference("UTC")
    mockUseCalendarClock.mockReturnValue(ACCESSIBILITY_PROBE_ANCHOR)

    await render(<CalendarScreen />)
    await settleCalendarPager()

    const early = await screen.findByRole("button", {
      name: /^Fixture probe-early,/,
    })
    const late = await screen.findByRole("button", {
      name: /^Fixture probe-late,/,
    })
    expect(
      screen.getByTestId("owned-calendar-canvas").props.contentOffset,
    ).toEqual({ x: 0, y: 540 })
    expect(early).toBeOnTheScreen()
    expect(late).toBeOnTheScreen()
    expect(mockReadWindow).not.toHaveBeenCalled()

    await fireEvent.press(late)
    expect(mockRecordAccessibilityProbeDiagnostic).toHaveBeenCalledWith({
      kind: "route",
      uid: "probe-late",
    })
    expect(mockPush).toHaveBeenLastCalledWith("/event-details/probe-late")
  })

  it("places the accessibility fixture on the display zone's wall clock", async () => {
    setCalendarView("day")
    mockIsDevVariant.mockReturnValue(true)
    mockUseLocalSearchParams.mockReturnValue({
      accessibilityProbe: "timed-events",
      focusDate: "2026-06-15",
    })
    mockUseCalendarClock.mockReturnValue(ACCESSIBILITY_PROBE_ANCHOR)

    await render(<CalendarScreen />)
    await settleCalendarPager()

    expect(
      await screen.findByRole("button", { name: /^Fixture probe-early,/ }),
    ).toBeOnTheScreen()
    expect(
      await screen.findByRole("button", { name: /^Fixture probe-late,/ }),
    ).toBeOnTheScreen()
    expect(
      screen.getByTestId("owned-calendar-canvas").props.contentOffset,
    ).toEqual({ x: 0, y: 540 })
  })

  it("ignores the accessibility fixture flag outside the development variant", async () => {
    setCalendarView("day")
    mockUseLocalSearchParams.mockReturnValue({
      accessibilityProbe: "timed-events",
      focusDate: "2026-06-15",
    })

    await render(<CalendarScreen />)
    await settleCalendarPager()

    await waitFor(() => expect(mockReadWindow).toHaveBeenCalled())
    expect(screen.queryByText("Fixture probe-early", HIDDEN)).toBeNull()
    expect(mockRecordAccessibilityProbeDiagnostic).not.toHaveBeenCalled()
  })

  it("shows and announces the missing-title fallback in Agenda", async () => {
    mockUseCalendarClock.mockReturnValue(AGENDA_CLOCK)
    mockUseCalendarEvents.mockReturnValue([
      calendarEvent({ id: "untitled", title: undefined }),
    ])
    await render(<CalendarScreen />)
    await chooseCalendarView("agenda")

    expect(screen.getByText("(No title)")).toBeOnTheScreen()
    expect(
      screen.getByLabelText(
        "Up next, (No title), 09:00 – 10:30 Room A1. View details",
      ),
    ).toBeOnTheScreen()
  })

  it("rolls Today and the indicator together without changing mounted screen state", async () => {
    setShowWeekends(false)
    mockUseCalendarClock.mockReturnValue(new Date("2026-06-19T23:59:00"))
    const view = await render(<CalendarScreen />)
    await settleCalendarPager()
    const initialHeader = screen.getByTestId("calendar-header-title").props
      .children

    expect(screen.getByLabelText("FRI 19, Today")).toBeOnTheScreen()
    expect(
      screen.getByTestId("owned-calendar-now-2026-06-19", HIDDEN),
    ).toBeOnTheScreen()

    mockAnnounce.mockClear()
    mockReadWindow.mockClear()
    mockUseCalendarClock.mockReturnValue(new Date("2026-06-20T00:00:00"))
    await view.rerender(<CalendarScreen />)

    expect(screen.queryByLabelText(/Today/)).toBeNull()
    expect(screen.queryByTestId(/^owned-calendar-now-/, HIDDEN)).toBeNull()
    expect(screen.queryByLabelText(/Current time/)).toBeNull()
    expect(screen.getByTestId("calendar-header-title")).toHaveTextContent(
      initialHeader,
    )
    expect(mockReadWindow).not.toHaveBeenCalled()
    expect(mockAnnounce).not.toHaveBeenCalled()
  })

  it("opens synced and personal timed tiles by their original UID", async () => {
    setCalendarView("day")
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-06-16" })
    mockWindowEvents = [
      calendarEvent({
        identity: { source: "synced", uid: "class-original" },
        id: "class-compatibility",
        title: "Maths",
        startsAt: new Date(2026, 5, 16, 10),
        endsAt: new Date(2026, 5, 16, 11),
        location: "B12",
      }),
      calendarEvent({
        identity: { source: "personal", uid: "personal-original" },
        id: "personal-compatibility",
        title: "Study",
        startsAt: new Date(2026, 5, 16, 12),
        endsAt: new Date(2026, 5, 16, 13),
        location: undefined,
        userCalendarId: undefined,
      }),
    ]

    await render(<CalendarScreen />)
    await settleCalendarPager()
    await fireEvent.press(
      await screen.findByRole("button", { name: /^Maths,/ }),
    )
    expect(mockPush).toHaveBeenLastCalledWith("/event-details/class-original")
    await fireEvent.press(screen.getByRole("button", { name: /^Study,/ }))
    expect(mockPush).toHaveBeenLastCalledWith(
      "/event-details/personal-original",
    )
  })

  it("restores the activated event when Calendar regains route focus", async () => {
    setCalendarView("day")
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-06-16" })
    mockWindowEvents = [
      calendarEvent({
        identity: { source: "synced", uid: "return-identity" },
        id: "return-identity",
        title: "Return class",
      }),
    ]
    const focus = jest.spyOn(AccessibilityInfo, "setAccessibilityFocus")
    try {
      const view = await render(<CalendarScreen />)
      await settleCalendarPager()
      const observer = await screen.findByTestId(
        "owned-calendar-focus-observer-return-identity",
      )
      await fireEvent(observer, "onAccessibilityFocused", {
        nativeEvent: {
          identity: observer.props.identity,
          dateKey: observer.props.dateKey,
          pageKey: observer.props.pageKey,
        },
      })
      await fireEvent.press(
        screen.getByRole("button", { name: /^Return class,/ }),
      )
      expect(mockPush).toHaveBeenLastCalledWith(
        "/event-details/return-identity",
      )
      expect(focus).not.toHaveBeenCalled()
      mockIsFocused.mockReturnValue(false)
      await view.rerender(<CalendarScreen />)
      mockIsFocused.mockReturnValue(true)
      await view.rerender(<CalendarScreen />)
      await waitFor(() => expect(focus).toHaveBeenCalledTimes(1))
    } finally {
      focus.mockRestore()
    }
  })

  it("opens each crowded synced and personal semantic identity directly", async () => {
    setCalendarView("day")
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-06-16" })
    mockWindowEvents = [
      calendarEvent({
        identity: { source: "synced", uid: "crowded-synced" },
        id: "synced-alias",
        title: "Crowded class",
        startsAt: new Date(2026, 5, 16, 10),
        endsAt: new Date(2026, 5, 16, 10, 2),
      }),
      calendarEvent({
        identity: { source: "personal", uid: "crowded-personal" },
        id: "personal-alias",
        title: "Crowded study",
        startsAt: new Date(2026, 5, 16, 10, 3),
        endsAt: new Date(2026, 5, 16, 10, 5),
        userCalendarId: undefined,
      }),
    ]

    await render(<CalendarScreen />)
    await settleCalendarPager()
    await fireEvent.press(
      await screen.findByRole("button", { name: /^Crowded class,/ }),
    )
    expect(mockPush).toHaveBeenLastCalledWith("/event-details/crowded-synced")

    await fireEvent.press(
      screen.getByRole("button", { name: /^Crowded study,/ }),
    )
    expect(mockPush).toHaveBeenLastCalledWith("/event-details/crowded-personal")
    expect(mockPush).toHaveBeenCalledTimes(2)
    expect(
      screen.getByTestId(
        "owned-calendar-conflict-synced:crowded-synced|personal:crowded-personal",
        HIDDEN,
      ),
    ).toHaveProp("accessible", false)
  })

  it("pages away and back on resident window rows without syncing", async () => {
    setCalendarView("day")
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-06-16" })
    mockWindowEvents = [
      calendarEvent({
        identity: { source: "synced", uid: "maths-offline" },
        id: "maths-offline",
        title: "Maths",
        startsAt: new Date(2026, 5, 16, 10),
        endsAt: new Date(2026, 5, 16, 11),
        location: "B12",
      }),
    ]
    await render(<CalendarScreen />)
    const pager = await settleCalendarPager()
    expect(
      await screen.findByRole("button", { name: /^Maths,/ }),
    ).toBeOnTheScreen()

    await pager.swipe(1)
    expect(screen.queryByRole("button", { name: /^Maths,/ })).toBeNull()
    await pager.swipe(-1)
    expect(screen.getByRole("button", { name: /^Maths,/ })).toBeOnTheScreen()
    expect(mockSync).not.toHaveBeenCalled()
    expect(mockPush).not.toHaveBeenCalled()
  })

  it("restores persisted Day with a fresh today anchor and one column", async () => {
    setCalendarView("day")
    await render(<CalendarScreen />)

    expect(
      screen.getByRole("adjustable", {
        name: formatFullDay(new Date(), "en", ZONE),
      }),
    ).toBeOnTheScreen()
    expect(screen.getAllByTestId(WEEK_DATE_ID)).toHaveLength(1)
    await openCalendarMenu()
    expect(menuAction("day").props.accessibilityState.selected).toBe(true)
  })

  it("keeps persisted Day after remount but derives a fresh date", async () => {
    setCalendarView("day")
    const first = await render(<CalendarScreen />)
    const pager = await settleCalendarPager()
    await pager.swipe(1)
    await waitFor(() => expect(mockAnnounce).toHaveBeenCalledTimes(1))
    await first.unmount()
    mockAnnounce.mockClear()

    await render(<CalendarScreen />)
    expect(
      screen.getByRole("adjustable", {
        name: formatFullDay(new Date(), "en", ZONE),
      }),
    ).toBeOnTheScreen()
    await openCalendarMenu()
    expect(menuAction("day").props.accessibilityState.selected).toBe(true)
    expect(mockAnnounce).not.toHaveBeenCalled()
  })

  it("switches Week to the focused Day and preserves the settled clock offset", async () => {
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-09-16" })
    await render(<CalendarScreen />)
    await settleCalendarPager()
    expect(screen.getAllByTestId(WEEK_DATE_ID)).toHaveLength(7)
    await fireEvent(
      screen.getByTestId("owned-calendar-canvas"),
      "momentumScrollEnd",
      {
        nativeEvent: {
          contentOffset: { x: 0, y: 540 },
          contentInset: { top: 0, bottom: 0, left: 0, right: 0 },
          contentSize: { width: 400, height: 1441 },
          layoutMeasurement: { width: 400, height: 800 },
        },
      },
    )
    mockAnnounce.mockClear()
    mockScrollTo.mockClear()

    // The deep link focused Wednesday: Day opens on it, not on Monday. The
    // mounted canvas keeps its mount-only contentOffset prop (never re-seeking
    // iOS), and switching through Agenda remounts at the settled 540 offset.
    await chooseCalendarView("day")
    expect(
      screen.getByRole("adjustable", {
        name: formatFullDay(new Date(2026, 8, 16), "en", ZONE),
      }),
    ).toBeOnTheScreen()
    expect(mockScrollTo).not.toHaveBeenCalled()
    expect(mockAnnounce).not.toHaveBeenCalled()

    await chooseCalendarView("agenda")
    await chooseCalendarView("day")
    expect(screen.getByTestId("owned-calendar-canvas")).toHaveProp(
      "contentOffset",
      { x: 0, y: 540 },
    )
  })

  it("keeps a focused Thursday through Day → Week → Day", async () => {
    setCalendarView("day")
    mockUseCalendarClock.mockReturnValue(new Date(2026, 5, 16, 12))
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-06-25" })
    await render(<CalendarScreen />)
    const thursday = formatFullDay(new Date(2026, 5, 25), "en", ZONE)
    expect(screen.getByRole("adjustable", { name: thursday })).toBeOnTheScreen()

    await chooseCalendarView("week")
    expect(
      screen.getByRole("adjustable", {
        name: formatFullDay(new Date(2026, 5, 22), "en", ZONE),
      }),
    ).toBeOnTheScreen()
    await chooseCalendarView("day")
    expect(screen.getByRole("adjustable", { name: thursday })).toBeOnTheScreen()
  })

  it("opens Day on today from the Week that holds it", async () => {
    mockUseCalendarClock.mockReturnValue(new Date(2026, 5, 17, 12))
    await render(<CalendarScreen />)
    await chooseCalendarView("day")
    expect(
      screen.getByRole("adjustable", {
        name: formatFullDay(new Date(2026, 5, 17), "en", ZONE),
      }),
    ).toBeOnTheScreen()
  })

  it("keeps the focused civil day when the display zone moves west", async () => {
    setCalendarView("day")
    setTimezonePreference("Asia/Tokyo")
    mockUseCalendarClock.mockReturnValue(new Date("2026-06-16T03:00:00Z"))
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-06-22" })
    await render(<CalendarScreen />)

    await act(async () => {
      setTimezonePreference("Pacific/Honolulu")
    })
    expect(
      screen.getByRole("adjustable", {
        name: formatFullDay(
          new Date("2026-06-22T10:00:00Z"),
          "en",
          "Pacific/Honolulu",
        ),
      }),
    ).toBeOnTheScreen()
  })

  it("pages Day across a weekend then switches to its containing Week", async () => {
    setCalendarView("day")
    setShowWeekends(false)
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-09-18" })
    await render(<CalendarScreen />)
    const pager = await settleCalendarPager()
    expect(
      screen.getByTestId("owned-calendar-date-2026-09-18"),
    ).toBeOnTheScreen()
    mockAnnounce.mockClear()

    for (const label of ["SAT 19", "SUN 20"]) {
      await pager.swipe(1)
      expect(
        screen.getByLabelText(new RegExp(`^${label}(?:, Today)?$`)),
      ).toBeOnTheScreen()
    }

    await chooseCalendarView("week")
    expect(screen.getAllByTestId(WEEK_DATE_ID)).toHaveLength(5)
    expect(
      screen.getByTestId("owned-calendar-date-2026-09-14"),
    ).toBeOnTheScreen()
    await waitFor(() => expect(mockAnnounce).toHaveBeenCalledTimes(2))
  })

  it.each([
    [false, "1 AM"],
    [true, "01:00"],
    [null, "01:00"],
  ] as const)(
    "passes the device clock preference %s to the gutter",
    async (preference, firstVisibleHour) => {
      mockUseCalendars.mockReturnValue(deviceCalendars(preference))
      await render(<CalendarScreen />)
      expect(screen.queryByTestId("owned-calendar-hour-label-0")).toBeNull()
      expect(
        screen.getByTestId("owned-calendar-hour-label-1", HIDDEN),
      ).toHaveTextContent(firstVisibleHour)
    },
  )

  it("restores a settled vertical offset after switching through Agenda", async () => {
    await render(<CalendarScreen />)
    await fireEvent(
      screen.getByTestId("owned-calendar-canvas"),
      "momentumScrollEnd",
      {
        nativeEvent: {
          contentOffset: { x: 0, y: 400 },
          contentInset: { top: 0, bottom: 0, left: 0, right: 0 },
          contentSize: { width: 320, height: 1441 },
          layoutMeasurement: { width: 320, height: 500 },
        },
      },
    )
    await chooseCalendarView("agenda")
    await chooseCalendarView("week")
    expect(screen.getByTestId("owned-calendar-canvas")).toHaveProp(
      "contentOffset",
      { x: 0, y: 400 },
    )
    expect(mockAnnounce).not.toHaveBeenCalled()
  })

  it("reactively changes only week presentation while retaining seven-day context and offset", async () => {
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-09-14" })
    mockUseCalendarEvents.mockReturnValue([
      calendarEvent({
        startsAt: new Date(2026, 8, 15, 9),
        endsAt: new Date(2026, 8, 15, 10, 30),
      }),
    ])
    await render(<CalendarScreen />)
    await settleCalendarPager()
    expect(screen.getAllByTestId(WEEK_DATE_ID)).toHaveLength(7)
    await fireEvent(
      screen.getByTestId("owned-calendar-canvas"),
      "momentumScrollEnd",
      {
        nativeEvent: {
          contentOffset: { x: 0, y: 360 },
          contentInset: { top: 0, bottom: 0, left: 0, right: 0 },
          contentSize: { width: 400, height: 1441 },
          layoutMeasurement: { width: 400, height: 800 },
        },
      },
    )
    mockAnnounce.mockClear()

    // A scroll stop never re-sends the iOS `contentOffset` prop (it would
    // re-seek the native canvas); the mounted canvas keeps its own offset.
    expect(screen.getByTestId("owned-calendar-canvas")).toHaveProp(
      "contentOffset",
      { x: 0, y: 0 },
    )
    await act(async () => setShowWeekends(false))
    expect(screen.getAllByTestId(WEEK_DATE_ID)).toHaveLength(5)
    expect(screen.getByTestId("owned-calendar-canvas")).toHaveProp(
      "contentOffset",
      { x: 0, y: 0 },
    )
    expect(mockAnnounce).not.toHaveBeenCalled()

    await chooseCalendarView("agenda")
    await chooseCalendarView("week")
    expect(screen.getByTestId("owned-calendar-canvas")).toHaveProp(
      "contentOffset",
      { x: 0, y: 360 },
    )
    await chooseCalendarView("agenda")
    const range = mockUseCalendarEvents.mock.calls.at(-1)?.[0]
    // The Agenda reads a week before the focused week through 45 days after.
    expect(range?.from).toEqual(new Date(2026, 8, 7))
    expect(range?.to).toEqual(new Date(2026, 9, 29))
    expect(screen.getByText("Algorithms")).toBeOnTheScreen()
  })

  it("mounts and remounts the localized heading and full-bleed canvas", async () => {
    const first = await render(<CalendarScreen />)
    const heading = formatFullDay(
      startOfWeekInZone(new Date(), ZONE, 1),
      "en",
      ZONE,
    )
    expect(screen.getByRole("adjustable", { name: heading })).toBeOnTheScreen()
    expect(screen.getByTestId("owned-calendar-canvas")).toBeOnTheScreen()
    expect(
      StyleSheet.flatten(
        screen.getByTestId("calendar-full-bleed-owner").props.style,
      ).maxWidth,
    ).toBeUndefined()

    await first.unmount()
    await render(<CalendarScreen />)
    expect(screen.getByRole("adjustable", { name: heading })).toBeOnTheScreen()
    expect(screen.getByTestId("owned-calendar-canvas")).toBeOnTheScreen()
  })

  it("does not describe an intentionally blank shell as empty event data", async () => {
    await render(<CalendarScreen />)
    await settleCalendarPager()

    expect(screen.getByTestId("owned-calendar-canvas")).toBeOnTheScreen()
    expect(screen.queryByTestId("calendar-empty")).toBeNull()
  })

  it("consumes a valid one-shot focus date and reads its week", async () => {
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-08-06" })
    await render(<CalendarScreen />)
    await settleCalendarPager()

    const monday = new Date(2026, 7, 3)
    expect(
      screen.getByRole("adjustable", {
        name: formatFullDay(monday, "en", ZONE),
      }),
    ).toBeOnTheScreen()
    expect(mockSetParams).toHaveBeenCalledWith({ focusDate: undefined })
    expect(screen.getByTestId(weekPageId(monday))).toBeOnTheScreen()
    const requested = mockReadWindow.mock.calls.flatMap(
      ([request]) => request.chunks,
    )
    expect(
      requested.some(
        (chunk) =>
          chunk.from <= monday && addDaysInZone(monday, 7, ZONE) <= chunk.to,
      ),
    ).toBe(true)
  })

  it("ignores an invalid focus date after consuming it", async () => {
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-02-31" })
    await render(<CalendarScreen />)

    expect(
      screen.getByRole("adjustable", {
        name: formatFullDay(startOfWeekInZone(new Date(), ZONE, 1), "en", ZONE),
      }),
    ).toBeOnTheScreen()
    expect(mockSetParams).toHaveBeenCalledWith({ focusDate: undefined })
  })

  it("returns to Today by paging the timeline horizontally", async () => {
    mockUseCalendarClock.mockReturnValue(new Date("2026-06-17T12:00:00"))
    await render(<CalendarScreen />)
    const pager = await settleCalendarPager()
    const canvas = screen.getByTestId("owned-calendar-canvas")
    await pager.swipe(1)
    expect(
      screen.getByTestId("owned-calendar-date-2026-06-22"),
    ).toBeOnTheScreen()
    mockScrollTo.mockClear()

    await fireEvent.press(screen.getByTestId("calendar-today"))
    await flushUiThread()

    expect(
      screen.getByTestId("owned-calendar-date-2026-06-17"),
    ).toBeOnTheScreen()
    expect(screen.queryByTestId("calendar-today")).toBeNull()
    expect(screen.getByTestId("owned-calendar-canvas")).toBe(canvas)
    expect(canvas).toHaveProp("scrollsToTop", false)
    expect(canvas).toHaveProp("contentOffset", { x: 0, y: 0 })
  })

  it("returns to Today and seeks the vertical timeline to the current minute", async () => {
    const now = new Date("2026-06-17T15:30:00")
    mockUseCalendarClock.mockReturnValue(now)
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-08-06" })
    const scrollRef = { current: null } as ReturnType<
      typeof Reanimated.useAnimatedRef
    >
    const refSpy = jest
      .spyOn(Reanimated, "useAnimatedRef")
      .mockReturnValue(scrollRef)
    try {
      await render(<CalendarScreen />)
      await fireEvent(screen.getByTestId("owned-calendar-canvas"), "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 320, height: 500 } },
      })
      const scrollTo = jest.spyOn(
        scrollRef.current as ComponentRef<typeof ScrollView>,
        "scrollTo",
      )
      await fireEvent.press(screen.getByTestId("calendar-today"))

      expect(scrollTo).toHaveBeenLastCalledWith({
        y: nowAnchoredRawOffset({
          minuteOfDay: minuteOfDayInZone(now, ZONE),
          pixelsPerHour: 60,
          geometry: { viewportHeight: 500, topInset: 0, bottomInset: 0 },
        }),
        animated: false,
      })
      expect(screen.queryByTestId("calendar-today")).toBeNull()
    } finally {
      refSpy.mockRestore()
    }
  })

  it("offers Today on today's page once the timeline scrolls far from now", async () => {
    mockUseCalendarClock.mockReturnValue(new Date("2026-06-17T20:00:00"))
    await render(<CalendarScreen />)
    await settleCalendarPager()
    expect(screen.queryByTestId("calendar-today")).toBeNull()

    const settle = (y: number) =>
      fireEvent(
        screen.getByTestId("owned-calendar-canvas"),
        "momentumScrollEnd",
        {
          nativeEvent: {
            contentOffset: { x: 0, y },
            contentInset: { top: 0, bottom: 0, left: 0, right: 0 },
            contentSize: { width: 400, height: 1441 },
            layoutMeasurement: { width: 400, height: 800 },
          },
        },
      )
    // Midnight to early morning: 20:00 is far below.
    await settle(0)
    expect(screen.getByTestId("calendar-today")).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId("calendar-today"))
    expect(screen.queryByTestId("calendar-today")).toBeNull()
  })

  it("keeps Today away after it lands on now on a tall tablet canvas", async () => {
    const now = new Date("2026-06-17T20:00:00")
    mockUseCalendarClock.mockReturnValue(now)
    const scrollRef = { current: null } as ReturnType<
      typeof Reanimated.useAnimatedRef
    >
    const refSpy = jest
      .spyOn(Reanimated, "useAnimatedRef")
      .mockReturnValue(scrollRef)
    try {
      await render(<CalendarScreen />)
      const canvas = screen.getByTestId("owned-calendar-canvas")
      await fireEvent(canvas, "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 1024, height: 1100 } },
      })
      const scrollTo = jest.spyOn(
        scrollRef.current as ComponentRef<typeof ScrollView>,
        "scrollTo",
      )
      const settle = (y: number) =>
        fireEvent(
          screen.getByTestId("owned-calendar-canvas"),
          "momentumScrollEnd",
          {
            nativeEvent: {
              contentOffset: { x: 0, y },
              contentInset: { top: 0, bottom: 0, left: 0, right: 0 },
              contentSize: { width: 1024, height: 1441 },
              layoutMeasurement: { width: 1024, height: 1100 },
            },
          },
        )
      await settle(0)
      expect(screen.getByTestId("calendar-today")).toBeOnTheScreen()

      await fireEvent.press(screen.getByTestId("calendar-today"))
      expect(screen.queryByTestId("calendar-today")).toBeNull()
      const landed = (scrollTo.mock.lastCall?.[0] as { y: number }).y
      // The tall canvas anchors now far from the window-based estimate…
      const estimate = nowAnchoredRawOffset({
        minuteOfDay: minuteOfDayInZone(now, ZONE),
        pixelsPerHour: 60,
        geometry: {
          viewportHeight: Dimensions.get("window").height * 0.6,
          topInset: 0,
          bottomInset: 0,
        },
      })
      expect(Math.abs(landed - estimate)).toBeGreaterThan(240)

      // …yet settling at (or near) the landing keeps Today away.
      await settle(landed)
      expect(screen.queryByTestId("calendar-today")).toBeNull()
      await settle(landed - 100)
      expect(screen.queryByTestId("calendar-today")).toBeNull()
      // Far from now, Today returns.
      await settle(landed - 600)
      expect(screen.getByTestId("calendar-today")).toBeOnTheScreen()
    } finally {
      refSpy.mockRestore()
    }
  })

  it("retains Today as an observable selected-date action", async () => {
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-08-06" })
    await render(<CalendarScreen />)
    await waitFor(() => {
      expect(
        screen.getByText(formatMonthYear(new Date(2026, 7, 3), "en", ZONE)),
      ).toBeOnTheScreen()
    })
    expect(screen.getByTestId("calendar-today")).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId("calendar-today"))
    expect(
      screen.getByRole("adjustable", {
        name: formatFullDay(startOfWeekInZone(new Date(), ZONE, 1), "en", ZONE),
      }),
    ).toBeOnTheScreen()
    expect(screen.queryByTestId("calendar-today")).toBeNull()
  })

  it("commits one swiped week to the heading, native title, Agenda range, and announcement", async () => {
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-08-31" })
    await render(<CalendarScreen />)
    const pager = await settleCalendarPager()
    expect(
      screen.getByRole("adjustable", {
        name: formatFullDay(new Date(2026, 7, 31), "en", ZONE),
      }),
    ).toBeOnTheScreen()
    mockAnnounce.mockClear()

    await pager.swipe(1)

    const destination = new Date(2026, 8, 7)
    expect(
      screen.getByRole("adjustable", {
        name: formatFullDay(destination, "en", ZONE),
      }),
    ).toBeOnTheScreen()
    const title = screen.getByTestId("calendar-header-title")
    expect(title).toHaveTextContent(formatMonthYear(destination, "en", ZONE))
    expect(title).toHaveProp("accessibilityRole", "header")
    expect(title).toHaveProp(
      "accessibilityLabel",
      `${formatMonthYear(destination, "en", ZONE)}, ${formatFullDay(destination, "en", ZONE)}`,
    )
    await waitFor(() => expect(mockAnnounce).toHaveBeenCalledTimes(1))
    expect(mockAnnounce).toHaveBeenCalledWith(
      formatFullDay(destination, "en", ZONE),
    )
    expect(screen.getByTestId(weekPageId(destination))).toBeOnTheScreen()
    expect(screen.queryByTestId(weekPageId(new Date(2026, 7, 31)))).toBeNull()

    await chooseCalendarView("agenda")
    expect(mockUseCalendarEvents.mock.calls.at(-1)?.[0].from).toEqual(
      addDaysInZone(destination, -7, ZONE),
    )
  })

  it("focuses the visible title without a second context announcement when its date is gone", async () => {
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-08-31" })
    mockWindowEvents = [
      calendarEvent({
        identity: { source: "synced", uid: "old-week" },
        id: "old-week",
        title: "Old week class",
        startsAt: new Date(2026, 7, 31, 9),
        endsAt: new Date(2026, 7, 31, 10),
      }),
    ]
    const focus = jest.spyOn(AccessibilityInfo, "setAccessibilityFocus")
    try {
      await render(<CalendarScreen />)
      const pager = await settleCalendarPager()
      const observer = await screen.findByTestId(
        "owned-calendar-focus-observer-old-week",
      )
      await fireEvent(observer, "onAccessibilityFocused", {
        nativeEvent: {
          identity: observer.props.identity,
          dateKey: observer.props.dateKey,
          pageKey: observer.props.pageKey,
        },
      })
      mockAnnounce.mockClear()

      await pager.swipe(1)

      await waitFor(() => expect(focus).toHaveBeenCalledTimes(1))
      const destination = new Date(2026, 8, 7)
      expect(screen.getByTestId("calendar-header-title")).toHaveProp(
        "accessibilityLabel",
        `${formatMonthYear(destination, "en", ZONE)}, ${formatFullDay(destination, "en", ZONE)}`,
      )
      expect(mockAnnounce).not.toHaveBeenCalled()
    } finally {
      focus.mockRestore()
    }
  })

  it("leaves focus on the adjustable control when it pages away from a remembered event", async () => {
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-08-31" })
    mockWindowEvents = [
      calendarEvent({
        identity: { source: "synced", uid: "old-week" },
        id: "old-week",
        title: "Old week class",
        startsAt: new Date(2026, 7, 31, 9),
        endsAt: new Date(2026, 7, 31, 10),
      }),
    ]
    const focus = jest.spyOn(AccessibilityInfo, "setAccessibilityFocus")
    try {
      await render(<CalendarScreen />)
      await settleCalendarPager()
      const observer = await screen.findByTestId(
        "owned-calendar-focus-observer-old-week",
      )
      await fireEvent(observer, "onAccessibilityFocused", {
        nativeEvent: {
          identity: observer.props.identity,
          dateKey: observer.props.dateKey,
          pageKey: observer.props.pageKey,
        },
      })
      mockAnnounce.mockClear()

      await fireEvent(
        screen.getByTestId("owned-calendar-page-control"),
        "accessibilityAction",
        { nativeEvent: { actionName: "increment" } },
      )
      await flushUiThread()

      const destination = new Date(2026, 8, 7)
      await waitFor(() =>
        expect(mockAnnounce).toHaveBeenCalledWith(
          formatFullDay(destination, "en", ZONE),
        ),
      )
      expect(focus).not.toHaveBeenCalled()
    } finally {
      focus.mockRestore()
    }
  })

  it.each([
    { direction: -1, destination: "2026-06-08" },
    { direction: 1, destination: "2026-06-22" },
  ])(
    "commits $destination while its window read is pending, then fills the same page",
    async ({ direction, destination }) => {
      setCalendarView("week")
      mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-06-15" })
      mockWindowEvents = [
        calendarEvent({
          title: "Destination class",
          startsAt: new Date(`${destination}T10:00:00`),
          endsAt: new Date(`${destination}T11:00:00`),
        }),
      ]
      const read = mockReadWindow.getMockImplementation()
      let releaseReads: () => void = () => undefined
      const reads = new Promise<void>((resolve) => {
        releaseReads = resolve
      })
      mockReadWindow.mockImplementation(async (request) => {
        await reads
        return read!(request)
      })
      try {
        await render(<CalendarScreen />)
        const pager = await settleCalendarPager()
        const scrollOwner = screen.getByTestId("owned-calendar-pager")

        await pager.swipe(direction)

        const destinationDate = new Date(`${destination}T00:00:00`)
        expect(
          screen.getByRole("adjustable", {
            name: formatFullDay(destinationDate, "en", ZONE),
          }),
        ).toBeOnTheScreen()
        const page = screen.getByTestId(weekPageId(destinationDate))
        expect(page).toHaveProp("accessibilityState", { busy: true })
        expect(
          screen.getByTestId(`owned-calendar-column-${destination}`, HIDDEN),
        ).toBeOnTheScreen()
        expect(
          screen.queryByRole("button", { name: /^Destination class,/ }),
        ).toBeNull()
        expect(mockAnnounce).not.toHaveBeenCalled()

        await act(async () => releaseReads())

        expect(
          await screen.findByRole("button", { name: /^Destination class,/ }),
        ).toBeOnTheScreen()
        expect(screen.getByTestId(weekPageId(destinationDate))).toBe(page)
        expect(page).toHaveProp("accessibilityState", { busy: false })
        expect(screen.getByTestId("owned-calendar-pager")).toBe(scrollOwner)
        await waitFor(() => expect(mockAnnounce).toHaveBeenCalledTimes(1))
        expect(mockAnnounce).toHaveBeenCalledWith(
          formatFullDay(destinationDate, "en", ZONE),
        )
        expect(mockSync).not.toHaveBeenCalled()
      } finally {
        mockReadWindow.mockImplementation(read)
      }
    },
  )

  it("pages beyond the mounted window in both directions, one committed week per swipe", async () => {
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-09-07" })
    await render(<CalendarScreen />)
    const pager = await settleCalendarPager()
    await waitFor(() =>
      expect(mockAnnounce).toHaveBeenCalledWith(
        formatFullDay(new Date(2026, 8, 7), "en", ZONE),
      ),
    )
    mockAnnounce.mockClear()
    const scrollOwner = screen.getByTestId("owned-calendar-pager")
    let day = 7

    for (const direction of [1, 1, 1, 1, -1, -1, -1, -1, -1]) {
      await pager.swipe(direction)
      day += direction * 7
      const destination = new Date(2026, 8, day)
      expect(
        screen.getByRole("adjustable", {
          name: formatFullDay(destination, "en", ZONE),
        }),
      ).toBeOnTheScreen()
      expect(screen.getByTestId(weekPageId(destination))).toBeOnTheScreen()
      expect(
        screen.getAllByTestId(/^owned-calendar-page-week:/, HIDDEN),
      ).toHaveLength(5)
      await waitFor(() =>
        expect(screen.getByTestId(weekPageId(destination))).toHaveProp(
          "accessibilityState",
          { busy: false },
        ),
      )
    }

    expect(day).toBe(0)
    expect(screen.getByTestId("owned-calendar-pager")).toBe(scrollOwner)
    await waitFor(() => expect(mockAnnounce).toHaveBeenCalledTimes(9))
  })

  it("drops a partial Week drag when switching to Day", async () => {
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-09-16" })
    await render(<CalendarScreen />)
    const pager = await settleCalendarPager()
    const stalePan = pagerPanHandlers()
    await act(async () => {
      stalePan.onBegin({ translationX: 0 })
      stalePan.onStart({ translationX: -12 })
      stalePan.onUpdate({ translationX: -0.45 * pager.pageWidth })
    })
    await waitFor(() =>
      expect(mockAnnounce).toHaveBeenCalledWith(
        formatFullDay(new Date(2026, 8, 14), "en", ZONE),
      ),
    )
    mockAnnounce.mockClear()

    await chooseCalendarView("day")
    await flushUiThread()
    await act(async () => {
      stalePan.onEnd({ velocityX: -pager.pageWidth * 2 }, true)
      stalePan.onFinalize({}, true)
    })
    await flushUiThread()

    expect(screen.getAllByTestId(WEEK_DATE_ID)).toHaveLength(1)
    expect(
      screen.getByRole("adjustable", {
        name: formatFullDay(new Date(2026, 8, 16), "en", ZONE),
      }),
    ).toBeOnTheScreen()
    expect(
      screen.getByTestId("owned-calendar-date-2026-09-16"),
    ).toBeOnTheScreen()
    expect(mockAnnounce).not.toHaveBeenCalled()
  })

  it("commits an accessibility step only once the pager lands, after the screen rerenders", async () => {
    const springs = holdPagerSprings()
    try {
      mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-09-07" })
      await render(<CalendarScreen />)
      await settleCalendarPager()

      await fireEvent(
        screen.getByTestId("owned-calendar-page-control"),
        "accessibilityAction",
        { nativeEvent: { actionName: "increment" } },
      )
      await flushUiThread()
      expect(
        screen.getByRole("adjustable", {
          name: formatFullDay(new Date(2026, 8, 7), "en", ZONE),
        }),
      ).toBeOnTheScreen()

      await springs.land()

      expect(
        screen.getByRole("adjustable", {
          name: formatFullDay(new Date(2026, 8, 14), "en", ZONE),
        }),
      ).toBeOnTheScreen()
    } finally {
      springs.restore()
    }
  })

  it("commits the week a swipe lands on after iOS inactivity interrupts it", async () => {
    const addListener = jest.mocked(AppState.addEventListener)
    const springs = holdPagerSprings()
    try {
      mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-09-07" })
      await render(<CalendarScreen />)
      const pager = await settleCalendarPager()
      await waitFor(() =>
        expect(mockAnnounce).toHaveBeenCalledWith(
          formatFullDay(new Date(2026, 8, 7), "en", ZONE),
        ),
      )
      mockAnnounce.mockClear()
      await pager.swipe(1)
      const onAppState = addListener.mock.calls.findLast(
        ([type]) => type === "change",
      )?.[1]
      expect(onAppState).toBeDefined()

      await act(async () => {
        onAppState?.("inactive")
        onAppState?.("background")
      })
      await act(async () => onAppState?.("active"))
      expect(
        screen.getByRole("adjustable", {
          name: formatFullDay(new Date(2026, 8, 7), "en", ZONE),
        }),
      ).toBeOnTheScreen()
      await springs.land()

      const destination = new Date(2026, 8, 14)
      expect(
        screen.getByRole("adjustable", {
          name: formatFullDay(destination, "en", ZONE),
        }),
      ).toBeOnTheScreen()
      await waitFor(() => expect(mockAnnounce).toHaveBeenCalledTimes(1))
      expect(mockAnnounce).toHaveBeenCalledWith(
        formatFullDay(destination, "en", ZONE),
      )
    } finally {
      springs.restore()
      addListener.mockClear()
    }
  })

  it.each(["ios", "android"] as const)(
    "names the month of each week while fast swipes never come to rest on %s",
    async (os) => {
      const platform = jest.replaceProperty(Platform, "OS", os)
      const springs = holdPagerSprings()
      try {
        mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-08-24" })
        await render(<CalendarScreen />)
        const pager = await settleCalendarPager()
        const title = () => screen.getByTestId("calendar-header-title")
        expect(title()).toHaveTextContent("August 2026")

        for (const month of [
          "August 2026",
          "September 2026",
          "September 2026",
          "September 2026",
          "September 2026",
          "October 2026",
        ]) {
          await pager.swipe(1)
          expect(title()).toHaveTextContent(month)
        }
        await pager.swipe(-1)
        expect(title()).toHaveTextContent("September 2026")
        // Nothing landed: the page itself is still the one the swipes left,
        // and a screen reader hears its month with its day.
        expect(title()).toHaveProp(
          "accessibilityLabel",
          `August 2026, ${formatFullDay(new Date(2026, 7, 24), "en", ZONE)}`,
        )
        expect(
          screen.getByRole("adjustable", {
            name: formatFullDay(new Date(2026, 7, 24), "en", ZONE),
          }),
        ).toBeOnTheScreen()

        await springs.land()
        expect(title()).toHaveTextContent("September 2026")
        expect(
          screen.getByRole("adjustable", {
            name: formatFullDay(new Date(2026, 8, 28), "en", ZONE),
          }),
        ).toBeOnTheScreen()
      } finally {
        springs.restore()
        platform.restore()
      }
    },
  )

  it("names the month of a swipe that starts as the one before it lands", async () => {
    const springs = holdPagerSprings()
    try {
      mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-08-24" })
      await render(<CalendarScreen />)
      const pager = await settleCalendarPager()
      await pager.swipe(1)

      // The landing and the next swipe reach React before it renders again.
      await act(async () => {
        const landed = springs.land()
        pager.pan(0.6, 2)
        await landed
      })

      expect(
        screen.getByRole("adjustable", {
          name: formatFullDay(new Date(2026, 7, 31), "en", ZONE),
        }),
      ).toBeOnTheScreen()
      expect(screen.getByTestId("calendar-header-title")).toHaveTextContent(
        "September 2026",
      )
    } finally {
      springs.restore()
    }
  })

  it("drops the month of an interrupted swipe with the view it was made in", async () => {
    const springs = holdPagerSprings()
    try {
      mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-08-31" })
      await render(<CalendarScreen />)
      const pager = await settleCalendarPager()
      await pager.swipe(1)
      expect(screen.getByTestId("calendar-header-title")).toHaveTextContent(
        "September 2026",
      )

      await chooseCalendarView("agenda")
      await chooseCalendarView("week")
      expect(screen.getByTestId("calendar-header-title")).toHaveTextContent(
        "August 2026",
      )
    } finally {
      springs.restore()
    }
  })

  it("lets Today supersede an in-flight fling spring", async () => {
    const springs = holdPagerSprings()
    try {
      mockUseCalendarClock.mockReturnValue(new Date("2026-06-17T12:00:00"))
      mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-08-31" })
      await render(<CalendarScreen />)
      const pager = await settleCalendarPager()
      await pager.swipe(1)
      await fireEvent.press(screen.getByTestId("calendar-today"))
      await flushUiThread()
      expect(screen.getByTestId("calendar-header-title")).toHaveTextContent(
        "June 2026",
      )

      await springs.land()

      const todayWeek = new Date(2026, 5, 15)
      expect(
        screen.getByRole("adjustable", {
          name: formatFullDay(todayWeek, "en", ZONE),
        }),
      ).toBeOnTheScreen()
      expect(screen.getByTestId(weekPageId(todayWeek))).toHaveProp(
        "importantForAccessibility",
        "yes",
      )
      expect(mockAnnounce).not.toHaveBeenCalledWith(
        formatFullDay(new Date(2026, 8, 7), "en", ZONE),
      )
    } finally {
      springs.restore()
    }
  })
})

describe("CalendarScreen retained Agenda", () => {
  beforeEach(() => {
    mockUseCalendarClock.mockReturnValue(AGENDA_CLOCK)
  })

  async function openAgenda() {
    await chooseCalendarView("agenda")
    await openCalendarMenu()
    await waitFor(() => {
      expect(menuAction("agenda").props.accessibilityState.selected).toBe(true)
    })
  }

  it("offers distinct Day, Week, and Agenda choices", async () => {
    await render(<CalendarScreen />)

    await openCalendarMenu()
    expect(menuAction("week")).toBeOnTheScreen()
    expect(menuAction("agenda")).toBeOnTheScreen()
    expect(menuAction("day")).toBeOnTheScreen()
    await openAgenda()
    expect(screen.queryByTestId("owned-calendar-canvas")).toBeNull()
    expect(screen.getByTestId("agenda-section-list")).toBeOnTheScreen()
  })

  it("scopes the agenda read to the Agenda view", async () => {
    await render(<CalendarScreen />)
    await settleCalendarPager()
    expect(mockUseCalendarEvents).not.toHaveBeenCalled()

    await chooseCalendarView("agenda")
    // The selected week holds today, so the Agenda centres on today.
    const today = startOfDayInZone(AGENDA_CLOCK, ZONE)
    const from = addDaysInZone(today, -7, ZONE)
    const to = addDaysInZone(today, 45, ZONE)
    expect(mockUseCalendarEvents).toHaveBeenLastCalledWith({
      from,
      to,
      civilFromDay: dayKey(from, ZONE),
      civilToDay: dayKey(to, ZONE),
    })

    mockUseCalendarEvents.mockClear()
    await chooseCalendarView("day")
    expect(screen.getByTestId("owned-calendar-canvas")).toBeOnTheScreen()
    expect(mockUseCalendarEvents).not.toHaveBeenCalled()
  })

  it("retains the measured lane, checklist progress, and refresh", async () => {
    mockUseChecklistProgress.mockReturnValue(
      new Map([["synced-1", { completed: 1, total: 2, isComplete: false }]]),
    )
    await render(<CalendarScreen />)
    await openAgenda()

    const owner = screen.getByTestId("calendar-agenda-responsive-owner")
    await fireEvent(owner, "layout", {
      nativeEvent: { layout: { width: 834, height: 0 } },
    })
    const metrics = resolveResponsiveLayout(834, "standard")
    // The lane sits inside the scroll content, so wide gutters still scroll.
    expect(
      StyleSheet.flatten(
        screen.getByTestId("agenda-section-list").props.contentContainerStyle,
      ),
    ).toMatchObject({
      maxWidth: (metrics.maxContentWidth ?? 0) + 2 * metrics.gutter,
      paddingHorizontal: metrics.gutter,
    })
    expect(screen.getByText("1/2", HIDDEN)).toBeOnTheScreen()
    expect(
      screen.getByTestId("agenda-section-list").props
        .maintainVisibleContentPosition,
    ).toEqual({ minIndexForVisible: 1 })
    screen
      .getByTestId("agenda-section-list")
      .props.refreshControl.props.onRefresh()
    expect(mockSync).toHaveBeenCalledTimes(1)
  })

  it("disables maintainVisibleContentPosition while Agenda has no sections so newly added events are not clipped above the viewport", async () => {
    mockUseCalendarEvents.mockReturnValue([])
    await render(<CalendarScreen />)
    await openAgenda()

    expect(
      screen.getByTestId("agenda-section-list").props
        .maintainVisibleContentPosition,
    ).toBeUndefined()
  })

  it("keeps the days on screen while a grown window's read is pending", async () => {
    const view = await render(<CalendarScreen />)
    await openAgenda()
    const list = () => screen.getByTestId("agenda-section-list")
    expect(screen.getByText("Algorithms")).toBeOnTheScreen()

    // The grown window's read starts empty and unsettled: the list must not
    // collapse, or it comes back scrolled to its first day.
    mockEventsReady = false
    mockUseCalendarEvents.mockReturnValue([])
    await fireEvent.press(screen.getByTestId("agenda-show-earlier"))
    expect(screen.getByText("Algorithms")).toBeOnTheScreen()
    expect(list().props.maintainVisibleContentPosition).toEqual({
      minIndexForVisible: 1,
    })
    expect(screen.queryByTestId("calendar-empty")).toBeNull()

    // Once it settles, the earlier day lands above the held one.
    mockEventsReady = true
    mockUseCalendarEvents.mockReturnValue([
      calendarEvent({
        id: "earlier",
        title: "Databases",
        startsAt: new Date(2026, 5, 3, 9),
        endsAt: new Date(2026, 5, 3, 10),
      }),
      calendarEvent(),
    ])
    await view.rerender(<CalendarScreen />)
    expect(screen.getByText("Databases")).toBeOnTheScreen()
    expect(screen.getByText("Algorithms")).toBeOnTheScreen()
  })

  it.each([
    ["synced-1", "calendar-1"],
    ["personal-1", undefined],
  ])(
    "opens %s through the unified details route",
    async (id, userCalendarId) => {
      mockUseCalendarEvents.mockReturnValue([
        calendarEvent({ id, userCalendarId }),
      ])
      await render(<CalendarScreen />)
      await openAgenda()

      await fireEvent.press(
        screen.getByLabelText(
          "Up next, Algorithms, 09:00 – 10:30 Room A1. View details",
        ),
      )
      expect(mockPush).toHaveBeenCalledWith(`/event-details/${id}`)
    },
  )

  it("draws an agenda tile as an event surface with no gray fill and no shadow", async () => {
    mockUseChecklistProgress.mockReturnValue(
      new Map([["synced-1", { completed: 1, total: 2, isComplete: false }]]),
    )
    await render(<CalendarScreen />)
    await openAgenda()

    const appearance = resolveEventAppearance({
      color: "#1E88E5",
      scheme: "light",
      increasedContrast: false,
    })
    const tile = screen.getByTestId("agenda-event-synced-1-progress-1-2")
    expect(tile.props.accessibilityRole).toBe("button")
    expect(tile.props.accessibilityLabel).toMatch(/^Up next, Algorithms, /)
    const style = StyleSheet.flatten(tile.props.style)
    expect(style.backgroundColor).toBe(appearance.surface)
    expect(style.backgroundColor).not.toBe(Colors.light.backgroundElement)
    // Sized by its content: a flexGrow would stretch it to the full height
    // the iOS context menu's host offers.
    expect(style.flexGrow).toBeUndefined()
    for (const key of [
      "shadowColor",
      "shadowOpacity",
      "shadowRadius",
      "shadowOffset",
      "elevation",
      "borderLeftColor",
    ]) {
      expect(style[key as keyof typeof style]).toBeUndefined()
    }
    expect(
      StyleSheet.flatten(
        screen.getByTestId("agenda-event-synced-1-progress-1-2-stripe").props
          .style,
      ),
    ).toMatchObject({ width: 3, backgroundColor: appearance.accent })
    expect(
      StyleSheet.flatten(screen.getByText("Algorithms").props.style).color,
    ).toBe(appearance.foreground)
    expect(
      StyleSheet.flatten(
        screen.getByTestId("checklist-progress-inline", HIDDEN).props.style,
      ).borderColor,
    ).toBe(appearance.foreground)
  })

  it("keeps Agenda usable after a details-style unmount and return", async () => {
    const first = await render(<CalendarScreen />)
    await openAgenda()
    await first.unmount()

    await render(<CalendarScreen />)
    await openAgenda()
    expect(screen.getByText("Algorithms")).toBeOnTheScreen()
  })

  it("disables Agenda recovery while sync is running", async () => {
    mockUseSyncCalendars.mockReturnValue(
      syncState({ isError: true, isSyncing: true }),
    )
    await render(<CalendarScreen />)
    await openAgenda()
    const retry = screen.getByTestId("calendar-sync-retry")
    expect(retry).toBeDisabled()
    await fireEvent.press(retry)
    expect(mockSync).not.toHaveBeenCalled()
  })

  it("keeps a missing first download actionable in Week and Agenda", async () => {
    mockUseCalendarEvents.mockReturnValue([])
    mockUseUserCalendars.mockReturnValue([
      {
        ...userCalendar("missing", true),
        awaitingClasses: true,
        name: "L3",
        unavailableSince: new Date(),
      },
    ])
    await render(<CalendarScreen />)
    expect(screen.getByText(/L3/)).toBeOnTheScreen()
    await openAgenda()
    expect(screen.queryByTestId("calendar-empty")).toBeNull()
    await fireEvent.press(screen.getByTestId("first-download-manage"))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/user-calendars/[id]",
      params: { id: "missing" },
    })
  })

  it.each([
    ["offline", "calendar-offline"],
    ["refresh failed", "calendar-sync-retry"],
    ["still waiting", "first-download-retry"],
  ])(
    "shows repair alongside the other calendar's status when it is %s",
    async (state, testID) => {
      mockUseSyncCalendars.mockReturnValue(
        syncState({ isError: state === "refresh failed" }),
      )
      mockUseUserCalendars.mockReturnValue([
        {
          ...userCalendar("missing", true),
          name: "Missing school",
          awaitingClasses: true,
          unavailableSince: new Date(),
        },
        {
          ...userCalendar("other", true),
          awaitingClasses: state === "still waiting",
        },
      ])
      onlineManager.setOnline(state !== "offline")
      try {
        await render(<CalendarScreen />)
        expect(screen.getByTestId("first-download-manage")).toBeOnTheScreen()
        expect(screen.getByTestId(testID)).toBeOnTheScreen()
        await openAgenda()
        expect(screen.queryByTestId("calendar-empty")).toBeNull()
        expect(screen.getByTestId(testID)).toBeOnTheScreen()
      } finally {
        await act(async () => {
          onlineManager.setOnline(true)
        })
      }
    },
  )

  it("shows the sync error and its retry in Week and Agenda alike", async () => {
    mockUseCalendarEvents.mockReturnValue([])
    mockUseSyncCalendars.mockReturnValue(syncState({ isError: true }))
    await render(<CalendarScreen />)

    await fireEvent.press(screen.getByTestId("calendar-sync-retry"))
    expect(mockSync).toHaveBeenCalledTimes(1)

    await openAgenda()
    expect(screen.getAllByTestId("calendar-sync-error")).toHaveLength(1)
    // The error explains the empty list; the empty-period notice stays out.
    expect(screen.queryByTestId("calendar-empty")).toBeNull()
    await fireEvent.press(screen.getByTestId("calendar-sync-retry"))
    expect(mockSync).toHaveBeenCalledTimes(2)
  })

  it("says offline instead of a generic sync error, with Retry", async () => {
    mockUseSyncCalendars.mockReturnValue(syncState({ isError: true }))
    onlineManager.setOnline(false)
    try {
      await render(<CalendarScreen />)

      expect(screen.getByText(/You're offline/)).toBeOnTheScreen()
      expect(screen.queryByTestId("calendar-sync-error")).toBeNull()
      await fireEvent.press(screen.getByTestId("calendar-sync-retry"))
      expect(mockSync).toHaveBeenCalledTimes(1)
    } finally {
      onlineManager.setOnline(true)
    }
  })

  it("keeps the empty-period notice out until the Agenda read settles", async () => {
    mockUseCalendarEvents.mockReturnValue([])
    mockEventsReady = false
    const view = await render(<CalendarScreen />)
    await openAgenda()
    expect(screen.queryByTestId("calendar-empty")).toBeNull()

    mockEventsReady = true
    await view.rerender(<CalendarScreen />)
    expect(screen.getByTestId("calendar-empty")).toBeOnTheScreen()
  })

  it("opens a deep-linked day in Agenda on that exact day, not its Monday", async () => {
    setCalendarView("agenda")
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-06-18" })
    await render(<CalendarScreen />)

    const thursday = startOfDayInZone(new Date(2026, 5, 18, 12), ZONE)
    expect(mockUseCalendarEvents.mock.calls.at(-1)?.[0]).toMatchObject({
      from: addDaysInZone(thursday, -7, ZONE),
    })
    expect(screen.getByTestId("calendar-today")).toBeOnTheScreen()
  })

  it("names the focused day's month in Agenda, not its week's Monday", async () => {
    // Wednesday, July 1: its week starts on Monday, June 29.
    mockUseCalendarClock.mockReturnValue(new Date(2026, 6, 1, 8))
    setCalendarView("agenda")
    await render(<CalendarScreen />)

    expect(screen.getByTestId("calendar-header-title")).toHaveTextContent(
      "July 2026",
    )
  })

  it("scrolls back to a deep-linked day the Agenda already shows", async () => {
    setCalendarView("agenda")
    mockUseCalendarEvents.mockReturnValue([
      calendarEvent({
        id: "earlier",
        startsAt: new Date(2026, 5, 12, 9),
        endsAt: new Date(2026, 5, 12, 10),
      }),
      calendarEvent(),
    ])
    const scrollToLocation = jest.spyOn(
      SectionList.prototype,
      "scrollToLocation",
    )
    try {
      const view = await render(<CalendarScreen />)
      await act(async () => {
        await new Promise((resolve) => requestAnimationFrame(resolve))
      })
      scrollToLocation.mockClear()

      // A link to today, which the Agenda is already focused on.
      mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-06-16" })
      await view.rerender(<CalendarScreen />)

      expect(scrollToLocation).toHaveBeenCalledWith({
        sectionIndex: 1,
        itemIndex: 1,
        animated: false,
      })
    } finally {
      scrollToLocation.mockRestore()
    }
  })

  it("formats Agenda times on the device's 12-hour clock", async () => {
    mockUseCalendars.mockReturnValue(deviceCalendars(false))
    await render(<CalendarScreen />)
    await openAgenda()

    expect(
      screen.getByLabelText(/^Up next, Algorithms, 9:00 AM – 10:30 AM/),
    ).toBeOnTheScreen()
  })

  it("marks a multi-day event up next on one day only", async () => {
    mockUseCalendarEvents.mockReturnValue([
      calendarEvent({
        startsAt: new Date(2026, 5, 16, 9),
        endsAt: new Date(2026, 5, 18, 10),
      }),
    ])
    await render(<CalendarScreen />)
    await openAgenda()

    expect(screen.getAllByLabelText(/^Algorithms, /, HIDDEN)).toHaveLength(2)
    expect(screen.getAllByLabelText(/^Up next, Algorithms, /)).toHaveLength(1)
    expect(
      screen.getAllByTestId("agenda-upcoming-indicator", HIDDEN),
    ).toHaveLength(1)
  })

  it("offers Today once today's section scrolls out of view, and scrolls back to it", async () => {
    const later = calendarEvent({
      id: "later",
      startsAt: new Date(2026, 6, 20, 9),
      endsAt: new Date(2026, 6, 20, 10),
    })
    mockUseCalendarEvents.mockReturnValue([calendarEvent(), later])
    const scrollToLocation = jest.spyOn(
      SectionList.prototype,
      "scrollToLocation",
    )
    try {
      await render(<CalendarScreen />)
      await openAgenda()
      expect(screen.queryByTestId("calendar-today")).toBeNull()

      // Only July 20's row is on screen: flat index 4 is its first item
      // (each section flattens to header, rows, footer).
      const list = screen.getByTestId("agenda-section-list")
      await act(async () => {
        list.props.onViewableItemsChanged({
          viewableItems: [
            { item: later, key: "synced:later", index: 4, isViewable: true },
          ],
          changed: [],
        })
      })
      expect(screen.getByTestId("calendar-today")).toBeOnTheScreen()

      scrollToLocation.mockClear()
      await fireEvent.press(screen.getByTestId("calendar-today"))
      expect(scrollToLocation).toHaveBeenCalledWith({
        sectionIndex: 0,
        itemIndex: 1,
        animated: false,
      })
      expect(screen.queryByTestId("calendar-today")).toBeNull()
    } finally {
      scrollToLocation.mockRestore()
    }
  })

  it("offers an empty-period refresh only in Agenda", async () => {
    mockUseCalendarEvents.mockReturnValue([])
    await render(<CalendarScreen />)
    expect(screen.queryByTestId("calendar-empty")).toBeNull()

    await openAgenda()
    expect(screen.getByTestId("calendar-empty")).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId("calendar-empty-refresh"))
    expect(mockSync).toHaveBeenCalledTimes(1)
  })

  it("explains all-hidden in Week and opens calendar management", async () => {
    mockUseUserCalendars.mockReturnValue([
      userCalendar("calendar-0", false),
      userCalendar("calendar-1", false),
    ])
    await render(<CalendarScreen />)

    expect(screen.getByTestId("calendar-all-hidden")).toBeOnTheScreen()
    expect(screen.queryByTestId("calendar-import-prompt")).toBeNull()
    await fireEvent.press(screen.getByTestId("calendar-manage"))
    expect(mockPush).toHaveBeenCalledWith("/user-calendars")
  })

  it("waits for the calendars read before explaining a missing calendar", async () => {
    mockUseUserCalendars.mockReturnValue([])
    mockUseUserCalendarsLoaded.mockReturnValue(false)
    await render(<CalendarScreen />)
    expect(screen.queryByTestId("calendar-no-calendars")).toBeNull()
    expect(screen.queryByTestId("calendar-import-prompt")).toBeNull()
  })

  it("floats the import prompt in Agenda without the empty-period notice", async () => {
    mockUseUserCalendars.mockReturnValue([])
    mockUseCalendarEvents.mockReturnValue([])
    await render(<CalendarScreen />)
    await openAgenda()

    expect(screen.getByTestId("calendar-import-prompt")).toBeOnTheScreen()
    expect(screen.queryByTestId("calendar-empty")).toBeNull()
    expect(screen.queryByTestId("calendar-no-calendars")).toBeNull()
  })

  it("refreshes from the view menu in Week, disabled while syncing", async () => {
    await render(<CalendarScreen />)
    await openCalendarMenu()
    await fireEvent.press(menuAction("refresh"))
    expect(mockSync).toHaveBeenCalledTimes(1)
  })

  it("shows the hairline progress bar during Day/Week manual refresh, then haptic and pill on success", async () => {
    const selectionSpy = jest.spyOn(haptics, "selection").mockImplementation()
    let resolveSync!: (outcome: {
      status: "events-ready"
      metadata: "current"
    }) => void
    mockSync.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSync = resolve
        }),
    )

    try {
      await render(<CalendarScreen />)
      expect(screen.queryByTestId("calendar-refresh-bar")).toBeNull()
      expect(screen.queryByTestId("calendar-refresh-updated")).toBeNull()

      await openCalendarMenu()
      await fireEvent.press(menuAction("refresh"))
      expect(mockSync).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId("calendar-refresh-bar")).toBeOnTheScreen()

      // Agenda uses its own RefreshControl, not the Day/Week hairline bar.
      await chooseCalendarView("agenda")
      expect(screen.queryByTestId("calendar-refresh-bar")).toBeNull()

      // Returning to Day shows the hairline bar while refresh is still active.
      await chooseCalendarView("day")
      expect(screen.getByTestId("calendar-refresh-bar")).toBeOnTheScreen()

      selectionSpy.mockClear()
      await act(async () => {
        resolveSync({ status: "events-ready", metadata: "current" })
      })

      expect(screen.queryByTestId("calendar-refresh-bar")).toBeNull()
      expect(screen.getByTestId("calendar-refresh-updated")).toBeOnTheScreen()
      expect(screen.getByText("Calendar updated")).toBeOnTheScreen()
      expect(selectionSpy).toHaveBeenCalledTimes(1)
    } finally {
      selectionSpy.mockRestore()
    }
  })

  it("suppresses the success pill when manual refresh fails", async () => {
    const selectionSpy = jest.spyOn(haptics, "selection").mockImplementation()
    mockSync.mockResolvedValue({ status: "failed", reason: "remote-read" })

    try {
      await render(<CalendarScreen />)
      await openCalendarMenu()
      await fireEvent.press(menuAction("refresh"))

      expect(screen.queryByTestId("calendar-refresh-bar")).toBeNull()
      expect(screen.queryByTestId("calendar-refresh-updated")).toBeNull()
      expect(selectionSpy).not.toHaveBeenCalled()
    } finally {
      selectionSpy.mockRestore()
    }
  })

  it("marks today, labels the month, and grows the window both ways", async () => {
    mockUseCalendarEvents.mockReturnValue([
      calendarEvent({ id: "today" }),
      calendarEvent({
        id: "july",
        startsAt: new Date(2026, 6, 2, 9),
        endsAt: new Date(2026, 6, 2, 10),
      }),
    ])
    await render(<CalendarScreen />)
    await openAgenda()

    expect(screen.getByTestId("agenda-today-marker")).toBeOnTheScreen()
    expect(screen.getByLabelText(/^Today, TUE 16$/)).toBeOnTheScreen()
    expect(screen.getByTestId("agenda-month-2026-06")).toHaveTextContent(
      "June 2026",
    )
    expect(screen.getByTestId("agenda-month-2026-07")).toHaveTextContent(
      "July 2026",
    )

    const initial = mockUseCalendarEvents.mock.calls.at(-1)?.[0]
    expect(initial).toBeDefined()
    await fireEvent.press(screen.getByTestId("agenda-show-earlier"))
    expect(mockUseCalendarEvents.mock.calls.at(-1)?.[0].from).toEqual(
      addDaysInZone(initial!.from, -14, ZONE),
    )
    await fireEvent.press(screen.getByTestId("agenda-show-later"))
    expect(mockUseCalendarEvents.mock.calls.at(-1)?.[0].to).toEqual(
      addDaysInZone(initial!.to, 30, ZONE),
    )
  })

  it("keys a synced and a personal row with the same uid apart", async () => {
    mockUseCalendarEvents.mockReturnValue([
      calendarEvent({ id: "shared" }),
      calendarEvent({
        id: "shared",
        identity: { source: "personal", uid: "shared" },
        userCalendarId: undefined,
        title: "Personal",
      }),
    ])
    await render(<CalendarScreen />)
    await openAgenda()

    expect(screen.getByText("Algorithms")).toBeOnTheScreen()
    expect(screen.getByText("Personal")).toBeOnTheScreen()
  })
})

describe("CalendarScreen floating import prompt", () => {
  // Spied per test: a describe-time spy is shared with (and restored by) the
  // refresh tests above, which spy on the same `haptics.selection`.
  let mockSelectionHaptic: jest.SpiedFunction<typeof haptics.selection>

  beforeEach(() => {
    mockUseUserCalendars.mockReturnValue([])
    mockSelectionHaptic = jest.spyOn(haptics, "selection")
  })

  afterEach(() => {
    mockSelectionHaptic.mockRestore()
  })

  it("floats over the full-screen grid instead of pushing it down", async () => {
    await render(<CalendarScreen />)

    // The old in-flow block above the weekday strip is gone…
    expect(screen.queryByTestId("calendar-no-calendars")).toBeNull()
    expect(screen.getByTestId("owned-calendar-canvas")).toBeOnTheScreen()
    // …and the prompt rides an absolute, touch-transparent lane inside the
    // calendar's own area, so the grid keeps every gesture around the card.
    const owner = screen.getByTestId("calendar-full-bleed-owner")
    const lane = within(owner).getByTestId("calendar-import-prompt-lane")
    expect(StyleSheet.flatten(lane.props.style)).toMatchObject({
      position: "absolute",
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    })
    expect(lane.props.pointerEvents).toBe("box-none")
    expect(within(lane).getByTestId("calendar-import-prompt")).toBeOnTheScreen()
    expect(screen.getByText("No timetable yet")).toBeOnTheScreen()
    expect(screen.getByText("Import it to see your classes")).toBeOnTheScreen()
  })

  it("opens the import journey straight at the institution step", async () => {
    await render(<CalendarScreen />)

    const importButton = screen.getByRole("button", {
      name: "Import your timetable",
    })
    expect(importButton.props.accessibilityHint).toBe(
      "Choose your school and import your timetable",
    )
    await fireEvent.press(importButton)
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/onboarding/school",
      params: { source: "calendar" },
    })
  })

  it("dismisses with a haptic and stays dismissed across views", async () => {
    await render(<CalendarScreen />)

    await fireEvent.press(screen.getByRole("button", { name: "Dismiss" }))
    expect(mockSelectionHaptic).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId("calendar-import-prompt")).toBeNull()
    expect(mockPush).not.toHaveBeenCalled()

    await chooseCalendarView("agenda")
    expect(screen.queryByTestId("calendar-import-prompt")).toBeNull()
  })

  it("offers the import again once calendars come and go", async () => {
    const view = await render(<CalendarScreen />)
    await fireEvent.press(screen.getByRole("button", { name: "Dismiss" }))
    expect(screen.queryByTestId("calendar-import-prompt")).toBeNull()

    mockUseUserCalendars.mockReturnValue([userCalendar("calendar-1", true)])
    await view.rerender(<CalendarScreen />)
    expect(screen.queryByTestId("calendar-import-prompt")).toBeNull()

    mockUseUserCalendars.mockReturnValue([])
    await view.rerender(<CalendarScreen />)
    expect(screen.getByTestId("calendar-import-prompt")).toBeOnTheScreen()
  })

  it("keeps the compact offline banner and still offers the import", async () => {
    onlineManager.setOnline(false)
    try {
      await render(<CalendarScreen />)

      expect(screen.getByTestId("calendar-offline")).toBeOnTheScreen()
      expect(screen.getByTestId("calendar-import-prompt")).toBeOnTheScreen()
    } finally {
      await act(async () => {
        onlineManager.setOnline(true)
      })
    }
  })

  it("follows the reduced motion setting for its animations", async () => {
    const entering = () =>
      screen.getByTestId("calendar-import-prompt").props.entering
    let change: (enabled: boolean) => void = () => undefined
    const listen = jest.mocked(AccessibilityInfo.addEventListener)
    const original = listen.getMockImplementation()
    listen.mockImplementation(((name: string, listener: typeof change) => {
      if (name === "reduceMotionChanged") change = listener
      return { remove: jest.fn() }
    }) as never)
    try {
      mockUseUserCalendars.mockReturnValue([userCalendar("calendar-1", true)])
      const view = await render(<CalendarScreen />)
      const showCard = async (enabled: boolean) => {
        await act(async () => change(enabled))
        mockUseUserCalendars.mockReturnValue([])
        await view.rerender(<CalendarScreen />)
        const animation = entering()
        mockUseUserCalendars.mockReturnValue([userCalendar("calendar-1", true)])
        await view.rerender(<CalendarScreen />)
        return animation
      }
      expect(await showCard(true)).toBeUndefined()
      expect(await showCard(false)).toBeDefined()
      expect(await showCard(true)).toBeUndefined()

      // The exit also follows a change made while the card is on screen.
      const exiting = () =>
        screen.getByTestId("calendar-import-prompt").props.exiting
      mockUseUserCalendars.mockReturnValue([])
      await view.rerender(<CalendarScreen />)
      await act(async () => change(false))
      expect(exiting()).toBeDefined()
      await act(async () => change(true))
      expect(exiting()).toBeUndefined()
    } finally {
      if (original !== undefined) listen.mockImplementation(original)
    }
  })

  it("docks alone on Android, hiding the Add FAB until dismissed", async () => {
    const original = Platform.OS
    Platform.OS = "android"
    try {
      await render(<CalendarScreen />)

      expect(screen.getByTestId("calendar-import-prompt")).toBeOnTheScreen()
      expect(screen.queryByTestId("calendar-fab")).toBeNull()
      const lane = screen.getByTestId("calendar-import-prompt-lane")
      expect(lane.props.pointerEvents).toBe("box-none")
      expect(StyleSheet.flatten(lane.props.style).paddingBottom).toBeLessThan(
        Layout.fabClearance,
      )
      await fireEvent.press(screen.getByRole("button", { name: "Dismiss" }))
      expect(screen.queryByTestId("calendar-import-prompt")).toBeNull()
      expect(screen.getByTestId("calendar-fab")).toBeOnTheScreen()
    } finally {
      Platform.OS = original
    }
  })

  it("brings the Add FAB back on Android once a calendar exists", async () => {
    const original = Platform.OS
    Platform.OS = "android"
    try {
      const view = await render(<CalendarScreen />)
      expect(screen.queryByTestId("calendar-fab")).toBeNull()

      mockUseUserCalendars.mockReturnValue([userCalendar("calendar-1", true)])
      await view.rerender(<CalendarScreen />)
      expect(screen.queryByTestId("calendar-import-prompt")).toBeNull()
      expect(screen.getByTestId("calendar-fab")).toBeOnTheScreen()

      mockUseUserCalendars.mockReturnValue([])
      await view.rerender(<CalendarScreen />)
      expect(screen.getByTestId("calendar-import-prompt")).toBeOnTheScreen()
      expect(screen.queryByTestId("calendar-fab")).toBeNull()
    } finally {
      Platform.OS = original
    }
  })
})

describe("CalendarScreen platform chrome", () => {
  it("offers inset-aware zoom commands and announces one settled percentage", async () => {
    const reactions = new Map<
      string,
      {
        prepare: () => unknown
        react: (value: unknown, previous: unknown) => void
        last: unknown
      }
    >()
    const reactionSpy = jest
      .spyOn(Reanimated, "useAnimatedReaction")
      .mockImplementation((prepare, react) => {
        const key = react.toString()
        const site = reactions.get(key)
        reactions.set(key, {
          prepare,
          react: react as (value: unknown, previous: unknown) => void,
          last: site === undefined ? prepare() : site.last,
        })
      })
    const flushReactions = () => {
      for (const site of reactions.values()) {
        const value = site.prepare()
        if (value === site.last) continue
        const previous = site.last
        site.last = value
        site.react(value, previous)
      }
    }
    try {
      await render(<CalendarScreen />)
      let canvas = screen.getByTestId("owned-calendar-canvas")
      await fireEvent(canvas, "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 320, height: 500 } },
      })
      canvas = screen.getByTestId("owned-calendar-canvas")
      await fireEvent.scroll(canvas, {
        nativeEvent: {
          contentOffset: { x: 0, y: 480 },
          contentInset: { top: 20, bottom: 80, left: 0, right: 0 },
          contentSize: { width: 320, height: 1441 },
          layoutMeasurement: { width: 320, height: 500 },
        },
      })
      await act(async () => flushReactions())
      mockScrollTo.mockClear()

      await openCalendarMenu()
      expect(menuAction("zoom-reset").props.accessibilityState).toMatchObject({
        disabled: true,
      })
      await fireEvent.press(menuAction("zoom-in"))
      await act(async () => flushReactions())

      expect(getCalendarZoomPixelsPerHour()).toBe(70)
      expect(mockAnnounce).toHaveBeenCalledTimes(1)
      expect(mockAnnounce).toHaveBeenCalledWith("Calendar zoom 117%")
      expect(mockScrollTo).toHaveBeenLastCalledWith(
        expect.anything(),
        0,
        expect.closeTo(631.67, 2),
        false,
      )

      await chooseCalendarView("day")
      expect(screen.getAllByTestId(WEEK_DATE_ID)).toHaveLength(1)
      expect(
        StyleSheet.flatten(
          screen.getByTestId("owned-calendar-major-1440", HIDDEN).props.style,
        ).transform,
      ).toEqual([{ translateY: 1680 }])

      await openCalendarMenu()
      expect(menuAction("zoom-reset").props.accessibilityState).toMatchObject({
        disabled: false,
      })
      await fireEvent.press(menuAction("zoom-reset"))
      await act(async () => flushReactions())
      expect(getCalendarZoomPixelsPerHour()).toBe(60)
      expect(mockAnnounce).toHaveBeenNthCalledWith(2, "Calendar zoom 100%")
      expect(mockScrollTo).toHaveBeenLastCalledWith(
        expect.anything(),
        0,
        expect.closeTo(510, 2),
        false,
      )
    } finally {
      reactionSpy.mockRestore()
    }
  })

  it("disables and communicates the inclusive zoom limits", async () => {
    setCalendarZoomPixelsPerHour(120)
    await render(<CalendarScreen />)
    await openCalendarMenu()

    expect(
      screen.getByRole("menuitem", {
        name: "Zoom in (maximum reached)",
      }).props.accessibilityState,
    ).toMatchObject({ disabled: true })
    expect(menuAction("zoom-out").props.accessibilityState).toMatchObject({
      disabled: false,
    })
  })

  it("switches Day, Week and Agenda rapidly from the iOS native header menu", async () => {
    await render(<CalendarScreen />)
    // A UIKit bar menu, not the SwiftUI MenuView label with its chevron.
    expect(screen.queryByTestId("calendar-view-chevron", HIDDEN)).toBeNull()
    const shows = async (view: "day" | "week" | "agenda") => {
      expect(screen.getByTestId("calendar-view")).toHaveTextContent(
        { day: "Day", week: "Week", agenda: "Agenda" }[view],
      )
      if (view === "agenda") {
        expect(screen.getByTestId("agenda-section-list")).toBeOnTheScreen()
        expect(screen.queryByTestId("owned-calendar-canvas")).toBeNull()
      } else {
        expect(screen.getAllByTestId(WEEK_DATE_ID)).toHaveLength(
          view === "day" ? 1 : 7,
        )
      }
    }

    await shows("week")
    for (const view of [
      "day",
      "week",
      "day",
      "agenda",
      "week",
      "agenda",
      "day",
      "week",
    ] as const) {
      await chooseCalendarView(view)
      await shows(view)
    }
  })

  it("keeps Add in the iOS header", async () => {
    await render(<CalendarScreen />)
    expect(screen.queryByTestId("calendar-today")).toBeNull()
    await fireEvent.press(screen.getByTestId("calendar-add"))
    expect(mockPush).toHaveBeenCalledWith("/personal-event-form")
  })

  it("keeps Android targets and offers Day, Week, and Agenda in order", async () => {
    const original = Platform.OS
    Platform.OS = "android"
    try {
      await render(<CalendarScreen />)
      const trigger = screen.getByTestId("calendar-view")
      expect(StyleSheet.flatten(trigger.props.style).minHeight).toBe(48)
      await fireEvent.press(trigger)
      await waitFor(() => {
        expect(menuAction("day")).toBeOnTheScreen()
        expect(menuAction("week")).toBeOnTheScreen()
      })
      expect(menuAction("agenda")).toBeOnTheScreen()
      const fab = screen.getByTestId("calendar-fab")
      await fireEvent.press(fab)
      expect(mockPush).toHaveBeenCalledWith("/personal-event-form")
    } finally {
      Platform.OS = original
    }
  })
})

describe("CalendarScreen display-zone heading", () => {
  it("formats the selected date in the effective display zone", async () => {
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-06-16" })
    setTimezonePreference("Asia/Kathmandu")
    await render(<CalendarScreen />)

    expect(
      screen.getByRole("adjustable", {
        name: formatFullDay(
          new Date("2026-06-14T18:15:00.000Z"),
          "en",
          "Asia/Kathmandu",
        ),
      }),
    ).toBeOnTheScreen()
  })
})

describe("useCalendarTitleFocus", () => {
  type Props = Parameters<typeof useCalendarTitleFocus>[0]
  const base: Props = {
    view: "week",
    routeFocused: true,
    presentationReady: true,
    pageKey: "week:20619",
    heading: "Monday, June 15, 2026",
  }

  it("announces each committed page key once, never the page shown on arrival", async () => {
    const { result, rerender } = await renderHook(
      (props: Props) => useCalendarTitleFocus(props),
      { initialProps: base },
    )
    await act(async () => result.current.onContextSettled("week:20619", false))
    expect(mockAnnounce).not.toHaveBeenCalled()

    const next = { ...base, pageKey: "week:20626", heading: "Next week" }
    await rerender(next)
    await act(async () => result.current.onContextSettled("week:20619", false))
    expect(mockAnnounce).not.toHaveBeenCalled()
    await act(async () => result.current.onContextSettled("week:20626", false))
    await act(async () => result.current.onContextSettled("week:20626", false))
    expect(mockAnnounce).toHaveBeenCalledTimes(1)
    expect(mockAnnounce).toHaveBeenCalledWith("Next week")
  })

  it("stays silent when the title took focus or the route is not focused", async () => {
    const { result, rerender } = await renderHook(
      (props: Props) => useCalendarTitleFocus(props),
      { initialProps: base },
    )
    await rerender({ ...base, pageKey: "week:20626", routeFocused: false })
    await act(async () => result.current.onContextSettled("week:20626", false))
    await rerender({ ...base, pageKey: "week:20626" })
    await act(async () => result.current.onContextSettled("week:20626", true))
    await act(async () => result.current.onContextSettled("week:20626", false))
    expect(mockAnnounce).not.toHaveBeenCalled()
  })

  it("offers the title target only on a ready, focused timeline", async () => {
    const { result, rerender } = await renderHook(
      (props: Props) => useCalendarTitleFocus(props),
      { initialProps: base },
    )
    expect(result.current.titleTargetActive).toBe(true)
    for (const props of [
      { ...base, view: "agenda" as const },
      { ...base, routeFocused: false },
      { ...base, presentationReady: false },
    ]) {
      await rerender(props)
      expect(result.current.titleTargetActive).toBe(false)
      expect(result.current.pageTitleTarget).toBeNull()
    }
  })
})

describe("CalendarScreen title focus readiness", () => {
  it("treats a selected page settled in error as ready for title focus and announcements", async () => {
    mockUseLocalSearchParams.mockReturnValue({ focusDate: "2026-06-15" })
    const focus = jest.spyOn(titleFocusModule, "useCalendarTitleFocus")
    const read = mockReadWindow.getMockImplementation()
    mockReadWindow.mockImplementation(async () => {
      throw new Error("window read failed")
    })
    try {
      await render(<CalendarScreen />)
      await waitFor(() =>
        expect(focus.mock.lastCall?.[0].presentationReady).toBe(true),
      )
      expect(focus.mock.calls[0]?.[0].presentationReady).toBe(false)
    } finally {
      mockReadWindow.mockImplementation(read!)
      focus.mockRestore()
    }
  })
})

describe("CalendarScreen transparent header overlap inset", () => {
  const originalOs = Platform.OS
  afterEach(() => {
    Object.defineProperty(Platform, "OS", {
      value: originalOs,
      configurable: true,
    })
  })

  it("pads below the translucent iOS navigation bar so the date header never overlaps it", async () => {
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true })
    await render(
      <HeaderHeightContext.Provider value={106}>
        <CalendarScreen />
      </HeaderHeightContext.Provider>,
    )
    expect(
      StyleSheet.flatten(screen.getByTestId("calendar-screen-root").props.style)
        ?.paddingTop,
    ).toBe(106)
  })

  it("adds no top padding on Android where the M3 header is opaque", async () => {
    Object.defineProperty(Platform, "OS", {
      value: "android",
      configurable: true,
    })
    await render(
      <HeaderHeightContext.Provider value={88}>
        <CalendarScreen />
      </HeaderHeightContext.Provider>,
    )
    expect(
      StyleSheet.flatten(screen.getByTestId("calendar-screen-root").props.style)
        ?.paddingTop,
    ).toBeUndefined()
  })
})

describe("CalendarScreen workspace and pane composability", () => {
  it("falls back from Week to Day below the compact floor inside a multi-pane split without overwriting the Week preference", async () => {
    setCalendarView("week")
    await render(
      <PaneProvider presentation="pane" role="main">
        <CalendarScreen />
      </PaneProvider>,
    )
    const owner = screen.getByTestId("calendar-full-bleed-owner")
    expect(screen.getAllByTestId(WEEK_DATE_ID)).toHaveLength(7)

    await fireEvent(owner, "layout", {
      nativeEvent: { layout: { width: 340, height: 820 } },
    })
    expect(screen.getAllByTestId(WEEK_DATE_ID)).toHaveLength(1)
    expect(getCalendarView()).toBe("week")

    await fireEvent(owner, "layout", {
      nativeEvent: { layout: { width: 700, height: 820 } },
    })
    expect(screen.getAllByTestId(WEEK_DATE_ID)).toHaveLength(7)
    expect(getCalendarView()).toBe("week")
  })

  it("keeps Week view on standalone phones narrower than the multi-pane compact floor", async () => {
    setCalendarView("week")
    await render(<CalendarScreen />)
    const owner = screen.getByTestId("calendar-full-bleed-owner")

    await fireEvent(owner, "layout", {
      nativeEvent: { layout: { width: 402, height: 874 } },
    })
    expect(screen.getAllByTestId(WEEK_DATE_ID)).toHaveLength(7)
    expect(getCalendarView()).toBe("week")
  })

  it("focuses the requested day when workspace focusCalendarDay fires", async () => {
    setCalendarView("day")
    setCalendarView("day", "regular")
    let triggerFocus: ((key: string) => void) | undefined
    function FocusHarness() {
      const { focusCalendarDay } = useWorkspaceActions()
      triggerFocus = focusCalendarDay
      return <CalendarScreen />
    }

    await render(
      <WorkspaceProvider>
        <FocusHarness />
      </WorkspaceProvider>,
    )

    await act(async () => {
      triggerFocus?.("2026-09-16")
    })

    expect(
      screen.getByRole("adjustable", {
        name: formatFullDay(new Date(2026, 8, 16), "en", ZONE),
      }),
    ).toBeOnTheScreen()
  })

  it("renders inline PaneHeader with no header overlap inset in pane presentation", async () => {
    await render(
      <HeaderHeightContext.Provider value={106}>
        <PaneProvider presentation="pane" role="main">
          <CalendarScreen />
        </PaneProvider>
      </HeaderHeightContext.Provider>,
    )

    expect(screen.getByTestId("calendar-pane-header")).toBeOnTheScreen()
    expect(
      StyleSheet.flatten(screen.getByTestId("calendar-screen-root").props.style)
        ?.paddingTop,
    ).toBeUndefined()
  })
})
