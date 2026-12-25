import { act, fireEvent, render, screen } from "@testing-library/react-native"

import {
  useUserCalendars,
  useUserCalendarsLoaded,
} from "@/features/calendar-sources/data"
import { saveRefreshProblems } from "@/features/calendar-sources/data/user-calendars/refresh-problems"
import i18n from "@/i18n"
import { usePlatform } from "@/test-support/platform"

import { UserCalendarsScreen } from "./user-calendars-screen"

// The calendar list rendered through the real native-list seam (Jest stubs
// for SwiftUI/Compose), theme, and i18n. The reactive read and its loaded flag
// are mocked so the rows, load-gated empty state, and the platform-specific add
// affordance are provable without SQLite. Native header items are asserted
// through Stack.Screen options because the navigator chrome is outside the tree.

// `effectiveCalendarName` is spread back in from the real module: it is the pure
// display rule under test here, and stubbing it would destroy the fallback oracle.
jest.mock("@/features/calendar-sources/data", () => ({
  ...jest.requireActual<object>(
    "@/features/calendar-sources/data/effective-name",
  ),
  ...jest.requireActual<object>(
    "@/features/calendar-sources/data/user-calendars/refresh-problems",
  ),
  useUserCalendars: jest.fn(),
  useUserCalendarsLoaded: jest.fn(),
}))

jest.mock("react-native-safe-area-context", () => {
  const { View } = jest.requireActual("react-native")
  return {
    SafeAreaInsetsContext: jest.requireActual("react-native-safe-area-context")
      .SafeAreaInsetsContext,
    SafeAreaView: ({
      children,
      ...props
    }: React.ComponentProps<typeof View>) => <View {...props}>{children}</View>,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  }
})

const mockPush = jest.fn()
const mockScreenOptions = jest.fn()
jest.mock("expo-router", () => ({
  Stack: {
    Screen: ({ options }: { options?: unknown }) => {
      mockScreenOptions(options)
      return null
    },
  },
  router: { push: (href: unknown) => mockPush(href) },
  useRouter: () => ({ push: mockPush }),
}))

const mockUseUserCalendars = useUserCalendars as jest.Mock
const mockUseUserCalendarsLoaded = useUserCalendarsLoaded as jest.Mock

const schoolSelection = {
  pathname: "/onboarding/school",
  params: { source: "calendar-management" },
}

function calendar(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "cal-1",
    token: "tok-1",
    name: "ENSEEIHT",
    schoolName: "Toulouse INP",
    schoolId: "sch-1",
    lastUpdatedAt: new Date(),
    createdAt: new Date(),
    visible: true,
    ...overrides,
  }
}

type HeaderOptions = {
  headerBackButtonDisplayMode?: string
  unstable_headerRightItems?: () => {
    identifier: string
    onPress: () => void
  }[]
}

function headerOptions() {
  return mockScreenOptions.mock.lastCall?.[0] as HeaderOptions
}

beforeEach(() => {
  jest.clearAllMocks()
  saveRefreshProblems(new Map())
  mockUseUserCalendars.mockReturnValue([])
  mockUseUserCalendarsLoaded.mockReturnValue(true)
})

describe("UserCalendarsScreen", () => {
  it("renders the empty state once the read has resolved with no calendars", async () => {
    await render(<UserCalendarsScreen />)
    expect(screen.getByText("No calendars yet")).toBeTruthy()
    expect(
      screen.getByText("Import your timetable to see your classes."),
    ).toBeTruthy()
    expect(screen.queryByTestId("user-calendars-list")).toBeNull()
  })

  it("offers Add a calendar right in the empty state", async () => {
    await render(<UserCalendarsScreen />)
    await fireEvent.press(screen.getByTestId("user-calendars-empty-add"))
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/onboarding/school",
      params: { source: "calendar-management" },
    })
  })

  it("does not render the empty state (or its live region) before the read resolves", async () => {
    mockUseUserCalendarsLoaded.mockReturnValue(false)
    await render(<UserCalendarsScreen />)
    expect(screen.queryByText("No calendars yet")).toBeNull()
    expect(screen.queryByTestId("user-calendars-list")).toBeNull()
  })

  it("lists each calendar as a navigation row with its school and visibility", async () => {
    mockUseUserCalendars.mockReturnValue([
      calendar(),
      calendar({ id: "cal-2", name: "L3", visible: false }),
    ])
    await render(<UserCalendarsScreen />)

    const row = screen.getByRole("button", { name: "ENSEEIHT, Toulouse INP" })
    expect(row.props.accessibilityHint).toBe("Opens this calendar's settings")
    expect(row.props.accessibilityValue).toEqual({ text: "Shown" })
    expect(screen.getByTestId("user-calendar-row-cal-2")).toBeTruthy()
    expect(screen.getByText("Hidden")).toBeTruthy()
    expect(
      screen.getByText(
        "Tap a calendar to choose whether it appears in Home and Calendar, rename it, or delete it.",
      ),
    ).toBeTruthy()

    await fireEvent.press(row)
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/user-calendars/[id]",
      params: { id: "cal-1" },
    })
  })

  it.each([
    ["en", "No longer updated"],
    ["fr", "N’est plus mis à jour"],
  ])(
    "in %s, says on its row that a calendar is no longer updated",
    async (locale, message) => {
      await act(() => i18n.changeLanguage(locale))
      saveRefreshProblems(
        new Map([
          [
            "cal-1",
            {
              state: "school_silent",
              since: "2026-12-01T12:00:00.000Z",
              isEmpty: false,
              needsNewLink: false,
            },
          ],
        ]),
      )
      mockUseUserCalendars.mockReturnValue([
        calendar(),
        calendar({ id: "cal-2", name: "L3" }),
      ])
      await render(<UserCalendarsScreen />)
      expect(
        screen.getByRole("button", {
          name: `ENSEEIHT, Toulouse INP. ${message}`,
        }),
      ).toBeTruthy()
      expect(screen.getAllByText(message)).toHaveLength(1)
      expect(
        screen.getByRole("button", { name: "L3, Toulouse INP" }),
      ).toBeTruthy()
      await act(() => i18n.changeLanguage("en"))
    },
  )

  it.each([
    ["en", "This calendar is no longer available"],
    ["fr", "Ce calendrier n’est plus disponible"],
  ])(
    "in %s, says on its row that a calendar is no longer available",
    async (locale, message) => {
      await i18n.changeLanguage(locale)
      mockUseUserCalendars.mockReturnValue([
        calendar({ unavailableSince: new Date() }),
        calendar({ id: "cal-2", name: "L3" }),
      ])
      await render(<UserCalendarsScreen />)
      expect(screen.getAllByText(message)).toHaveLength(1)
      expect(
        screen.getByRole("button", {
          name: `ENSEEIHT, Toulouse INP. ${message}`,
        }),
      ).toBeTruthy()
      expect(
        screen.getByRole("button", { name: "L3, Toulouse INP" }),
      ).toBeTruthy()
      await act(() => i18n.changeLanguage("en"))
    },
  )

  it("falls back to placeholders for an empty name and a personal (no-school) calendar", async () => {
    mockUseUserCalendars.mockReturnValue([
      calendar({ id: "cal-2", name: "", schoolName: undefined }),
    ])
    await render(<UserCalendarsScreen />)
    expect(
      screen.getByRole("button", { name: "My timetable, Personal calendar" }),
    ).toBeTruthy()
  })

  it.each(["", "   "])(
    "treats a blank school name (%j) as a personal calendar",
    async (schoolName) => {
      mockUseUserCalendars.mockReturnValue([
        calendar({ id: "cal-5", name: "", schoolName }),
      ])
      await render(<UserCalendarsScreen />)
      expect(
        screen.getByRole("button", {
          name: "My timetable, Personal calendar",
        }),
      ).toBeTruthy()
    },
  )

  // The measured production case (TIM-274): the previous `name || placeholder`
  // passed whitespace straight through and rendered a blank label.
  it("falls back for a whitespace-only name and trims a padded one", async () => {
    mockUseUserCalendars.mockReturnValue([
      calendar({ id: "cal-3", name: "   " }),
      calendar({ id: "cal-4", name: "  L3 Informatique  " }),
    ])
    await render(<UserCalendarsScreen />)
    expect(screen.getByText("My timetable")).toBeTruthy()
    expect(screen.getByText("L3 Informatique")).toBeTruthy()
  })

  it("routes the iOS header add action to school selection", async () => {
    await render(<UserCalendarsScreen />)
    const options = headerOptions()
    const [add] = options.unstable_headerRightItems?.() ?? []
    expect(add?.identifier).toBe("user-calendars-add")
    add?.onPress()
    expect(mockPush).toHaveBeenCalledWith(schoolSelection)
    expect(options.headerBackButtonDisplayMode).toBe("minimal")
    expect(screen.queryByTestId("user-calendars-add")).toBeNull()
  })

  describe("on Android", () => {
    usePlatform("android")

    it("adds through a Material FAB instead of a header item", async () => {
      mockUseUserCalendars.mockReturnValue([calendar()])
      await render(<UserCalendarsScreen />)

      expect(headerOptions().unstable_headerRightItems).toBeUndefined()
      expect(screen.getByLabelText("Add a calendar")).toBeTruthy()
      await fireEvent.press(screen.getByTestId("user-calendars-add"))
      expect(mockPush).toHaveBeenCalledWith(schoolSelection)
    })

    it("keeps the FAB on the empty state", async () => {
      await render(<UserCalendarsScreen />)
      expect(screen.getByText("No calendars yet")).toBeTruthy()
      expect(screen.getByTestId("user-calendars-add")).toBeTruthy()
    })
  })
})
