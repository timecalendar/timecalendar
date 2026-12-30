import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native"
import {
  OFFERS,
  type StandInScene,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { router } from "expo-router"
import { HeaderHeightContext } from "expo-router/react-navigation"
import { Platform, ScrollView, Share, StyleSheet } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"

import { useIsOnline } from "@/api/query-managers"
import { FloatingTabsHost } from "@/components/chrome"
import { PaneProvider } from "@/design"
import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import { saveRefreshProblems } from "@/features/calendar-sources/data/user-calendars/refresh-problems"
import {
  type CalendarEvent,
  useCalendarEventsSnapshot,
  useSyncCalendars,
} from "@/features/calendar/data"
import {
  CLASS_REMINDER_PREFS_KEY,
  updateClassReminderPrefs,
} from "@/features/class-reminders/data"
import { useChecklistProgress } from "@/features/event-checklists"
import {
  countdownFor,
  groupTasks,
  type HubTask,
  type TasksHub,
  type UpcomingExam,
  useTaskActions,
  useTasksHub,
} from "@/features/tasks-hub/data"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import i18n from "@/i18n"
import {
  getBoolean,
  setBoolean,
  setString,
  remove,
  STORAGE_KEYS,
} from "@/storage"
import { inAccount } from "@/test-support/in-account"
import { usePlatform } from "@/test-support/platform"
import { dateKey, inSeries } from "@/test-support/weekly-series"
import { Spacing } from "@/theme"
import { WorkspaceProvider } from "@/workspace"

import { HomeScreen, HomeView } from "./home-screen"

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
  useTaskActions: jest.fn(),
}))

let mockUnreadActivity = 0
jest.mock("@/features/activity/data", () => ({
  ...jest.requireActual("@/features/activity/data"),
  useActivityState: () => ({
    lastReadAt: null,
    unreadCount: mockUnreadActivity,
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
jest.mock("@/features/class-marks/data", () =>
  jest.requireActual<object>("@/test-support/class-marks"),
)
jest.mock("@/features/hidden-events/data", () => ({
  ...jest.requireActual("@/features/hidden-events/data"),
  useHideActions: () => ({
    hideByUid: mockHideByUid,
    hideByName: jest.fn(),
    showAgain: jest.fn(),
    undo: jest.fn(),
    failed: false,
  }),
}))

let mockExamTypeUids: ReadonlySet<string> = new Set()
jest.mock("@/features/home/data/use-exam-type-uids", () => ({
  useExamTypeUids: () => mockExamTypeUids,
}))

jest.mock("@/hooks/use-uses-24-hour-clock", () => ({
  useUses24HourClock: jest.fn(),
}))

let mockWindowWidth = 402
let mockWindowHeight = 874
let mockFontScale = 1
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: mockWindowWidth,
    height: mockWindowHeight,
    scale: 3,
    fontScale: mockFontScale,
  }),
}))

const mockScreenOptions = jest.fn()
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), navigate: jest.fn() },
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

const mockUseCalendarEventsSnapshot = useCalendarEventsSnapshot as jest.Mock
const mockUseSyncCalendars = useSyncCalendars as jest.Mock
const mockUseChecklistProgress = useChecklistProgress as jest.Mock
const mockUseUserCalendarsSnapshot = useUserCalendarsSnapshot as jest.Mock
const mockUseUses24HourClock = useUses24HourClock as jest.Mock
const mockUseIsOnline = useIsOnline as jest.Mock
const mockUseTasksHub = useTasksHub as jest.Mock
const mockUseTaskActions = useTaskActions as jest.Mock
const mockSync = jest.fn()
const mockSetChecked = jest.fn()
const mockRemoveTask = jest.fn()
const mockUndoEdit = jest.fn()
const mockPush = router.push as jest.Mock
const mockNavigate = router.navigate as jest.Mock

const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

function makeEvent(
  id: string,
  startsAt: Date,
  endsAt: Date,
  overrides: Partial<Extract<CalendarEvent, { kind: "timed" }>> = {},
): CalendarEvent {
  return {
    version: 1,
    kind: "timed",
    id,
    identity: { uid: id, source: "synced" },
    title: id,
    color: "#2563EB",
    allDay: false,
    startsAt,
    endsAt,
    location: undefined,
    description: undefined,
    userCalendarId: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    ...overrides,
  }
}

function makeHub(
  now: Date,
  tasks: HubTask[] = [],
  exams: UpcomingExam[] = [],
  ready = true,
): TasksHub {
  const groups = groupTasks(tasks, now, ZONE)
  return {
    ready,
    now,
    zone: ZONE,
    groups,
    exams,
    pickerEvents: [],
    summary: {
      overdue: 0,
      today: 0,
      open: groups.openCount,
      nextExam: exams[0],
    },
  }
}

const heldCalendars = {
  calendars: [
    {
      id: "cal-1",
      schoolName: "Université Lyon 1",
      lastUpdatedAt: new Date(2026, 11, 11, 9, 12),
    },
  ],
  ready: true,
  revision: "1",
}

const noCalendars = { calendars: [], ready: true, revision: "1" }

function setNow(date: Date) {
  jest.setSystemTime(date)
}

function setEvents(events: CalendarEvent[], ready = true) {
  mockUseCalendarEventsSnapshot.mockReturnValue({
    events,
    ready,
    revision: "r1",
  })
}

beforeEach(async () => {
  jest.useFakeTimers()
  // Friday 11 December 2026, 15:06 local time.
  setNow(new Date(2026, 11, 11, 15, 6))
  jest.clearAllMocks()
  mockWindowWidth = 402
  mockWindowHeight = 874
  mockFontScale = 1
  mockExamTypeUids = new Set()
  mockUnreadActivity = 0
  mockUseUserCalendarsSnapshot.mockReturnValue(heldCalendars)
  mockUseSyncCalendars.mockReturnValue({
    sync: mockSync,
    isSyncing: false,
    isError: false,
  })
  mockUseChecklistProgress.mockReturnValue(new Map())
  mockUseUses24HourClock.mockReturnValue(true)
  mockUseIsOnline.mockReturnValue(true)
  mockSetChecked.mockResolvedValue(true)
  mockRemoveTask.mockResolvedValue(true)
  mockUndoEdit.mockResolvedValue(true)
  mockUseTaskActions.mockReturnValue({
    setChecked: mockSetChecked,
    removeTask: mockRemoveTask,
    undoEdit: mockUndoEdit,
    failed: false,
  })
  mockUseTasksHub.mockReturnValue(makeHub(new Date(2026, 11, 11, 15, 6)))
  setEvents([])
  await i18n.changeLanguage("en")
})

afterEach(() => {
  jest.useRealTimers()
})

describe("HomeScreen", () => {
  it("stays blank while calendars are loading instead of flashing setup", async () => {
    mockUseUserCalendarsSnapshot.mockReturnValue({
      calendars: [],
      ready: false,
      revision: "0",
    })
    setEvents([], false)
    await render(<HomeScreen />)
    expect(screen.queryByTestId("home-setup")).toBeNull()
    expect(screen.queryByTestId("home-agenda")).toBeNull()
  })

  it("renders the setup view when no timetable and no events exist", async () => {
    mockUseUserCalendarsSnapshot.mockReturnValue(noCalendars)
    setEvents([])
    await render(<HomeScreen />)

    expect(screen.getByTestId("home-setup")).toBeTruthy()
    await fireEvent.press(screen.getByTestId("home-import-calendar"))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/onboarding/school",
      params: { source: "home" },
    })
  })

  it("centers the setup view between the header and the tab bar on iOS", async () => {
    mockUseUserCalendarsSnapshot.mockReturnValue(noCalendars)
    const view = await render(
      <HeaderHeightContext.Provider value={177}>
        <HomeScreen />
      </HeaderHeightContext.Provider>,
    )
    expect(screen.getByTestId("home-responsive-owner")).toHaveStyle({
      paddingTop: 177,
    })
    expect(screen.getByTestId("home-scroll")).toHaveProp(
      "contentInsetAdjustmentBehavior",
      "never",
    )
    await view.unmount()

    mockUseUserCalendarsSnapshot.mockReturnValue(heldCalendars)
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-scroll")).toHaveProp(
      "contentInsetAdjustmentBehavior",
      "automatic",
    )
  })

  it("says that a calendar is no longer updated", async () => {
    mockUseUserCalendarsSnapshot.mockReturnValue({
      ...heldCalendars,
      calendars: [{ ...heldCalendars.calendars[0], name: "L3", visible: true }],
    })
    saveRefreshProblems(
      new Map([
        [
          "cal-1",
          {
            state: "school_silent",
            since: new Date(2026, 11, 4, 9).toISOString(),
            isEmpty: false,
            needsNewLink: false,
          },
        ],
      ]),
    )
    await render(<HomeScreen />)
    expect(
      screen.getByText(
        "“L3” is no longer updated: your school has not answered since 4 December.",
      ),
    ).toBeTruthy()
    await act(() => saveRefreshProblems(new Map()))
    expect(screen.queryByTestId("home-stopped-calendars")).toBeNull()
  })

  it("lists today, then the exams, the tasks and the next school day", async () => {
    const now = new Date(2026, 11, 11, 15, 6)
    const morning = makeEvent(
      "alg",
      new Date(2026, 11, 11, 8, 30),
      new Date(2026, 11, 11, 10, 30),
      { title: "Linear Algebra", location: "Amphi 2" },
    )
    const physics = makeEvent(
      "phys",
      new Date(2026, 11, 11, 14, 0),
      new Date(2026, 11, 11, 15, 30),
      { title: "Applied Physics", location: "Nautibus, Room C14" },
    )
    const web = makeEvent(
      "web",
      new Date(2026, 11, 11, 16, 0),
      new Date(2026, 11, 11, 17, 15),
      {
        title: "Web Architecture",
        location: "Lab Info 3",
        color: "#7C3AED",
      },
    )
    const mondayExam = makeEvent(
      "exam-1",
      new Date(2026, 11, 14, 9, 0),
      new Date(2026, 11, 14, 11, 0),
      {
        title: "Algorithms Midterm",
        location: "Amphi Darwin",
        color: "#C2185B",
      },
    )
    mockExamTypeUids = new Set(["exam-1"])

    const task: HubTask = {
      item: {
        uuid: "t1",
        eventUid: "web",
        content: "Review slides chapter 5",
        isChecked: false,
        order: 0,
        createdAt: now,
        updatedAt: now,
        deletedAt: undefined,
      },
      owner: web,
    }
    const exam: UpcomingExam = {
      event: mondayExam,
      countdown: countdownFor(mondayExam, now, ZONE),
    }

    setEvents([morning, physics, web, mondayExam])
    mockUseTasksHub.mockReturnValue(makeHub(now, [task], [exam]))

    await render(<HomeScreen />)

    // Native header uses the brand app title; university name is omitted.
    const lastOptions = mockScreenOptions.mock.calls.at(-1)?.[0] as {
      title?: string
    }
    expect(lastOptions?.title).toBe("TimeCalendar")
    expect(screen.queryByTestId("home-school")).toBeNull()

    // One fact under the date: the rows below say the rest.
    expect(screen.getByTestId("home-summary")).toHaveTextContent(
      "Free at 17:15",
    )

    expect(screen.getByTestId("home-today-title")).toHaveTextContent("Today")
    const today = within(screen.getByTestId("home-today-list"))
    expect(today.getByTestId("home-event-phys")).toBeTruthy()
    expect(today.getByTestId("home-event-web")).toBeTruthy()
    // The class under way carries its own countdown, and only that one.
    expect(screen.getByTestId("home-event-note-phys")).toHaveTextContent(
      "24 min left",
    )
    expect(screen.queryByTestId("home-event-note-web")).toBeNull()
    expect(
      screen.getByTestId("home-event-phys").props.accessibilityLabel,
    ).toMatch(/24 min left$/)
    await fireEvent.press(screen.getByTestId("home-open-calendar"))
    expect(mockNavigate).toHaveBeenLastCalledWith({
      pathname: "/(tabs)/calendar",
      params: { focusDate: "2026-12-11" },
    })

    // Earlier class expands inline on tap.
    expect(screen.queryByTestId("home-earlier-list")).toBeNull()
    await fireEvent.press(screen.getByTestId("home-earlier"))
    expect(screen.getByTestId("home-earlier-list")).toBeTruthy()
    expect(screen.getByTestId("home-event-alg")).toBeTruthy()

    // Exams and Tasks are rendered as separate grouped sections.
    expect(screen.getByTestId("home-exams-title")).toHaveTextContent(
      "Upcoming exams",
    )
    expect(
      within(screen.getByTestId("home-exams")).getByTestId(
        "tasks-hub-exam-exam-1",
      ),
    ).toBeTruthy()
    expect(screen.getByTestId("home-tasks-title")).toHaveTextContent("Tasks")
    expect(
      within(screen.getByTestId("home-tasks")).getByTestId("tasks-hub-task-t1"),
    ).toBeTruthy()
    expect(
      within(screen.getByTestId("home-tasks")).queryByTestId(
        "tasks-hub-exam-exam-1",
      ),
    ).toBeNull()

    // Distinct Next school day card below Tasks opens Calendar on Monday.
    expect(screen.getByTestId("home-next-day-header")).toHaveTextContent(
      "Next school day",
    )
    await fireEvent.press(screen.getByTestId("home-next-day-line"))
    expect(mockNavigate).toHaveBeenCalledWith({
      pathname: "/(tabs)/calendar",
      params: { focusDate: "2026-12-14" },
    })
  })

  it("hides Upcoming exams when none exist, leaves only the add row in Tasks, and lets you add one", async () => {
    const now = new Date(2026, 11, 11, 10, 15)
    setNow(now)
    const cog = makeEvent(
      "cog",
      new Date(2026, 11, 11, 14, 0),
      new Date(2026, 11, 11, 16, 0),
      { title: "Cognitive Science", location: "Amphi 4" },
    )
    setEvents([cog])
    mockUseTasksHub.mockReturnValue(makeHub(now, [], []))

    await render(<HomeScreen />)

    expect(screen.queryByTestId("home-exams")).toBeNull()
    expect(screen.getByTestId("home-tasks-list")).toHaveTextContent(
      "Add a task",
    )
    await fireEvent.press(screen.getByTestId("home-tasks-add"))
    expect(mockPush).toHaveBeenCalledWith("/task-add")
  })

  it("ticks a task with Undo banner and restores on Undo", async () => {
    const now = new Date(2026, 11, 11, 15, 6)
    const web = makeEvent(
      "web",
      new Date(2026, 11, 11, 16, 0),
      new Date(2026, 11, 11, 17, 15),
      { title: "Web Architecture" },
    )
    const task: HubTask = {
      item: {
        uuid: "t1",
        eventUid: "web",
        content: "Review slides",
        isChecked: false,
        order: 0,
        createdAt: now,
        updatedAt: now,
        deletedAt: undefined,
      },
      owner: web,
    }
    setEvents([web])
    mockUseTasksHub.mockReturnValue(makeHub(now, [task], []))

    await render(<HomeScreen />)

    await act(async () => {
      await fireEvent.press(screen.getByTestId("tasks-hub-check-t1"))
    })
    expect(mockSetChecked).toHaveBeenCalledWith("t1", true)
    expect(screen.getByTestId("home-tasks-undo")).toBeTruthy()

    await act(async () => {
      await fireEvent.press(screen.getByTestId("home-tasks-undo-action"))
    })
    expect(mockSetChecked).toHaveBeenCalledWith("t1", false)
    expect(screen.queryByTestId("home-tasks-undo")).toBeNull()
  })

  it("promotes Still today personal events and Monday preview with exam icon in the evening", async () => {
    const evening = new Date(2026, 11, 11, 19, 20)
    setNow(evening)
    const finished = makeEvent(
      "phys",
      new Date(2026, 11, 11, 14, 0),
      new Date(2026, 11, 11, 15, 30),
      { title: "Applied Physics" },
    )
    const run = makeEvent(
      "run",
      new Date(2026, 11, 11, 20, 0),
      new Date(2026, 11, 11, 21, 0),
      {
        title: "Running club",
        identity: { uid: "run", source: "personal" },
        color: "#059669",
      },
    )
    const mondayExam = makeEvent(
      "exam-mon",
      new Date(2026, 11, 14, 9, 0),
      new Date(2026, 11, 14, 11, 0),
      { title: "Algorithms Midterm", location: "Amphi Darwin" },
    )
    mockExamTypeUids = new Set(["exam-mon"])
    setEvents([finished, run, mondayExam])
    mockUseTasksHub.mockReturnValue(makeHub(evening, [], []))

    await render(<HomeScreen />)

    // No word on a day the student has just finished: when is the next one?
    expect(screen.queryByTestId("home-summary")).toBeNull()
    expect(screen.getByTestId("home-earlier")).toHaveTextContent(
      "1 earlier today",
    )
    expect(screen.getByLabelText("1 earlier event today")).toBeTruthy()
    expect(screen.getByTestId("home-still-today")).toBeTruthy()
    expect(screen.getByTestId("home-event-run")).toBeTruthy()
    expect(screen.getByTestId("home-next-day-title")).toHaveTextContent(
      "Monday at 09:00",
    )
    expect(
      screen.getByTestId("home-event-exam-icon-exam-mon", {
        includeHiddenElements: true,
      }),
    ).toBeTruthy()
    // Next school day bottom card is hidden once Monday is already in the top surface.
    expect(screen.queryByTestId("home-next-day")).toBeNull()
  })

  it("stacks the hours above the title at accessibility text sizes", async () => {
    mockFontScale = 2
    const physics = makeEvent(
      "phys",
      new Date(2026, 11, 11, 14, 0),
      new Date(2026, 11, 11, 15, 30),
      { title: "Applied Physics" },
    )
    setEvents([physics])

    await render(<HomeScreen />)
    // The hours stand on a line of their own, which no column cuts.
    const hours = StyleSheet.flatten(
      screen.getByText("14:00").parent?.props.style,
    )
    expect(hours.flexWrap).toBe("wrap")
    expect(hours.width).toBeUndefined()
  })

  it.each([
    { phone: "a phone", width: 402, fontScale: 1, under: false },
    { phone: "larger text", width: 402, fontScale: 1.5, under: true },
    { phone: "a narrow phone", width: 320, fontScale: 1, under: true },
  ])(
    "leaves the title its width beside the countdown: $phone",
    async ({ width, fontScale, under }) => {
      mockWindowWidth = width
      mockFontScale = fontScale
      setEvents([
        makeEvent(
          "phys",
          new Date(2026, 11, 11, 14, 0),
          new Date(2026, 11, 11, 15, 30),
          { title: "Applied Physics" },
        ),
      ])

      await render(<HomeScreen />)
      expect(screen.getByTestId("home-event-note-phys")).toBeTruthy()
      const text = within(screen.getByTestId("home-event-text-phys"))
      expect(text.queryByTestId("home-event-note-phys") !== null).toBe(under)
    },
  )

  it("puts the hours over the title when a column would cut it", async () => {
    mockWindowWidth = 360
    mockFontScale = 1.7
    setEvents([
      makeEvent(
        "phys",
        new Date(2026, 11, 11, 14, 0),
        new Date(2026, 11, 11, 15, 30),
        { title: "Applied Physics" },
      ),
    ])

    await render(<HomeScreen />)
    const text = within(screen.getByTestId("home-event-text-phys"))
    expect(text.getByText("14:00")).toBeTruthy()
  })

  it("surfaces offline status, sync retry, and unread timetable updates", async () => {
    const physics = makeEvent(
      "phys",
      new Date(2026, 11, 11, 14, 0),
      new Date(2026, 11, 11, 15, 30),
      { title: "Applied Physics" },
    )
    setEvents([physics])
    mockUnreadActivity = 2
    mockUseSyncCalendars.mockReturnValue({
      sync: mockSync,
      isSyncing: false,
      isError: true,
    })

    await render(<HomeScreen />)

    await fireEvent.press(screen.getByTestId("home-sync-retry"))
    expect(mockSync).toHaveBeenCalledTimes(1)

    await fireEvent.press(screen.getByTestId("home-activity-unread"))
    expect(mockPush).toHaveBeenCalledWith("/activity")
  })

  it("renders natural French copy cleanly", async () => {
    await i18n.changeLanguage("fr")
    const physics = makeEvent(
      "phys",
      new Date(2026, 11, 11, 14, 0),
      new Date(2026, 11, 11, 15, 30),
      { title: "Physique appliquée" },
    )
    const web = makeEvent(
      "web",
      new Date(2026, 11, 11, 16, 0),
      new Date(2026, 11, 11, 17, 15),
      { title: "Architecture Web" },
    )
    setEvents([physics, web])

    await render(<HomeScreen />)

    expect(screen.getByTestId("home-summary")).toHaveTextContent(
      "Libre à 17:15",
    )
    expect(screen.getByTestId("home-event-note-phys")).toHaveTextContent(
      "Encore 24 min",
    )
    expect(screen.getByTestId("home-tasks-title")).toHaveTextContent("Tâches")
  })

  it("renders PaneHeader in pane mode and skips Stack.Screen and Android sticky chrome", async () => {
    const physics = makeEvent(
      "phys",
      new Date(2026, 11, 11, 14, 0),
      new Date(2026, 11, 11, 15, 30),
      { title: "Applied Physics" },
    )
    setEvents([physics])

    await render(
      <PaneProvider presentation="pane" role="main">
        <HomeView />
      </PaneProvider>,
    )

    expect(screen.getByTestId("home-pane-header")).toBeTruthy()
    expect(mockScreenOptions).not.toHaveBeenCalled()
    expect(screen.queryByTestId("home-android-top-chrome")).toBeNull()

    await fireEvent.press(screen.getByTestId("home-search"))
    expect(mockPush).toHaveBeenCalledWith("/search")
    await fireEvent.press(screen.getByTestId("home-add-personal-event"))
    expect(mockPush).toHaveBeenCalledWith("/personal-event-form")
  })

  it("tightens the top inset and the header gap on short-height screens (466×678)", async () => {
    const physics = makeEvent(
      "phys",
      new Date(2026, 11, 11, 14, 0),
      new Date(2026, 11, 11, 15, 30),
      { title: "Applied Physics", location: "Nautibus, Room C14" },
    )
    setEvents([physics])
    mockUnreadActivity = 1

    mockWindowWidth = 466
    mockWindowHeight = 678
    const shortRender = await render(
      <WorkspaceProvider>
        <HomeScreen />
      </WorkspaceProvider>,
    )

    const shortTop = StyleSheet.flatten(
      screen.getByTestId("home-agenda").props.style,
    )
    const shortHeader = StyleSheet.flatten(
      screen.getByTestId("home-header").props.style,
    )
    expect(shortTop.paddingTop).toBe(
      Platform.OS === "ios" ? Spacing.half : Spacing.one,
    )
    expect(shortHeader.gap).toBe(0)
    expect(screen.getByTestId("home-summary")).toBeTruthy()
    expect(screen.getByTestId("home-event-phys")).toBeTruthy()
    expect(screen.getByTestId("home-activity-unread")).toBeTruthy()

    await shortRender.unmount()

    mockWindowWidth = 402
    mockWindowHeight = 874
    await render(
      <WorkspaceProvider>
        <HomeScreen />
      </WorkspaceProvider>,
    )

    const regularTop = StyleSheet.flatten(
      screen.getByTestId("home-agenda").props.style,
    )
    const regularHeader = StyleSheet.flatten(
      screen.getByTestId("home-header").props.style,
    )
    expect(regularTop.paddingTop).toBe(
      Platform.OS === "ios" ? Spacing.one : Spacing.two,
    )
    expect(regularHeader.gap).toBe(Spacing.one)
  })

  it("says that today is free once, with the holiday on today alone", async () => {
    setEvents([
      {
        ...makeEvent(
          "holiday",
          new Date(Date.UTC(2026, 11, 11)),
          new Date(Date.UTC(2027, 0, 5)),
          { title: "Winter break" },
        ),
        kind: "date-only",
        allDay: true,
        startDay: "2026-12-11",
        endDay: "2027-01-05",
      },
      makeEvent(
        "mon-algo",
        new Date(2026, 11, 14, 9, 0),
        new Date(2026, 11, 14, 11, 0),
        { title: "Algorithms", location: "Amphi 1" },
      ),
    ])
    const view = await render(<HomeScreen />)
    expect(screen.getByTestId("home-summary")).toHaveTextContent(
      "No classes today",
    )
    expect(screen.getAllByText(/No classes/)).toHaveLength(1)
    expect(screen.getAllByText("Winter break")).toHaveLength(1)
    expect(
      within(screen.getByTestId("home-all-day")).getByText("Until 4 Jan"),
    ).toBeTruthy()
    expect(screen.getByTestId("home-next-day-title")).toHaveTextContent(
      "Monday 14 Dec",
    )
    expect(screen.queryByTestId("home-updated")).toBeNull()
    await view.unmount()

    await i18n.changeLanguage("fr")
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-summary")).toHaveTextContent(
      "Pas de cours aujourd’hui",
    )
    expect(screen.getByText("Jusqu’au 4 janv.")).toBeTruthy()
  })

  it("says that the last class of today is canceled", async () => {
    setEvents([
      makeEvent(
        "night",
        new Date(2026, 11, 11, 22, 0),
        new Date(2026, 11, 12, 2, 0),
        { title: "Astronomy", canceled: true },
      ),
    ])
    await render(<HomeScreen />)
    const list = within(screen.getByTestId("home-still-today-list"))
    expect(list.getByText("Astronomy")).toBeTruthy()
    expect(list.getByText("Cancelled")).toBeTruthy()
    expect(screen.getAllByText("Astronomy")).toHaveLength(1)
  })

  it("claims no free day when the calendars could not be read", async () => {
    mockUseUserCalendarsSnapshot.mockReturnValue({
      ...noCalendars,
      error: new Error("read failed"),
    })
    const view = await render(<HomeScreen />)
    expect(screen.getByTestId("home-agenda")).toBeTruthy()
    expect(screen.queryByTestId("home-summary")).toBeNull()
    expect(screen.queryByText(/14 days/)).toBeNull()
    await view.unmount()

    setEvents([
      makeEvent(
        "sport",
        new Date(2026, 11, 11, 16, 0),
        new Date(2026, 11, 11, 18, 0),
        { identity: { uid: "sport", source: "personal" } },
      ),
    ])
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-today")).toBeTruthy()
    expect(screen.queryByTestId("home-summary")).toBeNull()
  })

  it("offers a retry instead of using the Flutter date as proof of a download", async () => {
    mockUseUserCalendarsSnapshot.mockReturnValue({
      ...heldCalendars,
      calendars: [
        {
          ...heldCalendars.calendars[0],
          visible: true,
          name: "",
          awaitingClasses: true,
        },
      ],
    })
    await render(<HomeScreen />)
    expect(screen.queryByTestId("home-summary")).toBeNull()
    expect(screen.queryByTestId("home-updated")).toBeNull()
    await fireEvent.press(screen.getByTestId("first-download-retry"))
    expect(mockSync).toHaveBeenCalledTimes(1)
  })

  it("keeps tasks and a class from another calendar visible during an offline upgrade", async () => {
    await i18n.changeLanguage("fr")
    mockUseIsOnline.mockReturnValue(false)
    mockUseUserCalendarsSnapshot.mockReturnValue({
      ...heldCalendars,
      calendars: [
        ...heldCalendars.calendars,
        { id: "waiting", visible: true, awaitingClasses: true },
      ],
    })
    setEvents([
      makeEvent(
        "class",
        new Date(2026, 11, 11, 16),
        new Date(2026, 11, 11, 17),
      ),
    ])
    await render(<HomeScreen />)
    expect(screen.getByTestId("first-download-offline")).toHaveTextContent(
      /hors ligne/,
    )
    expect(screen.queryByText(/09:12/)).toBeNull()
    expect(screen.getByTestId("home-today")).toBeOnTheScreen()
    expect(screen.getByTestId("home-tasks")).toBeOnTheScreen()
  })

  it.each([
    ["offline", "home-offline"],
    ["refresh failed", "home-sync-retry"],
    ["still waiting", "first-download-retry"],
  ])(
    "keeps the other calendar's status when one is missing and the other is %s",
    async (state, testID) => {
      mockUseIsOnline.mockReturnValue(state !== "offline")
      mockUseSyncCalendars.mockReturnValue({
        sync: mockSync,
        isSyncing: false,
        isError: state === "refresh failed",
      })
      mockUseUserCalendarsSnapshot.mockReturnValue({
        ...heldCalendars,
        calendars: [
          {
            ...heldCalendars.calendars[0],
            visible: true,
            awaitingClasses: state === "still waiting",
          },
          {
            id: "missing",
            visible: true,
            name: "L3",
            awaitingClasses: true,
            unavailableSince: new Date(),
            lastUpdatedAt: new Date(),
          },
        ],
      })
      await render(<HomeScreen />)
      expect(screen.getByTestId("first-download-manage")).toBeOnTheScreen()
      expect(screen.queryByTestId("home-summary")).toBeNull()
      if (state === "offline") {
        expect(screen.getByTestId(testID)).toHaveTextContent(
          "Offline, updated 09:12",
        )
      } else {
        await fireEvent.press(screen.getByTestId(testID))
        expect(mockSync).toHaveBeenCalledTimes(1)
      }
    },
  )

  it("ignores the imported date and pending state of a hidden calendar", async () => {
    mockUseUserCalendarsSnapshot.mockReturnValue({
      ...heldCalendars,
      calendars: [
        ...heldCalendars.calendars,
        {
          id: "hidden",
          visible: false,
          awaitingClasses: true,
          lastUpdatedAt: new Date(),
        },
      ],
    })
    await render(<HomeScreen />)
    expect(screen.getByTestId("home-updated")).toHaveTextContent(
      "Updated 09:12",
    )
  })

  it("says that nothing is ahead once, with the time of the update", async () => {
    const view = await render(<HomeScreen />)
    expect(screen.getAllByText("No classes in the next 14 days")).toHaveLength(
      1,
    )
    expect(screen.getByTestId("home-updated")).toHaveTextContent(
      "Updated 09:12",
    )
    expect(screen.queryByTestId("home-next-day-preview")).toBeNull()
    await view.unmount()

    await i18n.changeLanguage("fr")
    await render(<HomeScreen />)
    expect(screen.getAllByText("Aucun cours d’ici 14 jours")).toHaveLength(1)
  })
})

describe("what Home says about the account", () => {
  const openHome = async (scene: Partial<StandInScene>) => {
    const view = await render(inAccount(<HomeScreen />, scene))
    await act(async () => undefined)
    return view
  }
  const setDay = () =>
    setEvents([
      makeEvent(
        "phys",
        new Date(2026, 11, 11, 14, 0),
        new Date(2026, 11, 11, 15, 30),
      ),
    ])
  /** The evening before a holiday: only then Home writes the time itself. */
  const setLastEvening = () => {
    const evening = new Date(2026, 11, 11, 19, 20)
    setNow(evening)
    setDay()
    mockUseTasksHub.mockReturnValue(makeHub(evening))
  }

  it.each([
    ["en", "sessionEnded", ["Updated 09:12", "Sync paused"]],
    ["en", "updateRequired", ["Updated 09:12", "Sync paused"]],
    ["fr", "sessionEnded", ["Mis à jour à 09:12", "Synchronisation en pause"]],
    [
      "fr",
      "updateRequired",
      ["Mis à jour à 09:12", "Synchronisation en pause"],
    ],
  ] as const)(
    "in %s, says that sync is paused: %s",
    async (language, status, texts) => {
      await i18n.changeLanguage(language)
      setDay()
      await openHome({ state: STATES[status] })
      const line = within(screen.getByTestId("home-sync-paused"))
      for (const text of texts) expect(line.getByText(text)).toBeOnTheScreen()
      await fireEvent.press(screen.getByTestId("home-sync-paused"))
      expect(mockPush).toHaveBeenCalledWith("/account")
    },
  )

  it("writes the time of the update once, on the last evening", async () => {
    setLastEvening()
    const view = await openHome({ state: STATES.upToDate })
    expect(screen.getAllByText(/Updated 09:12/)).toHaveLength(1)
    await view.unmount()

    await openHome({ state: STATES.sessionEnded })
    expect(screen.getAllByText(/Updated 09:12/)).toHaveLength(1)
    expect(screen.getByTestId("home-sync-paused")).toBeOnTheScreen()
  })

  it.each([
    "signedOut",
    "offline",
    "paused",
    "notStarted",
    "itemsRefused",
    "upToDate",
  ] as const)("says nothing when %s", async (status) => {
    setDay()
    await openHome({ state: STATES[status] })
    expect(screen.queryByTestId("home-sync-paused")).toBeNull()
    expect(screen.queryByTestId("home-offered-text")).toBeNull()
    expect(screen.queryByTestId("home-account-deleted")).toBeNull()
  })

  it.each([
    ["en", "This account was deleted. Your data stays on this device."],
    ["fr", "Ce compte a été supprimé. Vos données restent sur cet appareil."],
  ])(
    "in %s, says once that the account was deleted",
    async (language, text) => {
      await i18n.changeLanguage(language)
      setDay()
      await openHome({ state: STATES.accountDeleted })
      expect(screen.getByText(text)).toBeOnTheScreen()
      // The day stays readable under it.
      expect(screen.getByTestId("home-event-phys")).toBeOnTheScreen()
      await act(async () => {
        fireEvent.press(screen.getByTestId("home-account-deleted-close"))
      })
      expect(screen.queryByText(text)).toBeNull()
    },
  )

  it("offers a deleted text back, with the day still under it", async () => {
    setDay()
    await openHome({ state: STATES.upToDate, offers: OFFERS })
    expect(screen.getByTestId("home-offered-text")).toBeOnTheScreen()
    expect(screen.getByTestId("home-event-phys")).toBeOnTheScreen()
    await act(async () => {
      fireEvent.press(screen.getByTestId("home-offered-text-restore"))
    })
    expect(screen.queryByText(/Dentiste/)).toBeNull()
  })

  it("never says that a day had no events over the ones that are finished", async () => {
    const evening = new Date(2026, 11, 11, 19, 20)
    setNow(evening)
    mockUseUserCalendarsSnapshot.mockReturnValue(noCalendars)
    const personal = (uid: string, start: Date, end: Date) =>
      makeEvent(uid, start, end, { identity: { uid, source: "personal" } })
    setEvents([
      personal(
        "gym",
        new Date(2026, 11, 11, 17, 0),
        new Date(2026, 11, 11, 18, 0),
      ),
      personal(
        "swim",
        new Date(2026, 11, 12, 10, 0),
        new Date(2026, 11, 12, 11, 0),
      ),
    ])
    mockUseTasksHub.mockReturnValue(makeHub(evening, [], []))

    await render(<HomeScreen />)

    expect(screen.getByTestId("home-earlier")).toBeTruthy()
    expect(screen.queryByTestId("home-summary")).toBeNull()
  })

  it("says that the account was deleted on a phone without a timetable", async () => {
    mockUseUserCalendarsSnapshot.mockReturnValue(noCalendars)
    await openHome({ state: STATES.accountDeleted })
    expect(screen.getByTestId("home-account-deleted")).toBeOnTheScreen()
    expect(screen.getByTestId("home-setup")).toBeOnTheScreen()
    expect(screen.getByTestId("home-scroll")).toHaveProp("scrollEnabled", true)
  })

  it("says both on a phone without a timetable, and lets the page scroll", async () => {
    mockUseUserCalendarsSnapshot.mockReturnValue(noCalendars)
    const view = await openHome({ state: STATES.sessionEnded, offers: OFFERS })
    expect(screen.getByTestId("home-sync-paused")).toHaveTextContent(
      "Sync paused",
    )
    expect(screen.getByTestId("home-offered-text")).toBeOnTheScreen()
    expect(screen.getByTestId("home-setup")).toBeOnTheScreen()
    expect(screen.getByTestId("home-scroll")).toHaveProp("scrollEnabled", true)
    await view.unmount()

    await openHome({ state: STATES.upToDate })
    expect(screen.getByTestId("home-scroll")).toHaveProp("scrollEnabled", false)
  })
})

describe("Home in the Android tablet workspace", () => {
  usePlatform("android")

  it("moves the live countdown below the class when details narrow the pane", async () => {
    mockWindowWidth = 665
    mockWindowHeight = 1182
    setEvents([
      makeEvent(
        "live",
        new Date(2026, 11, 11, 14),
        new Date(2026, 11, 11, 15, 30),
        {
          title: "Graph Theory",
          location: "Turing Hall",
        },
      ),
      makeEvent("next", new Date(2026, 11, 11, 16), new Date(2026, 11, 11, 17)),
    ])

    const home = () => (
      <WorkspaceProvider>
        <PaneProvider presentation="pane" role="main">
          <HomeView />
        </PaneProvider>
      </WorkspaceProvider>
    )
    const { rerender } = await render(home())
    const liveText = () => within(screen.getByTestId("home-event-text-live"))
    expect(liveText().queryByText("24 min left")).toBeNull()

    await fireEvent.press(screen.getByTestId("home-event-next"))
    expect(liveText().getByText("Graph Theory")).toBeTruthy()
    expect(liveText().getByText("Turing Hall")).toBeTruthy()
    expect(liveText().getByText("24 min left")).toBeTruthy()

    mockWindowWidth = 1182
    mockWindowHeight = 665
    await rerender(home())
    expect(liveText().queryByText("24 min left")).toBeNull()
    expect(screen.getByText("24 min left")).toBeTruthy()
  })
})

// Android opens the anchored menu from the tile's long press; iOS wraps the
// tile in a native context menu.
describe("Home under Android's floating tab bar", () => {
  usePlatform("android")

  it("leaves room for the bar, and returns to its top when its tab is chosen again", async () => {
    const tabs = ["home", "calendar"].map((key) => ({
      key,
      label: key,
      icon: { outline: {}, filled: {} },
      testID: `tab-${key}`,
    }))
    await render(
      <GestureHandlerRootView>
        <FloatingTabsHost tabs={tabs} activeIndex={0} onSelect={jest.fn()}>
          <HomeScreen />
        </FloatingTabsHost>
      </GestureHandlerRootView>,
    )
    // The bar is 64 high, 16 above the bottom of a screen without a system bar.
    expect(
      StyleSheet.flatten(
        screen.getByTestId("home-scroll").props.contentContainerStyle,
      ).paddingBottom,
    ).toBe(80 + Spacing.four)

    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo")
    await fireEvent(screen.getByTestId("tab-home"), "click")
    expect(scrollTo).toHaveBeenCalledWith({ y: 0 })
  })
})

describe("the menu of a class on Home, on Android", () => {
  usePlatform("android")

  const longPress = (id: string) =>
    fireEvent(screen.getByTestId(`home-event-${id}`), "longPress")

  const share = jest.spyOn(Share, "share")

  beforeEach(() => {
    share.mockResolvedValue({ action: "sharedAction", activityType: undefined })
    setEvents([
      makeEvent(
        "phys",
        new Date(2026, 11, 11, 15, 30),
        new Date(2026, 11, 11, 16, 30),
      ),
      makeEvent(
        "gym",
        new Date(2026, 11, 11, 17, 0),
        new Date(2026, 11, 11, 18, 0),
        { identity: { uid: "gym", source: "personal" } },
      ),
    ])
  })

  it("mounts no native menu before a long press, then only the one of that class", async () => {
    await render(<HomeScreen />)
    expect(screen.queryByTestId(/^home-event-menu-/)).toBeNull()

    await longPress("phys")
    expect(screen.getByTestId("home-event-menu-phys")).toBeOnTheScreen()
    expect(screen.getByTestId("menu-action-open")).toBeOnTheScreen()
    expect(screen.queryByTestId("home-event-menu-gym")).toBeNull()
  })

  it("runs the command that was chosen, and opens again at the next long press", async () => {
    await render(<HomeScreen />)
    await longPress("phys")
    expect(screen.queryByTestId("menu-action-edit")).toBeNull()
    await fireEvent.press(screen.getByTestId("menu-action-hide"))
    expect(mockHideByUid).toHaveBeenCalledWith("phys")
    expect(screen.queryByTestId("menu-action-open")).toBeNull()
    // Still there: its native popup is closing.
    expect(screen.getByTestId("home-event-menu-phys")).toBeOnTheScreen()

    await longPress("phys")
    await fireEvent.press(screen.getByTestId("menu-action-open"))
    expect(mockPush).toHaveBeenLastCalledWith("/event-details/phys")

    await longPress("phys")
    await fireEvent.press(screen.getByTestId("menu-action-share"))
    expect(share).toHaveBeenCalledTimes(1)

    await longPress("gym")
    expect(screen.queryByTestId("menu-action-hide")).toBeNull()
    await fireEvent.press(screen.getByTestId("menu-action-edit"))
    expect(mockPush).toHaveBeenLastCalledWith("/personal-event-form?uid=gym")
  })

  it.each([
    ["offers to edit", inSeries(), true],
    [
      "does not edit, when it cannot read its rule,",
      inSeries({ rule: null }),
      false,
    ],
  ])(
    "%s a date of a series, and says that it repeats",
    async (_, series, isEdited) => {
      setEvents([
        makeEvent(
          "practice",
          new Date(2026, 11, 11, 15),
          new Date(2026, 11, 11, 16),
          { identity: { uid: "practice", source: "personal" }, series },
        ),
      ])
      await render(<HomeScreen />)
      expect(
        screen.getByTestId("home-event-practice").props.accessibilityLabel,
      ).toMatch(/repeats/)
      await longPress("practice")
      expect(screen.getByTestId("menu-action-open")).toBeOnTheScreen()
      expect(screen.getByTestId("menu-action-share")).toBeOnTheScreen()
      expect(screen.queryByTestId("menu-action-edit") !== null).toBe(isEdited)
    },
  )

  it("opens and edits the date that was pressed, not the whole series", async () => {
    const practice = (day: string, hour: number) =>
      makeEvent(
        "practice",
        new Date(2026, 11, 11, hour),
        new Date(2026, 11, 11, hour + 1),
        { identity: { uid: "practice", source: "personal", day } },
      )
    setEvents([practice("2026-12-10", 15), practice("2026-12-11", 17)])
    await render(<HomeScreen />)

    await longPress(dateKey("practice", "2026-12-11"))
    await fireEvent.press(screen.getByTestId("menu-action-open"))
    expect(mockPush).toHaveBeenLastCalledWith(
      "/event-details/practice?day=2026-12-11",
    )
    await longPress(dateKey("practice", "2026-12-10"))
    await fireEvent.press(screen.getByTestId("menu-action-edit"))
    expect(mockPush).toHaveBeenLastCalledWith(
      "/personal-event-form?uid=practice&day=2026-12-10",
    )
  })
})

describe("upgraded timetable", () => {
  beforeEach(() => {
    setString(STORAGE_KEYS.notificationUpgrade, "offer")
    mockUseUserCalendarsSnapshot.mockReturnValue({
      ...heldCalendars,
      calendars: [{ ...heldCalendars.calendars[0], visible: true }],
    })
    setEvents([
      makeEvent(
        "class",
        new Date(2026, 11, 11, 16),
        new Date(2026, 11, 11, 17),
      ),
    ])
  })

  afterEach(() => {
    remove(CLASS_REMINDER_PREFS_KEY)
    remove(STORAGE_KEYS.notificationUpgrade)
    remove(STORAGE_KEYS.notificationRemoteChoice)
  })

  it("opens notification settings once from the agenda", async () => {
    await render(<HomeScreen />)
    await fireEvent.press(screen.getByTestId("home-notifications"))
    expect(mockPush).toHaveBeenCalledWith("/notification-settings")
    expect(screen.queryByTestId("home-notifications")).toBeNull()
  })

  it("dismisses without opening settings or changing the remote preference", async () => {
    await render(<HomeScreen />)
    await fireEvent.press(screen.getByTestId("home-notifications-dismiss"))
    expect(mockPush).not.toHaveBeenCalled()
    expect(getBoolean(STORAGE_KEYS.notificationRemoteChoice)).toBeUndefined()
    expect(screen.queryByTestId("home-notifications")).toBeNull()
  })

  it("stays away once the class reminders are on", async () => {
    updateClassReminderPrefs({ enabled: true })
    await render(<HomeScreen />)
    expect(screen.queryByTestId("home-notifications")).toBeNull()
  })

  it("respects an explicit off", async () => {
    setBoolean(STORAGE_KEYS.notificationRemoteChoice, false)
    await render(<HomeScreen />)
    expect(screen.queryByTestId("home-notifications")).toBeNull()
  })

  it("waits for the first download", async () => {
    mockUseUserCalendarsSnapshot.mockReturnValue({
      ...heldCalendars,
      calendars: [{ id: "waiting", visible: true, awaitingClasses: true }],
    })
    setEvents([])
    await render(<HomeScreen />)
    expect(screen.queryByTestId("home-notifications")).toBeNull()
  })
})
