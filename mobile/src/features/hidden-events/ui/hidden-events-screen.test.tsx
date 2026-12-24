import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native"
import { emptyExamOverrides } from "@timecalendar/client-core/exams"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { Alert, Dimensions, StyleSheet } from "react-native"

import { haptics } from "@/design"
import { useSyncedEvents } from "@/features/calendar/data"
import type { LostHide } from "@/features/class-marks/data"
import { useHideActions, useMarkBook } from "@/features/hidden-events/data"
import i18n from "@/i18n"
import { stackToolbarMock, typeInSearchBar } from "@/test-support/stack-toolbar"

import { UNDO_TIMEOUT_MS } from "./hidden-events-query"
import { HiddenEventsScreen } from "./hidden-events-screen"

// Presentational management screen (70% floor): renders through the real theme +
// i18n trees. The hidden classes, the synced-events read (uid → title/time
// resolution), and the hide actions are mocked so the lists + un-hide wiring +
// the empty state are provable without an MMKV/SQLite dependency. Stack.Screen is
// a no-op (it sets the header title outside a navigator).

jest.mock("@/features/calendar/data", () => ({
  ...jest.requireActual("@/features/calendar/data/event-title"),
  useSyncedEvents: jest.fn(),
  formatEventDateRange: jest.requireActual("@/features/calendar/data/format")
    .formatEventDateRange,
  resolveLocale: () => "en",
}))

// A fixed display zone keeps the date/time assertions stable across the CI
// time-zone matrix.
jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual("@/features/settings/prefs"),
  useDisplayZone: () => "Europe/Paris",
}))

// The device's 12/24-hour preference; 24-hour unless a case flips it.
const mockUses24HourClock = jest.fn<boolean | null, []>(() => true)
jest.mock("@/hooks/use-uses-24-hour-clock", () => ({
  useUses24HourClock: () => mockUses24HourClock(),
}))

jest.mock("@/features/hidden-events/data", () => ({
  useMarkBook: jest.fn(),
  useHideActions: jest.fn(),
}))

jest.mock("expo-router", () => ({
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

const mockUseHideActions = useHideActions as jest.Mock
const mockUseSyncedEvents = useSyncedEvents as jest.Mock

const hideActions = {
  hideByUid: jest.fn(),
  hideByName: jest.fn(),
  showAgain: jest.fn(),
  undo: jest.fn(),
  failed: false,
}

/** What takes the action back; the screen only carries it. */
const EDITS = [{ do: "delete", kind: "classMark", record: "x" }]

function hide({
  uids = [],
  titles = [],
  lost = [],
}: {
  uids?: string[]
  titles?: string[]
  lost?: LostHide[]
}) {
  jest.mocked(useMarkBook).mockReturnValue({
    hidden: { uidHiddenEvents: uids, namedHiddenEvents: titles },
    exams: emptyExamOverrides(),
    hiddenSubjects: titles.map((title) => ({
      key: normalizeSubjectKey(title),
      title,
    })),
    hiddenClasses: uids.map((uid) => ({
      uid,
      title: "",
      start: "",
      end: "",
      location: null,
      userCalendarId: "cal-1",
    })),
    lostHides: lost,
    lostExams: [],
  })
}

function syncedEvent(id: string, title: string) {
  return {
    id,
    title,
    color: "#1E88E5",
    // 09:00 – 10:30 in Europe/Paris (CEST).
    startsAt: new Date("2026-06-16T07:00:00Z"),
    endsAt: new Date("2026-06-16T08:30:00Z"),
    location: undefined,
    allDay: false,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: "cal-1",
  }
}

const LOST: LostHide[] = [
  {
    key: "lost-1",
    savedClass: {
      uid: "gone-uid",
      title: "Chemistry",
      start: "2026-06-16T07:00:00.000Z",
      end: "2026-06-16T08:30:00.000Z",
    },
  },
  { key: "lost-2", savedClass: null },
  { key: "lost-3", savedClass: null },
]

afterEach(() => stackToolbarMock.reset())

beforeEach(async () => {
  await i18n.changeLanguage("en")
  jest.clearAllMocks()
  mockUses24HourClock.mockReturnValue(true)
  mockUseSyncedEvents.mockReturnValue([])
  hideActions.showAgain.mockReturnValue(EDITS)
  mockUseHideActions.mockReturnValue({ ...hideActions, failed: false })
  hide({})
})

describe("HiddenEventsScreen", () => {
  it.each([
    [390, 24, 848],
    [1024, 64, 928],
  ])(
    "uses one measured standard list lane at %ipx",
    async (width, gutter, maxWidth) => {
      hide({ titles: ["Algorithms"] })
      const view = await render(<HiddenEventsScreen />)
      await act(() =>
        fireEvent(view.getByTestId("hidden-events-layout-owner"), "layout", {
          nativeEvent: { layout: { width, height: 0, x: 0, y: 0 } },
        }),
      )
      expect(
        StyleSheet.flatten(
          view.getByTestId("hidden-events-responsive-content").props
            .contentContainerStyle,
        ),
      ).toMatchObject({ maxWidth, paddingHorizontal: gutter })
      expect(view.getByTestId("hidden-events-responsive-content")).toHaveProp(
        "contentInsetAdjustmentBehavior",
        "automatic",
      )
    },
  )

  it("renders the empty state when nothing is hidden", async () => {
    const window = jest
      .spyOn(Dimensions, "get")
      .mockReturnValue({ width: 750, height: 1334, scale: 2, fontScale: 1 })
    await render(<HiddenEventsScreen />)
    window.mockRestore()
    expect(screen.getByText("No hidden events")).toBeTruthy()
    expect(
      screen.getByText(
        "Hide an event from its details to keep it off your calendar.",
      ),
    ).toBeTruthy()
    expect(
      screen.getByTestId("hidden-events-empty-symbol", {
        includeHiddenElements: true,
      }),
    ).toBeTruthy()
    // Nothing to search or restore: no search field, no "Un-hide all".
    expect(stackToolbarMock.searchBar).toBeNull()
    expect(screen.queryByTestId("toolbar-menu")).toBeNull()
    expect(screen.getByTestId("hidden-events-responsive-content")).toHaveProp(
      "contentInsetAdjustmentBehavior",
      "never",
    )
    const contentContainer = screen.getByTestId("hidden-events-empty").parent
    expect(contentContainer?.parent).toBe(
      screen.getByTestId("hidden-events-responsive-content"),
    )
  })

  it("renders the exact French empty title and caption", async () => {
    await i18n.changeLanguage("fr")
    await render(<HiddenEventsScreen />)
    expect(screen.getByText("Aucun événement masqué")).toBeTruthy()
    expect(
      screen.getByText(
        "Masquez un événement depuis ses détails pour le retirer de votre calendrier.",
      ),
    ).toBeTruthy()
  })

  it("keeps a write failure distinct when rendered entries are empty", async () => {
    mockUseHideActions.mockReturnValue({ ...hideActions, failed: true })
    await render(<HiddenEventsScreen />)
    expect(screen.getByTestId("hidden-events-empty")).toBeTruthy()
    expect(
      screen.getByText(
        "We couldn't update your hidden events. Please try again.",
      ),
    ).toBeTruthy()
  })

  it("lists name-hidden titles and un-hides one from its swipe action", async () => {
    const success = jest.spyOn(haptics, "success")
    hide({ titles: ["Algorithms"] })
    await render(<HiddenEventsScreen />)
    expect(screen.getByRole("header", { name: "Hidden by name" })).toBeTruthy()
    expect(screen.getByTestId("hidden-events-name-section")).toBeTruthy()
    expect(
      within(screen.getByTestId("hidden-events-name-Algorithms")).getByText(
        "Algorithms",
      ),
    ).toBeTruthy()
    // No inline text button on the row any more.
    expect(screen.queryByText("Un-hide")).toBeNull()

    await fireEvent.press(
      screen.getByTestId("hidden-events-name-Algorithms-swipe-unhide", {
        includeHiddenElements: true,
      }),
    )
    expect(hideActions.showAgain).toHaveBeenCalledWith({
      subjects: ["algorithms"],
      classes: [],
      lost: [],
    })
    expect(success).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId("hidden-events-undo-message")).toHaveTextContent(
      "Event un-hidden",
    )
    success.mockRestore()
  })

  it("lists a resolving uid-hidden event with its title + date + time and un-hides it", async () => {
    hide({ uids: ["ev-1"] })
    mockUseSyncedEvents.mockReturnValue([syncedEvent("ev-1", "Lecture")])
    await render(<HiddenEventsScreen />)
    expect(screen.getByRole("header", { name: "Hidden events" })).toBeTruthy()
    const row = screen.getByTestId("hidden-events-uid-ev-1")
    const when = "Tuesday, June 16th, 2026, 09:00 – 10:30"
    expect(within(row).getByLabelText(`Lecture, ${when}`)).toBeTruthy()
    expect(within(row).getByText(when)).toBeTruthy()

    // The swipe action is also the row's custom accessibility action.
    const element = within(row).getByLabelText(`Lecture, ${when}`)
    expect(element.props.accessibilityActions).toEqual([
      { name: "unhide", label: "Un-hide" },
    ])
    await fireEvent(element, "accessibilityAction", {
      nativeEvent: { actionName: "unhide" },
    })
    expect(hideActions.showAgain).toHaveBeenCalledWith({
      subjects: [],
      classes: ["ev-1"],
      lost: [],
    })
  })

  it("formats the hidden event's time on a 12-hour device clock", async () => {
    mockUses24HourClock.mockReturnValue(false)
    hide({ uids: ["ev-1"] })
    mockUseSyncedEvents.mockReturnValue([syncedEvent("ev-1", "Lecture")])
    await render(<HiddenEventsScreen />)
    const row = screen.getByTestId("hidden-events-uid-ev-1")
    expect(
      within(row).getByText(/^Tuesday, June 16th, 2026, 9:00\sAM – 10:30\sAM$/),
    ).toBeTruthy()
    expect(within(row).queryByText(/09:00/)).toBeNull()
  })

  // Regression (G7-#3): uid-hidden rows showed only "HH:mm – HH:mm", so the
  // hidden occurrences of one recurring class were indistinguishable, and an
  // all-day event read "00:00 – 00:00".
  it("tells hidden occurrences apart by date and labels an all-day event", async () => {
    hide({ uids: ["ev-1", "ev-2", "ev-3"] })
    mockUseSyncedEvents.mockReturnValue([
      syncedEvent("ev-1", "Lecture"),
      {
        ...syncedEvent("ev-2", "Lecture"),
        startsAt: new Date("2026-06-23T07:00:00Z"),
        endsAt: new Date("2026-06-23T08:30:00Z"),
      },
      {
        ...syncedEvent("ev-3", "Open day"),
        allDay: true,
        startsAt: new Date("2026-06-18T00:00:00Z"),
        endsAt: new Date("2026-06-19T00:00:00Z"),
      },
    ])
    await render(<HiddenEventsScreen />)
    expect(
      within(screen.getByTestId("hidden-events-uid-ev-1")).getByText(
        "Tuesday, June 16th, 2026, 09:00 – 10:30",
      ),
    ).toBeTruthy()
    expect(
      within(screen.getByTestId("hidden-events-uid-ev-2")).getByText(
        "Tuesday, June 23rd, 2026, 09:00 – 10:30",
      ),
    ).toBeTruthy()
    const allDay = screen.getByTestId("hidden-events-uid-ev-3")
    expect(within(allDay).getByText("Thursday, June 18th, 2026")).toBeTruthy()
    expect(within(allDay).queryByText(/00:00/)).toBeNull()
  })

  it("adds no all-day suffix to an all-day date in French", async () => {
    await i18n.changeLanguage("fr")
    hide({ uids: ["ev-3"] })
    mockUseSyncedEvents.mockReturnValue([
      {
        ...syncedEvent("ev-3", "Journée portes ouvertes"),
        allDay: true,
        startsAt: new Date("2026-06-18T00:00:00Z"),
        endsAt: new Date("2026-06-19T00:00:00Z"),
      },
    ])
    await render(<HiddenEventsScreen />)
    expect(
      within(screen.getByTestId("hidden-events-uid-ev-3")).getByText(
        "Thursday, June 18th, 2026",
      ),
    ).toBeTruthy()
    expect(screen.queryByText(/Toute la journée/)).toBeNull()
  })

  it("lists a class that left the timetable as it was, and shows it again", async () => {
    hide({ lost: LOST.slice(0, 1) })
    mockUseSyncedEvents.mockReturnValue([syncedEvent("ev-1", "Lecture")])
    await render(<HiddenEventsScreen />)
    expect(
      screen.getByRole("header", { name: "No longer in your calendar" }),
    ).toBeTruthy()
    const row = screen.getByTestId("hidden-events-lost-gone-uid")
    expect(within(row).getByText("Chemistry")).toBeTruthy()
    expect(
      within(row).getByText("Tuesday, June 16th, 2026, 09:00 – 10:30"),
    ).toBeTruthy()
    // The class that is there is not hidden by it.
    expect(screen.queryByText("Lecture")).toBeNull()

    await fireEvent.press(
      screen.getByTestId("hidden-events-lost-gone-uid-swipe-unhide", {
        includeHiddenElements: true,
      }),
    )
    expect(hideActions.showAgain).toHaveBeenCalledWith({
      subjects: [],
      classes: [],
      lost: ["lost-1"],
    })
  })

  it("counts in one row the hidden classes of which only an id is known", async () => {
    hide({ lost: LOST })
    await render(<HiddenEventsScreen />)
    expect(
      within(screen.getByTestId("hidden-events-lost-nameless")).getByText(
        i18n.t("hiddenEvents.nameless", { count: 2 }),
      ),
    ).toBeTruthy()
    expect(screen.queryByText(/gone-id/)).toBeNull()
    await fireEvent.press(
      screen.getByTestId("hidden-events-lost-nameless-swipe-unhide", {
        includeHiddenElements: true,
      }),
    )
    expect(hideActions.showAgain).toHaveBeenCalledWith({
      subjects: [],
      classes: [],
      lost: ["lost-2", "lost-3"],
    })
  })

  it.each([
    ["en", "You can still get notifications about a hidden event."],
    [
      "fr",
      "Vous pouvez encore recevoir des notifications sur un événement masqué.",
    ],
  ])("says that alerts can still arrive, in %s", async (language, note) => {
    await i18n.changeLanguage(language)
    hide({ titles: ["Algorithms"] })
    await render(<HiddenEventsScreen />)
    expect(screen.getByText(note)).toBeTruthy()
  })

  it("surfaces an accessible failure state when an un-hide write failed", async () => {
    hide({ titles: ["Algorithms"] })
    mockUseHideActions.mockReturnValue({ ...hideActions, failed: true })
    await render(<HiddenEventsScreen />)
    expect(
      screen.getByText(
        "We couldn't update your hidden events. Please try again.",
      ),
    ).toBeTruthy()
  })

  describe("undo, menus and search", () => {
    beforeEach(() => {
      jest.useFakeTimers()
      hide({ uids: ["ev-1"], titles: ["Algorithms"] })
      mockUseSyncedEvents.mockReturnValue([syncedEvent("ev-1", "Lecture")])
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it("takes back that action, and nothing else, from the undo banner", async () => {
      const selection = jest.spyOn(haptics, "selection")
      await render(<HiddenEventsScreen />)
      await fireEvent.press(
        screen.getByTestId("hidden-events-uid-ev-1-swipe-unhide", {
          includeHiddenElements: true,
        }),
      )
      await fireEvent.press(screen.getByTestId("hidden-events-undo-action"))
      expect(hideActions.undo).toHaveBeenCalledWith(EDITS)
      expect(selection).toHaveBeenCalledTimes(1)
      expect(screen.queryByTestId("hidden-events-undo")).toBeNull()
      selection.mockRestore()
    })

    it("dismisses the undo banner on its own after a few seconds", async () => {
      await render(<HiddenEventsScreen />)
      await fireEvent.press(
        screen.getByTestId("hidden-events-name-Algorithms-swipe-unhide", {
          includeHiddenElements: true,
        }),
      )
      expect(screen.getByTestId("hidden-events-undo")).toBeTruthy()
      await act(() => jest.advanceTimersByTime(UNDO_TIMEOUT_MS))
      expect(screen.queryByTestId("hidden-events-undo")).toBeNull()
    })

    it("shows no undo when the un-hide write failed", async () => {
      hideActions.showAgain.mockReturnValue(undefined)
      await render(<HiddenEventsScreen />)
      await fireEvent.press(
        screen.getByTestId("hidden-events-name-Algorithms-swipe-unhide", {
          includeHiddenElements: true,
        }),
      )
      expect(screen.queryByTestId("hidden-events-undo")).toBeNull()
    })

    it("un-hides from the iOS long-press row menu and stretches the menu full width", async () => {
      await render(<HiddenEventsScreen />)
      expect(
        StyleSheet.flatten(
          screen.getByTestId("hidden-events-uid-ev-1-menu").props.style,
        ),
      ).toMatchObject({ width: "100%" })
      expect(
        StyleSheet.flatten(
          screen.getByTestId("hidden-events-uid-ev-1").parent?.props.style,
        ),
      ).toMatchObject({ width: "100%" })
      await fireEvent(screen.getByText("Lecture"), "longPress")
      await fireEvent.press(screen.getByTestId("menu-action-unhide"))
      expect(hideActions.showAgain).toHaveBeenCalledWith({
        subjects: [],
        classes: ["ev-1"],
        lost: [],
      })
    })

    it("un-hides everything after confirming the header action, with one undo", async () => {
      hide({ uids: ["ev-1"], titles: ["Algorithms"], lost: LOST })
      const alert = jest.spyOn(Alert, "alert")
      await render(<HiddenEventsScreen />)
      await fireEvent.press(
        within(screen.getByTestId("toolbar-menu")).getByRole("menuitem", {
          name: "Un-hide all",
        }),
      )
      const [title, , buttons] = alert.mock.lastCall ?? []
      expect(title).toBe("Un-hide all events?")
      expect(hideActions.showAgain).not.toHaveBeenCalled()
      await act(() =>
        buttons?.find((b) => b.text === "Un-hide all")?.onPress?.(),
      )
      expect(hideActions.showAgain.mock.calls).toEqual([
        [
          {
            subjects: ["algorithms"],
            classes: ["ev-1"],
            lost: ["lost-1", "lost-2", "lost-3"],
          },
        ],
      ])
      expect(
        screen.getByTestId("hidden-events-undo-message"),
      ).toHaveTextContent("5 events un-hidden")
      await fireEvent.press(screen.getByTestId("hidden-events-undo-action"))
      expect(hideActions.undo.mock.calls).toEqual([[EDITS]])
      alert.mockRestore()
    })

    it("filters rows from the native search field", async () => {
      await render(<HiddenEventsScreen />)
      expect(stackToolbarMock.searchBar?.placeholder).toBe(
        "Search hidden events",
      )
      await act(() => typeInSearchBar("lect"))
      expect(screen.getByText("Lecture")).toBeTruthy()
      expect(screen.queryByText("Algorithms")).toBeNull()
      expect(screen.queryByTestId("hidden-events-name-section")).toBeNull()

      await act(() => typeInSearchBar("zzz"))
      expect(screen.getByText("No matching hidden events")).toBeTruthy()
    })

    it("drops the search query once nothing is hidden, so Undo shows every row", async () => {
      const view = await render(<HiddenEventsScreen />)
      await act(() => typeInSearchBar("zzz"))
      expect(screen.getByText("No matching hidden events")).toBeTruthy()

      // "Un-hide all": the list empties and the SearchBar unmounts.
      hide({})
      await view.rerender(<HiddenEventsScreen />)
      expect(screen.queryByTestId("stack-search-bar")).toBeNull()

      // Undo: the rows come back under a fresh, empty search field.
      hide({ uids: ["ev-1"], titles: ["Algorithms"] })
      await view.rerender(<HiddenEventsScreen />)
      expect(screen.queryByText("No matching hidden events")).toBeNull()
      expect(screen.getByText("Lecture")).toBeTruthy()
      expect(screen.getByText("Algorithms")).toBeTruthy()
    })
  })
})
