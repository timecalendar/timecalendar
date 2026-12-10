import { fireEvent, render } from "@testing-library/react-native"
import type { ReactNode } from "react"
import { AccessibilityInfo, StyleSheet } from "react-native"
import { SafeAreaProvider } from "react-native-safe-area-context"

import { usePlatform } from "@/test-support/platform"
import { Colors, Spacing } from "@/theme"

import { UndoBanner } from "./undo-banner"

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 34 },
}

function wrapper({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={metrics}>{children}</SafeAreaProvider>
  )
}

beforeEach(() => {
  jest
    .spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
    .mockImplementation(() => {})
})
afterEach(() => jest.restoreAllMocks())

describe.each(["ios", "android"] as const)("UndoBanner on %s", (platform) => {
  usePlatform(platform)

  it("speaks the message and runs the undo", async () => {
    const undo = jest.fn()
    const view = await render(
      <UndoBanner
        message="Event hidden"
        action={{ label: "Undo", onPress: undo }}
        testID="banner"
      />,
      { wrapper },
    )
    const message = view.getByTestId("banner-message")
    if (platform === "ios") {
      expect(
        AccessibilityInfo.announceForAccessibilityWithOptions,
      ).toHaveBeenCalledWith("Event hidden", { queue: true })
    } else {
      expect(message.props.accessibilityLiveRegion).toBe("polite")
    }
    await fireEvent.press(view.getByRole("button", { name: "Undo" }))
    expect(undo).toHaveBeenCalledTimes(1)
  })

  it("floats above the bottom safe area by default and flows inline on request", async () => {
    const view = await render(<UndoBanner message="Saved" testID="banner" />, {
      wrapper,
    })
    expect(
      StyleSheet.flatten(view.getByTestId("banner").props.style),
    ).toMatchObject({ position: "absolute", bottom: 34 + Spacing.three })
    expect(view.queryByRole("button")).toBeNull()
    await view.rerender(
      <UndoBanner message="Saved" placement="inline" testID="banner" />,
    )
    expect(
      StyleSheet.flatten(view.getByTestId("banner").props.style)?.position,
    ).toBeUndefined()
  })

  it("marks a danger banner as an alert in the destructive tone", async () => {
    const view = await render(
      <UndoBanner message="Could not delete" tone="danger" testID="banner" />,
      { wrapper },
    )
    expect(view.getByRole("alert")).toHaveStyle({
      color: Colors.light.destructive,
    })
  })
})
