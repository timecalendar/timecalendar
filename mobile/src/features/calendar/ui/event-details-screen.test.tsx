import {
  act,
  fireEvent,
  render,
  type RenderResult,
  screen,
  within,
} from "@testing-library/react-native"
import { setRenderResult } from "@testing-library/react-native/dist/screen"
import { useLocalSearchParams, useRouter } from "expo-router"
import * as WebBrowser from "expo-web-browser"
import type { ReactNode } from "react"
import { Alert, Platform, Share, StyleSheet, Text } from "react-native"

import { haptics, PaneProvider } from "@/design"
import { useUserCalendars } from "@/features/calendar-sources"
import {
  type EventDate,
  type EventDetails,
  useEventDetails,
} from "@/features/calendar/data"
import * as classMarks from "@/features/class-marks/data"
import { useHiddenEvents, useHideActions } from "@/features/hidden-events/data"
import type { DateOnScreen } from "@/features/personal-events/data"
import { tellMoved } from "@/features/personal-events/edits/moved-dates"
import { usePersonalEventEdit } from "@/features/personal-events/edits/use-personal-event-edit"
import { useDisplayZone } from "@/features/settings/prefs"
import { useEventSubject } from "@/features/subject-customization"
import { getExams, resetMarks } from "@/test-support/class-marks"
import { renderHeaderSide } from "@/test-support/header-actions"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import { inSeries } from "@/test-support/weekly-series"
import {
  Colors,
  PageRhythm,
  resolveEventAppearance,
  resolveResponsiveLayout,
  Spacing,
  TypeRamp,
} from "@/theme"
import { contrastRatio } from "@/theme/contrast"

import { EventDetailsScreen, EventDetailsView } from "./event-details-screen"

// Presentational read-only screen (70% floor): renders through the real theme +
// i18n trees. The rich read (useEventDetails) + the user-calendars read + the
// uid route param + the hidden-events seam are mocked so the row→sections wiring,
// the not-found state, and the synced-only hide/un-hide action are provable
// without a SQLite/MMKV dependency (D9). Stack.Screen renders its headerRight so
// the hide action is reachable in the test (the default stub drops the header).

jest.mock("@/features/calendar/data", () => {
  const actual = jest.requireActual("@/features/calendar/data")
  return { ...actual, useEventDetails: jest.fn() }
})

// Spread requireActual so the REAL effectiveCalendarName helper stays wired — the
// whitespace-name case below must exercise it, not a stub.
jest.mock("@/features/calendar-sources", () => ({
  ...jest.requireActual("@/features/calendar-sources"),
  useUserCalendars: jest.fn(),
}))

jest.mock("@/features/class-marks/data", () =>
  jest.requireActual<object>("@/test-support/class-marks"),
)
jest.mock("@/features/hidden-events/data", () => ({
  useHiddenEvents: jest.fn(),
  useHideActions: jest.fn(),
}))

jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual("@/features/settings/prefs"),
  useDisplayZone: jest.fn(),
}))

// The checklist section reads @/db + @/firebase; mock the cross-feature component
// to a marker so the screen's mount + the origin-keyed header actions are provable
// without a SQLite dependency (the checklist itself is proven in its own test).
// Two pressable markers stand in for a row's long-press lift and its release.
jest.mock("@/features/event-checklists", () => ({
  EventChecklist: ({
    eventUid,
    before,
    onReorderActiveChange,
  }: {
    eventUid: string
    before?: ReactNode
    onReorderActiveChange?: (active: boolean) => void
  }) => {
    const { Text } = jest.requireActual("react-native")
    return (
      <>
        {before}
        <Text>{`checklist:${eventUid}`}</Text>
        <Text onPress={() => onReorderActiveChange?.(true)}>
          lift checklist row
        </Text>
        <Text onPress={() => onReorderActiveChange?.(false)}>
          drop checklist row
        </Text>
      </>
    )
  },
}))

let mockUses24HourClock: boolean | null = null
jest.mock("@/hooks/use-uses-24-hour-clock", () => ({
  useUses24HourClock: () => mockUses24HourClock,
}))

let mockScheme: "light" | "dark" = "light"
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))

let mockIncreasedContrast = false
jest.mock("@/hooks/use-increased-contrast", () => ({
  useIncreasedContrast: () => mockIncreasedContrast,
}))

// Stack.Screen merges its options and Stack.Toolbar renders inspectable items,
// so the header's Edit button and `•••` menu are reachable on both platforms.
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => undefined | (() => void)) =>
    jest
      .requireActual<typeof import("react")>("react")
      .useEffect(effect, [effect]),
  useLocalSearchParams: jest.fn(),
  useRouter: jest.fn(),
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

jest.mock("@/features/personal-events/edits/use-personal-event-edit", () => ({
  usePersonalEventEdit: jest.fn(),
}))

// The subject's live read is replaced by a controllable effective subject;
// the real menu item and EventSubjectNoteSection render from it.
jest.mock("@/features/subject-customization", () => ({
  ...jest.requireActual("@/features/subject-customization"),
  useEventSubject: jest.fn(),
}))

jest.mock("expo-web-browser", () => ({
  openBrowserAsync: jest.fn(() => Promise.resolve({ type: "opened" })),
}))

const mockUseEventDetails = useEventDetails as jest.Mock
const mockUseUserCalendars = useUserCalendars as jest.Mock
const mockUseLocalSearchParams = useLocalSearchParams as jest.Mock
const mockUseRouter = useRouter as jest.Mock
const mockUseHiddenEvents = useHiddenEvents as jest.Mock
const mockUseHideActions = useHideActions as jest.Mock
const mockUseDisplayZone = useDisplayZone as jest.Mock
const mockUsePersonalEventEdit = usePersonalEventEdit as jest.Mock
const mockUseEventSubject = useEventSubject as jest.Mock
/** The question has its own test. */
const startEdit = jest.fn()
const editWith = (failure: object | null = null) => ({
  start: startEdit,
  question: null,
  failure,
})
/** What a press on Delete asks for. */
const deletionOf = (title: string, day?: string) => ({
  date: {
    uid: "pers-1",
    day,
    isOnce: true,
    family: "pers-1",
    startsAt: new Date(EV_1_START),
  },
  title,
  edit: { do: "delete" },
})

// The header's `•••` menu: iOS declares every item in the Stack.Toolbar tree;
// Android renders a Compose dropdown in headerRight that opens on press.
async function menuItems(): Promise<string[]> {
  if (Platform.OS === "ios") {
    return screen
      .getAllByRole("menuitem")
      .map((item) => String(item.props.accessibilityLabel ?? textOf(item)))
  }
  const bar = await renderHeaderSide(stackToolbarMock.screenOptions, "right")
  await fireEvent.press(bar.getByTestId("event-details-more"))
  return bar.getAllByRole("menuitem").map(textOf)
}

function textOf(node: { children: unknown[] }): string {
  return node.children
    .map((child) =>
      typeof child === "string"
        ? child
        : textOf(child as { children: unknown[] }),
    )
    .join("")
}

async function pressMenuItem(id: string, label: string) {
  if (Platform.OS === "ios") {
    await fireEvent.press(screen.getByRole("menuitem", { name: label }))
    return
  }
  const bar = await renderHeaderSide(stackToolbarMock.screenOptions, "right")
  await fireEvent.press(bar.getByTestId("event-details-more"))
  await fireEvent.press(bar.getByTestId(`event-details-more-${id}`))
}

async function pressEdit() {
  if (Platform.OS === "ios") {
    await fireEvent.press(
      screen.getByRole("button", { name: "Edit this event" }),
    )
    return
  }
  const bar = await renderHeaderSide(stackToolbarMock.screenOptions, "right")
  await fireEvent.press(bar.getByTestId("event-details-edit"))
}

async function hasEdit(): Promise<boolean> {
  if (Platform.OS === "ios")
    return screen.queryByRole("button", { name: "Edit this event" }) !== null
  const bar = await renderHeaderSide(stackToolbarMock.screenOptions, "right")
  return bar.queryByTestId("event-details-edit") !== null
}

// The scope picker a recurring course opens after Hide / the exam verb: the
// system alert on iOS, the M3 radio dialog (This session preselected, Cancel /
// OK) on Android. Expects exactly one picker, then picks `scope`.
async function pickScope(
  view: RenderResult,
  title: string,
  scope: "this" | "all" | "cancel",
) {
  const alert = jest.mocked(Alert.alert)
  if (Platform.OS === "ios") {
    expect(alert).toHaveBeenCalledTimes(1)
    const [shownTitle, message, buttons] = alert.mock.lastCall!
    expect(shownTitle).toBe(title)
    expect(message).toBeUndefined()
    expect(buttons?.map((button) => button.text)).toEqual([
      "This session",
      "All sessions",
      "Cancel",
    ])
    expect(buttons?.[2]?.style).toBe("cancel")
    const index = { this: 0, all: 1, cancel: 2 }[scope]
    await act(async () => {
      buttons?.[index]?.onPress?.()
    })
    alert.mockClear()
    return
  }
  expect(alert).not.toHaveBeenCalled()
  // The Android `•••` menu was pressed in its own header render, and RNTL
  // only dispatches events into the latest root: point it back at the page,
  // where the dialog lives.
  setRenderResult(view)
  expect(view.getByTestId("event-details-scope")).toHaveTextContent(title, {
    exact: false,
  })
  const thisRow = view.getByTestId("event-details-scope-this")
  expect(thisRow.props.accessibilityRole).toBe("radio")
  expect(thisRow.props.accessibilityState.selected).toBe(true)
  if (scope === "cancel") {
    await fireEvent.press(view.getByTestId("event-details-scope-cancel"))
  } else {
    if (scope === "all") {
      await fireEvent.press(view.getByTestId("event-details-scope-all"))
      expect(
        view.getByTestId("event-details-scope-all").props.accessibilityState
          .selected,
      ).toBe(true)
    }
    await fireEvent.press(view.getByTestId("event-details-scope-confirm"))
  }
  expect(view.queryByTestId("event-details-scope")).toBeNull()
}

function recurring(overrides: Partial<EventDetails> = {}, count = 3) {
  mockUseEventDetails.mockReturnValue({
    event: eventDetails(overrides),
    loading: false,
    subjectOccurrenceCount: count,
  })
}

const EV_1_START = "2026-06-16T09:00:00.000Z"

function eventDetails(overrides: Partial<EventDetails> = {}): EventDetails {
  return {
    kind: "synced",
    id: "ev-1",
    title: "Algorithms",
    color: "#1E88E5",
    groupColor: "#0D47A1",
    type: "cm",
    startsAt: new Date(EV_1_START),
    endsAt: new Date("2026-06-16T10:30:00.000Z"),
    allDay: false,
    exportedAt: new Date("2026-06-15T22:00:00.000Z"),
    location: "Room A1",
    description: "Intro lecture",
    teachers: ["Dr. Turing", "Dr. Lovelace"],
    tags: [{ name: "CM", color: "#FF0000", icon: "book" }],
    canceled: false,
    userCalendarId: "cal-1",
    ...overrides,
  }
}

// The mutators return `true` on a persisted write (the screen gates router.back()
// on success — ADR 023 / D5); a failure-path test overrides one to return false.
const hideActions = {
  hideByUid: jest.fn(() => true),
  hideByName: jest.fn(() => true),
  showAgain: jest.fn(() => []),
  failed: false,
}

beforeEach(() => {
  jest.clearAllMocks()
  resetMarks()
  stackToolbarMock.reset()
  startEdit.mockReset().mockResolvedValue("saved")
  mockUsePersonalEventEdit.mockReturnValue(editWith())
  mockScheme = "light"
  mockIncreasedContrast = false
  mockUses24HourClock = null
  mockUseLocalSearchParams.mockReturnValue({ uid: "ev-1" })
  mockUseUserCalendars.mockReturnValue([])
  mockUseRouter.mockReturnValue({ back: jest.fn(), push: jest.fn() })
  mockUseHiddenEvents.mockReturnValue({
    uidHiddenEvents: [],
    namedHiddenEvents: [],
  })
  mockUseHideActions.mockReturnValue({ ...hideActions, failed: false })
  mockUseDisplayZone.mockReturnValue("Etc/UTC")
  mockUseEventSubject.mockReturnValue({ subject: undefined, ready: true })
  mockUseEventDetails.mockReturnValue({
    event: eventDetails(),
    loading: false,
  })
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe("EventDetailsScreen", () => {
  it("keeps loaded details in one measured readable lane", async () => {
    await render(<EventDetailsScreen />)
    const owner = screen.getByTestId("event-details-responsive-owner")

    for (const width of [390, 768, 834, 1024]) {
      await fireEvent(owner, "layout", {
        nativeEvent: { layout: { width, height: 0 } },
      })
      const metrics = resolveResponsiveLayout(width, "readable")
      const style = StyleSheet.flatten(
        screen.getByTestId("event-details-content").props.contentContainerStyle,
      )
      expect(style.maxWidth).toBe(
        (metrics.maxContentWidth ?? 0) + 2 * metrics.gutter,
      )
      expect(style.paddingHorizontal).toBe(metrics.gutter)
    }

    expect(screen.getByText("Algorithms")).toBeOnTheScreen()
    expect(screen.getByText("checklist:ev-1")).toBeOnTheScreen()
    const pageStyle = StyleSheet.flatten(owner.props.style)
    const contentStyle = StyleSheet.flatten(
      screen.getByTestId("event-details-content").props.contentContainerStyle,
    )
    expect(pageStyle.paddingTop ?? 0).toBe(0)
    expect(contentStyle.paddingTop).toBe(PageRhythm.contentTop)
    expect(contentStyle.paddingBottom).toBe(PageRhythm.contentBottom)
  })

  it.each([
    [true, null, "Loading event…"],
    [false, null, "This event is no longer available."],
  ] as const)(
    "keeps status outcomes in the readable lane",
    async (loading, event, accessibleText) => {
      mockUseEventDetails.mockReturnValue({ loading, event })
      await render(<EventDetailsScreen />)
      const owner = screen.getByTestId("event-details-status-responsive-owner")
      await fireEvent(owner, "layout", {
        nativeEvent: { layout: { width: 1024, height: 0 } },
      })
      const style = StyleSheet.flatten(
        screen.getByTestId("event-details-status-responsive-lane").props.style,
      )
      const metrics = resolveResponsiveLayout(1024, "readable")
      expect(style.maxWidth).toBe(
        (metrics.maxContentWidth ?? 0) + 2 * metrics.gutter,
      )
      expect(style.paddingHorizontal).toBe(metrics.gutter)
      expect(
        screen.getByRole(loading ? "progressbar" : "header", {
          name: accessibleText,
        }),
      ).toBeOnTheScreen()
    },
  )

  it("renders the title as a heading", async () => {
    await render(<EventDetailsScreen />)
    expect(screen.getByRole("header", { name: "Algorithms" })).toBeTruthy()
  })

  it("renders the day, then the time range and its length", async () => {
    await render(<EventDetailsScreen />)
    expect(screen.getByText("Tuesday, June 16th, 2026")).toBeTruthy()
    expect(screen.getByText("09:00 – 10:30 (1 h 30 min)")).toBeTruthy()
  })

  it("keeps the length in one piece when large text breaks the line", async () => {
    await render(<EventDetailsScreen />)
    expect(
      screen.getByText("(1\u00A0h\u00A030\u00A0min)", {
        normalizer: (text) => text,
      }),
    ).toBeTruthy()
  })

  it.each([
    [45, "09:00 – 09:45 (45 min)"],
    [120, "09:00 – 11:00 (2 h)"],
  ])("formats a %i-minute length", async (minutes, line) => {
    const startsAt = new Date("2026-06-16T09:00:00.000Z")
    mockUseEventDetails.mockReturnValue({
      event: eventDetails({
        startsAt,
        endsAt: new Date(startsAt.getTime() + minutes * 60_000),
      }),
      loading: false,
    })
    await render(<EventDetailsScreen />)
    expect(screen.getByText(line)).toBeTruthy()
  })

  it("keeps the full range on line one for an event crossing midnight", async () => {
    mockUseEventDetails.mockReturnValue({
      event: eventDetails({
        startsAt: new Date("2026-06-16T22:00:00.000Z"),
        endsAt: new Date("2026-06-17T01:00:00.000Z"),
      }),
      loading: false,
    })
    await render(<EventDetailsScreen />)
    expect(
      screen.getByText(
        "Tuesday, June 16th, 2026 22:00 – Wednesday, June 17th, 2026 01:00",
      ),
    ).toBeTruthy()
    expect(screen.getByText("3 h")).toBeTruthy()
  })

  it("keeps the device's 12-hour clock on a range crossing midnight", async () => {
    mockUses24HourClock = false
    mockUseEventDetails.mockReturnValue({
      event: eventDetails({
        startsAt: new Date("2026-06-16T22:00:00.000Z"),
        endsAt: new Date("2026-06-17T01:00:00.000Z"),
      }),
      loading: false,
    })
    await render(<EventDetailsScreen />)
    expect(
      screen.getByText(
        "Tuesday, June 16th, 2026 10:00 PM – Wednesday, June 17th, 2026 1:00 AM",
      ),
    ).toBeTruthy()
  })

  it("drops the time and shows the date-only range for an all-day event", async () => {
    // UTC-midnight boundaries (exclusive end) — an all-day event formats as one full
    // date with NO time (the title block wiring passes event.allDay through).
    mockUseEventDetails.mockReturnValue({
      event: eventDetails({
        allDay: true,
        startsAt: new Date("2026-05-25T00:00:00.000Z"),
        endsAt: new Date("2026-05-26T00:00:00.000Z"),
      }),
      loading: false,
    })
    await render(<EventDetailsScreen />)
    // Exact-match getByText proves no time is appended to the day line.
    expect(screen.getByText("Monday, May 25th, 2026")).toBeTruthy()
    expect(screen.getByText("All day")).toBeTruthy()
  })

  it("draws a decorative accent bar adapted to the event appearance beside the title", async () => {
    await render(<EventDetailsScreen />)
    const accent = screen.getByTestId("event-details-accent", {
      includeHiddenElements: true,
    })
    expect(accent.props).toMatchObject({
      accessible: false,
      accessibilityElementsHidden: true,
      importantForAccessibility: "no-hide-descendants",
    })
    const expectedAccent = resolveEventAppearance({
      color: "#1E88E5",
      scheme: "light",
      increasedContrast: false,
    }).accent
    expect(StyleSheet.flatten(accent.props.style)).toMatchObject({
      backgroundColor: expectedAccent,
      width: Spacing.one,
    })
    expect(screen.queryByTestId("event-details-accent")).toBeNull()
  })

  it.each([
    ["light", false, "#FFF9C4"],
    ["light", true, "#1E88E5"],
    ["dark", false, "#0D1B2A"],
    ["dark", true, "#1E88E5"],
  ] as const)(
    "adapts the hero accent bar in %s mode (increasedContrast=%s) for %s",
    async (scheme, increasedContrast, color) => {
      mockScheme = scheme
      mockIncreasedContrast = increasedContrast
      mockUseEventDetails.mockReturnValue({
        event: eventDetails({ color }),
        loading: false,
      })
      await render(<EventDetailsScreen />)
      const accent = screen.getByTestId("event-details-accent", {
        includeHiddenElements: true,
      })
      const expected = resolveEventAppearance({
        color,
        scheme,
        increasedContrast,
      }).accent
      const backgroundColor = StyleSheet.flatten(accent.props.style)
        .backgroundColor as string
      expect(backgroundColor).toBe(expected)
      expect(
        contrastRatio(backgroundColor, Colors[scheme].backgroundGrouped),
      ).toBeGreaterThanOrEqual(3)
    },
  )

  it("lets the title be selected and copied", async () => {
    await render(<EventDetailsScreen />)
    expect(
      screen.getByRole("header", { name: "Algorithms" }).props.selectable,
    ).toBe(true)
  })

  it("draws soft-tinted tag pills without an outline", async () => {
    await render(<EventDetailsScreen />)
    const pill = StyleSheet.flatten(
      screen.getByTestId("event-details-tag").props.style,
    )
    expect(pill.borderWidth).toBeUndefined()
  })

  it("renders the tag bubbles with mapped icons tinted by foreground", async () => {
    mockUseEventDetails.mockReturnValue({
      event: eventDetails({
        tags: [
          { name: "TD", color: "#1E88E5", icon: "users-class" },
          { name: "TP", color: "#43A047", icon: "pencil-paintbrush" },
          { name: "PERS", color: "#8E24AA", icon: "user-graduate" },
          { name: "Projet", color: "#FB8C00", icon: "shapes" },
          { name: "Examen", color: "#E53935", icon: "file-signature" },
          { name: "CM", color: "#00ACC1", icon: "chalkboard-teacher" },
        ],
      }),
      loading: false,
    })
    await render(<EventDetailsScreen />)
    expect(screen.getByText("TD")).toBeTruthy()
    expect(screen.getByText("CM")).toBeTruthy()
    const icons = screen.getAllByTestId("event-details-tag-icon", {
      includeHiddenElements: true,
    })
    expect(icons).toHaveLength(6)
    const tdAppearance = resolveEventAppearance({
      color: "#1E88E5",
      scheme: "light",
      increasedContrast: false,
    })
    expect(icons[0]?.props.tintColor).toBe(tdAppearance.foreground)
  })

  it.each(["unknown-slug", "", "   "])(
    "omits the tag icon cleanly when the slug is %p",
    async (icon) => {
      mockUseEventDetails.mockReturnValue({
        event: eventDetails({
          tags: [{ name: "Atelier", color: "#1E88E5", icon }],
        }),
        loading: false,
      })
      await render(<EventDetailsScreen />)
      expect(screen.getByText("Atelier")).toBeTruthy()
      expect(
        screen.queryByTestId("event-details-tag-icon", {
          includeHiddenElements: true,
        }),
      ).toBeNull()
    },
  )

  it.each([
    ["light", "#FFF9C4"],
    ["light", "#FFFFFF"],
    ["light", "#FF0000"],
    ["dark", "#0D1B2A"],
    ["dark", "#000000"],
    ["dark", "#FFEB3B"],
  ] as const)(
    "keeps a %s-mode %s tag legible (text ≥ 4.5:1 on its bubble)",
    async (scheme, color) => {
      mockScheme = scheme
      mockUseEventDetails.mockReturnValue({
        event: eventDetails({ tags: [{ name: "TD", color, icon: "book" }] }),
        loading: false,
      })
      await render(<EventDetailsScreen />)
      const bubble = StyleSheet.flatten(
        screen.getByTestId("event-details-tag").props.style,
      )
      const text = StyleSheet.flatten(screen.getByText("TD").props.style)
      expect(
        contrastRatio(text.color as string, bubble.backgroundColor as string),
      ).toBeGreaterThanOrEqual(4.5)
    },
  )

  it("reads the already-decoded uid param without decoding it again", async () => {
    mockUseLocalSearchParams.mockReturnValue({ uid: "50%/a?b#c" })
    await render(<EventDetailsScreen />)
    expect(mockUseEventDetails).toHaveBeenCalledWith(
      "50%/a?b#c",
      undefined,
      undefined,
    )
  })

  it("preserves two identical tag occurrences", async () => {
    const tag = { name: "CM", color: "#FF0000", icon: "book" }
    mockUseEventDetails.mockReturnValue({
      event: eventDetails({ tags: [tag, { ...tag }] }),
      loading: false,
    })
    await render(<EventDetailsScreen />)
    expect(screen.getAllByText("CM")).toHaveLength(2)
  })

  it("renders the details card rows and the notes card, values selectable", async () => {
    await render(<EventDetailsScreen />)
    expect(screen.getByTestId("event-details-info")).toBeTruthy()
    expect(screen.getByText("Room A1").props.selectable).toBe(true)
    expect(screen.getByText("Dr. Turing\nDr. Lovelace").props.selectable).toBe(
      true,
    )
    expect(screen.getByRole("header", { name: "Description" })).toBeTruthy()
    expect(screen.getByText("Intro lecture")).toBeTruthy()
  })

  it("omits the details card when there is no location, calendar or teacher", async () => {
    mockUseEventDetails.mockReturnValue({
      event: eventDetails({ location: undefined, teachers: [] }),
      loading: false,
    })
    await render(<EventDetailsScreen />)
    expect(screen.queryByTestId("event-details-info")).toBeNull()
  })

  it("opens a description link in the brand-tinted in-app browser", async () => {
    mockUseEventDetails.mockReturnValue({
      event: eventDetails({
        description: "Join https://zoom.us/j/123. Bring notes",
      }),
      loading: false,
    })
    await render(<EventDetailsScreen />)
    const link = screen.getByRole("link", { name: "https://zoom.us/j/123" })
    await fireEvent.press(link)
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      "https://zoom.us/j/123",
      { controlsColor: Colors.light.primary },
    )
    expect(screen.getByTestId("event-details-description")).toHaveTextContent(
      "Join https://zoom.us/j/123. Bring notes",
    )
  })

  it("shows the calendar-name line only when the user has 2+ calendars", async () => {
    mockUseUserCalendars.mockReturnValue([
      { id: "cal-1", name: "ENSEEIHT" },
      { id: "cal-2", name: "Sport" },
    ])
    await render(<EventDetailsScreen />)
    expect(screen.getByText("ENSEEIHT")).toBeTruthy()
  })

  it("omits the calendar name when the event calendar cannot be resolved", async () => {
    mockUseUserCalendars.mockReturnValue([
      { id: "cal-2", name: "Sport" },
      { id: "cal-3", name: "Languages" },
    ])
    await render(<EventDetailsScreen />)
    expect(screen.queryByText("Calendar")).toBeNull()
  })

  it("formats timed content in the resolved display zone", async () => {
    mockUseDisplayZone.mockReturnValue("Europe/Paris")
    mockUseEventDetails.mockReturnValue({
      event: eventDetails({
        startsAt: new Date("2026-06-16T07:00:00.000Z"),
        endsAt: new Date("2026-06-16T08:30:00.000Z"),
      }),
      loading: false,
    })
    await render(<EventDetailsScreen />)
    expect(screen.getByText("09:00 – 10:30 (1 h 30 min)")).toBeTruthy()
  })

  it("renders the fallback name for a whitespace-only calendar name", async () => {
    mockUseUserCalendars.mockReturnValue([
      { id: "cal-1", name: "   " },
      { id: "cal-2", name: "Sport" },
    ])
    await render(<EventDetailsScreen />)
    expect(screen.getByText("My timetable")).toBeTruthy()
  })

  it("hides the calendar-name line with a single calendar", async () => {
    mockUseUserCalendars.mockReturnValue([{ id: "cal-1", name: "ENSEEIHT" }])
    await render(<EventDetailsScreen />)
    expect(screen.queryByText("ENSEEIHT")).toBeNull()
  })

  it("omits a content line for an absent field", async () => {
    mockUseEventDetails.mockReturnValue({
      event: eventDetails({ location: undefined, description: undefined }),
      loading: false,
    })
    await render(<EventDetailsScreen />)
    expect(screen.queryByText("Room A1")).toBeNull()
    expect(screen.queryByText("Intro lecture")).toBeNull()
  })

  it("renders the updated footer with the formatted date", async () => {
    await render(<EventDetailsScreen />)
    expect(
      screen.getByText("Updated Monday, June 15th, 2026 at 22:00"),
    ).toBeTruthy()
  })

  it("renders the updated footer on the device's 12-hour clock", async () => {
    mockUses24HourClock = false
    await render(<EventDetailsScreen />)
    expect(screen.getByTestId("event-details-updated").props.children).toMatch(
      /^Updated Monday, June 15th, 2026 at 10:00\s?PM$/,
    )
  })

  it("drops the updated footer for a personal event", async () => {
    mockUseEventDetails.mockReturnValue({
      event: eventDetails({ kind: "personal", userCalendarId: "" }),
      loading: false,
    })
    await render(<EventDetailsScreen />)
    expect(screen.queryByTestId("event-details-updated")).toBeNull()
  })

  it("keeps checklist taps working while the keyboard is open (G3-M8)", async () => {
    await render(<EventDetailsScreen />)
    expect(
      screen.getByTestId("event-details-content").props
        .keyboardShouldPersistTaps,
    ).toBe("handled")
  })

  it("draws the inset-grouped canvas", async () => {
    await render(<EventDetailsScreen />)
    expect(
      StyleSheet.flatten(
        screen.getByTestId("event-details-responsive-owner").props.style,
      ).backgroundColor,
    ).toBe(Colors.light.backgroundGrouped)
  })

  it.each([
    ["event~2F12345@example.fr", "event/12345@example.fr"],
    [["a~3Fb~23c", "ignored"], "a?b#c"],
    ["~2E~2E", ".."],
  ])(
    "reads the encoded uid route param %p back as %p (G3-C4)",
    async (param, uid) => {
      mockUseLocalSearchParams.mockReturnValue({ uid: param })
      await render(<EventDetailsScreen />)
      expect(mockUseEventDetails).toHaveBeenCalledWith(
        uid,
        undefined,
        undefined,
      )
    },
  )

  it("renders an accessible not-found message when the event is missing", async () => {
    mockUseEventDetails.mockReturnValue({ event: null, loading: false })
    await render(<EventDetailsScreen />)
    expect(screen.getByText("This event is no longer available.")).toBeTruthy()
    expect(mockUseHideActions).not.toHaveBeenCalled()
  })

  it("renders an accessible loading indicator while the read resolves", async () => {
    mockUseEventDetails.mockReturnValue({ event: null, loading: true })
    await render(<EventDetailsScreen />)
    expect(screen.getByLabelText("Loading event…")).toBeTruthy()
    // Loading is distinct from not-found — the not-found message must NOT show yet.
    expect(screen.queryByText("This event is no longer available.")).toBeNull()
    expect(mockUseHideActions).not.toHaveBeenCalled()
  })
})

describe.each([
  ["ios", "interactive"],
  ["android", "on-drag"],
] as const)("EventDetailsScreen keyboard on %s", (platform, mode) => {
  usePlatform(platform)

  it(`dismisses the keyboard with an ${mode} drag`, async () => {
    await render(<EventDetailsScreen />)
    expect(
      screen.getByTestId("event-details-content").props.keyboardDismissMode,
    ).toBe(mode)
  })
})

describe("EventDetailsScreen on Android", () => {
  usePlatform("android")

  it("is one plain page, in every state", async () => {
    await render(<EventDetailsScreen />)
    expect(screen.getByTestId("event-details-responsive-owner")).toHaveStyle({
      backgroundColor: Colors.light.background,
    })
    mockUseEventDetails.mockReturnValue({ event: null, loading: false })
    await screen.rerender(<EventDetailsScreen />)
    expect(
      screen.getByTestId("event-details-status-responsive-owner"),
    ).toHaveStyle({ backgroundColor: Colors.light.background })
  })

  it("names each value beside its icon, and separates the tasks", async () => {
    mockUseEventDetails.mockReturnValue({
      event: eventDetails({ location: "Room 101", teachers: ["Ada", "Alan"] }),
      loading: false,
    })
    await render(<EventDetailsScreen />)
    expect(screen.getByLabelText("Location, Room 101")).toBeOnTheScreen()
    expect(screen.getByText("Room 101").props.selectable).toBe(true)
    expect(screen.getByText("Ada\nAlan")).toBeOnTheScreen()
    expect(
      screen.getByTestId("event-details-tasks-separator", {
        includeHiddenElements: true,
      }),
    ).toBeTruthy()
  })

  it("gives the note its heading, and leaves its links to be read alone", async () => {
    mockUseEventDetails.mockReturnValue({
      event: eventDetails({ description: "Join https://example.org/room now" }),
      loading: false,
    })
    await render(<EventDetailsScreen />)
    expect(
      screen.getByRole("header", { name: "Description" }),
    ).toBeOnTheScreen()
    expect(
      screen.getByRole("link", { name: "https://example.org/room" }),
    ).toBeOnTheScreen()
    expect(
      screen.getByTestId("event-details-notes").props.accessible,
    ).toBeUndefined()
  })

  it("makes the time stronger than the day and the length", async () => {
    await render(<EventDetailsScreen />)
    const time = screen.getByText(/^09:00 – 10:30/)
    expect(time).toHaveStyle(TypeRamp.headline.style)
    expect(screen.getByText("(1\u00A0h\u00A030\u00A0min)")).toHaveStyle(
      TypeRamp.body.style,
    )
  })
})

describe("EventDetailsScreen checklist drag", () => {
  it("holds the page still while a checklist row is lifted", async () => {
    await render(<EventDetailsScreen />)
    const scroll = () => screen.getByTestId("event-details-content")
    expect(scroll().props.scrollEnabled).toBe(true)

    await fireEvent.press(screen.getByText("lift checklist row"))
    expect(scroll().props.scrollEnabled).toBe(false)

    await fireEvent.press(screen.getByText("drop checklist row"))
    expect(scroll().props.scrollEnabled).toBe(true)
  })
})

describe.each(["ios", "android"] as const)(
  "EventDetailsScreen header menu for a synced event on %s",
  (platform) => {
    usePlatform(platform)

    beforeEach(() => {
      jest.spyOn(Alert, "alert").mockImplementation(() => undefined)
    })

    it("offers Share, one exam verb and one Hide, and no Edit", async () => {
      await render(<EventDetailsScreen />)
      expect(await hasEdit()).toBe(false)
      expect(await menuItems()).toEqual(["Share", "Mark as exam", "Hide"])
    })

    it("marks Hide destructive on iOS", async () => {
      if (platform !== "ios") return
      await render(<EventDetailsScreen />)
      expect(
        screen.getByRole("menuitem", { name: "Hide" }).props.destructive,
      ).toBe(true)
      expect(
        screen.getByRole("menuitem", { name: "Share" }).props.destructive,
      ).toBe(false)
    })

    it("hides the course's only session directly, with a success haptic, and pops back", async () => {
      const success = jest.spyOn(haptics, "success")
      const back = jest.fn()
      mockUseRouter.mockReturnValue({ back, push: jest.fn() })
      await render(<EventDetailsScreen />)
      await pressMenuItem("hide", "Hide")
      expect(Alert.alert).not.toHaveBeenCalled()
      expect(screen.queryByTestId("event-details-scope")).toBeNull()
      expect(hideActions.hideByUid).toHaveBeenCalledWith(
        expect.objectContaining({ uid: "ev-1", start: EV_1_START }),
      )
      expect(hideActions.hideByName).not.toHaveBeenCalled()
      expect(success).toHaveBeenCalledTimes(1)
      expect(back).toHaveBeenCalled()
    })

    it("asks the scope for a recurring course, then hides this session", async () => {
      const back = jest.fn()
      mockUseRouter.mockReturnValue({ back, push: jest.fn() })
      recurring()
      const view = await render(<EventDetailsScreen />)
      await pressMenuItem("hide", "Hide")
      if (platform === "ios") {
        const buttons = jest.mocked(Alert.alert).mock.lastCall?.[2]
        expect(buttons?.slice(0, 2).map((button) => button.style)).toEqual([
          "destructive",
          "destructive",
        ])
      }
      expect(hideActions.hideByUid).not.toHaveBeenCalled()
      await pickScope(view, "Hide", "this")
      expect(hideActions.hideByUid).toHaveBeenCalledWith(
        expect.objectContaining({ uid: "ev-1", start: EV_1_START }),
      )
      expect(hideActions.hideByName).not.toHaveBeenCalled()
      expect(back).toHaveBeenCalled()
    })

    it("hides the class that was shown when a refresh gives its id to another", async () => {
      recurring()
      const view = await render(<EventDetailsScreen />)
      await pressMenuItem("hide", "Hide")
      recurring({ title: "English", startsAt: new Date("2026-06-18T07:00Z") })
      await view.rerender(<EventDetailsScreen />)
      await pickScope(view, "Hide", "this")
      expect(hideActions.hideByUid).toHaveBeenCalledWith({
        uid: "ev-1",
        title: "Algorithms",
        start: EV_1_START,
        location: "Room A1",
        calendarId: "cal-1",
      })
    })

    it("hides every session of a recurring course", async () => {
      const back = jest.fn()
      mockUseRouter.mockReturnValue({ back, push: jest.fn() })
      recurring()
      const view = await render(<EventDetailsScreen />)
      await pressMenuItem("hide", "Hide")
      await pickScope(view, "Hide", "all")
      expect(hideActions.hideByName).toHaveBeenCalledWith("Algorithms")
      expect(hideActions.hideByUid).not.toHaveBeenCalled()
      expect(back).toHaveBeenCalled()
    })

    it("hides nothing when the scope picker is cancelled", async () => {
      const back = jest.fn()
      mockUseRouter.mockReturnValue({ back, push: jest.fn() })
      recurring()
      const view = await render(<EventDetailsScreen />)
      await pressMenuItem("hide", "Hide")
      await pickScope(view, "Hide", "cancel")
      expect(hideActions.hideByUid).not.toHaveBeenCalled()
      expect(hideActions.hideByName).not.toHaveBeenCalled()
      expect(back).not.toHaveBeenCalled()
    })

    it("stays put with an error haptic when the hide write fails", async () => {
      const error = jest.spyOn(haptics, "error")
      const back = jest.fn()
      mockUseRouter.mockReturnValue({ back, push: jest.fn() })
      mockUseHideActions.mockReturnValue({
        ...hideActions,
        hideByUid: jest.fn(() => false),
        failed: true,
      })
      await render(<EventDetailsScreen />)
      expect(
        screen.getByRole("alert", {
          name: "We couldn't hide this event. Please try again.",
        }),
      ).toBeTruthy()
      await pressMenuItem("hide", "Hide")
      expect(back).not.toHaveBeenCalled()
      expect(error).toHaveBeenCalledTimes(1)
    })

    it("hides an untitled event directly, with no course to scope to", async () => {
      recurring({ title: undefined })
      await render(<EventDetailsScreen />)
      expect(screen.getByRole("header", { name: "(No title)" })).toBeTruthy()
      expect(await menuItems()).toEqual(["Share", "Mark as exam", "Hide"])
      await pressMenuItem("hide", "Hide")
      expect(Alert.alert).not.toHaveBeenCalled()
      expect(hideActions.hideByUid).toHaveBeenCalledWith(
        expect.objectContaining({ uid: "ev-1", start: EV_1_START }),
      )
    })

    it("offers Unhide for a hidden event and un-hides uid and name entries", async () => {
      const success = jest.spyOn(haptics, "success")
      const back = jest.fn()
      mockUseRouter.mockReturnValue({ back, push: jest.fn() })
      mockUseHiddenEvents.mockReturnValue({
        uidHiddenEvents: ["ev-1"],
        namedHiddenEvents: ["Algorithms"],
      })
      await render(<EventDetailsScreen />)
      await pressMenuItem("unhide", "Unhide event")
      expect(hideActions.showAgain).toHaveBeenCalledWith({
        classes: ["ev-1"],
        subjects: ["algorithms"],
      })
      expect(success).toHaveBeenCalledTimes(1)
      expect(back).not.toHaveBeenCalled()
    })

    it("un-hides by name only when only the title is hidden", async () => {
      mockUseHiddenEvents.mockReturnValue({
        uidHiddenEvents: [],
        namedHiddenEvents: ["Algorithms"],
      })
      await render(<EventDetailsScreen />)
      expect(await menuItems()).toEqual([
        "Share",
        "Mark as exam",
        "Unhide event",
      ])
      await pressMenuItem("unhide", "Unhide event")
      expect(hideActions.showAgain).toHaveBeenCalledWith({
        classes: [],
        subjects: ["algorithms"],
      })
    })

    it("clears the header actions when the event disappears mid-view", async () => {
      const view = await render(<EventDetailsScreen />)
      expect(await menuItems()).toContain("Share")
      mockUseEventDetails.mockReturnValue({ event: null, loading: false })
      await view.rerender(<EventDetailsScreen />)
      expect(view.getByText("This event is no longer available.")).toBeTruthy()
      if (platform === "ios") {
        expect(view.queryAllByRole("menuitem")).toEqual([])
      } else {
        expect(stackToolbarMock.screenOptions.headerRight).toBeUndefined()
        expect(
          stackToolbarMock.screenOptions.unstable_headerRightItems,
        ).toBeUndefined()
      }
    })

    it("shares the title on the device's 12-hour clock", async () => {
      mockUses24HourClock = false
      const share = jest
        .spyOn(Share, "share")
        .mockResolvedValue({ action: "sharedAction", activityType: undefined })
      await render(<EventDetailsScreen />)
      await pressMenuItem("share", "Share")
      expect(share).toHaveBeenCalledWith({
        message:
          "Algorithms\nTuesday, June 16th, 2026, 9:00 AM – 10:30 AM\nRoom A1",
      })
    })

    it("shares the title, the time and the location", async () => {
      const share = jest
        .spyOn(Share, "share")
        .mockResolvedValue({ action: "sharedAction", activityType: undefined })
      await render(<EventDetailsScreen />)
      await pressMenuItem("share", "Share")
      expect(share).toHaveBeenCalledWith({
        message: "Algorithms\nTuesday, June 16th, 2026, 09:00 – 10:30\nRoom A1",
      })
    })
  },
)

describe.each(["ios", "android"] as const)(
  "EventDetailsScreen header for a personal event on %s",
  (platform) => {
    usePlatform(platform)

    beforeEach(() => {
      mockUseEventDetails.mockReturnValue({
        event: eventDetails({
          kind: "personal",
          id: "pers-1",
          title: "Dentist",
          userCalendarId: "",
          tags: [],
          teachers: [],
        }),
        loading: false,
      })
    })

    it("mounts the checklist keyed on the uid and renders the title", async () => {
      await render(<EventDetailsScreen />)
      expect(screen.getByText("checklist:pers-1")).toBeTruthy()
      expect(screen.getByRole("header", { name: "Dentist" })).toBeTruthy()
    })

    it("opens the form from Edit", async () => {
      const push = jest.fn()
      mockUseRouter.mockReturnValue({ back: jest.fn(), push })
      await render(<EventDetailsScreen />)
      await pressEdit()
      expect(push).toHaveBeenCalledWith(
        "/personal-event-form?uid=pers-1&origin=event-details",
      )
    })

    it("opens the form at the date of the link, and deletes that date", async () => {
      const push = jest.fn()
      mockUseRouter.mockReturnValue({ back: jest.fn(), push })
      mockUseLocalSearchParams.mockReturnValue({
        uid: "pers-1",
        day: "2026-10-29",
      })
      mockUseEventDetails.mockReturnValue({
        event: eventDetails({
          kind: "personal",
          id: "pers-1",
          day: "2026-10-29",
          userCalendarId: "",
        }),
        loading: false,
      })
      await render(<EventDetailsScreen />)
      expect(mockUseEventDetails).toHaveBeenCalledWith(
        "pers-1",
        "2026-10-29",
        undefined,
      )
      await pressEdit()
      expect(push).toHaveBeenCalledWith(
        "/personal-event-form?uid=pers-1&day=2026-10-29&origin=event-details",
      )
      await pressMenuItem("delete", "Delete Event")
      expect(startEdit).toHaveBeenCalledWith(
        deletionOf("Algorithms", "2026-10-29"),
      )
    })

    describe("that repeats", () => {
      const showDate = async (series: EventDetails["series"]) => {
        mockUseEventDetails.mockReturnValue({
          event: eventDetails({
            kind: "personal",
            id: "pers-1",
            day: "2026-10-29",
            userCalendarId: "",
            series,
          }),
          loading: false,
        })
        await render(<EventDetailsScreen />)
      }

      it("says how, is edited and deleted, and can be an exam", async () => {
        await showDate(inSeries())
        expect(
          screen.getByText("Every Thursday until Dec 17, 2026"),
        ).toBeOnTheScreen()
        expect(screen.queryByText("Changed for this date")).toBeNull()
        expect(await hasEdit()).toBe(true)
        expect(await menuItems()).toEqual([
          "Share",
          "Mark as exam",
          "Delete Event",
        ])
      })

      it("says that a date was changed, which can be an exam too", async () => {
        await showDate(inSeries({ isOwn: true, isChanged: true }))
        expect(
          screen.getByText("Every Thursday until Dec 17, 2026"),
        ).toBeOnTheScreen()
        expect(screen.getByText("Changed for this date")).toBeOnTheScreen()
        expect(await hasEdit()).toBe(true)
        expect(await menuItems()).toEqual([
          "Share",
          "Mark as exam",
          "Delete Event",
        ])
      })

      it("says when this version does not know the rule", async () => {
        await showDate(inSeries({ rule: null }))
        expect(
          screen.getByText("This version does not support this repeat"),
        ).toBeOnTheScreen()
        expect(await hasEdit()).toBe(false)
        expect(await menuItems()).toEqual(["Share"])
      })
    })

    it("says nothing of an event that shows once", async () => {
      await render(<EventDetailsScreen />)
      expect(screen.queryByTestId("event-details-repeat")).toBeNull()
    })

    it("offers Share and Delete, never hide", async () => {
      await render(<EventDetailsScreen />)
      expect(await menuItems()).toEqual([
        "Share",
        "Mark as exam",
        "Delete Event",
      ])
    })

    it("asks to delete with haptics, then pops back", async () => {
      const warning = jest.spyOn(haptics, "warning")
      const success = jest.spyOn(haptics, "success")
      const back = jest.fn()
      mockUseRouter.mockReturnValue({ back, push: jest.fn() })
      mockUsePersonalEventEdit.mockReturnValue({
        ...editWith(),
        question: <Text>which dates?</Text>,
      })
      await render(<EventDetailsScreen />)
      expect(screen.getByText("which dates?")).toBeOnTheScreen()
      await pressMenuItem("delete", "Delete Event")
      expect(startEdit).toHaveBeenCalledWith(deletionOf("Dentist"))
      expect(warning).toHaveBeenCalledTimes(1)
      expect(success).toHaveBeenCalledTimes(1)
      expect(back).toHaveBeenCalledTimes(1)
    })

    it("stays when Delete is cancelled", async () => {
      const error = jest.spyOn(haptics, "error")
      const back = jest.fn()
      mockUseRouter.mockReturnValue({ back, push: jest.fn() })
      startEdit.mockResolvedValue("cancelled")
      await render(<EventDetailsScreen />)
      await pressMenuItem("delete", "Delete Event")
      expect(startEdit).toHaveBeenCalledTimes(1)
      expect(error).not.toHaveBeenCalled()
      expect(back).not.toHaveBeenCalled()
    })

    it("stays and shows the error when the delete fails", async () => {
      const error = jest.spyOn(haptics, "error")
      const back = jest.fn()
      mockUseRouter.mockReturnValue({ back, push: jest.fn() })
      startEdit.mockResolvedValue("failed")
      mockUsePersonalEventEdit.mockReturnValue(
        editWith({ deed: "remove", reason: "failed" }),
      )
      await render(<EventDetailsScreen />)
      expect(
        screen.getByRole("alert", {
          name: "We couldn't delete this event. Please try again.",
        }),
      ).toBeTruthy()
      await pressMenuItem("delete", "Delete Event")
      expect(error).toHaveBeenCalledTimes(1)
      expect(back).not.toHaveBeenCalled()
    })
  },
)

describe("a date that leaves the screen", () => {
  const THURSDAY = "2026-10-29"
  const startOn = (day = THURSDAY) => new Date(`${day}T17:30:00Z`)
  const dateOf = (values: Partial<EventDetails> = {}) =>
    eventDetails({
      kind: "personal",
      id: "pers-1",
      title: "Basketball",
      day: THURSDAY,
      userCalendarId: "",
      series: inSeries(),
      startsAt: startOn(values.day),
      ...values,
    })
  const placeOf = (date: EventDate): DateOnScreen => ({
    ...date,
    isOnce: false,
    family: "basket",
    startsAt: startOn(date.day),
  })
  /** What the calendar holds now. */
  const hold = (...events: EventDetails[]) =>
    mockUseEventDetails.mockImplementation((uid?: string, day?: string) => ({
      event: events.find((one) => one.id === uid && one.day === day) ?? null,
      loading: false,
    }))
  const isGone = () =>
    screen.queryByText("This event is no longer available.") !== null

  beforeEach(() => {
    jest.useFakeTimers()
    mockUseLocalSearchParams.mockReturnValue({ uid: "pers-1", day: THURSDAY })
    hold(dateOf())
  })
  afterEach(() => jest.useRealTimers())

  it("stays half a second, does nothing, then closes", async () => {
    const push = jest.fn()
    const back = jest.fn()
    mockUseRouter.mockReturnValue({ back, push, canGoBack: () => true })
    const view = await render(<EventDetailsScreen />)
    hold()
    await view.rerender(<EventDetailsScreen />)
    expect(screen.getByRole("header", { name: "Basketball" })).toBeOnTheScreen()
    await pressEdit()
    await pressMenuItem("delete", "Delete Event")
    expect(push).not.toHaveBeenCalled()
    expect(startEdit).not.toHaveBeenCalled()

    await act(async () => jest.advanceTimersByTime(499))
    expect(back).not.toHaveBeenCalled()
    await act(async () => jest.advanceTimersByTime(1))
    expect(back).toHaveBeenCalledTimes(1)
    expect(isGone()).toBe(false)
  })

  it("closes the pane of a tablet", async () => {
    const onClose = jest.fn()
    const inPane = () => (
      <PaneProvider presentation="pane" role="companion">
        <EventDetailsView uid="pers-1" day={THURSDAY} onClose={onClose} />
      </PaneProvider>
    )
    const view = await render(inPane())
    hold()
    await view.rerender(inPane())
    await act(async () => jest.advanceTimersByTime(500))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("goes on when the date is back before that", async () => {
    const view = await render(<EventDetailsScreen />)
    hold()
    await view.rerender(<EventDetailsScreen />)
    await act(async () => jest.advanceTimersByTime(300))
    hold(dateOf({ title: "Final" }))
    await view.rerender(<EventDetailsScreen />)
    await act(async () => jest.advanceTimersByTime(1000))
    expect(screen.getByRole("header", { name: "Final" })).toBeOnTheScreen()
    await pressMenuItem("delete", "Delete Event")
    expect(startEdit).toHaveBeenCalledTimes(1)
  })

  it("does not wait for an event that shows once", async () => {
    hold(dateOf({ series: undefined }))
    const view = await render(<EventDetailsScreen />)
    hold()
    await view.rerender(<EventDetailsScreen />)
    expect(isGone()).toBe(true)
  })

  it("does not show the date of another link", async () => {
    const view = await render(<EventDetailsScreen />)
    mockUseLocalSearchParams.mockReturnValue({ uid: "gone", day: THURSDAY })
    await view.rerender(<EventDetailsScreen />)
    expect(isGone()).toBe(true)
  })

  it("is followed where the student moved it, as often as it moves", async () => {
    await render(<EventDetailsScreen />)
    const friday = dateOf({ day: "2026-10-30", title: "On Friday" })
    const own = dateOf({ id: "own", day: THURSDAY, title: "On its own" })
    hold(friday, own)
    await act(async () =>
      tellMoved(
        placeOf({ uid: "pers-1", day: THURSDAY }),
        placeOf({ uid: "pers-1", day: "2026-10-30" }),
      ),
    )
    expect(screen.getByRole("header", { name: "On Friday" })).toBeOnTheScreen()
    await act(async () =>
      tellMoved(
        placeOf({ uid: "pers-1", day: "2026-10-30" }),
        placeOf({ uid: "own", day: THURSDAY }),
      ),
    )
    expect(screen.getByRole("header", { name: "On its own" })).toBeOnTheScreen()
  })

  it("does not follow another date", async () => {
    await render(<EventDetailsScreen />)
    await act(async () =>
      tellMoved(
        placeOf({ uid: "pers-1", day: "2026-11-05" }),
        placeOf({ uid: "pers-1", day: "2026-11-06" }),
      ),
    )
    expect(screen.getByRole("header", { name: "Basketball" })).toBeOnTheScreen()
    expect(mockUseEventDetails).toHaveBeenLastCalledWith("pers-1", THURSDAY, {
      date: placeOf({ uid: "pers-1", day: THURSDAY }),
      isAway: false,
      zone: "Etc/UTC",
    })
  })
})

describe.each(["ios", "android"] as const)(
  "EventDetailsScreen subject customization on %s",
  (platform) => {
    usePlatform(platform)

    const customized = {
      key: "algorithms",
      title: "Algorithmique",
      color: "#1565C0",
      emoji: "💻",
      note: "Bât. Nautibus, apporter PC",
      isCustomized: true,
      originalTitle: "Algorithms",
    }

    it("asks the subject only for a synced event, from the loaded feed row", async () => {
      await render(<EventDetailsScreen />)
      expect(mockUseEventSubject).toHaveBeenLastCalledWith(
        expect.objectContaining({ title: "Algorithms", color: "#1E88E5" }),
      )
      expect(screen.queryByTestId("event-subject-note-section")).toBeNull()

      mockUseEventDetails.mockReturnValue({
        event: eventDetails({ kind: "personal", id: "pers-1" }),
        loading: false,
      })
      await render(<EventDetailsScreen />)
      expect(mockUseEventSubject).toHaveBeenLastCalledWith(undefined)
    })

    // The cold-open flash: the event row resolved but the overrides have not.
    // The feed title and color must never paint, then swap to the custom ones.
    it("holds the loading state until the overrides resolve, then paints the custom name first", async () => {
      mockUseEventSubject.mockReturnValue({ subject: undefined, ready: false })
      await render(<EventDetailsScreen />)
      expect(
        screen.getByRole("progressbar", { name: "Loading event…" }),
      ).toBeOnTheScreen()
      expect(screen.queryByText("Algorithms")).toBeNull()

      mockUseEventSubject.mockReturnValue({ subject: customized, ready: true })
      await screen.rerender(<EventDetailsScreen />)
      expect(
        screen.getByRole("header", { name: "💻 Algorithmique" }),
      ).toBeOnTheScreen()
      expect(screen.queryByRole("header", { name: "Algorithms" })).toBeNull()
    })

    const untouched = {
      ...customized,
      title: "Algorithms",
      color: "#1E88E5",
      emoji: undefined,
      note: undefined,
      isCustomized: false,
    }

    it("offers Customize subject in the menu, not in the page, and opens the editor", async () => {
      mockUseEventSubject.mockReturnValue({ subject: untouched, ready: true })
      const push = jest.fn()
      mockUseRouter.mockReturnValue({ back: jest.fn(), push })
      await render(<EventDetailsScreen />)
      expect(screen.queryByTestId("event-subject-note-section")).toBeNull()
      expect(screen.queryByText("Customize this subject")).toBeNull()
      expect(screen.queryByText("Subject")).toBeNull()
      expect(await menuItems()).toEqual([
        "Share",
        "Customize subject",
        "Mark as exam",
        "Hide",
      ])

      await pressMenuItem("customize-subject", "Customize subject")
      expect(push).toHaveBeenCalledWith({
        pathname: "/subject-editor",
        params: { key: "algorithms" },
      })
    })

    it("keeps a saved subject note in the page, tappable into the editor", async () => {
      mockUseEventSubject.mockReturnValue({ subject: customized, ready: true })
      await render(<EventDetailsScreen />)
      expect(screen.getByText("Subject note")).toBeOnTheScreen()
      expect(screen.getByTestId("event-subject-note-row")).toHaveTextContent(
        "Bât. Nautibus, apporter PC",
        { exact: false },
      )
    })

    it("shows no subject block for a customized subject without a note", async () => {
      mockUseEventSubject.mockReturnValue({
        subject: { ...customized, note: undefined },
        ready: true,
      })
      await render(<EventDetailsScreen />)
      expect(screen.queryByTestId("event-subject-note-section")).toBeNull()
    })

    it("leaves Customize subject out of a personal event's menu", async () => {
      mockUseEventDetails.mockReturnValue({
        event: eventDetails({ kind: "personal", id: "pers-1" }),
        loading: false,
      })
      await render(<EventDetailsScreen />)
      expect(await menuItems()).not.toContain("Customize subject")
    })

    it("shows the effective name and color, keeping hide-by-name on the feed title", async () => {
      mockUseEventSubject.mockReturnValue({ subject: customized, ready: true })
      jest.spyOn(Alert, "alert").mockImplementation(() => undefined)
      recurring()
      const back = jest.fn()
      mockUseRouter.mockReturnValue({ back, push: jest.fn() })
      const view = await render(<EventDetailsScreen />)
      expect(screen.getAllByText("💻 Algorithmique").length).toBeGreaterThan(0)
      expect(screen.getByText("Bât. Nautibus, apporter PC")).toBeOnTheScreen()
      expect(
        StyleSheet.flatten(
          screen.getByTestId("event-details-accent", {
            includeHiddenElements: true,
          }).props.style,
        ).backgroundColor,
      ).toBe(
        resolveEventAppearance({
          color: "#1565C0",
          scheme: "light",
          increasedContrast: false,
        }).accent,
      )

      await pressMenuItem("hide", "Hide")
      await pickScope(view, "Hide", "all")
      expect(hideActions.hideByName).toHaveBeenCalledWith("Algorithms")
    })

    it("shares the name the student sees", async () => {
      mockUseEventSubject.mockReturnValue({ subject: customized, ready: true })
      const share = jest
        .spyOn(Share, "share")
        .mockResolvedValue({ action: "sharedAction", activityType: undefined })
      await render(<EventDetailsScreen />)
      await pressMenuItem("share", "Share")
      expect(share).toHaveBeenCalledWith({
        message:
          "💻 Algorithmique\nTuesday, June 16th, 2026, 09:00 – 10:30\nRoom A1",
      })
    })
  },
)

describe.each(["ios", "android"] as const)(
  "EventDetailsScreen on a cancelled class on %s",
  (platform) => {
    usePlatform(platform)

    it("says it is cancelled and crosses out its title", async () => {
      recurring({ title: "Algebra", canceled: true }, 1)
      const view = await render(<EventDetailsScreen />)
      expect(view.getByTestId("event-details-canceled-badge")).toBeTruthy()
      expect(
        StyleSheet.flatten(
          within(view.getByTestId("event-details-hero")).getByText("Algebra")
            .props.style,
        ),
      ).toMatchObject({ textDecorationLine: "line-through" })
    })

    it("says it is cancelled in the shared text", async () => {
      const share = jest
        .spyOn(Share, "share")
        .mockResolvedValue({ action: "sharedAction", activityType: undefined })
      recurring({ title: "Algebra", canceled: true }, 1)
      await render(<EventDetailsScreen />)
      await pressMenuItem("share", "Share")
      expect(share.mock.calls[0]?.[0]).toMatchObject({
        message: expect.stringMatching(/^Cancelled\nAlgebra\n/),
      })
    })

    it("shows no badge on a class that takes place", async () => {
      recurring({ title: "Algebra" }, 1)
      const view = await render(<EventDetailsScreen />)
      expect(view.queryByTestId("event-details-canceled-badge")).toBeNull()
    })
  },
)

describe.each(["ios", "android"] as const)(
  "EventDetailsScreen exam overrides in the header menu on %s",
  (platform) => {
    usePlatform(platform)

    it("keeps exam controls and attribution out of the page", async () => {
      const view = await render(<EventDetailsScreen />)
      expect(view.queryByTestId("event-details-exam-section")).toBeNull()
      await pressMenuItem("exam-mark", "Mark as exam")
      expect(view.getByTestId("event-details-exam-badge")).toBeTruthy()
      expect(view.queryByTestId("event-details-exam-section")).toBeNull()
      expect(view.queryByText(/by you/i)).toBeNull()
    })

    beforeEach(() => {
      jest.spyOn(Alert, "alert").mockImplementation(() => undefined)
    })

    it("marks a one-off class directly, then clears its override", async () => {
      const view = await render(<EventDetailsScreen />)
      await pressMenuItem("exam-mark", "Mark as exam")
      expect(Alert.alert).not.toHaveBeenCalled()
      expect(getExams().forcedUids).toEqual(["ev-1"])
      expect(await menuItems()).toEqual(["Share", "Not an exam", "Hide"])

      await pressMenuItem("exam-dismiss", "Not an exam")
      expect(getExams().forcedUids).toEqual([])
      expect(getExams().dismissedUids).toEqual([])
      expect(view.queryByTestId("event-details-exam-badge")).toBeNull()
    })

    it("marks one session of a recurring course, then clears it", async () => {
      recurring()
      const view = await render(<EventDetailsScreen />)
      expect(await menuItems()).toEqual(["Share", "Mark as exam", "Hide"])

      await pressMenuItem("exam-mark", "Mark as exam")
      expect(getExams().forcedUids).toEqual([])
      await pickScope(view, "Mark as exam", "this")
      expect(getExams().forcedUids).toEqual(["ev-1"])
      expect(getExams().forcedSubjects).toEqual([])
      expect(view.getByTestId("event-details-exam-badge")).toBeTruthy()

      await pressMenuItem("exam-dismiss", "Not an exam")
      await pickScope(view, "Not an exam", "this")
      expect(getExams().forcedUids).toEqual([])
      expect(getExams().dismissedUids).toEqual([])
      expect(view.queryByTestId("event-details-exam-badge")).toBeNull()
    })

    it("marks the class that was shown when a refresh gives its id to another", async () => {
      const mark = jest.spyOn(classMarks, "setClassExam")
      recurring()
      const view = await render(<EventDetailsScreen />)
      await pressMenuItem("exam-mark", "Mark as exam")
      recurring({ title: "English", startsAt: new Date("2026-06-18T07:00Z") })
      await view.rerender(<EventDetailsScreen />)
      await pickScope(view, "Mark as exam", "this")
      expect(mark).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Algorithms", start: EV_1_START }),
        "forced",
      )
      mark.mockRestore()
    })

    it("marks every session, excludes one, restores it, then resets the course", async () => {
      recurring()
      const view = await render(<EventDetailsScreen />)

      await pressMenuItem("exam-mark", "Mark as exam")
      await pickScope(view, "Mark as exam", "all")
      expect(getExams().forcedSubjects).toEqual(["algorithms"])
      expect(view.getByTestId("event-details-exam-badge")).toBeTruthy()

      await pressMenuItem("exam-dismiss", "Not an exam")
      await pickScope(view, "Not an exam", "this")
      expect(getExams().dismissedUids).toEqual(["ev-1"])
      expect(getExams().forcedSubjects).toEqual(["algorithms"])
      expect(view.queryByTestId("event-details-exam-badge")).toBeNull()

      await pressMenuItem("exam-mark", "Mark as exam")
      await pickScope(view, "Mark as exam", "this")
      expect(getExams().dismissedUids).toEqual([])
      expect(getExams().forcedUids).toEqual([])
      expect(view.getByTestId("event-details-exam-badge")).toBeTruthy()

      await pressMenuItem("exam-dismiss", "Not an exam")
      await pickScope(view, "Not an exam", "all")
      expect(getExams().forcedSubjects).toEqual([])
      expect(getExams().dismissedSubjects).toEqual([])
      expect(view.queryByTestId("event-details-exam-badge")).toBeNull()
    })

    it("dismisses a recurring auto-detected exam for every session, then restores detection", async () => {
      recurring({ title: "Partiel Réseaux" })
      const view = await render(<EventDetailsScreen />)
      expect(view.getByTestId("event-details-exam-badge")).toBeTruthy()

      await pressMenuItem("exam-dismiss", "Not an exam")
      await pickScope(view, "Not an exam", "all")
      expect(getExams().dismissedSubjects).toEqual(["partiel réseaux"])
      expect(view.queryByTestId("event-details-exam-badge")).toBeNull()
      expect(await menuItems()).toEqual(["Share", "Mark as exam", "Hide"])

      await pressMenuItem("exam-mark", "Mark as exam")
      await pickScope(view, "Mark as exam", "all")
      expect(getExams().dismissedSubjects).toEqual([])
      expect(getExams().forcedSubjects).toEqual([])
      expect(view.getByTestId("event-details-exam-badge")).toBeTruthy()
    })

    it("leaves the exam status alone when the scope picker is cancelled", async () => {
      recurring({ title: "Partiel Réseaux" })
      const view = await render(<EventDetailsScreen />)
      await pressMenuItem("exam-dismiss", "Not an exam")
      await pickScope(view, "Not an exam", "cancel")
      expect(getExams().dismissedUids).toEqual([])
      expect(getExams().dismissedSubjects).toEqual([])
      expect(view.getByTestId("event-details-exam-badge")).toBeTruthy()
    })

    it("dismisses a one-off auto-detected exam directly, then restores it", async () => {
      recurring({ title: "Partiel Réseaux" }, 1)
      const view = await render(<EventDetailsScreen />)
      await pressMenuItem("exam-dismiss", "Not an exam")
      expect(Alert.alert).not.toHaveBeenCalled()
      expect(getExams().dismissedUids).toEqual(["ev-1"])
      expect(view.queryByTestId("event-details-exam-badge")).toBeNull()

      await pressMenuItem("exam-mark", "Mark as exam")
      expect(getExams().dismissedUids).toEqual([])
      expect(getExams().forcedUids).toEqual([])
      expect(view.getByTestId("event-details-exam-badge")).toBeTruthy()
    })
  },
)

describe("EventDetailsView in pane presentation", () => {
  it("renders the empty companion state and PaneHeader when uid is undefined", async () => {
    const onClose = jest.fn()
    mockUseEventDetails.mockReturnValue({ event: null, loading: false })
    await render(
      <PaneProvider presentation="pane" role="companion" onClose={onClose}>
        <EventDetailsView uid={undefined} />
      </PaneProvider>,
    )

    expect(stackToolbarMock.screenOptions).toEqual({})
    expect(screen.getByTestId("event-details-pane-header")).toBeOnTheScreen()
    expect(
      screen.getByText(
        "Select an event to inspect its details, subject notes, and checklist.",
      ),
    ).toBeOnTheScreen()
    expect(screen.queryByText("This event is no longer available.")).toBeNull()

    await fireEvent.press(screen.getByTestId("event-details-pane-header-close"))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("renders PaneHeader with actions and closes via onClose prop in pane mode", async () => {
    const onClose = jest.fn()
    const push = jest.fn()
    mockUseRouter.mockReturnValue({ back: jest.fn(), push })
    mockUseEventDetails.mockReturnValue({
      event: eventDetails({
        kind: "personal",
        id: "pers-pane-1",
        title: "Dentist",
        userCalendarId: "",
        tags: [],
        teachers: [],
      }),
      loading: false,
    })

    await render(
      <PaneProvider presentation="pane" role="companion">
        <EventDetailsView uid="pers-pane-1" onClose={onClose} />
      </PaneProvider>,
    )

    expect(stackToolbarMock.screenOptions).toEqual({})
    expect(screen.getByTestId("event-details-pane-header")).toBeOnTheScreen()
    expect(screen.getByRole("header", { name: "Dentist" })).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId("event-details-edit"))
    expect(push).toHaveBeenCalledWith(
      "/personal-event-form?uid=pers-pane-1&origin=event-details",
    )
    await fireEvent.press(screen.getByTestId("event-details-pane-header-close"))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
