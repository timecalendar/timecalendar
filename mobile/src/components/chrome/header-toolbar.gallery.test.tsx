import { fireEvent } from "@testing-library/react-native"

import { renderStory } from "@/test-support/gallery"
import { renderHeaderSide } from "@/test-support/header-actions"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock } from "@/test-support/stack-toolbar"

import * as fixture from "./header-toolbar.gallery"

jest.mock("expo-router", () => ({
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

afterEach(() => stackToolbarMock.reset())

describe("header toolbar stories on ios", () => {
  usePlatform("ios")

  it("runs a menu action", async () => {
    const view = await renderStory(fixture.ActionAndMenu)
    await fireEvent.press(view.getByRole("menuitem", { name: "Share" }))
    expect(view.getByTestId("gallery-header-toolbar-last")).toHaveTextContent(
      "Share",
    )
  })
})

describe("header toolbar stories on android", () => {
  usePlatform("android")

  it("opens the dropdown and runs Delete", async () => {
    const view = await renderStory(fixture.Menu)
    const bar = await renderHeaderSide(stackToolbarMock.screenOptions, "right")
    await fireEvent.press(bar.getByTestId("gallery-header-toolbar-more"))
    await fireEvent.press(bar.getByTestId("gallery-header-toolbar-more-delete"))
    expect(view.getByTestId("gallery-header-toolbar-last")).toHaveTextContent(
      "Delete",
    )
  })
})
