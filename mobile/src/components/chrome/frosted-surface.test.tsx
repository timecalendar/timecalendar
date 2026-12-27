import { act, render, screen } from "@testing-library/react-native"
import { createRef } from "react"
import { Platform, StyleSheet, View } from "react-native"

import { usePlatform } from "@/test-support/platform"
import { Colors } from "@/theme"

import { FrostedSurface } from "./frosted-surface"

describe("FrostedSurface", () => {
  usePlatform("android")

  it.each([
    ["opaque", 30, Colors.light.surfaceSheet],
    ["see-through", 31, Colors.light.tabBarFrost],
  ])("is %s on Android API %i", async (_, api, color) => {
    const version = jest.spyOn(Platform, "Version", "get").mockReturnValue(api)
    await render(
      <FrostedSurface blurTarget={createRef()} width={300} height={64}>
        <View />
      </FrostedSurface>,
    )
    // The blur turns on in the next frame.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    version.mockRestore()

    expect(
      StyleSheet.flatten(screen.getByTestId("frosted-surface-fill").props.style)
        .backgroundColor,
    ).toBe(color)
  })
})
