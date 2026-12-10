import { fireEvent } from "@testing-library/react-native"

import { renderStory } from "@/test-support/gallery"
import { renderHeaderSide } from "@/test-support/header-actions"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock } from "@/test-support/stack-toolbar"

import * as fixture from "./sheet-header.gallery"

jest.mock("expo-router", () => ({
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

afterEach(() => stackToolbarMock.reset())

describe("sheet header stories on ios", () => {
  usePlatform("ios")

  it("counts Save from the editor story", async () => {
    const view = await renderStory(fixture.Editor)
    await fireEvent.press(view.getByRole("button", { name: "Save" }))
    expect(view.getByTestId("gallery-sheet-header-last")).toHaveTextContent(
      "Save",
    )
  })

  it("blocks the swipe while saving", async () => {
    await renderStory(fixture.Saving)
    expect(stackToolbarMock.screenOptions.gestureEnabled).toBe(false)
  })
})

describe("sheet header stories on android", () => {
  usePlatform("android")

  it("cancels from the Compose close button", async () => {
    const view = await renderStory(fixture.WithMenu)
    const left = await renderHeaderSide(stackToolbarMock.screenOptions, "left")
    await fireEvent.press(left.getByTestId("gallery-sheet-header-cancel"))
    expect(view.getByTestId("gallery-sheet-header-last")).toHaveTextContent(
      "Cancel",
    )
  })
})
