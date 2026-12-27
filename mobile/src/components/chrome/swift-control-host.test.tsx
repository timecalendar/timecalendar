import { render } from "@testing-library/react-native"
import type { ReactElement } from "react"

import { usePlatform } from "@/test-support/platform"

import { DateTimePicker } from "./date-time-picker"
import { IosMenuRow } from "./ios-menu-row"
import { IosStepper } from "./ios-stepper"
import { SegmentedControl } from "./segmented-control"

const controls: [string, ReactElement][] = [
  [
    "a row with a menu",
    <IosMenuRow
      key="menu"
      label="Repeat"
      valueLabel="Never"
      value="never"
      groups={[[{ value: "never", label: "Never" }]]}
      onPick={jest.fn()}
      testID="menu"
    />,
  ],
  [
    "the buttons of a number",
    <IosStepper
      key="stepper"
      label="Number of times"
      valueLabel="10 times"
      value={10}
      onChange={jest.fn()}
      min={2}
      max={99}
      testID="stepper"
    />,
  ],
  [
    "a choice in segments",
    <SegmentedControl
      key="segments"
      options={[{ value: "all", label: "All", testID: "all" }]}
      selectedValue="all"
      onValueChange={jest.fn()}
      accessibilityLabel="Filter"
      testID="swiftui-host"
    />,
  ],
  [
    "a date",
    <DateTimePicker
      key="date"
      value={new Date(2026, 9, 15)}
      alignment="trailing"
    />,
  ],
]

// Only what the iPhone is asked: no test draws SwiftUI. What the safe area does to a
// control under the title bar shows on an iPhone alone.
describe("a SwiftUI control among React Native views", () => {
  usePlatform("ios")

  it.each(controls)("keeps %s out of the safe area", async (_, control) => {
    const view = await render(control)
    expect(view.getByTestId("swiftui-host").props.ignoreSafeArea).toBe("all")
  })
})
