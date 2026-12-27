import { fireEvent } from "@testing-library/react-native"

import { renderStory } from "@/test-support/gallery"
import { usePlatform } from "@/test-support/platform"

import * as fixture from "./ios-stepper.gallery"

describe("the buttons of a number on iPhone", () => {
  usePlatform("ios")

  it("say the name and the number with its unit, and change it one by one", async () => {
    const view = await renderStory(fixture.Default)
    const stepper = () => view.getByRole("adjustable")
    const unit = () => stepper().props.accessibilityValue.text
    const press = (actionName: string) =>
      fireEvent(stepper(), "accessibilityAction", {
        nativeEvent: { actionName },
      })
    expect(stepper().props.testID).toBe("gallery-ios-stepper")
    // The name is there once: a second one would come after a comma.
    expect(stepper().props.accessibilityLabel).toMatch(/^N[^,]+$/u)
    expect(unit()).toMatch(/^10 /u)
    await press("increment")
    expect(unit()).toMatch(/^11 /u)
    await press("decrement")
    await press("decrement")
    expect(unit()).toMatch(/^9 /u)
  })
})
