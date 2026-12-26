import { act, renderHook } from "@testing-library/react-native"
import type { ComponentRef, ReactNode } from "react"
import {
  AccessibilityInfo,
  Keyboard,
  ScrollView,
  type ScrollViewInstance,
  View,
} from "react-native"
import { SafeAreaInsetsContext } from "react-native-safe-area-context"

import { usePlatform } from "@/test-support/platform"

import { KeyboardSafeActionLayout } from "./keyboard-safe-action-layout"
import { type Reveal, useReveal } from "./reveal"

type PartRef = ComponentRef<typeof View>

type Placed = { top: number; height: number }

// A page of 700 points at the top of the window, scrolled by 100.
const PAGE: Placed = { top: 0, height: 700 }
const SCROLLED = 100
const SYSTEM_BAR = 34

const placed = ({ top, height }: Placed) => ({
  measureInWindow: (
    callback: (x: number, y: number, width: number, height: number) => void,
  ) => callback(0, top, 390, height),
})

const scrollTo = jest.mocked(ScrollView.prototype.scrollTo)

let reveal: Reveal

function Bars({ children }: { children: ReactNode }) {
  return (
    <SafeAreaInsetsContext
      value={{ top: 0, left: 0, right: 0, bottom: SYSTEM_BAR }}
    >
      {children}
    </SafeAreaInsetsContext>
  )
}

async function renderForm(actions?: ReactNode) {
  const { result } = await renderHook(useReveal, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <Bars>
        <KeyboardSafeActionLayout testID="form" actions={actions}>
          {children}
        </KeyboardSafeActionLayout>
      </Bars>
    ),
  })
  reveal = result.current
}

async function open(part: Placed, onRevealed?: () => void) {
  await act(async () => {
    reveal(placed(part) as unknown as PartRef, onRevealed)
    await jest.advanceTimersByTimeAsync(0)
  })
}

describe.each(["ios" as const, "android" as const])(
  "a part that opens in a form on %s",
  (platform) => {
    usePlatform(platform)

    beforeEach(() => {
      jest.useFakeTimers()
      scrollTo.mockClear()
      jest
        .mocked(ScrollView.prototype.getNativeScrollRef)
        .mockReturnValue(placed(PAGE) as unknown as ScrollViewInstance)
      jest.mocked(ScrollView.prototype.getInnerViewRef).mockReturnValue(
        placed({
          top: PAGE.top - SCROLLED,
          height: 2000,
        }) as unknown as PartRef,
      )
      jest
        .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
        .mockResolvedValue(false)
      jest.spyOn(Keyboard, "metrics").mockReturnValue(undefined)
    })

    afterEach(() => {
      jest.useRealTimers()
      jest.restoreAllMocks()
    })

    it("scrolls just enough to show the whole part above the system bar", async () => {
      await renderForm()
      await open({ top: 500, height: 300 })
      // 800 + a margin of 24, for a page that ends at 700 - 34.
      expect(scrollTo).toHaveBeenCalledTimes(1)
      expect(scrollTo).toHaveBeenCalledWith({
        y: SCROLLED + 158,
        animated: true,
      })
    })

    it("does not move the page for a part that shows already", async () => {
      await renderForm()
      const onRevealed = jest.fn()
      await open({ top: 100, height: 300 }, onRevealed)
      expect(scrollTo).not.toHaveBeenCalled()
      expect(onRevealed).toHaveBeenCalledTimes(1)
    })

    it("shows the start of a part taller than the page", async () => {
      await renderForm()
      await open({ top: 300, height: 900 })
      expect(scrollTo).toHaveBeenCalledWith({
        y: SCROLLED + 300 - 24,
        animated: true,
      })
    })

    it("stays above a keyboard that lies over the page", async () => {
      jest
        .mocked(Keyboard.metrics)
        .mockReturnValue({ screenX: 0, screenY: 400, width: 390, height: 300 })
      await renderForm()
      await open({ top: 350, height: 100 })
      // The keyboard of Android stands on the navigation bar.
      const covered = platform === "ios" ? 300 : 300 + SYSTEM_BAR
      expect(scrollTo).toHaveBeenCalledWith({
        y: SCROLLED + 450 + 24 - (PAGE.height - covered),
        animated: true,
      })
    })

    it("counts no bar above an action region", async () => {
      await renderForm(<View />)
      await open({ top: 500, height: 300 })
      expect(scrollTo).toHaveBeenCalledWith({
        y: SCROLLED + 124,
        animated: true,
      })
    })

    it("says that the part shows once the page is still", async () => {
      await renderForm()
      const onRevealed = jest.fn()
      await open({ top: 500, height: 300 }, onRevealed)
      expect(onRevealed).not.toHaveBeenCalled()
      await act(() => jest.advanceTimersByTimeAsync(350))
      expect(onRevealed).toHaveBeenCalledTimes(1)
    })

    it.each([
      ["asks for less motion", () => Promise.resolve(true)],
      ["gives no answer", () => Promise.reject(new Error("no answer"))],
    ])("jumps there when the system %s", async (_case, answer) => {
      jest
        .mocked(AccessibilityInfo.isReduceMotionEnabled)
        .mockImplementation(answer)
      await renderForm()
      const onRevealed = jest.fn()
      await open({ top: 500, height: 300 }, onRevealed)
      expect(scrollTo).toHaveBeenCalledWith({
        y: SCROLLED + 158,
        animated: false,
      })
      expect(onRevealed).toHaveBeenCalledTimes(1)
    })

    it("goes on when the part is gone before the measure", async () => {
      await renderForm()
      const onRevealed = jest.fn()
      await act(async () => {
        reveal(null, onRevealed)
        await jest.advanceTimersByTimeAsync(0)
      })
      expect(scrollTo).not.toHaveBeenCalled()
      expect(onRevealed).toHaveBeenCalledTimes(1)
    })

    it("answers at once outside of a form", async () => {
      const { result } = await renderHook(useReveal)
      const onRevealed = jest.fn()
      result.current(null)
      result.current(null, onRevealed)
      expect(onRevealed).toHaveBeenCalledTimes(1)
    })
  },
)
