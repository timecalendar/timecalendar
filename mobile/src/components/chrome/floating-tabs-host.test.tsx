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
  "onBegin" | "onStart" | "onUpdate" | "onEnd" | "onFinalize",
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
    expect(onSelect).toHaveBeenLastCalledWith(2, false)
    expect(onReselectHome).not.toHaveBeenCalled()
    await screen.rerender(host(2, 24))
    await screen.rerender(host(0, 24))

    await act(async () => gesture("tap").onEnd({ x: middle(0) }, true))
    expect(onSelect).toHaveBeenLastCalledWith(0, true)
    expect(onReselectHome).toHaveBeenCalledTimes(1)
  })

  it.each(["tap", "slide"] as const)(
    "goes back to the open tab with a %s made before the page of the first tap comes",
    async (name) => {
      await render(host(0, 24))
      await act(async () => gesture("tap").onEnd({ x: middle(1) }, true))
      await act(async () => gesture(name).onEnd({ x: middle(0) }, true))
      expect(onSelect.mock.calls).toEqual([
        [1, false],
        [0, false],
      ])
      expect(onReselectHome).not.toHaveBeenCalled()
    },
  )

  it("opens the tab that TalkBack or a keyboard clicks", async () => {
    await render(host(0, 24))
    await fireEvent(screen.getByTestId("tab-calendar"), "click")
    expect(onSelect).toHaveBeenCalledWith(1, false)
  })

  it("ticks at each tab a finger reaches, and opens the one it lifts from", async () => {
    const tick = jest.spyOn(haptics, "segmentTick").mockReturnValue(undefined)
    await render(host(0, 24))
    await act(async () => {
      const slide = gesture("slide")
      slide.onBegin({ x: middle(0) })
      slide.onStart({ x: middle(0) + 5 })
      slide.onUpdate({ x: middle(0) + 5 })
      expect(tick).not.toHaveBeenCalled()
      slide.onUpdate({ x: middle(1) })
      slide.onUpdate({ x: middle(1) + 5 })
      expect(onSelect).not.toHaveBeenCalled()
      // Android gives the last position with the end, not in an update.
      slide.onEnd({ x: middle(2) }, true)
      slide.onFinalize({ x: middle(2) }, true)
    })
    expect(tick).toHaveBeenCalledTimes(2)
    expect(onSelect.mock.calls).toEqual([[2, false]])
    tick.mockRestore()
  })

  it("does not tick for a finger that stays on a closed tab", async () => {
    const tick = jest.spyOn(haptics, "segmentTick").mockReturnValue(undefined)
    await render(host(0, 24))
    await act(async () => {
      const slide = gesture("slide")
      slide.onBegin({ x: middle(2) })
      slide.onStart({ x: middle(2) + 5 })
      slide.onUpdate({ x: middle(2) + 10 })
      slide.onEnd({ x: middle(2) + 10 }, true)
    })
    expect(tick).not.toHaveBeenCalled()
    expect(onSelect.mock.calls).toEqual([[2, false]])
    tick.mockRestore()
  })

  it("ticks when the slide is recognised in the next tab already", async () => {
    const tick = jest.spyOn(haptics, "segmentTick").mockReturnValue(undefined)
    await render(host(0, 24))
    const edge = (middle(0) + middle(1)) / 2
    await act(async () => {
      gesture("slide").onBegin({ x: edge - 4 })
      gesture("slide").onStart({ x: edge + 4 })
    })
    expect(tick).toHaveBeenCalledTimes(1)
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

  describe("the highlight", () => {
    beforeEach(() => jest.useFakeTimers())
    afterEach(() => jest.useRealTimers())

    const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms))
    const tap = (index: number) =>
      act(async () => {
        gesture("tap").onEnd({ x: middle(index) }, true)
        // From the UI thread to JavaScript.
        jest.advanceTimersByTime(1)
      })
    /** The tab drawn as selected. The mocked styles are read at a render, so the
     * bar moves by one point to get one. */
    const highlighted = async (openTab: number) => {
      await screen.rerender(host(openTab, 25))
      return TABS.filter(
        ({ testID }) =>
          StyleSheet.flatten(
            screen.getByTestId(`${testID}-selected`).props.style,
          ).opacity === 1,
      ).map(({ key }) => key)
    }

    it("stays on the second of two quick taps when the page of the first comes", async () => {
      await render(host(0, 24))
      await tap(1)
      await tap(2)
      await screen.rerender(host(1, 24))
      expect(await highlighted(1)).toEqual(["settings"])
      await screen.rerender(host(2, 24))
      await pass(2_000)
      expect(await highlighted(2)).toEqual(["settings"])
    })

    it("joins the open tab when another page won over the one of the tap", async () => {
      await render(host(0, 24))
      await tap(2)
      await screen.rerender(host(1, 24))
      await pass(2_000)
      expect(await highlighted(1)).toEqual(["calendar"])
      await screen.rerender(host(0, 24))
      expect(await highlighted(0)).toEqual(["home"])
    })

    it("follows the page that comes right after the open tab is chosen again", async () => {
      await render(host(1, 24))
      await tap(1)
      await screen.rerender(host(0, 24))
      expect(await highlighted(0)).toEqual(["home"])
    })

    it("returns when no page comes", async () => {
      await render(host(0, 24))
      await tap(2)
      expect(await highlighted(0)).toEqual(["settings"])
      await screen.rerender(host(0, 24))
      await pass(2_000)
      expect(await highlighted(0)).toEqual(["home"])
    })
  })
})

it("is narrower than the screen, and keeps room for each label", () => {
  expect(floatingTabBarWidth(412, 3)).toBe(306)
  expect(floatingTabBarWidth(360, 3)).toBe(260)
  expect(floatingTabBarWidth(320, 3)).toBe(260)
  expect(floatingTabBarWidth(599, 3)).toBe(346)
})
