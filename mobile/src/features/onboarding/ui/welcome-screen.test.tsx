import { act, fireEvent, render, within } from "@testing-library/react-native"
import { type NativeStackNavigationOptions, router, Stack } from "expo-router"
import {
  AccessibilityInfo,
  type EmitterSubscription,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from "react-native"
import { cancelAnimation, withTiming } from "react-native-reanimated"

import { haptics } from "@/design"
import { headerBarItem } from "@/test-support/header-actions"
import {
  Colors,
  MinTouchTarget,
  Motion,
  resolveResponsiveLayout,
  WordmarkMaxFontScale,
} from "@/theme"

import WelcomeScreen from "./welcome-screen"

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Stack: { Screen: jest.fn(() => null) },
}))

let mockFontScale = 1
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 390,
    height: 800,
    scale: 3,
    fontScale: mockFontScale,
  }),
}))

type PagerMock = {
  deferNextTransition: () => void
  setPage: jest.Mock
  setPageWithoutAnimation: jest.Mock
}

const mockPush = router.push as jest.Mock
const mockStackScreen = Stack.Screen as unknown as jest.Mock
// Skip is native header chrome: asserted through the options handed to the
// mocked Stack.Screen, the seam the navigator reads at runtime.
const skipItem = () =>
  headerBarItem(
    mockStackScreen.mock.lastCall?.[0].options as NativeStackNavigationOptions,
    "right",
    "onboarding-skip",
  )
const pagerMock = (
  jest.requireMock("react-native-pager-view") as {
    __pagerMock: PagerMock
  }
).__pagerMock

async function flushMicrotasks(turns = 3): Promise<void> {
  for (let index = 0; index < turns; index += 1) {
    await Promise.resolve()
  }
}

beforeEach(() => {
  mockPush.mockClear()
  mockStackScreen.mockClear()
  jest
    .spyOn(haptics, "selection")
    .mockClear()
    .mockImplementation(() => undefined)
  pagerMock.setPage.mockClear()
  pagerMock.setPageWithoutAnimation.mockClear()
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false)
  jest.mocked(cancelAnimation).mockClear()
  jest.mocked(withTiming).mockClear()
})

afterEach(() => {
  jest.useRealTimers()
  mockFontScale = 1
})

describe("WelcomeScreen", () => {
  it("keeps one compact gutter and readable tablet caps for page and actions", async () => {
    const { getByTestId } = await render(<WelcomeScreen />)
    const owners = [
      getByTestId("onboarding-page-content-welcome"),
      getByTestId("onboarding-footer-content"),
    ]

    for (const width of [390, 1024]) {
      for (const owner of owners) {
        await fireEvent(owner, "layout", {
          nativeEvent: { layout: { width, height: 0, x: 0, y: 0 } },
        })
      }

      const layout = resolveResponsiveLayout(width, "readable")
      expect(layout.contentWidth).toBe(width === 390 ? 342 : 640)
      for (const owner of owners) {
        const content = owner.children[0] as unknown as {
          props: { style: StyleProp<ViewStyle> }
        }
        expect(StyleSheet.flatten(content.props.style)).toMatchObject({
          maxWidth: layout.maxContentWidth! + 2 * layout.gutter,
          paddingHorizontal: layout.gutter,
        })
      }
    }
    await act(flushMicrotasks)
  })

  it("scrolls each page, lets every label wrap and caps the brand title", async () => {
    const { getByTestId, getByText } = await render(<WelcomeScreen />)

    for (const id of ["welcome", "agenda", "notifications"]) {
      const scroll = getByTestId(`onboarding-page-scroll-${id}`)
      expect(
        within(scroll).getByTestId(`onboarding-page-content-${id}`),
      ).toBeTruthy()
      expect(
        StyleSheet.flatten(scroll.props.contentContainerStyle),
      ).toMatchObject({ flexGrow: 1, justifyContent: "center" })
    }
    expect(
      getByText("Welcome to TimeCalendar").props.maxFontSizeMultiplier,
    ).toBe(WordmarkMaxFontScale)
    for (const text of [
      "Welcome to TimeCalendar",
      "See your university timetable",
      "Next",
    ]) {
      const { adjustsFontSizeToFit, numberOfLines } = getByText(text).props
      expect(numberOfLines || Infinity).toBeGreaterThan(2)
      expect(adjustsFontSizeToFit).toBeFalsy()
    }

    await act(flushMicrotasks)
  })

  it("halves the illustration at accessibility text sizes", async () => {
    const view = await render(<WelcomeScreen />)
    const cardHeight = () =>
      StyleSheet.flatten(
        view.getByTestId("onboarding-illustration-welcome", {
          includeHiddenElements: true,
        }).parent!.props.style,
      ).height

    expect(cardHeight()).toBe(200)
    mockFontScale = 3.571
    await view.rerender(<WelcomeScreen />)
    expect(cardHeight()).toBe(100)

    await act(flushMicrotasks)
  })

  it("renders the three localized pages in welcome-first order", async () => {
    const { getAllByRole, getByTestId, getByText } = await render(
      <WelcomeScreen />,
    )

    expect(skipItem()?.label).toBe("Skip")
    expect(
      within(getByTestId("onboarding-next")).getByText("Next"),
    ).toBeTruthy()
    expect(getByTestId("onboarding-next")).toHaveProp(
      "accessibilityRole",
      "button",
    )

    expect(getByText("Welcome to TimeCalendar")).toBeTruthy()
    expect(getByText("See your university timetable")).toBeTruthy()
    expect(getByText("See your schedule")).toBeTruthy()
    expect(
      getByText("Your timetable comes straight from your school"),
    ).toBeTruthy()
    expect(getByText("Get notified")).toBeTruthy()
    expect(
      getByText("Be alerted when a class is added, changed or cancelled"),
    ).toBeTruthy()
    expect(
      getAllByRole("header").map((heading) => heading.props.children),
    ).toEqual(["Welcome to TimeCalendar", "See your schedule", "Get notified"])
    for (const body of [
      "See your university timetable",
      "Your timetable comes straight from your school",
      "Be alerted when a class is added, changed or cancelled",
    ]) {
      expect(getByText(body)).toHaveStyle({ color: Colors.light.textSecondary })
    }

    await act(flushMicrotasks)
  }, 15_000)

  it("updates the controls and grouped indicator from a native swipe event", async () => {
    const { getByTestId, queryByTestId } = await render(<WelcomeScreen />)

    await fireEvent(getByTestId("onboarding-pager"), "pageSelected", {
      nativeEvent: { position: 2 },
    })

    expect(
      getByTestId("onboarding-page-indicator").props.accessibilityLabel,
    ).toBe("Page 3 of 3")
    expect(skipItem()).toBeUndefined()
    expect(queryByTestId("onboarding-next")).toBeNull()
    const cta = getByTestId("onboarding-welcome-cta")
    expect(cta).toHaveProp("accessibilityRole", "button")
    expect(StyleSheet.flatten(cta.props.style)).toMatchObject({
      backgroundColor: Colors.light.primaryStrong,
      alignSelf: "stretch",
    })
    expect(
      StyleSheet.flatten(getByTestId("onboarding-page-indicator-2").props.style)
        .backgroundColor,
    ).toBe(Colors.light.primary)

    await act(flushMicrotasks)
  })

  it("advances both pages through the animated imperative pager API", async () => {
    const { getByTestId, queryByTestId } = await render(<WelcomeScreen />)
    await act(flushMicrotasks)

    await fireEvent.press(getByTestId("onboarding-next"))
    expect(pagerMock.setPage).toHaveBeenLastCalledWith(1)
    expect(
      getByTestId("onboarding-page-indicator").props.accessibilityLabel,
    ).toBe("Page 2 of 3")

    await fireEvent.press(getByTestId("onboarding-next"))
    expect(pagerMock.setPage).toHaveBeenLastCalledWith(2)
    expect(queryByTestId("onboarding-next")).toBeNull()
    expect(skipItem()).toBeUndefined()
  })

  describe("a press on Next before the pager says that it moved", () => {
    const pressNext = async (
      screen: Awaited<ReturnType<typeof render>>,
      { answered }: { answered: boolean },
    ) => {
      if (!answered) pagerMock.deferNextTransition()
      await fireEvent.press(screen.getByTestId("onboarding-next"))
    }
    const pagerSays = (
      screen: Awaited<ReturnType<typeof render>>,
      event: "pageSelected" | "pageScrollStateChanged",
      nativeEvent: object,
    ) =>
      fireEvent(screen.getByTestId("onboarding-pager"), event, { nativeEvent })
    const asked = () => pagerMock.setPage.mock.calls.map(([page]) => page)

    it("goes one page further each time, and never past the last one", async () => {
      const screen = await render(<WelcomeScreen />)
      await act(flushMicrotasks)

      await pressNext(screen, { answered: false })
      await pressNext(screen, { answered: false })
      await pressNext(screen, { answered: false })

      expect(asked()).toEqual([1, 2, 2])
      expect(
        screen.getByTestId("onboarding-page-indicator").props
          .accessibilityLabel,
      ).toBe("Page 1 of 3")
    })

    it("starts again from the page that the pager selects", async () => {
      const screen = await render(<WelcomeScreen />)
      await act(flushMicrotasks)
      await pressNext(screen, { answered: true })
      await pressNext(screen, { answered: false })

      await pagerSays(screen, "pageSelected", { position: 0 })
      await pressNext(screen, { answered: true })

      expect(asked()).toEqual([1, 2, 1])
    })

    // Android selects a page once it has settled: held back on the page where it
    // was, the pager selects nothing.
    it("forgets the page it asked for once a finger holds the pager", async () => {
      const screen = await render(<WelcomeScreen />)
      await act(flushMicrotasks)
      await pressNext(screen, { answered: false })

      await pagerSays(screen, "pageScrollStateChanged", {
        pageScrollState: "dragging",
      })
      await pressNext(screen, { answered: true })

      expect(asked()).toEqual([1, 1])
    })
  })

  it("keeps one footer height on every page so the pager never jumps", async () => {
    const { getByTestId } = await render(<WelcomeScreen />)
    const footerStyle = (testID: string) => {
      const style = StyleSheet.flatten(getByTestId(testID).props.style)
      return {
        minHeight: style.minHeight,
        paddingVertical: style.paddingVertical,
        alignSelf: style.alignSelf,
      }
    }
    const next = footerStyle("onboarding-next")
    expect(next.alignSelf).toBe("stretch")
    expect(next.minHeight).toBeGreaterThanOrEqual(MinTouchTarget)

    await fireEvent(getByTestId("onboarding-pager"), "pageSelected", {
      nativeEvent: { position: 2 },
    })
    expect(footerStyle("onboarding-welcome-cta")).toEqual(next)
    expect(
      StyleSheet.flatten(getByTestId("onboarding-page-indicator").props.style)
        .minHeight,
    ).toBe(MinTouchTarget)

    await act(flushMicrotasks)
  })

  it("plays a selection haptic once per page snap", async () => {
    const { getByTestId } = await render(<WelcomeScreen />)
    const pager = getByTestId("onboarding-pager")

    await fireEvent(pager, "pageSelected", { nativeEvent: { position: 1 } })
    await fireEvent(pager, "pageSelected", { nativeEvent: { position: 1 } })
    expect(haptics.selection).toHaveBeenCalledTimes(1)

    await fireEvent(pager, "pageSelected", { nativeEvent: { position: 2 } })
    expect(haptics.selection).toHaveBeenCalledTimes(2)

    await act(flushMicrotasks)
  })

  it("paints the first frame: no entrance fade and no tinted illustration card", async () => {
    const { getByTestId, queryByTestId } = await render(<WelcomeScreen />)

    expect(queryByTestId("onboarding-welcome-entrance")).toBeNull()
    expect(withTiming).not.toHaveBeenCalledWith(1, expect.anything())
    const frame = StyleSheet.flatten(
      getByTestId("onboarding-illustration-welcome", {
        includeHiddenElements: true,
      }).parent!.props.style,
    )
    expect(frame).not.toHaveProperty("backgroundColor")
    expect(frame).not.toHaveProperty("borderRadius")

    await act(flushMicrotasks)
  })

  it("pushes the school step from Skip and the final CTA", async () => {
    const { getByTestId } = await render(<WelcomeScreen />)

    await act(async () => skipItem()?.onPress())
    expect(mockPush).toHaveBeenLastCalledWith("/onboarding/school")

    await fireEvent(getByTestId("onboarding-pager"), "pageSelected", {
      nativeEvent: { position: 2 },
    })
    await fireEvent.press(getByTestId("onboarding-welcome-cta"))
    expect(mockPush).toHaveBeenLastCalledWith("/onboarding/school")
    expect(mockPush).toHaveBeenCalledTimes(2)

    await act(flushMicrotasks)
  })

  it("groups decorative dots and images behind translated control labels", async () => {
    const { getByRole, getByTestId } = await render(<WelcomeScreen />)

    expect(getByRole("button", { name: "Next page" })).toBeTruthy()
    expect(skipItem()?.accessibilityLabel).toBe(
      "Skip the introduction and choose your school",
    )
    expect(getByTestId("onboarding-page-indicator").props.accessible).toBe(true)
    expect(getByTestId("onboarding-page-indicator-0").props.accessible).toBe(
      false,
    )
    expect(
      getByTestId("onboarding-illustration-welcome", {
        includeHiddenElements: true,
      }).props.accessible,
    ).toBe(false)

    await act(flushMicrotasks)
  })

  it("animates the indicator styles when motion is allowed", async () => {
    jest.useFakeTimers()
    const { getByTestId, rerender } = await render(<WelcomeScreen />)
    await act(flushMicrotasks)
    jest.mocked(withTiming).mockClear()
    await fireEvent.press(getByTestId("onboarding-next"))
    await act(async () => jest.advanceTimersByTime(Motion.fast))
    await rerender(<WelcomeScreen />)

    expect(pagerMock.setPage).toHaveBeenCalledWith(1)
    expect(withTiming).toHaveBeenCalledWith(24, { duration: Motion.fast })
    expect(
      [0, 1, 2].map(
        (index) =>
          StyleSheet.flatten(
            getByTestId(`onboarding-page-indicator-${index}`).props.style,
          ).width,
      ),
    ).toEqual([16, 24, 16])
    expect(
      StyleSheet.flatten(getByTestId("onboarding-page-indicator-1").props.style)
        .backgroundColor,
    ).toBe(Colors.light.primary)
    jest.runOnlyPendingTimers()
  })

  it("snaps paging and decorative styles without timers under reduced motion", async () => {
    jest.useFakeTimers()
    jest
      .mocked(AccessibilityInfo.isReduceMotionEnabled)
      .mockResolvedValueOnce(true)
    const { getByTestId } = await render(<WelcomeScreen />)
    await act(flushMicrotasks)

    await fireEvent.press(getByTestId("onboarding-next"))

    expect(pagerMock.setPageWithoutAnimation).toHaveBeenCalledWith(1)
    expect(pagerMock.setPage).not.toHaveBeenCalled()
    expect(
      StyleSheet.flatten(getByTestId("onboarding-page-indicator-1").props.style)
        .width,
    ).toBe(24)
    expect(withTiming).not.toHaveBeenCalled()
  })

  it("honors preference changes and cleans up animation subscriptions", async () => {
    jest.useFakeTimers()
    let changeListener: ((enabled: boolean) => void) | undefined
    const remove = jest.fn()
    jest
      .mocked(AccessibilityInfo.addEventListener)
      .mockImplementationOnce((_event, listener) => {
        changeListener = listener as unknown as (enabled: boolean) => void
        return { remove } as unknown as EmitterSubscription
      })
    const { getByTestId, unmount } = await render(<WelcomeScreen />)
    await act(flushMicrotasks)
    const cancellationsBeforePreferenceChange =
      jest.mocked(cancelAnimation).mock.calls.length

    await act(async () => changeListener?.(true))
    jest.clearAllTimers()
    await fireEvent.press(getByTestId("onboarding-next"))
    expect(pagerMock.setPageWithoutAnimation).toHaveBeenCalledWith(1)
    expect(jest.mocked(cancelAnimation).mock.calls.length).toBeGreaterThan(
      cancellationsBeforePreferenceChange,
    )
    const cancellationsBeforeUnmount =
      jest.mocked(cancelAnimation).mock.calls.length

    await unmount()
    expect(remove).toHaveBeenCalled()
    expect(jest.mocked(cancelAnimation).mock.calls.length).toBeGreaterThan(
      cancellationsBeforeUnmount,
    )
  })
})
