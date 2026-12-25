import { fireEvent, render, screen } from "@testing-library/react-native"
import type { NativeStackNavigationOptions } from "expo-router"
import { StyleSheet, View } from "react-native"

import { haptics, PaneProvider } from "@/design"
import {
  headerBarItems,
  headerMenuItems,
  headerMenuLeaves,
  mergedScreenOptions,
  renderHeaderSide,
} from "@/test-support/header-actions"
import { usePlatform } from "@/test-support/platform"
import { Colors } from "@/theme"

import { CalendarScreenHeader } from "./calendar-screen-header"
import { CalendarViewMenu } from "./calendar-view-menu"
import { calendarMenuActions } from "./calendar-view-menu-actions"

const mockOptions = mergedScreenOptions()
jest.mock("expo-router", () => ({
  Stack: {
    Screen: ({ options }: { options: NativeStackNavigationOptions }) => {
      mockOptions.set(options)
      return null
    },
  },
}))

jest.mock("@/design/haptics", () => ({
  haptics: { selection: jest.fn() },
}))

beforeEach(() => jest.mocked(haptics.selection).mockClear())
afterEach(() => mockOptions.reset())

const header = (
  onToday: (() => void) | undefined,
  {
    view = "agenda",
    onViewChange = jest.fn(),
  }: {
    view?: "day" | "week" | "agenda"
    onViewChange?: (view: "day" | "week" | "agenda") => void
  } = {},
) => (
  <CalendarScreenHeader
    title="June 2026"
    compactTitle="Jun 2026"
    settledTitle="June 2026"
    contextHeading="Week of 15 June"
    pageKey="2026-06-15"
    titleTargetActive={false}
    onTitleTargetChange={jest.fn()}
    view={view}
    onViewChange={onViewChange}
    onToday={onToday}
    onAdd={jest.fn()}
    zoom={null}
    refresh={{ isSyncing: false, onRefresh: jest.fn() }}
  />
)

const renderHeader = (onToday: (() => void) | undefined) =>
  render(header(onToday))

describe("Calendar header on ios", () => {
  usePlatform("ios")

  it("declares Today and Add as native bar items in the label color", async () => {
    await renderHeader(jest.fn())
    expect(
      headerBarItems(mockOptions.get(), "right").map((item) => ({
        identifier: item.identifier,
        icon: item.icon,
        accessibilityLabel: item.accessibilityLabel,
        tintColor: item.tintColor,
      })),
    ).toEqual([
      {
        identifier: "calendar-today",
        icon: { type: "sfSymbol", name: "calendar" },
        accessibilityLabel: "Go to today",
        tintColor: Colors.light.text,
      },
      {
        identifier: "calendar-add",
        icon: { type: "sfSymbol", name: "plus" },
        accessibilityLabel: "Add an event",
        tintColor: Colors.light.text,
      },
    ])
  })

  it("leaves the bar background to iOS 26 Liquid Glass", async () => {
    await renderHeader(jest.fn())
    expect(mockOptions.get().headerStyle).toBeUndefined()
  })

  // The view switcher is a UIBarButtonItem with a UIKit UIMenu, not a SwiftUI
  // MenuView hosted in the navigation bar, whose item taps could be lost and
  // leave the calendar stuck on Day.
  it("declares the view switcher as a native UIMenu bar item, not a hosted view", async () => {
    await render(header(jest.fn(), { view: "day" }))
    const options = mockOptions.get()
    expect(options.headerLeft).toBeUndefined()
    const [menu, ...rest] = headerMenuItems(options, "left")
    expect(rest).toEqual([])
    expect(menu).toMatchObject({
      type: "menu",
      identifier: "calendar-view",
      label: "Day",
      accessibilityLabel: "Calendar view: Day",
      tintColor: Colors.light.text,
      menu: { multiselectable: true },
    })
    expect(menu?.menu.items.map((item) => item.type)).toEqual([
      "submenu",
      "submenu",
    ])
    expect(
      headerMenuLeaves(menu!).map((action) => [action.label, action.state]),
    ).toEqual([
      ["Day", "on"],
      ["Week", "off"],
      ["Agenda", "off"],
      ["Refresh your calendar", undefined],
    ])
  })

  it("switches Day, Week and Agenda from the native menu, through re-renders", async () => {
    const onViewChange = jest.fn()
    const view = await render(header(jest.fn(), { view: "day", onViewChange }))
    const choose = (label: string) => {
      const [menu] = headerMenuItems(mockOptions.get(), "left")
      headerMenuLeaves(menu!)
        .find((action) => action.label === label)!
        .onPress()
    }

    choose("Week")
    expect(onViewChange).toHaveBeenLastCalledWith("week")
    await view.rerender(header(jest.fn(), { view: "week", onViewChange }))
    expect(headerMenuItems(mockOptions.get(), "left")[0]?.label).toBe("Week")

    choose("Agenda")
    await view.rerender(header(jest.fn(), { view: "agenda", onViewChange }))
    choose("Day")
    await view.rerender(header(jest.fn(), { view: "day", onViewChange }))
    choose("Week")

    expect(onViewChange.mock.calls.map(([next]) => next)).toEqual([
      "week",
      "agenda",
      "day",
      "week",
    ])
    expect(haptics.selection).toHaveBeenCalledTimes(4)

    // Picking the current view again is harmless and silent.
    choose("Day")
    expect(onViewChange).toHaveBeenLastCalledWith("day")
    expect(haptics.selection).toHaveBeenCalledTimes(4)
  })

  it("drops Today when the selected date is today", async () => {
    await renderHeader(undefined)
    expect(
      headerBarItems(mockOptions.get(), "right").map((item) => item.identifier),
    ).toEqual(["calendar-add"])
  })
})

describe("Calendar header on android", () => {
  usePlatform("android")

  it("keeps the themed opaque M3 top bar", async () => {
    await renderHeader(jest.fn())
    expect(mockOptions.get().headerStyle).toEqual({
      backgroundColor: Colors.light.background,
    })
  })

  it("renders Today as a Material icon button and leaves Add to the FAB", async () => {
    await renderHeader(jest.fn())
    const view = await renderHeaderSide(mockOptions.get(), "right")
    const today = view.getByRole("button", { name: "Go to today" })
    expect(today.props.testID).toBe("calendar-today")
    expect(today.props.colors).toEqual({ contentColor: Colors.light.text })
    expect(view.queryByTestId("calendar-add")).toBeNull()
  })

  it("clears Today once the selected date is today and keeps the view menu", async () => {
    const view = await renderHeader(jest.fn())
    await view.rerender(header(undefined))
    expect(mockOptions.get().headerRight).toBeUndefined()
    const right = await renderHeaderSide(mockOptions.get(), "right")
    expect(right.queryByTestId("calendar-today")).toBeNull()
    expect(mockOptions.get().headerLeft).toEqual(expect.any(Function))
  })

  it("switches Day, Week and Agenda from the header view menu", async () => {
    const onViewChange = jest.fn()
    await render(header(jest.fn(), { view: "day", onViewChange }))
    expect(headerMenuItems(mockOptions.get(), "left")).toEqual([])
    const left = await renderHeaderSide(mockOptions.get(), "left")
    for (const next of ["week", "agenda", "day"] as const) {
      await fireEvent.press(left.getByTestId("calendar-view"))
      await fireEvent.press(left.getByTestId(`menu-action-${next}`))
    }
    expect(onViewChange.mock.calls.map(([next]) => next)).toEqual([
      "week",
      "agenda",
      "day",
    ])
  })
})

describe.each(["ios", "android"] as const)("Calendar view menu on %s", (os) => {
  usePlatform(os)

  it("draws the view menu chevron as a native glyph, not a rotated border", async () => {
    await render(
      <CalendarViewMenu
        view="week"
        onChange={jest.fn()}
        zoom={null}
        refresh={{ isSyncing: false, onRefresh: jest.fn() }}
      />,
    )
    const chevron = screen.getByTestId("calendar-view-chevron", {
      includeHiddenElements: true,
    })
    expect(StyleSheet.flatten(chevron.props.style)?.transform).toBeUndefined()
    expect(StyleSheet.flatten(chevron.props.style)?.borderColor).toBeUndefined()
  })

  it("switches views with a selection haptic and groups the menu natively", async () => {
    const onChange = jest.fn()
    await render(
      <CalendarViewMenu
        view="week"
        onChange={onChange}
        zoom={null}
        refresh={{ isSyncing: false, onRefresh: jest.fn() }}
      />,
    )
    const actions = calendarMenuActions({
      view: "week",
      labels: { day: "Day", week: "Week", agenda: "Agenda" },
      zoom: null,
      refresh: { isSyncing: false, onRefresh: jest.fn() },
      t: ((key: string) => key) as never,
    })
    expect(actions.map((action) => action.id)).toEqual([
      "section-view",
      "section-refresh",
    ])
    expect(actions[0]?.subactions?.find((a) => a.id === "week")?.state).toBe(
      "on",
    )
    await fireEvent.press(screen.getByTestId("calendar-view"))
    await fireEvent.press(screen.getByTestId("menu-action-agenda"))
    expect(onChange).toHaveBeenCalledWith("agenda")
    expect(haptics.selection).toHaveBeenCalledTimes(1)
  })

  // iOS shrinks an adjustsFontSizeToFit label to nothing inside the header's
  // intrinsic-width slot at the largest accessibility sizes.
  it("keeps the view label at a capped, non-shrinking size", async () => {
    await render(
      <CalendarViewMenu
        view="agenda"
        onChange={jest.fn()}
        zoom={null}
        refresh={{ isSyncing: false, onRefresh: jest.fn() }}
      />,
    )
    const label = screen.getByText("Agenda")
    expect(label.props.adjustsFontSizeToFit).toBeUndefined()
    expect(label.props.maxFontSizeMultiplier).toBe(1.3)
  })
})

describe("Calendar header in pane presentation", () => {
  it("renders PaneHeader instead of Stack.Screen with view menu, actions, and optional slots", async () => {
    const onToday = jest.fn()
    const onAdd = jest.fn()
    const onCompanion = jest.fn()
    await render(
      <PaneProvider presentation="pane" role="main">
        <CalendarScreenHeader
          title="June 2026"
          compactTitle="Jun 2026"
          settledTitle="June 2026"
          contextHeading="Week of 15 June"
          pageKey="2026-06-15"
          titleTargetActive={false}
          onTitleTargetChange={jest.fn()}
          view="week"
          onViewChange={jest.fn()}
          onToday={onToday}
          onAdd={onAdd}
          zoom={null}
          refresh={{ isSyncing: false, onRefresh: jest.fn() }}
          paneLeading={<View testID="sidebar-toggle-slot" />}
          trailingActions={[
            {
              icon: { ios: "checklist", android: "check_circle" },
              accessibilityLabel: "Toggle tasks",
              testID: "calendar-companion-tasks",
              onPress: onCompanion,
            },
          ]}
        />
      </PaneProvider>,
    )

    expect(mockOptions.get()).toEqual({})
    expect(screen.getByTestId("calendar-pane-header")).toBeOnTheScreen()
    expect(screen.getByTestId("sidebar-toggle-slot")).toBeOnTheScreen()
    expect(screen.getByTestId("calendar-view")).toBeOnTheScreen()
    expect(screen.getByRole("header", { name: "June 2026" })).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId("calendar-today"))
    expect(onToday).toHaveBeenCalledTimes(1)
    await fireEvent.press(screen.getByTestId("calendar-add"))
    expect(onAdd).toHaveBeenCalledTimes(1)
    await fireEvent.press(screen.getByTestId("calendar-companion-tasks"))
    expect(onCompanion).toHaveBeenCalledTimes(1)
  })

  it("omits Today in pane presentation when already on today", async () => {
    await render(
      <PaneProvider presentation="pane" role="main">
        {header(undefined)}
      </PaneProvider>,
    )

    expect(mockOptions.get()).toEqual({})
    expect(screen.getByTestId("calendar-pane-header")).toBeOnTheScreen()
    expect(screen.queryByTestId("calendar-today")).toBeNull()
    expect(screen.getByTestId("calendar-add")).toBeOnTheScreen()
  })
})
