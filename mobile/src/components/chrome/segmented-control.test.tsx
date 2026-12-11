import { fireEvent, render, within } from "@testing-library/react-native"

import { usePlatform } from "@/test-support/platform"

import {
  SegmentedControl,
  type SegmentedControlOption,
} from "./segmented-control"

type Filter = "all" | "tasks" | "exams"

const options: SegmentedControlOption<Filter>[] = [
  { value: "all", label: "All", testID: "seg-all" },
  { value: "tasks", label: "Tasks 6", testID: "seg-tasks" },
  { value: "exams", label: "Exams 3", testID: "seg-exams" },
]

const renderControl = (onValueChange = jest.fn()) =>
  render(
    <SegmentedControl
      options={options}
      selectedValue="all"
      onValueChange={onValueChange}
      accessibilityLabel="Filter"
      testID="seg"
    />,
  )

describe("SegmentedControl on ios", () => {
  usePlatform("ios")

  it("renders the SwiftUI segmented picker, one segment per option", async () => {
    const onValueChange = jest.fn()
    const view = await renderControl(onValueChange)
    const picker = within(view.getByTestId("seg")).getByLabelText("Filter")
    expect(picker.props.pickerStyle).toBe("segmented")
    expect(view.getByTestId("seg-all").props.accessibilityState).toEqual({
      selected: true,
    })
    expect(view.getByTestId("seg-exams").props.accessibilityState).toEqual({
      selected: false,
    })
    expect(
      within(view.getByTestId("seg-tasks")).getByText("Tasks 6"),
    ).toBeTruthy()

    fireEvent.press(view.getByTestId("seg-exams"))
    expect(onValueChange).toHaveBeenCalledWith("exams")
  })

  it("sizes the host to the control's height and stretches it across the lane", async () => {
    const view = await renderControl()
    const host = view.getByTestId("seg")
    expect(host.props.matchContents).toEqual({ vertical: true })
  })
})

describe("SegmentedControl on android", () => {
  usePlatform("android")

  it("renders Material single-choice segmented buttons", async () => {
    const onValueChange = jest.fn()
    const view = await renderControl(onValueChange)
    expect(view.getByTestId("seg").props.modifierTypes).toContain(
      "fillMaxWidth",
    )
    const tasks = view.getByTestId("seg-tasks")
    expect(tasks.props.accessibilityRole).toBe("radio")
    expect(tasks.props.accessibilityState).toEqual({ selected: false })
    expect(view.getByTestId("seg-all").props.accessibilityState).toEqual({
      selected: true,
    })
    expect(within(tasks).getByText("Tasks 6")).toBeTruthy()

    fireEvent.press(tasks)
    expect(onValueChange).toHaveBeenCalledWith("tasks")
  })
})
