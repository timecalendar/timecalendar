import { fireEvent, render } from "@testing-library/react-native"
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  type ViewStyle,
} from "react-native"
import { SafeAreaInsetsContext } from "react-native-safe-area-context"

import { usePlatform } from "@/test-support/platform"
import { Layout, Spacing } from "@/theme"

import { TabBarOverlay } from "./tab-bar-overlay"

const fill = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }

async function renderOverlay(
  props: { reservesFloatingAction?: boolean } = {},
  bottom = 0,
) {
  const onPress = jest.fn()
  const view = await render(
    <SafeAreaInsetsContext.Provider
      value={{ top: 0, right: 0, bottom, left: 0 }}
    >
      <TabBarOverlay testID="lane" {...props}>
        <Pressable accessibilityRole="button" onPress={onPress}>
          <Text>Import</Text>
        </Pressable>
      </TabBarOverlay>
    </SafeAreaInsetsContext.Provider>,
  )
  return { view, onPress }
}

describe("TabBarOverlay on ios", () => {
  usePlatform("ios")

  it("insets by the screen's native safe area, tab bar included", async () => {
    const { view, onPress } = await renderOverlay({
      reservesFloatingAction: true,
    })
    const lane = view.getByTestId("lane")

    // react-native-screens' SafeAreaView pads by the screen's own bottom
    // inset (tab bar + home indicator); nothing is hard-coded here.
    expect(lane.props.edges).toMatchObject({ bottom: true, top: false })
    expect(lane.props.pointerEvents).toBe("box-none")
    expect(StyleSheet.flatten(lane.props.style)).toMatchObject(fill)
    // No FAB on iOS: the reservation does not lift the content.
    const stack = lane.children[0] as unknown as {
      props: { style: StyleProp<ViewStyle> }
    }
    expect(StyleSheet.flatten(stack.props.style)).toMatchObject({
      paddingBottom: Spacing.two,
    })

    await fireEvent.press(view.getByRole("button", { name: "Import" }))
    expect(onPress).toHaveBeenCalledTimes(1)
  })
})

describe("TabBarOverlay on android", () => {
  usePlatform("android")

  it("rests just above the page's bottom edge and gesture bar", async () => {
    const { view } = await renderOverlay({}, 24)
    const lane = view.getByTestId("lane")

    expect(lane.props.pointerEvents).toBe("box-none")
    expect(StyleSheet.flatten(lane.props.style)).toMatchObject({
      ...fill,
      justifyContent: "flex-end",
      paddingBottom: 24 + Spacing.three,
    })
  })

  it("clears the FloatingAction when the page carries one", async () => {
    const { view } = await renderOverlay({ reservesFloatingAction: true }, 24)

    expect(
      StyleSheet.flatten(view.getByTestId("lane").props.style).paddingBottom,
    ).toBe(24 + Layout.fabClearance)
  })
})
