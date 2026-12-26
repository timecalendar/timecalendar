import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react-native"
import { fromZonedTime } from "date-fns-tz"
import * as Localization from "expo-localization"
import { StyleSheet, Text } from "react-native"

import { haptics } from "@/design"
import {
  type PersonalEvent,
  usePersonalEvents,
} from "@/features/personal-events/data"
import { usePersonalEventEdit } from "@/features/personal-events/edits/use-personal-event-edit"
import { setTimezonePreference, SETTINGS_KEYS } from "@/features/settings/prefs"
import i18n from "@/i18n"
import { remove } from "@/storage"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock, typeInSearchBar } from "@/test-support/stack-toolbar"
import { inSeries } from "@/test-support/weekly-series"
import { Layout, PageRhythm, resolveResponsiveLayout } from "@/theme"

import { PersonalEventsList } from "./personal-events-list"

// Rows come from a mocked usePersonalEvents and copy from the real i18n tree.
// The iOS header item is asserted through Stack.Screen options because the
// navigator chrome is outside the rendered tree.
jest.mock("@/features/personal-events/data", () => ({
  ...jest.requireActual<object>("@/features/personal-events/data"),
  usePersonalEvents: jest.fn(),
}))

const mockPush = jest.fn()
const mockScreenOptions = jest.fn()
/** The question has its own test. */
const mockStart = jest.fn()
jest.mock("@/features/personal-events/edits/use-personal-event-edit", () => ({
  usePersonalEventEdit: jest.fn(),
}))

jest.mock("expo-router", () => ({
  router: { push: (href: string) => mockPush(href) },
  Stack: {
    ...jest.requireActual("@/test-support/stack-toolbar").mockStack,
    Screen: ({ options }: { options?: unknown }) => {
      mockScreenOptions(options)
      return null
    },
  },
}))

/** About the height of a row with a title and a date. */
const ROW_HEIGHT = 72

const PHONE = { width: 390, height: 844 }

/** Does the work of the phone: it tells the list where each cell is. Without a
 * height, the list believes that all its cells fit on the screen. */
async function layOutCells() {
  const [content] = screen.getByTestId("personal-events-list").children
  if (content === undefined || typeof content === "string")
    throw new Error("The list has no content")
  let y = 0
  for (const cell of content.children) {
    if (typeof cell === "string") continue
    if (cell.props.onLayout === undefined) {
      // The empty space that stands for the rows that are not mounted.
      y += Number(StyleSheet.flatten(cell.props.style).height)
      continue
    }
    await fireEvent(cell, "layout", {
      nativeEvent: {
        layout: { x: 0, y, width: PHONE.width, height: ROW_HEIGHT },
      },
    })
    y += ROW_HEIGHT
  }
}

type HeaderOptions = {
  unstable_headerRightItems?: () => {
    identifier: string
    accessibilityLabel: string
    onPress: () => void
  }[]
}

const headerOptions = () =>
  mockScreenOptions.mock.lastCall?.[0] as HeaderOptions

const mockUsePersonalEvents = usePersonalEvents as jest.MockedFunction<
  typeof usePersonalEvents
>

describe("PersonalEventsList", () => {
  beforeEach(() => {
    mockPush.mockClear()
    mockScreenOptions.mockClear()
    mockStart.mockReset().mockResolvedValue("saved")
    jest.mocked(usePersonalEventEdit).mockReturnValue({
      start: mockStart,
      question: <Text>which dates?</Text>,
      failure: null,
    })
  })

  afterEach(async () => {
    stackToolbarMock.reset()
    try {
      await cleanup()
    } finally {
      remove(SETTINGS_KEYS.timezone)
    }
  })

  it("shows the empty state title and caption within the readable lane", async () => {
    mockUsePersonalEvents.mockReturnValue([])
    const { getByText, getByTestId } = await render(<PersonalEventsList />)

    expect(getByText("No personal events")).toBeTruthy()
    expect(
      getByText(
        "Add appointments, revision sessions or reminders that aren’t in your timetable.",
      ),
    ).toBeTruthy()
    expect(getByTestId("personal-events-list")).toHaveProp(
      "contentInsetAdjustmentBehavior",
      "never",
    )

    const owner = getByTestId("personal-events-responsive-owner")
    for (const width of [390, 600, 768, 800, 834, 1024]) {
      await fireEvent(owner, "layout", {
        nativeEvent: { layout: { width, height: 0 } },
      })
      const metrics = resolveResponsiveLayout(width, "standard")
      const style = StyleSheet.flatten(
        getByTestId("personal-events-list").props.contentContainerStyle,
      )
      expect(style.maxWidth).toBe(
        (metrics.maxContentWidth ?? 0) + 2 * metrics.gutter,
      )
      expect(style.paddingHorizontal).toBe(metrics.gutter)
    }
  })

  it("keeps an old id apart from the name of a date of a series", async () => {
    const consoleError = jest.spyOn(console, "error").mockReturnValue()
    const event = {
      color: "#E91E63",
      startsAt: new Date("2027-01-03T10:00:00.000Z"),
      endsAt: new Date("2027-01-03T11:00:00.000Z"),
      exportedAt: new Date("2027-01-01T09:00:00.000Z"),
      location: undefined,
      description: undefined,
    }
    mockUsePersonalEvents.mockReturnValue([
      { ...event, uid: " 2027-01-03 s", title: "Old id" },
      { ...event, uid: "s", day: "2027-01-03", title: "Series" },
    ])
    const { getByText } = await render(<PersonalEventsList />)

    expect(getByText("Old id")).toBeTruthy()
    expect(getByText("Series")).toBeTruthy()
    expect(consoleError).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })

  describe("on iOS", () => {
    usePlatform("ios")

    it("adds through a header item and renders no in-content control", async () => {
      mockUsePersonalEvents.mockReturnValue([])
      const { getByTestId, queryByTestId } = await render(
        <PersonalEventsList />,
      )

      const items = headerOptions().unstable_headerRightItems?.() ?? []
      expect(items).toHaveLength(1)
      const [add] = items
      expect(add?.identifier).toBe("personal-events-add")
      expect(add?.accessibilityLabel).toBe("Add event")
      add?.onPress()
      expect(mockPush).toHaveBeenCalledWith("/personal-event-form")
      expect(queryByTestId("personal-events-add")).toBeNull()
      expect(
        StyleSheet.flatten(
          getByTestId("personal-events-list").props.contentContainerStyle,
        ).paddingBottom,
      ).not.toBe(Layout.fabClearance)
    })
  })

  describe("on Android", () => {
    usePlatform("android")

    it("adds through a FAB on the empty state and clears it at the list end", async () => {
      mockUsePersonalEvents.mockReturnValue([])
      const { getByLabelText, getByTestId } = await render(
        <PersonalEventsList />,
      )

      expect(headerOptions().unstable_headerRightItems).toBeUndefined()
      expect(getByLabelText("Add event")).toBeTruthy()
      await fireEvent.press(getByTestId("personal-events-add"))
      expect(mockPush).toHaveBeenCalledWith("/personal-event-form")
      expect(
        StyleSheet.flatten(
          getByTestId("personal-events-list").props.contentContainerStyle,
        ).paddingBottom,
      ).toBe(Layout.fabClearance)
    })
  })

  describe("in French", () => {
    beforeEach(() => i18n.changeLanguage("fr"))
    afterEach(() => i18n.changeLanguage("en"))

    it("writes the first of a month with its rank", async () => {
      setTimezonePreference("Europe/Paris")
      mockUsePersonalEvents.mockReturnValue([
        {
          uid: "u1",
          title: "Lunch",
          color: "#E91E63",
          startsAt: new Date("2030-01-01T10:00:00.000Z"),
          endsAt: new Date("2030-01-01T11:00:00.000Z"),
          exportedAt: new Date("2030-01-01T09:00:00.000Z"),
          location: undefined,
          description: undefined,
        },
      ])
      const { getByText } = await render(<PersonalEventsList />)
      expect(
        getByText("mardi 1er janvier 2030, 11:00 – 12:00"),
      ).toBeOnTheScreen()
    })
  })

  it("renders a row per event with title and an accessible edit label", async () => {
    mockUsePersonalEvents.mockReturnValue([
      {
        uid: "u1",
        title: "Lunch",
        color: "#E91E63",
        startsAt: new Date("2030-01-01T10:00:00.000Z"),
        endsAt: new Date("2030-01-01T11:00:00.000Z"),
        exportedAt: new Date("2030-01-01T09:00:00.000Z"),
        location: "Office",
        description: undefined,
      },
    ])
    const { getByText, getByTestId, queryByTestId } = await render(
      <PersonalEventsList />,
    )

    expect(getByText("Lunch")).toBeTruthy()
    expect(getByText("Office")).toBeTruthy()
    const row = getByTestId("personal-event-row-u1")
    expect(row.props.accessibilityRole).toBe("button")
    // The label is the bare title (matchable cross-platform); the edit affordance
    // is the hint.
    expect(row.props.accessibilityLabel).toBe("Lunch")
    expect(row.props.accessibilityHint).toBe("Opens the event to edit")
    expect(queryByTestId("personal-event-row-u1-color")).toBeNull()
    const dot = getByTestId("personal-event-row-u1-color", {
      includeHiddenElements: true,
    })
    expect(StyleSheet.flatten(dot.props.style)).toMatchObject({
      backgroundColor: "#E91E63",
      width: 16,
    })
    expect(dot.props.accessibilityElementsHidden).toBe(true)
    await fireEvent.press(row)
    expect(mockPush).toHaveBeenCalledWith("/personal-event-form?uid=u1")
    expect(getByTestId("personal-events-list")).toHaveProp(
      "contentInsetAdjustmentBehavior",
      "automatic",
    )
  })

  it("renders a 14:00 wall-clock entry as 14:00 under a worldwide display zone", async () => {
    // The D6 round-trip proof: an event created at 14:00 Kathmandu wall clock
    // (stored as its instant) reads back 14:00 in the list when the display
    // zone is the explicit Asia/Kathmandu preference — machine-TZ-independent.
    setTimezonePreference("Asia/Kathmandu")
    const startsAt = fromZonedTime("2030-01-01T14:00:00", "Asia/Kathmandu")
    const endsAt = fromZonedTime("2030-01-01T15:00:00", "Asia/Kathmandu")
    mockUsePersonalEvents.mockReturnValue([
      {
        uid: "u1",
        title: "Lunch",
        color: "#E91E63",
        startsAt,
        endsAt,
        exportedAt: startsAt,
        location: undefined,
        description: undefined,
      },
    ])
    const { getByText } = await render(<PersonalEventsList />)

    // One date, then the time range: the day is not repeated on both ends.
    expect(getByText("Tuesday, January 1st, 2030, 14:00 – 15:00")).toBeTruthy()
  })

  it("renders 12-hour ranges on a 12-hour device", async () => {
    const spy = jest.spyOn(Localization, "useCalendars").mockReturnValue([
      {
        calendar: "gregory",
        uses24hourClock: false,
        firstWeekday: 1,
        timeZone: null,
      },
    ] as unknown as ReturnType<typeof Localization.useCalendars>)
    try {
      setTimezonePreference("Asia/Kathmandu")
      const startsAt = fromZonedTime("2030-01-01T14:00:00", "Asia/Kathmandu")
      const endsAt = fromZonedTime("2030-01-01T15:00:00", "Asia/Kathmandu")
      mockUsePersonalEvents.mockReturnValue([
        {
          uid: "u1",
          title: "Lunch",
          color: "#E91E63",
          startsAt,
          endsAt,
          exportedAt: startsAt,
          location: undefined,
          description: undefined,
        },
      ])
      const { getByText } = await render(<PersonalEventsList />)

      expect(
        getByText("Tuesday, January 1st, 2030, 2:00 PM – 3:00 PM"),
      ).toBeTruthy()
    } finally {
      spy.mockRestore()
    }
  })

  describe("sections, search and row actions", () => {
    const event = (
      uid: string,
      title: string,
      startsAt: string,
      overrides: Partial<PersonalEvent> = {},
    ): PersonalEvent => ({
      uid,
      title,
      color: "#E91E63",
      startsAt: new Date(startsAt),
      endsAt: new Date(new Date(startsAt).getTime() + 3_600_000),
      exportedAt: new Date(startsAt),
      location: undefined,
      description: undefined,
      ...overrides,
    })

    beforeEach(() => {
      mockUsePersonalEvents.mockReturnValue([
        event("future-late", "Dentist", "2099-03-01T10:00:00.000Z"),
        event("future-soon", "Gym", "2099-01-01T10:00:00.000Z", {
          location: "Downtown club",
        }),
        event("past-old", "Old party", "2001-01-01T10:00:00.000Z"),
        event("past-recent", "Concert", "2010-01-01T10:00:00.000Z", {
          description: "Front row seats",
        }),
      ])
    })

    it("groups upcoming soonest first and past most recent first", async () => {
      await render(<PersonalEventsList />)
      expect(screen.getByRole("header", { name: "Upcoming" })).toBeTruthy()
      expect(screen.getByRole("header", { name: "Past" })).toBeTruthy()
      const texts = screen
        .getAllByText(/^(Upcoming|Past|Gym|Dentist|Concert|Old party)$/)
        .map(({ children }) => children.join(""))
      expect(texts).toEqual([
        "Upcoming",
        "Gym",
        "Dentist",
        "Past",
        "Concert",
        "Old party",
      ])
    })

    it("draws each section as one card, and the same gap after each", async () => {
      await render(<PersonalEventsList />)
      const corners = (uid: string) => {
        const row = screen.getByTestId(`personal-event-row-${uid}`)
        const { borderTopLeftRadius, borderBottomLeftRadius } =
          StyleSheet.flatten(row.parent?.props.style)
        return [Boolean(borderTopLeftRadius), Boolean(borderBottomLeftRadius)]
      }
      expect(corners("future-soon")).toEqual([true, false])
      expect(corners("future-late")).toEqual([false, true])
      expect(corners("past-recent")).toEqual([true, false])
      expect(corners("past-old")).toEqual([false, true])
      for (const section of ["upcoming", "past"])
        expect(
          screen.getByTestId(`personal-events-${section}-end`),
        ).toHaveStyle({ height: PageRhythm.sectionGap })
    })

    it.each(["header", "footer"])(
      "removes a deleted event whose old id is %s, a name of the list itself",
      async (oldId) => {
        const before = event("before", "Before", "2010-01-03T10:00:00.000Z")
        const old = event(oldId, "Old id", "2010-01-02T10:00:00.000Z")
        const after = event("after", "After", "2010-01-01T10:00:00.000Z")
        const consoleError = jest.spyOn(console, "error").mockReturnValue()
        mockUsePersonalEvents.mockReturnValue([before, old, after])
        const { rerender } = await render(<PersonalEventsList />)
        expect(screen.getByText("Old id")).toBeTruthy()

        mockUsePersonalEvents.mockReturnValue([before, after])
        await rerender(<PersonalEventsList />)
        expect(screen.queryByText("Old id")).toBeNull()
        expect(consoleError).not.toHaveBeenCalled()

        mockUsePersonalEvents.mockReturnValue([before, old, after])
        await rerender(<PersonalEventsList />)
        await act(() => typeInSearchBar("after"))
        expect(screen.getByText("After")).toBeTruthy()
        expect(screen.queryByText("Old id")).toBeNull()
        consoleError.mockRestore()
      },
    )

    it("mounts a limited number of rows out of 2,000, and reads nothing again on a scroll", async () => {
      const many = Array.from({ length: 2000 }, (_, index) =>
        event(
          `event-${index}`,
          `Event ${index}`,
          new Date(Date.UTC(2010, 0, 1 + index)).toISOString(),
        ),
      )
      mockUsePersonalEvents.mockReturnValue(many)
      await render(<PersonalEventsList />)
      const rows = () => screen.getAllByTestId(/^personal-event-row-event-\d+$/)
      expect(rows().length).toBeLessThan(100)
      expect(screen.getByText("Event 1999")).toBeTruthy()

      const list = screen.getByTestId("personal-events-list")
      const reads = mockUsePersonalEvents.mock.calls.length
      await fireEvent(list, "layout", {
        nativeEvent: { layout: { x: 0, y: 0, ...PHONE } },
      })
      const height = 2000 * ROW_HEIGHT
      await fireEvent(list, "contentSizeChange", PHONE.width, height)
      await layOutCells()
      const scrollTo = async (y: number) => {
        await fireEvent.scroll(list, {
          nativeEvent: {
            contentOffset: { x: 0, y },
            contentSize: { width: PHONE.width, height },
            layoutMeasurement: PHONE,
          },
        })
      }

      await scrollTo(1000 * ROW_HEIGHT)
      expect(await screen.findByText("Event 1000")).toBeTruthy()
      expect(screen.queryByText("Event 1500")).toBeNull()
      expect(screen.queryByText("Event 0")).toBeNull()
      expect(rows().length).toBeLessThan(400)
      await layOutCells()

      await scrollTo(height - PHONE.height)
      expect(await screen.findByText("Event 0")).toBeTruthy()
      expect(screen.queryByText("Event 1000")).toBeNull()
      expect(rows().length).toBeLessThan(400)
      expect(mockUsePersonalEvents).toHaveBeenCalledTimes(reads)
    })

    describe("a series", () => {
      const showSeries = (values = {}) => {
        mockUsePersonalEvents.mockReturnValue([
          event("weekly", "Basketball", "2099-01-01T10:00:00.000Z", {
            day: "2099-01-01",
            location: "Gym",
            series: inSeries(values),
          }),
        ])
        return render(<PersonalEventsList />)
      }

      it("is there once with its rule, and is edited at its next date", async () => {
        await showSeries()
        expect(
          screen.getByText("Every Thursday until Dec 17, 2026"),
        ).toBeOnTheScreen()
        expect(screen.getByText("Gym")).toBeOnTheScreen()
        const row = screen.getByRole("button", { name: "Basketball, repeats" })
        expect(row.props.accessibilityHint).toBe("Opens the event to edit")
        await fireEvent.press(row)
        expect(mockPush).toHaveBeenCalledWith(
          "/personal-event-form?uid=weekly&day=2099-01-01",
        )
        await fireEvent(row, "accessibilityAction", {
          nativeEvent: { actionName: "delete" },
        })
        expect(mockStart).toHaveBeenCalledWith(
          expect.objectContaining({
            date: expect.objectContaining({ uid: "weekly", day: "2099-01-01" }),
          }),
        )
      })

      it("opens its details when this version cannot read its rule", async () => {
        await showSeries({ rule: null })
        const row = screen.getByRole("button", { name: "Basketball, repeats" })
        expect(row.props.accessibilityHint).toBe("View details")
        expect(row.props.accessibilityActions ?? []).toEqual([])
        expect(screen.queryByText("Delete event")).toBeNull()
        await fireEvent.press(row)
        expect(mockPush).toHaveBeenCalledWith(
          "/event-details/weekly?day=2099-01-01",
        )
      })
    })

    it("searches title, location and description", async () => {
      await render(<PersonalEventsList />)
      expect(stackToolbarMock.searchBar?.placeholder).toBe(
        "Search personal events",
      )
      await act(() => typeInSearchBar("downtown"))
      expect(screen.getByText("Gym")).toBeTruthy()
      expect(screen.queryByText("Dentist")).toBeNull()
      expect(screen.queryByText("Past")).toBeNull()

      await act(() => typeInSearchBar("FRONT ROW"))
      expect(screen.getByText("Concert")).toBeTruthy()
      expect(screen.queryByText("Upcoming")).toBeNull()

      await act(() => typeInSearchBar("nothing matches"))
      expect(screen.getByText("No matching events")).toBeTruthy()
    })

    it("opens the editor from the Edit swipe action", async () => {
      await render(<PersonalEventsList />)
      await fireEvent.press(
        screen.getByTestId("personal-event-swipe-future-soon-edit", {
          includeHiddenElements: true,
        }),
      )
      expect(mockPush).toHaveBeenCalledWith(
        "/personal-event-form?uid=future-soon",
      )
    })

    const pressSwipeDelete = () =>
      fireEvent.press(
        screen.getByTestId("personal-event-swipe-future-soon-delete", {
          includeHiddenElements: true,
        }),
      )

    it.each([
      ["saved", 1, 0],
      ["cancelled", 0, 0],
      ["failed", 0, 1],
      ["changed", 0, 1],
    ])(
      "asks from the swipe action, and is felt: %s",
      async (outcome, successes, errors) => {
        const warning = jest.spyOn(haptics, "warning")
        const success = jest.spyOn(haptics, "success")
        const error = jest.spyOn(haptics, "error")
        mockStart.mockResolvedValue(outcome)
        await render(<PersonalEventsList />)
        expect(screen.getByText("which dates?")).toBeOnTheScreen()
        await pressSwipeDelete()
        expect(mockStart).toHaveBeenCalledWith({
          date: expect.objectContaining({ uid: "future-soon" }),
          title: "Gym",
          edit: { do: "delete" },
        })
        expect(warning).toHaveBeenCalledTimes(1)
        expect(success).toHaveBeenCalledTimes(successes)
        expect(error).toHaveBeenCalledTimes(errors)
        for (const spy of [warning, success, error]) spy.mockRestore()
      },
    )

    it("says that the event could not be deleted", async () => {
      jest.mocked(usePersonalEventEdit).mockReturnValue({
        start: mockStart,
        question: null,
        failure: { deed: "remove", reason: "failed" },
      })
      await render(<PersonalEventsList />)
      expect(
        screen.getByTestId("personal-events-delete-error"),
      ).toBeOnTheScreen()
    })

    it("exposes Edit and Delete as row accessibility actions", async () => {
      await render(<PersonalEventsList />)
      const row = screen.getByTestId("personal-event-row-future-soon")
      expect(row.props.accessibilityActions).toEqual([
        { name: "edit", label: "Edit" },
        { name: "delete", label: "Delete" },
      ])
      await fireEvent(row, "accessibilityAction", {
        nativeEvent: { actionName: "delete" },
      })
      expect(mockStart).toHaveBeenCalledTimes(1)
    })

    describe("on iOS", () => {
      usePlatform("ios")

      it("gives the context menu and row explicit full width so SwiftUI does not collapse rows", async () => {
        await render(<PersonalEventsList />)
        expect(
          StyleSheet.flatten(
            screen.getByTestId("personal-event-menu-past-old").props.style,
          ),
        ).toMatchObject({ width: "100%" })
        expect(
          StyleSheet.flatten(
            screen.getByTestId("personal-event-row-past-old").parent?.props
              .style,
          ),
        ).toMatchObject({ width: "100%" })
      })

      it("offers Edit and Delete from the long-press context menu", async () => {
        await render(<PersonalEventsList />)
        await fireEvent(
          screen.getByTestId("personal-event-row-past-old"),
          "longPress",
        )
        await fireEvent.press(screen.getByTestId("menu-action-edit"))
        expect(mockPush).toHaveBeenCalledWith(
          "/personal-event-form?uid=past-old",
        )
        expect(mockPush).toHaveBeenCalledTimes(1)
      })
    })
  })

  it("offers an Add personal event action on the empty state", async () => {
    mockUsePersonalEvents.mockReturnValue([])
    await render(<PersonalEventsList />)
    expect(stackToolbarMock.searchBar).toBeNull()
    expect(
      screen.getByTestId("personal-events-empty-symbol", {
        includeHiddenElements: true,
      }),
    ).toBeTruthy()
    await fireEvent.press(
      screen.getByRole("button", { name: "Add personal event" }),
    )
    expect(mockPush).toHaveBeenCalledWith("/personal-event-form")
  })
})
