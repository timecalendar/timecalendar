import {
  fireEvent,
  render,
  screen,
  userEvent,
} from "@testing-library/react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { Alert, StyleSheet } from "react-native"

import { type EventDetails, useEventDetails } from "@/features/calendar/data"
import { useUserCalendars } from "@/features/calendar-sources"
import { useHiddenEvents, useHideActions } from "@/features/hidden-events/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { usePlatform } from "@/test-support/platform"
import { resolveResponsiveLayout, Spacing, TypeRamp } from "@/theme"
import { contrastRatio } from "@/theme/contrast"

import { EventDetailsScreen } from "./event-details-screen"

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
jest.mock("@/features/event-checklists", () => ({
  EventChecklist: ({ eventUid }: { eventUid: string }) => {
    const { Text } = jest.requireActual("react-native")
    return <Text>{`checklist:${eventUid}`}</Text>
  },
}))

let mockScheme: "light" | "dark" = "light"
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))

jest.mock("expo-router", () => ({
  useLocalSearchParams: jest.fn(),
  useRouter: jest.fn(),
  // Render the header actions (the hide action lives there) so it is in the tree.
  Stack: {
    Screen: ({ options }: { options?: object }) => {
      const { HeaderActionsPreview } = jest.requireActual(
        "@/test-support/header-actions-preview",
      )
      return <HeaderActionsPreview options={options} />
    },
  },
}))

const mockUseEventDetails = useEventDetails as jest.Mock
const mockUseUserCalendars = useUserCalendars as jest.Mock
const mockUseLocalSearchParams = useLocalSearchParams as jest.Mock
const mockUseRouter = useRouter as jest.Mock
const mockUseHiddenEvents = useHiddenEvents as jest.Mock
const mockUseHideActions = useHideActions as jest.Mock
const mockUseDisplayZone = useDisplayZone as jest.Mock

function eventDetails(overrides: Partial<EventDetails> = {}): EventDetails {
  return {
    kind: "synced",
    id: "ev-1",
    title: "Algorithms",
    color: "#1E88E5",
    groupColor: "#0D47A1",
    type: "cm",
    startsAt: new Date("2026-06-16T09:00:00.000Z"),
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
  unhideUid: jest.fn(() => true),
  unhideName: jest.fn(() => true),
  failed: false,
}

beforeEach(() => {
  jest.clearAllMocks()
  mockScheme = "light"
  mockUseLocalSearchParams.mockReturnValue({ uid: "ev-1" })
  mockUseUserCalendars.mockReturnValue([])
  mockUseRouter.mockReturnValue({ back: jest.fn(), push: jest.fn() })
  mockUseHiddenEvents.mockReturnValue({
    uidHiddenEvents: [],
    namedHiddenEvents: [],
  })
  mockUseHideActions.mockReturnValue({ ...hideActions, failed: false })
  mockUseDisplayZone.mockReturnValue("Etc/UTC")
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
    expect(contentStyle.paddingTop).toBe(Spacing.four)
    expect(contentStyle.paddingBottom).toBe(Spacing.three)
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

  it("renders the formatted full date/time (not a raw key)", async () => {
    await render(<EventDetailsScreen />)
    expect(
      screen.getByText("Tuesday, June 16th, 2026 · 09:00 – 10:30"),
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
    // Exact-match getByText proves no time is appended (a timed same-day event would
    // render "…May 25th, 2026 · 02:00 – 02:00", a different node string).
    expect(screen.getByText("Monday, May 25th, 2026")).toBeTruthy()
  })

  it("aligns the decorative color dot to the first title line", async () => {
    await render(<EventDetailsScreen />)

    expect(
      StyleSheet.flatten(
        screen.getByTestId("event-details-title-row").props.style,
      ),
    ).toMatchObject({ alignItems: "flex-start" })
    const strut = screen.getByTestId("event-details-color-strut", {
      includeHiddenElements: true,
    })
    expect(strut.props).toMatchObject({
      accessible: false,
      accessibilityElementsHidden: true,
      importantForAccessibility: "no-hide-descendants",
    })
    expect(screen.queryByTestId("event-details-color-strut")).toBeNull()
    const [line] = strut.children
    if (line === undefined || typeof line === "string") {
      throw new Error("expected the strut line")
    }
    expect(StyleSheet.flatten(line.props.style)).toMatchObject({
      lineHeight: TypeRamp.title.style.lineHeight,
      width: 0,
    })
    expect(screen.queryByLabelText("Event color")).toBeNull()
  })

  it("renders the tag bubbles", async () => {
    await render(<EventDetailsScreen />)
    expect(screen.getByText("CM")).toBeTruthy()
  })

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
    expect(mockUseEventDetails).toHaveBeenCalledWith("50%/a?b#c")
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

  it("renders the present content lines", async () => {
    await render(<EventDetailsScreen />)
    expect(screen.getByText("Room A1")).toBeTruthy()
    expect(screen.getByText("Dr. Turing\nDr. Lovelace")).toBeTruthy()
    expect(screen.getByText("Intro lecture")).toBeTruthy()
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
    expect(
      screen.getByText("Tuesday, June 16th, 2026 · 09:00 – 10:30"),
    ).toBeTruthy()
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
      screen.getByText("Updated Monday, June 15th, 2026 · 22:00"),
    ).toBeTruthy()
  })

  it("keeps checklist taps working while the keyboard is open (G3-M8)", async () => {
    await render(<EventDetailsScreen />)
    expect(
      screen.getByTestId("event-details-content").props
        .keyboardShouldPersistTaps,
    ).toBe("handled")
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
      expect(mockUseEventDetails).toHaveBeenCalledWith(uid)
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

describe.each(["ios", "android"] as const)(
  "EventDetailsScreen hide / un-hide action (hidden-events) on %s",
  (platform) => {
    usePlatform(platform)

    it("offers the hide action for a synced event", async () => {
      await render(<EventDetailsScreen />)
      expect(screen.getByLabelText("Hide this event")).toBeTruthy()
      expect(mockUseHiddenEvents).toHaveBeenCalledTimes(1)
      expect(mockUseHideActions).toHaveBeenCalledTimes(1)
    })

    it("offers NO hide action for a personal event (synced-only, Flutter parity)", async () => {
      mockUseEventDetails.mockReturnValue({
        event: eventDetails({ kind: "personal", userCalendarId: "" }),
        loading: false,
      })
      await render(<EventDetailsScreen />)
      expect(screen.queryByLabelText("Hide this event")).toBeNull()
      expect(screen.queryByLabelText("Un-hide this event")).toBeNull()
    })

    it("hides this instance via the chooser (hideByUid)", async () => {
      const alertSpy = jest
        .spyOn(Alert, "alert")
        .mockImplementation((_title, _msg, buttons) => {
          // Choose the first option: "Hide this event".
          buttons?.[0]?.onPress?.()
        })
      const back = jest.fn()
      mockUseRouter.mockReturnValue({ back })

      await render(<EventDetailsScreen />)
      const user = userEvent.setup()
      await user.press(screen.getByLabelText("Hide this event"))

      expect(hideActions.hideByUid).toHaveBeenCalledWith("ev-1")
      expect(back).toHaveBeenCalled()
      alertSpy.mockRestore()
    })

    it("hides all of the same name via the chooser (hideByName)", async () => {
      const alertSpy = jest
        .spyOn(Alert, "alert")
        .mockImplementation((_title, _msg, buttons) => {
          // Choose the second option: "Hide all events of the same name".
          buttons?.[1]?.onPress?.()
        })
      const back = jest.fn()
      mockUseRouter.mockReturnValue({ back, push: jest.fn() })
      await render(<EventDetailsScreen />)
      const user = userEvent.setup()
      await user.press(screen.getByLabelText("Hide this event"))

      expect(hideActions.hideByName).toHaveBeenCalledWith("Algorithms")
      expect(back).toHaveBeenCalled()
      alertSpy.mockRestore()
    })

    it("does NOT pop back when the hide write fails (the failure banner stays visible)", async () => {
      const alertSpy = jest
        .spyOn(Alert, "alert")
        .mockImplementation((_title, _msg, buttons) => {
          buttons?.[0]?.onPress?.()
        })
      const back = jest.fn()
      mockUseRouter.mockReturnValue({ back })
      // A failed write returns false from the mutator and flips `failed`.
      mockUseHideActions.mockReturnValue({
        ...hideActions,
        hideByUid: jest.fn(() => false),
        failed: true,
      })

      await render(<EventDetailsScreen />)
      const user = userEvent.setup()
      await user.press(screen.getByLabelText("Hide this event"))

      // The screen stayed mounted so its accessible failure banner is visible.
      expect(back).not.toHaveBeenCalled()
      expect(
        screen.getByText("We couldn't hide this event. Please try again."),
      ).toBeTruthy()
      alertSpy.mockRestore()
    })

    it("offers un-hide and removes the event when it is currently hidden", async () => {
      mockUseHiddenEvents.mockReturnValue({
        uidHiddenEvents: ["ev-1"],
        namedHiddenEvents: [],
      })
      await render(<EventDetailsScreen />)
      const user = userEvent.setup()
      const unhide = screen.getByLabelText("Un-hide this event")
      await user.press(unhide)

      expect(hideActions.unhideUid).toHaveBeenCalledWith("ev-1")
    })

    it("un-hides by name when the title is in the named set", async () => {
      mockUseHiddenEvents.mockReturnValue({
        uidHiddenEvents: [],
        namedHiddenEvents: ["Algorithms"],
      })
      await render(<EventDetailsScreen />)
      const user = userEvent.setup()
      await user.press(screen.getByLabelText("Un-hide this event"))

      expect(hideActions.unhideName).toHaveBeenCalledWith("Algorithms")
    })

    it("un-hides matching uid and name entries without navigating", async () => {
      const back = jest.fn()
      mockUseRouter.mockReturnValue({ back, push: jest.fn() })
      mockUseHiddenEvents.mockReturnValue({
        uidHiddenEvents: ["ev-1"],
        namedHiddenEvents: ["Algorithms"],
      })
      await render(<EventDetailsScreen />)
      const user = userEvent.setup()
      await user.press(screen.getByLabelText("Un-hide this event"))

      expect(hideActions.unhideUid).toHaveBeenCalledWith("ev-1")
      expect(hideActions.unhideName).toHaveBeenCalledWith("Algorithms")
      expect(back).not.toHaveBeenCalled()
    })

    it("surfaces an accessible failure state when a hide write failed", async () => {
      mockUseHideActions.mockReturnValue({ ...hideActions, failed: true })
      await render(<EventDetailsScreen />)
      expect(
        screen.getByRole("alert", {
          name: "We couldn't hide this event. Please try again.",
        }),
      ).toBeTruthy()
    })
  },
)

describe.each(["ios", "android"] as const)(
  "EventDetailsScreen unified surface (both kinds) — checklist + Edit action on %s",
  (platform) => {
    usePlatform(platform)

    it("mounts the checklist section for a synced event, keyed on the uid", async () => {
      await render(<EventDetailsScreen />)
      expect(screen.getByText("checklist:ev-1")).toBeTruthy()
    })

    it("mounts the checklist section for a personal event, keyed on the uid", async () => {
      mockUseEventDetails.mockReturnValue({
        event: eventDetails({
          kind: "personal",
          id: "pers-1",
          userCalendarId: "",
        }),
        loading: false,
      })
      await render(<EventDetailsScreen />)
      expect(screen.getByText("checklist:pers-1")).toBeTruthy()
    })

    it("renders a personal event's details (title + date)", async () => {
      mockUseEventDetails.mockReturnValue({
        event: eventDetails({
          kind: "personal",
          title: "Dentist",
          userCalendarId: "",
          tags: [],
          teachers: [],
        }),
        loading: false,
      })
      await render(<EventDetailsScreen />)
      expect(screen.getByRole("header", { name: "Dentist" })).toBeTruthy()
    })

    it("uses the localized presentation fallback without enabling hide-by-name", async () => {
      const alert = jest.spyOn(Alert, "alert")
      mockUseEventDetails.mockReturnValue({
        event: eventDetails({ title: undefined }),
        loading: false,
      })
      await render(<EventDetailsScreen />)
      expect(screen.getByRole("header", { name: "(No title)" })).toBeTruthy()

      const user = userEvent.setup()
      await user.press(screen.getByLabelText("Hide this event"))
      const buttons = alert.mock.calls[0]?.[2] ?? []
      expect(buttons.map((button) => button.text ?? "")).toEqual([
        "Hide this event",
        "Cancel",
      ])
    })

    it("offers the Edit action ONLY for a personal event, and it opens the form", async () => {
      const push = jest.fn()
      mockUseRouter.mockReturnValue({ back: jest.fn(), push })
      mockUseEventDetails.mockReturnValue({
        event: eventDetails({
          kind: "personal",
          id: "pers-1",
          userCalendarId: "",
        }),
        loading: false,
      })
      await render(<EventDetailsScreen />)

      expect(screen.queryByLabelText("Hide this event")).toBeNull()
      const edit = screen.getByLabelText("Edit this event")
      const user = userEvent.setup()
      await user.press(edit)
      expect(push).toHaveBeenCalledWith(
        "/personal-event-form?uid=pers-1&origin=event-details",
      )
    })

    it("offers NO Edit action for a synced event (Edit is personal-only)", async () => {
      await render(<EventDetailsScreen />)
      expect(screen.queryByLabelText("Edit this event")).toBeNull()
    })
  },
)
