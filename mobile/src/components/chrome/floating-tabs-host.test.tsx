import { act, fireEvent, render, screen } from "@testing-library/react-native"
import { StyleSheet, Text } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { getByGestureTestId } from "react-native-gesture-handler/jest-utils"
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from "react-native-safe-area-context"

import { haptics } from "@/design/haptics"
import { usePlatform } from "@/test-support/platform"

import {
  useFloatingTabBarCover,
  useTabReselect,
} from "./floating-tab-bar-context"
import {
  FLOATING_TAB_BAR_HEIGHT,
  floatingTabBarWidth,
} from "./floating-tab-bar-size"
import { FloatingTabsHost } from "./floating-tabs-host"

const icon = { outline: {}, filled: {} }
const TABS = ["home", "calendar", "settings"].map((key) => ({
  key,
  label: key,
  icon,
  testID: `tab-${key}`,
}))

const onSelect = jest.fn()
const onReselectHome = jest.fn()

function Page() {
  const cover = useFloatingTabBarCover()
  const { bottom } = useSafeAreaInsets()
  useTabReselect("home", onReselectHome)
  return <Text testID="page">{`${cover} ${bottom}`}</Text>
}

const host = (activeIndex: number, bottom: number) => (
  <GestureHandlerRootView>
    <SafeAreaInsetsContext value={{ top: 0, right: 0, bottom, left: 0 }}>
      <FloatingTabsHost
        tabs={TABS}
        activeIndex={activeIndex}
        onSelect={onSelect}
      >
        <Page />
      </FloatingTabsHost>
    </SafeAreaInsetsContext>
  </GestureHandlerRootView>
)

type Handlers = Record<
  "onStart" | "onUpdate" | "onEnd" | "onFinalize",
  (event: { x: number }, success?: boolean) => void
>
const gesture = (name: "tap" | "slide") =>
  (
    getByGestureTestId(`floating-tab-bar-${name}`) as unknown as {
      handlers: Handlers
    }
  ).handlers

/** The middle of a tab, in the bar. */
const middle = (index: number) => {
  const row = StyleSheet.flatten(screen.getByTestId("tab-home").props.style)
  return 4 + (row.width as number) * (index + 0.5)
}

describe("FloatingTabsHost", () => {
  usePlatform("android")
  beforeEach(() => jest.clearAllMocks())

  it.each([
    ["a gesture bar", 24, 34],
    ["three buttons", 48, 58],
    ["no system bar", 0, 16],
  ])("gives its cover to the pages, above %s", async (_, inset, bottom) => {
    await render(host(0, inset))
    const cover = bottom + FLOATING_TAB_BAR_HEIGHT
    expect(screen.getByTestId("page")).toHaveTextContent(`${cover} ${cover}`)
  })

  it("opens the tab under a tap, and tells the page of a second one", async () => {
    await render(host(0, 24))
    expect(screen.getByRole("tab", { selected: true })).toHaveProp(
      "testID",
      "tab-home",
    )
    await act(async () => gesture("tap").onEnd({ x: middle(2) }, true))
    expect(onSelect).toHaveBeenLastCalledWith(2)
    expect(onReselectHome).not.toHaveBeenCalled()

    await act(async () => gesture("tap").onEnd({ x: middle(0) }, true))
    expect(onReselectHome).toHaveBeenCalledTimes(1)
  })

  it("opens the tab that TalkBack or a keyboard clicks", async () => {
    await render(host(0, 24))
    await fireEvent(screen.getByTestId("tab-calendar"), "click")
    expect(onSelect).toHaveBeenCalledWith(1)
  })

  it("ticks at each tab a finger reaches, and opens the last one once", async () => {
    const tick = jest.spyOn(haptics, "segmentTick").mockReturnValue(undefined)
    await render(host(0, 24))
    await act(async () => {
      const slide = gesture("slide")
      slide.onStart({ x: middle(0) })
      slide.onUpdate({ x: middle(0) + 5 })
      expect(tick).not.toHaveBeenCalled()
      slide.onUpdate({ x: middle(1) })
      slide.onUpdate({ x: middle(1) + 5 })
      slide.onUpdate({ x: middle(2) })
      expect(onSelect).not.toHaveBeenCalled()
      slide.onEnd({ x: middle(2) }, true)
      slide.onFinalize({ x: middle(2) }, true)
    })
    expect(tick).toHaveBeenCalledTimes(2)
    expect(onSelect.mock.calls).toEqual([[2]])
    tick.mockRestore()
  })

  it("opens nothing when the slide comes back or is taken away", async () => {
    await render(host(0, 24))
    await act(async () => {
      const slide = gesture("slide")
      slide.onStart({ x: middle(0) })
      slide.onUpdate({ x: middle(1) })
      slide.onUpdate({ x: middle(0) })
      slide.onEnd({ x: middle(0) }, true)
      slide.onStart({ x: middle(0) })
      slide.onUpdate({ x: middle(2) })
      slide.onEnd({ x: middle(2) }, false)
    })
    expect(onSelect).not.toHaveBeenCalled()
    expect(onReselectHome).not.toHaveBeenCalled()
  })
})

it("is narrower than the screen, and keeps room for each label", () => {
  expect(floatingTabBarWidth(412, 3)).toBe(306)
  expect(floatingTabBarWidth(360, 3)).toBe(260)
  expect(floatingTabBarWidth(320, 3)).toBe(260)
  expect(floatingTabBarWidth(599, 3)).toBe(346)
})
