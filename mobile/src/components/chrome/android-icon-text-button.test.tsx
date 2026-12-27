import { fireEvent, render } from "@testing-library/react-native"

import { usePlatform } from "@/test-support/platform"

import { AndroidIconTextButtonContent } from "./android-icon-text-button"

describe("the action under a field", () => {
  usePlatform("android")

  it("is one button of 48 dp with the name that it shows", async () => {
    const onPress = jest.fn()
    const view = await render(
      <AndroidIconTextButtonContent
        icon="today"
        label="Jusqu’au dernier cours, le 18 déc. 2026"
        onPress={onPress}
        testID="action"
      />,
    )
    const button = view.getByRole("button", {
      name: "Jusqu’au dernier cours, le 18 déc. 2026",
    })
    expect(button).toBe(view.getByTestId("action"))
    expect(button.props.minSize).toEqual({ minHeight: 48 })
    await fireEvent.press(button)
    expect(onPress).toHaveBeenCalledTimes(1)
  })
})
