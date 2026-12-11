import { fireEvent, render } from "@testing-library/react-native"
import { AccessibilityInfo } from "react-native"

import { useColorScheme } from "@/hooks/use-color-scheme"
import { useErrorAnnouncement } from "@/hooks/use-error-announcement"
import { usePlatform } from "@/test-support/platform"
import { Colors, MinTouchTarget, Spacing, TypeRamp } from "@/theme"

import { ErrorNotice, FieldError } from "./error-surfaces"

jest.mock("@/hooks/use-color-scheme", () => ({ useColorScheme: jest.fn() }))
const scheme = jest.mocked(useColorScheme)

beforeEach(() => {
  jest.clearAllMocks()
  scheme.mockReturnValue("light")
  jest
    .spyOn(AccessibilityInfo, "announceForAccessibility")
    .mockImplementation(() => {})
  jest
    .spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
    .mockImplementation(() => {})
})
afterEach(() => jest.restoreAllMocks())

function NativeMessage({ message }: { message?: string }) {
  useErrorAnnouncement(message, { native: true })
  return null
}

describe.each(["ios" as const, "android" as const])(
  "Error surfaces on %s",
  (platform) => {
    usePlatform(platform)

    it("announces a field error once and announces changed messages", async () => {
      const view = await render(
        <FieldError message="Enter a URL" testID="field-error" />,
      )
      const error = view.getByRole("alert", { name: "Enter a URL" })
      expect(error.props.accessibilityLiveRegion).toBe(
        platform === "android" ? "polite" : undefined,
      )
      expect(error).toHaveStyle({ color: Colors.light.error })
      await view.rerender(
        <FieldError message="Enter a URL" testID="field-error" />,
      )
      if (platform === "ios") {
        expect(
          AccessibilityInfo.announceForAccessibilityWithOptions,
        ).toHaveBeenCalledTimes(1)
        expect(
          AccessibilityInfo.announceForAccessibilityWithOptions,
        ).toHaveBeenCalledWith("Enter a URL", { queue: true })
      } else {
        expect(
          AccessibilityInfo.announceForAccessibility,
        ).not.toHaveBeenCalled()
        expect(
          AccessibilityInfo.announceForAccessibilityWithOptions,
        ).not.toHaveBeenCalled()
      }
      await view.rerender(<FieldError message="Use an https URL" />)
      if (platform === "ios")
        expect(
          AccessibilityInfo.announceForAccessibilityWithOptions,
        ).toHaveBeenCalledTimes(2)
      expect(view.getByRole("alert", { name: "Use an https URL" })).toBeTruthy()
    })

    it("announces native host errors explicitly without speaking absent messages", async () => {
      const view = await render(<NativeMessage />)
      expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled()
      expect(
        AccessibilityInfo.announceForAccessibilityWithOptions,
      ).not.toHaveBeenCalled()
      await view.rerender(<NativeMessage message="Save failed" />)
      const announce =
        platform === "ios"
          ? AccessibilityInfo.announceForAccessibilityWithOptions
          : AccessibilityInfo.announceForAccessibility
      expect(announce).toHaveBeenCalledTimes(1)
      await view.rerender(<NativeMessage message="Save failed" />)
      expect(announce).toHaveBeenCalledTimes(1)
    })

    it("keeps an inline notice separate from its one recovery action", async () => {
      const retry = jest.fn()
      const view = await render(
        <ErrorNotice
          title="Could not refresh"
          message="Your saved events are still available."
          action={{ label: "Retry", onPress: retry, testID: "retry" }}
          testID="notice"
        />,
      )
      const title = view.getByRole("header", { name: "Could not refresh" })
      expect(title).toHaveProp(
        "dynamicTypeRamp",
        TypeRamp.sectionTitle.dynamicTypeRamp,
      )
      expect(title).toHaveStyle(TypeRamp.sectionTitle.style)
      expect(
        view.getByRole("alert", {
          name: /Could not refresh.*Your saved events are still available\./,
        }),
      ).toBeTruthy()
      expect(view.getAllByRole("button")).toHaveLength(1)
      expect(view.getByTestId("notice")).toHaveStyle({
        backgroundColor: Colors.light.errorSurface,
        paddingHorizontal: Spacing.three,
        paddingTop: Spacing.three,
        paddingBottom: Spacing.one,
      })
      expect(
        view.getByTestId("notice-icon", { includeHiddenElements: true }),
      ).toBeTruthy()
      expect(
        view.getByText("Your saved events are still available."),
      ).toHaveStyle({
        color: Colors.light.onErrorSurface,
      })
      expect(view.getByTestId("retry")).toHaveStyle({
        minHeight: MinTouchTarget,
        alignSelf: "flex-start",
        marginStart: -Spacing.two,
      })
      // The action shares the notice's on-error ink, never brand pink.
      expect(view.getByText("Retry")).toHaveStyle({
        color: Colors.light.onErrorSurface,
      })
      expect(view.getByText("Retry")).not.toHaveStyle({
        color: Colors.light.actionText,
      })
      await fireEvent.press(view.getByTestId("retry"))
      expect(retry).toHaveBeenCalledTimes(1)
      if (platform === "ios")
        expect(
          AccessibilityInfo.announceForAccessibilityWithOptions,
        ).toHaveBeenCalledWith(
          "Could not refresh. Your saved events are still available.",
          { queue: true },
        )
    })

    it.each([{ busy: true }, { disabled: true }])(
      "blocks the notice action with state %j",
      async (state) => {
        const press = jest.fn()
        const view = await render(
          <ErrorNotice
            message="Failed"
            action={{
              label: "Retry",
              onPress: press,
              testID: "retry",
              ...state,
            }}
          />,
        )
        expect(view.getByTestId("retry")).toBeDisabled()
        if (state.busy)
          expect(
            view.getByTestId("retry-progress", { includeHiddenElements: true }),
          ).toBeTruthy()
        await fireEvent.press(view.getByTestId("retry"))
        expect(press).not.toHaveBeenCalled()
      },
    )

    it("renders a notice link action with a descriptive accessible label", async () => {
      const report = jest.fn()
      const view = await render(
        <ErrorNotice
          message="Import failed"
          action={{
            label: "Report",
            accessibilityLabel: "Report this failed import",
            accessibilityRole: "link",
            onPress: report,
          }}
        />,
      )
      await fireEvent.press(
        view.getByRole("link", { name: "Report this failed import" }),
      )
      expect(report).toHaveBeenCalledTimes(1)
    })

    it("keeps long messages and actions scalable with dark semantic colors", async () => {
      scheme.mockReturnValue("dark")
      const message =
        "An explanatory error message that may wrap across many lines. ".repeat(
          5,
        )
      const view = await render(
        <ErrorNotice compact message={message} testID="notice" />,
      )
      expect(view.getByTestId("notice")).toHaveStyle({
        backgroundColor: Colors.dark.errorSurface,
        paddingHorizontal: Spacing.three,
        paddingTop: Spacing.twoHalf,
        paddingBottom: Spacing.twoHalf,
      })
      expect(view.getByText(message)).toHaveStyle({
        color: Colors.dark.onErrorSurface,
      })
      expect(view.getByText(message)).not.toHaveProp("numberOfLines")
      expect(view.getByText(message).props.allowFontScaling).not.toBe(false)
      expect(view.queryAllByRole("button")).toHaveLength(0)
      await view.rerender(<FieldError message={message} />)
      expect(view.getByText(message)).toHaveStyle({ color: Colors.dark.error })
    })
  },
)
