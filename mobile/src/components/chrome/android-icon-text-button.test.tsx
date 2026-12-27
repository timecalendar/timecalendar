import { fireEvent, render } from "@testing-library/react-native"

import { usePlatform } from "@/test-support/platform"
import { Colors } from "@/theme"
import { composite, contrastFloorRatio, contrastRatio } from "@/theme/contrast"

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
    expect(button.props.colors).toEqual({
      contentColor: "#onSecondaryContainer",
    })
    await fireEvent.press(button)
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  // Material draws a touch in the color of the words, at 10% or 12% by its version.
  it.each([
    ["light", Colors.light.background],
    ["dark", Colors.dark.backgroundElement],
  ] as const)(
    "is easy to read on a picked answer while a finger is on it, in %s",
    (scheme, ground) => {
      const words = Colors[scheme].onPrimarySoft
      const picked = composite(Colors[scheme].primarySoft, ground)
      expect(
        contrastRatio(words, composite(`${words}1F`, picked)),
      ).toBeGreaterThanOrEqual(contrastFloorRatio.body)
    },
  )
})
