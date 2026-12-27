import { act, render, screen } from "@testing-library/react-native"
import { createRef } from "react"
import { Platform, StyleSheet, View, type ViewInstance } from "react-native"

import { usePlatform } from "@/test-support/platform"
import { Colors } from "@/theme"

import { FrostedSurface } from "./frosted-surface"

describe("FrostedSurface", () => {
  usePlatform("android")

  it.each([
    ["opaque", 30, Colors.light.surfaceSheet, []],
    [
      "a blur of the page",
      31,
      Colors.light.tabBarFrost,
      ["dimezisBlurViewSdk31Plus"],
    ],
  ])("is %s on Android API %i", async (_, api, color, methods) => {
    const version = jest.spyOn(Platform, "Version", "get").mockReturnValue(api)
    const target = createRef<ViewInstance>()
    await render(
      <FrostedSurface blurTarget={target} width={300} height={64}>
        <View />
      </FrostedSurface>,
    )
    // The blur turns on in the next frame.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    version.mockRestore()

    const blurs = screen.container.queryAll(
      (node) => "blurTarget" in node.props,
    )
    expect(blurs.map(({ props }) => props.blurMethod as string)).toEqual(
      methods,
    )
    for (const blur of blurs) expect(blur.props.blurTarget).toBe(target)
    expect(
      StyleSheet.flatten(screen.getByTestId("frosted-surface-fill").props.style)
        .backgroundColor,
    ).toBe(color)
  })
})
