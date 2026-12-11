import { act, fireEvent, render } from "@testing-library/react-native"
import { StyleSheet, Text, View } from "react-native"

import { usePlatform } from "@/test-support/platform"
import { PageRhythm, Spacing } from "@/theme"

import { KeyboardSafeActionLayout } from "./keyboard-safe-action-layout"

describe.each(["ios" as const, "android" as const])(
  "KeyboardSafeActionLayout on %s",
  (platform) => {
    usePlatform(platform)

    it("keeps scrollable content before a sibling measured action region", async () => {
      const view = await render(
        <KeyboardSafeActionLayout
          testID="form"
          contentContainerStyle={{ paddingTop: 10 }}
          actionContainerStyle={{ paddingBottom: 12 }}
          actions={
            <View testID="action">
              <Text>Save</Text>
            </View>
          }
        >
          <View testID="field">
            <Text>Field</Text>
          </View>
        </KeyboardSafeActionLayout>,
      )
      const content = view.getByTestId("form-content")
      expect(content).toHaveProp("keyboardShouldPersistTaps", "handled")
      expect(view.getByTestId("form").children).toEqual([
        content,
        view.getByTestId("form-actions"),
      ])
      expect(
        StyleSheet.flatten(content.props.contentContainerStyle),
      ).toMatchObject({
        paddingTop: 10,
      })
      expect(StyleSheet.flatten(content.props.style)).toMatchObject({ flex: 1 })
      expect(view.getByTestId("form-actions")).toContainElement(
        view.getByTestId("action"),
      )
      expect(content).toContainElement(view.getByTestId("field"))
      expect(content).not.toContainElement(view.getByTestId("action"))
      expect(
        StyleSheet.flatten(view.getByTestId("form").props.style),
      ).not.toHaveProperty("position", "absolute")
    })

    it("supplies the form rhythm when the caller passes no style", async () => {
      const view = await render(
        <KeyboardSafeActionLayout testID="form" actions={<View />}>
          <View />
        </KeyboardSafeActionLayout>,
      )
      const content = view.getByTestId("form-content")
      expect(
        StyleSheet.flatten(content.props.contentContainerStyle),
      ).toMatchObject({ paddingTop: PageRhythm.contentTop })
      // The form's sections space themselves: a gap would double theirs.
      expect(
        StyleSheet.flatten(content.props.contentContainerStyle),
      ).not.toHaveProperty("gap")
      expect(
        StyleSheet.flatten(content.props.contentContainerStyle),
      ).not.toHaveProperty("justifyContent")
      expect(
        StyleSheet.flatten(view.getByTestId("form-actions").props.style),
      ).toMatchObject({
        gap: Spacing.two,
        paddingTop: Spacing.three,
        paddingBottom: Spacing.four,
      })
      expect(content).toHaveProp("contentInsetAdjustmentBehavior", "automatic")
      expect(content).toHaveProp("alwaysBounceVertical", true)
    })

    it("names the scroller and action region without a root testID", async () => {
      const view = await render(
        <KeyboardSafeActionLayout
          contentTestID="scroller"
          actionsTestID="actions"
          actions={<View />}
        >
          <View />
        </KeyboardSafeActionLayout>,
      )
      expect(view.getByTestId("scroller")).toBeOnTheScreen()
      expect(view.getByTestId("actions")).toBeOnTheScreen()
      expect(view.queryByTestId("undefined-content")).toBeNull()
    })

    it("lets caller styles override one rhythm value and keep the rest", async () => {
      const view = await render(
        <KeyboardSafeActionLayout
          testID="form"
          actionContainerStyle={{ paddingBottom: 12 }}
          actions={<View />}
        >
          <View />
        </KeyboardSafeActionLayout>,
      )
      expect(
        StyleSheet.flatten(view.getByTestId("form-actions").props.style),
      ).toMatchObject({
        gap: Spacing.two,
        paddingTop: Spacing.three,
        paddingBottom: 12,
      })
    })

    it("centres the content and never scrolls it under the header", async () => {
      const view = await render(
        <KeyboardSafeActionLayout
          testID="form"
          contentPlacement="center"
          actions={<View />}
        >
          <View />
        </KeyboardSafeActionLayout>,
      )
      const content = view.getByTestId("form-content")
      expect(
        StyleSheet.flatten(content.props.contentContainerStyle),
      ).toMatchObject({
        flexGrow: 1,
        justifyContent: "center",
        gap: Spacing.three,
      })
      expect(content).toHaveProp("contentInsetAdjustmentBehavior", "never")
      expect(content).toHaveProp("alwaysBounceVertical", false)
    })

    it("keeps the top placement under the header unless told otherwise", async () => {
      const view = await render(
        <KeyboardSafeActionLayout
          testID="form"
          contentPlacement="top"
          scrollsUnderHeader={false}
          actions={<View />}
        >
          <View />
        </KeyboardSafeActionLayout>,
      )
      const content = view.getByTestId("form-content")
      expect(content).toHaveProp("contentInsetAdjustmentBehavior", "never")
      expect(content).toHaveProp("alwaysBounceVertical", false)
    })

    it("rejects scrollsUnderHeader on a centred form at compile time", async () => {
      const view = await render(
        // @ts-expect-error a centred form fills the viewport, so it never scrolls under the header
        <KeyboardSafeActionLayout
          testID="form"
          contentPlacement="center"
          scrollsUnderHeader
          actions={<View />}
        >
          <View />
        </KeyboardSafeActionLayout>,
      )
      expect(view.getByTestId("form-content")).toHaveProp(
        "contentInsetAdjustmentBehavior",
        "never",
      )
    })
  },
)

// react-native-keyboard-controller's Jest mock renders its KeyboardAvoidingView
// as a plain View, so these pin the props handed to the library; the real
// avoidance (the action region riding the keyboard) is a device check.
describe.each(["ios" as const, "android" as const])(
  "KeyboardSafeActionLayout keyboard on %s",
  (platform) => {
    usePlatform(platform)

    it("pads the whole form by the keyboard overlap from its native window position", async () => {
      const view = await render(
        <KeyboardSafeActionLayout testID="form" actions={<View />}>
          <View />
        </KeyboardSafeActionLayout>,
      )
      const owner = view.getByTestId("form")
      expect(owner).toHaveProp("behavior", "padding")
      expect(owner).toHaveProp("automaticOffset", true)
      expect(owner).not.toHaveProp("keyboardVerticalOffset")
      expect(StyleSheet.flatten(owner.props.style)).toMatchObject({ flex: 1 })
    })

    it("measures its readable lane on the keyboard owner's layout", async () => {
      const view = await render(
        <KeyboardSafeActionLayout testID="form" actions={<View />}>
          <View />
        </KeyboardSafeActionLayout>,
      )
      await act(() =>
        fireEvent(view.getByTestId("form"), "layout", {
          nativeEvent: { layout: { width: 1024, height: 600, x: 0, y: 0 } },
        }),
      )
      expect(
        StyleSheet.flatten(view.getByTestId("form-actions").props.style),
      ).toMatchObject({ alignSelf: "center", width: "100%" })
    })
  },
)

describe("KeyboardSafeActionLayout header inset", () => {
  const renderLayout = (scrollsUnderHeader: boolean) =>
    render(
      <KeyboardSafeActionLayout
        testID="form"
        scrollsUnderHeader={scrollsUnderHeader}
        actions={<View />}
      >
        <View />
      </KeyboardSafeActionLayout>,
    )

  it("insets its scroller under the header by default", async () => {
    const content = (
      await render(
        <KeyboardSafeActionLayout testID="form" actions={<View />}>
          <View />
        </KeyboardSafeActionLayout>,
      )
    ).getByTestId("form-content")
    expect(content).toHaveProp("contentInsetAdjustmentBehavior", "automatic")
    expect(content).toHaveProp("alwaysBounceVertical", true)
  })

  it("keeps viewport-filling content still below the header", async () => {
    const content = (await renderLayout(false)).getByTestId("form-content")
    expect(content).toHaveProp("contentInsetAdjustmentBehavior", "never")
    expect(content).toHaveProp("alwaysBounceVertical", false)
  })
})

describe.each([
  ["ios", "interactive"],
  ["android", "on-drag"],
] as const)(
  "KeyboardSafeActionLayout without actions on %s",
  (platform, dismissMode) => {
    usePlatform(platform)

    it("scrolls the focused field above the keyboard in one aware scroller", async () => {
      const view = await render(
        <KeyboardSafeActionLayout testID="editor">
          <View testID="field" />
        </KeyboardSafeActionLayout>,
      )
      const content = view.getByTestId("editor-content")
      expect(content).toHaveProp("keyboardDismissMode", dismissMode)
      expect(content).toHaveProp("keyboardShouldPersistTaps", "handled")
      expect(content).toContainElement(view.getByTestId("field"))
      expect(view.queryByTestId("editor-actions")).toBeNull()
      expect(
        StyleSheet.flatten(content.props.contentContainerStyle),
      ).toMatchObject({ paddingTop: PageRhythm.contentTop })
      expect(
        StyleSheet.flatten(content.props.contentContainerStyle),
      ).not.toHaveProperty("gap")
    })
  },
)
