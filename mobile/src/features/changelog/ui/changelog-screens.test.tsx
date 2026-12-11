import { act, fireEvent, render, within } from "@testing-library/react-native"
import { type NativeStackNavigationOptions, router, Stack } from "expo-router"
import { StyleSheet } from "react-native"

import {
  getChangelogSeenVersion,
  setChangelogSeenVersion,
} from "@/features/changelog/store"
import i18n from "@/i18n"
import { usePlatform } from "@/test-support/platform"
import { Colors, TypeRamp } from "@/theme"

import { ChangelogHistoryScreen } from "./changelog-history-screen"
import { ChangelogSheetScreen } from "./changelog-sheet-screen"

jest.mock("expo-router", () => ({
  router: {
    dismiss: jest.fn(),
    canDismiss: jest.fn(() => true),
    replace: jest.fn(),
  },
  Stack: { Screen: jest.fn(() => null) },
}))
jest.mock("@/features/changelog/store", () => ({
  getChangelogSeenVersion: jest.fn(),
  setChangelogSeenVersion: jest.fn(),
}))

const mockGetSeen = getChangelogSeenVersion as jest.Mock
const mockSetSeen = setChangelogSeenVersion as jest.Mock
const mockDismiss = router.dismiss as jest.Mock
const mockCanDismiss = router.canDismiss as jest.Mock
const mockReplace = router.replace as jest.Mock
const mockStackScreen = Stack.Screen as unknown as jest.Mock
const screenOptions = () =>
  mockStackScreen.mock.lastCall?.[0].options as NativeStackNavigationOptions

beforeEach(async () => {
  jest.clearAllMocks()
  mockStackScreen.mockClear()
  mockGetSeen.mockReturnValue(3)
  mockCanDismiss.mockReturnValue(true)
  await i18n.changeLanguage("en")
})

describe("Changelog screens", () => {
  it.each([390, 768, 1024])(
    "uses one readable lane for history content at %ipx",
    async (width) => {
      const view = await render(<ChangelogHistoryScreen />)
      await act(() =>
        fireEvent(view.getByTestId("changelog-safe-area"), "layout", {
          nativeEvent: { layout: { width, height: 0, x: 0, y: 0 } },
        }),
      )
      expect(
        StyleSheet.flatten(
          view.getByTestId("changelog-responsive-content").props.style,
        ),
      ).toMatchObject({
        maxWidth: width < 600 ? 688 : 768,
        paddingHorizontal: width < 600 ? 24 : 64,
      })
      await view.unmount()
    },
  )

  it("renders the shared newest-first history content in English", async () => {
    const view = await render(<ChangelogHistoryScreen />)
    expect(view.getByText("Version 4.0").props.accessibilityRole).toBe("header")
    expect(view.getByText("New design")).toBeTruthy()
    expect(view.getByText("Faster calendar")).toBeTruthy()
    expect(view.getByText("Native navigation")).toBeTruthy()
    // On iOS a page that scrolls under the header leaves the bottom inset to
    // its self-insetting scroll view (RootPage, 03fc15ca).
    expect(view.getByTestId("changelog-safe-area").props.edges).toEqual({
      top: "off",
      left: "additive",
      right: "additive",
      bottom: "off",
    })
    expect(screenOptions().title).toBe("What’s new")
    expect(mockSetSeen).not.toHaveBeenCalled()
    await view.unmount()
  })

  it("renders complete French copy through the same content", async () => {
    await i18n.changeLanguage("fr")
    const view = await render(<ChangelogHistoryScreen />)
    expect(view.getByText("Nouveau design")).toBeTruthy()
    expect(view.getByText("Calendrier plus rapide")).toBeTruthy()
    expect(view.getByText("Navigation native")).toBeTruthy()
    expect(view.queryByText(/changelog\./)).toBeNull()
    await view.unmount()
  })

  it("acknowledges before Continue dismisses and remains idempotent on unmount", async () => {
    const events: string[] = []
    mockSetSeen.mockImplementation(() => events.push("write"))
    mockDismiss.mockImplementation(() => events.push("dismiss"))
    const view = await render(<ChangelogSheetScreen />)

    expect(view.getByText("What’s New in TimeCalendar")).toBeTruthy()
    await fireEvent.press(view.getByTestId("changelog-continue"))
    expect(events).toEqual(["write", "dismiss"])
    await view.unmount()
    expect(mockSetSeen).toHaveBeenCalledTimes(1)
  })

  it("persists on native unmount", async () => {
    const view = await render(<ChangelogSheetScreen />)
    await view.unmount()
    expect(mockSetSeen).toHaveBeenCalledWith(4)
    expect(mockDismiss).not.toHaveBeenCalled()
  })

  // Regression (G3-Mo3): a direct link with nothing unseen showed an empty
  // sheet, and a double acknowledgement dismissed twice.
  it("acknowledges and closes at once when nothing is unseen", async () => {
    mockGetSeen.mockReturnValue(4)
    const view = await render(<ChangelogSheetScreen />)
    expect(view.queryByTestId("changelog-sheet-item-0")).toBeNull()
    expect(mockSetSeen).toHaveBeenCalledWith(4)
    expect(mockDismiss).toHaveBeenCalledTimes(1)
  })

  it("replaces with the tabs when the sheet is the only route", async () => {
    mockGetSeen.mockReturnValue(4)
    mockCanDismiss.mockReturnValue(false)
    await render(<ChangelogSheetScreen />)
    expect(mockDismiss).not.toHaveBeenCalled()
    expect(mockReplace).toHaveBeenCalledWith("/")
  })

  it("dismisses once when Continue fires twice", async () => {
    const view = await render(<ChangelogSheetScreen />)
    await fireEvent.press(view.getByTestId("changelog-continue"))
    await fireEvent.press(view.getByTestId("changelog-continue"))
    expect(mockDismiss).toHaveBeenCalledTimes(1)
  })
})

describe.each(["ios", "android"] as const)(
  "Changelog release list on %s",
  (platform) => {
    usePlatform(platform)
    const ios = platform === "ios"

    it("titles each release like a list section", async () => {
      const view = await render(<ChangelogHistoryScreen />)
      const title = view.getByRole("header", { name: "Version 4.0" })
      expect(title.props.testID).toBe("changelog-release-4-title")
      expect(StyleSheet.flatten(title.props.style)).toMatchObject({
        fontSize: TypeRamp[ios ? "footnote" : "label"].style.fontSize,
        color: ios ? Colors.light.textSecondary : Colors.light.actionText,
      })
      await view.unmount()
    })

    it("marks the newest release as current", async () => {
      const view = await render(<ChangelogHistoryScreen />)
      expect(
        view.getByTestId("changelog-release-4-current-label"),
      ).toHaveTextContent("Current")
      await view.unmount()
    })

    it("lists each item as a static row in catalog order", async () => {
      const view = await render(<ChangelogHistoryScreen />)
      const release = view.getByTestId("changelog-release-4")
      expect(within(release).queryAllByRole("button")).toHaveLength(0)
      const names = [0, 1, 2].map((index) => {
        const row = view.getByTestId(`changelog-release-4-item-${index}`)
        expect(row.props.accessibilityRole).toBeUndefined()
        return within(row)
          .getAllByLabelText(/, /)
          .map((node) => node.props.accessibilityLabel as string)[0]
      })
      expect(names).toEqual([
        `New design, ${i18n.t("changelog.item.design.subtitle")}`,
        `Faster calendar, ${i18n.t("changelog.item.speed.subtitle")}`,
        `Native navigation, ${i18n.t("changelog.item.native.subtitle")}`,
      ])
      expect(view.queryByTestId("changelog-release-4-item-3")).toBeNull()
      await view.unmount()
    })
  },
)

describe.each(["ios", "android"] as const)(
  "Changelog what's new sheet on %s",
  (platform) => {
    usePlatform(platform)

    it("hides the bar and keeps one Continue as the only action", async () => {
      const view = await render(<ChangelogSheetScreen />)
      expect(screenOptions()).toMatchObject({
        headerShown: false,
        title: "What’s new",
      })
      expect(view.getAllByRole("button")).toHaveLength(1)
      expect(view.getByTestId("changelog-continue")).toHaveProp(
        "accessibilityHint",
        "Continues to the app and marks this version as seen",
      )
      expect(
        view.getByRole("header", { name: "What’s New in TimeCalendar" }),
      ).toBeTruthy()
      expect(
        StyleSheet.flatten(
          view.getByTestId("changelog-sheet-title").props.style,
        ),
      ).toMatchObject({ textAlign: "center" })
    })

    it("reads each feature as one editorial row in catalog order", async () => {
      const view = await render(<ChangelogSheetScreen />)
      expect(
        [0, 1, 2].map(
          (index) =>
            view.getByTestId(`changelog-sheet-item-${index}`).props
              .accessibilityLabel,
        ),
      ).toEqual([
        `New design, ${i18n.t("changelog.item.design.subtitle")}`,
        `Faster calendar, ${i18n.t("changelog.item.speed.subtitle")}`,
        `Native navigation, ${i18n.t("changelog.item.native.subtitle")}`,
      ])
      expect(view.queryByText("Version 4.0")).toBeNull()
    })
  },
)
