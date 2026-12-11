import { fireEvent, render, within } from "@testing-library/react-native"
import { StyleSheet } from "react-native"

import { usePlatform } from "@/test-support/platform"
import { Colors } from "@/theme"

import { type FilterChipItem, FilterChipRow } from "./filter-chip-row"

let mockScheme: "light" | "dark" = "light"
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))

afterEach(() => {
  mockScheme = "light"
})

function chips(onPress = jest.fn()): FilterChipItem[] {
  return [
    { label: "All", selected: false, testID: "chip-all", onPress },
    {
      label: "Upcoming",
      selected: true,
      testID: "chip-upcoming",
      onPress,
      accessibilityHint: "Shows only upcoming events",
    },
  ]
}

const renderRow = (onPress = jest.fn()) =>
  render(
    <FilterChipRow
      chips={chips(onPress)}
      accessibilityLabel="Filters"
      contentInset={16}
      testID="chips"
    />,
  )

describe("FilterChipRow on ios", () => {
  usePlatform("ios")

  it("renders capsule toggle buttons carrying their checked state", async () => {
    const onPress = jest.fn()
    const view = await renderRow(onPress)
    const upcoming = view.getByTestId("chip-upcoming")
    expect(upcoming.props.accessibilityRole).toBe("togglebutton")
    expect(upcoming.props.accessibilityState).toEqual({ checked: true })
    expect(upcoming.props.accessibilityHint).toBe("Shows only upcoming events")
    expect(view.getByTestId("chip-all").props.accessibilityState).toEqual({
      checked: false,
    })
    expect(within(upcoming).getByText("Upcoming")).toBeTruthy()
    fireEvent.press(view.getByTestId("chip-all"))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it("draws the selected capsule on the brand wash", async () => {
    mockScheme = "dark"
    const view = await renderRow()
    expect(
      StyleSheet.flatten(
        within(view.getByTestId("chip-upcoming")).getByText("Upcoming").props
          .style,
      ).color,
    ).toBe(Colors.dark.onPrimarySoft)
    expect(
      StyleSheet.flatten(
        within(view.getByTestId("chip-all")).getByText("All").props.style,
      ).color,
    ).toBe(Colors.dark.text)
  })

  it("names the scrolling group", async () => {
    const view = await renderRow()
    expect(view.getByTestId("chips").props.accessibilityLabel).toBe("Filters")
  })
})

describe("FilterChipRow on android", () => {
  usePlatform("android")

  it("renders Material filter chips with checked semantics", async () => {
    const onPress = jest.fn()
    const view = await renderRow(onPress)
    const upcoming = view.getByTestId("chip-upcoming")
    expect(upcoming.props.accessibilityRole).toBe("checkbox")
    expect(upcoming.props.accessibilityState).toEqual({ checked: true })
    expect(within(upcoming).getByTestId("compose-icon")).toBeTruthy()
    expect(
      within(view.getByTestId("chip-all")).queryByTestId("compose-icon"),
    ).toBeNull()
    fireEvent.press(upcoming)
    expect(onPress).toHaveBeenCalledTimes(1)
  })
})
