import { fireEvent, render } from "@testing-library/react-native"
import type { ComponentProps } from "react"

import { usePlatform } from "@/test-support/platform"

import { AndroidSelectField } from "./android-select-field"

const select = jest.fn()
beforeEach(() => jest.clearAllMocks())

type Props = ComponentProps<typeof AndroidSelectField<"week" | "month">>

const field = (props: Partial<Props> = {}) => (
  <AndroidSelectField
    label="Unit"
    value="week"
    options={[
      { value: "week", label: "weeks" },
      { value: "month", label: "months" },
    ]}
    onSelect={select}
    testID="unit"
    {...props}
  />
)

describe("AndroidSelectField", () => {
  usePlatform("android")

  it("is one button that reads its name and what is picked", async () => {
    const view = await render(field())
    const button = view.getByRole("button", { name: "Unit, weeks" })
    expect(button).toHaveStyle({ minHeight: 56 })
    await view.rerender(field({ value: "month" }))
    expect(view.getByRole("button", { name: "Unit, months" })).toBeOnTheScreen()
  })

  it("marks the picked line of its menu and gives the one that is pressed", async () => {
    const view = await render(field())
    await fireEvent.press(view.getByTestId("unit"))
    expect(view.getByTestId("menu-action-week")).toBeSelected()
    expect(view.getByTestId("menu-action-month")).not.toBeSelected()
    await fireEvent.press(view.getByTestId("menu-action-month"))
    expect(select.mock.calls).toEqual([["month"]])
  })
})
