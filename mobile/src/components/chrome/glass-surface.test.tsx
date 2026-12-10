import { act, render } from "@testing-library/react-native"
import { isLiquidGlassAvailable } from "expo-glass-effect"
import { AccessibilityInfo, StyleSheet, Text } from "react-native"

import { usePlatform } from "@/test-support/platform"
import { Colors, Elevation } from "@/theme"

import { GlassSurface } from "./glass-surface"

jest.mock("expo-glass-effect", () => {
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native")
  return {
    GlassView: (props: object) => <View {...props} testID="glass-view" />,
    isLiquidGlassAvailable: jest.fn(() => true),
  }
})

const glassAvailable = jest.mocked(isLiquidGlassAvailable)

function surface() {
  return (
    <GlassSurface
      testID="surface"
      glassEffectStyle="regular"
      style={{ flex: 1 }}
    >
      <Text>content</Text>
    </GlassSurface>
  )
}

describe("GlassSurface", () => {
  usePlatform("ios")

  beforeEach(() => {
    glassAvailable.mockReturnValue(true)
    jest
      .spyOn(AccessibilityInfo, "isReduceTransparencyEnabled")
      .mockResolvedValue(false)
  })

  it("draws Liquid Glass when it is available", async () => {
    const view = await render(surface())
    expect(view.getByTestId("glass-view").props.glassEffectStyle).toBe(
      "regular",
    )
  })

  it("draws an opaque raised surface when glass is unavailable", async () => {
    glassAvailable.mockReturnValue(false)
    const view = await render(surface())
    expect(view.queryByTestId("glass-view")).toBeNull()
    const style = StyleSheet.flatten(view.getByTestId("surface").props.style)
    expect(style).toMatchObject({
      backgroundColor: Colors.light.surfaceGrouped,
      borderColor: Colors.light.separator,
      boxShadow: Elevation.raised.light,
      flex: 1,
    })
    expect(view.getByTestId("surface").props.glassEffectStyle).toBeUndefined()
    expect(view.getByText("content")).toBeOnTheScreen()
  })

  it("falls back to the opaque surface under Reduce Transparency", async () => {
    jest
      .spyOn(AccessibilityInfo, "isReduceTransparencyEnabled")
      .mockResolvedValue(true)
    const view = await render(surface())
    await act(async () => {})
    expect(view.queryByTestId("glass-view")).toBeNull()
    expect(
      StyleSheet.flatten(view.getByTestId("surface").props.style)
        .backgroundColor,
    ).toBe(Colors.light.surfaceGrouped)
  })
})
