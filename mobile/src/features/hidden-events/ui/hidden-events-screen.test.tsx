import {
  act,
  fireEvent,
  render,
  screen,
  userEvent,
  within,
} from "@testing-library/react-native"
import { Dimensions, StyleSheet } from "react-native"

import { useSyncedEvents } from "@/features/calendar/data"
import { useHiddenEvents, useHideActions } from "@/features/hidden-events/data"
import i18n from "@/i18n"
import { Colors } from "@/theme"

import { HiddenEventsScreen } from "./hidden-events-screen"

// Presentational management screen (70% floor): renders through the real theme +
// i18n trees. The hidden set, the synced-events read (uid → title/time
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

jest.mock("@/features/hidden-events/data", () => ({
  useHiddenEvents: jest.fn(),
  useHideActions: jest.fn(),
}))

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
}))

const mockUseHiddenEvents = useHiddenEvents as jest.Mock
const mockUseHideActions = useHideActions as jest.Mock
const mockUseSyncedEvents = useSyncedEvents as jest.Mock

const hideActions = {
  hideByUid: jest.fn(),
  hideByName: jest.fn(),
  unhideUid: jest.fn(),
  unhideName: jest.fn(),
  failed: false,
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

beforeEach(async () => {
  await i18n.changeLanguage("en")
  jest.clearAllMocks()
  mockUseSyncedEvents.mockReturnValue([])
  mockUseHideActions.mockReturnValue({ ...hideActions, failed: false })
  mockUseHiddenEvents.mockReturnValue({
    uidHiddenEvents: [],
    namedHiddenEvents: [],
  })
})

describe("HiddenEventsScreen", () => {
  it.each([
    [390, 24, 848],
    [1024, 64, 928],
  ])(
    "uses one measured standard list lane at %ipx",
    async (width, gutter, maxWidth) => {
      mockUseHiddenEvents.mockReturnValue({
        uidHiddenEvents: [],
        namedHiddenEvents: ["Algorithms"],
      })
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
    expect(screen.getByText("Events you hide will appear here.")).toBeTruthy()
    expect(
      screen.getByTestId("hidden-events-empty-artwork", {
        includeHiddenElements: true,
      }),
    ).toHaveProp("accessible", false)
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
      screen.getByText("Les événements que vous masquez apparaîtront ici."),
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

  it("lists name-hidden titles with an un-hide control", async () => {
    mockUseHiddenEvents.mockReturnValue({
      uidHiddenEvents: [],
      namedHiddenEvents: ["Algorithms"],
    })
    await render(<HiddenEventsScreen />)
    expect(screen.getByRole("header", { name: "Hidden by name" })).toBeTruthy()
    expect(screen.getByTestId("hidden-events-name-section")).toBeTruthy()
    expect(
      within(screen.getByTestId("hidden-events-name-Algorithms")).getByText(
        "Algorithms",
      ),
    ).toBeTruthy()
    expect(
      within(screen.getByLabelText("Un-hide Algorithms")).getByText("Un-hide"),
    ).toHaveStyle({ color: Colors.light.actionText })

    const user = userEvent.setup()
    await user.press(screen.getByLabelText("Un-hide Algorithms"))
    expect(hideActions.unhideName).toHaveBeenCalledWith("Algorithms")
  })

  it("lists a resolving uid-hidden event with its title + date + time and un-hides it", async () => {
    mockUseHiddenEvents.mockReturnValue({
      uidHiddenEvents: ["ev-1"],
      namedHiddenEvents: [],
    })
    mockUseSyncedEvents.mockReturnValue([syncedEvent("ev-1", "Lecture")])
    await render(<HiddenEventsScreen />)
    expect(screen.getByRole("header", { name: "Hidden events" })).toBeTruthy()
    const row = screen.getByTestId("hidden-events-uid-ev-1")
    const when = "Tuesday, June 16th, 2026 · 09:00 – 10:30"
    expect(within(row).getByLabelText(`Lecture, ${when}`)).toBeTruthy()
    expect(within(row).getByText(when)).toBeTruthy()

    const user = userEvent.setup()
    await user.press(screen.getByLabelText("Un-hide Lecture"))
    expect(hideActions.unhideUid).toHaveBeenCalledWith("ev-1")
  })

  // Regression (G7-#3): uid-hidden rows showed only "HH:mm – HH:mm", so the
  // hidden occurrences of one recurring class were indistinguishable, and an
  // all-day event read "00:00 – 00:00".
  it("tells hidden occurrences apart by date and labels an all-day event", async () => {
    mockUseHiddenEvents.mockReturnValue({
      uidHiddenEvents: ["ev-1", "ev-2", "ev-3"],
      namedHiddenEvents: [],
    })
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
        "Tuesday, June 16th, 2026 · 09:00 – 10:30",
      ),
    ).toBeTruthy()
    expect(
      within(screen.getByTestId("hidden-events-uid-ev-2")).getByText(
        "Tuesday, June 23rd, 2026 · 09:00 – 10:30",
      ),
    ).toBeTruthy()
    const allDay = screen.getByTestId("hidden-events-uid-ev-3")
    expect(
      within(allDay).getByText("Thursday, June 18th, 2026 · All day"),
    ).toBeTruthy()
    expect(within(allDay).queryByText(/00:00/)).toBeNull()
  })

  it("localizes the date and the all-day label in French", async () => {
    await i18n.changeLanguage("fr")
    mockUseHiddenEvents.mockReturnValue({
      uidHiddenEvents: ["ev-3"],
      namedHiddenEvents: [],
    })
    mockUseSyncedEvents.mockReturnValue([
      {
        ...syncedEvent("ev-3", "Journée portes ouvertes"),
        allDay: true,
        startsAt: new Date("2026-06-18T00:00:00Z"),
        endsAt: new Date("2026-06-19T00:00:00Z"),
      },
    ])
    await render(<HiddenEventsScreen />)
    expect(screen.getByText(/· Toute la journée$/)).toBeTruthy()
  })

  it("does NOT list a uid-hidden event that no longer resolves (Flutter parity)", async () => {
    mockUseHiddenEvents.mockReturnValue({
      uidHiddenEvents: ["gone-uid"],
      namedHiddenEvents: [],
    })
    mockUseSyncedEvents.mockReturnValue([syncedEvent("ev-1", "Lecture")])
    await render(<HiddenEventsScreen />)
    // The non-resolving uid is not shown; with nothing else hidden, the screen
    // shows the empty state.
    expect(screen.getByText("No hidden events")).toBeTruthy()
  })

  it("surfaces an accessible failure state when an un-hide write failed", async () => {
    mockUseHiddenEvents.mockReturnValue({
      uidHiddenEvents: [],
      namedHiddenEvents: ["Algorithms"],
    })
    mockUseHideActions.mockReturnValue({ ...hideActions, failed: true })
    await render(<HiddenEventsScreen />)
    expect(
      screen.getByText(
        "We couldn't update your hidden events. Please try again.",
      ),
    ).toBeTruthy()
  })
})
