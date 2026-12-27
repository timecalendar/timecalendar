import { act, renderHook } from "@testing-library/react-native"
import type { ComponentRef, ReactNode } from "react"
import {
  AccessibilityInfo,
  Keyboard,
  ScrollView,
  type ScrollViewInstance,
  View,
} from "react-native"
import {
  KeyboardController,
  KeyboardEvents,
} from "react-native-keyboard-controller"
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
  isConnected: true,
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

let hideKeyboard: () => void

// 300 points, over the end of the page.
function showKeyboard() {
  jest
    .spyOn(Keyboard, "metrics")
    .mockReturnValue({ screenX: 0, screenY: 400, width: 390, height: 300 })
  jest.mocked(KeyboardController.isVisible).mockReturnValue(true)
  const remove = jest.fn()
  jest
    .spyOn(KeyboardEvents, "addListener")
    .mockImplementation((_name, listener) => {
      // The metrics of React Native can still hold the old height at this moment.
      hideKeyboard = () => {
        jest.mocked(KeyboardController.isVisible).mockReturnValue(false)
        listener({} as Parameters<typeof listener>[0])
      }
      return { remove } as unknown as ReturnType<
        typeof KeyboardEvents.addListener
      >
    })
  return { remove }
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

const later = (milliseconds: number) =>
  act(() => jest.advanceTimersByTimeAsync(milliseconds))

async function ask(part: object, onRevealed?: () => void) {
  await act(async () => {
    reveal(part as PartRef, onRevealed)
    await jest.advanceTimersByTimeAsync(0)
  })
}

const open = (part: Placed, onRevealed?: () => void) =>
  ask(placed(part), onRevealed)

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
      jest.mocked(KeyboardController.isVisible).mockReturnValue(false)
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

    it("stays above a keyboard that stays over the page", async () => {
      const { remove } = showKeyboard()
      await renderForm()
      await open({ top: 350, height: 100 })
      expect(scrollTo).not.toHaveBeenCalled()
      await later(400)
      expect(remove).toHaveBeenCalledTimes(1)
      // The keyboard of Android stands on the navigation bar.
      const covered = platform === "ios" ? 300 : 300 + SYSTEM_BAR
      expect(scrollTo).toHaveBeenCalledWith({
        y: SCROLLED + 450 + 24 - (PAGE.height - covered),
        animated: true,
      })
    })

    it("does not move for a keyboard that closes as the part opens", async () => {
      const { remove } = showKeyboard()
      await renderForm()
      const onRevealed = jest.fn()
      await open({ top: 350, height: 100 }, onRevealed)
      await later(200)
      hideKeyboard()
      await later(0)
      expect(onRevealed).toHaveBeenCalledTimes(1)
      expect(remove).toHaveBeenCalledTimes(1)
      await later(1000)
      expect(scrollTo).not.toHaveBeenCalled()
      expect(onRevealed).toHaveBeenCalledTimes(1)
    })

    it("counts no keyboard that closes while the system says how much moves", async () => {
      showKeyboard()
      let answer = (_reduced: boolean) => {}
      jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockReturnValue(
        new Promise((resolve) => {
          answer = resolve
        }),
      )
      await renderForm()
      await open({ top: 350, height: 100 })
      await later(400)
      hideKeyboard()
      answer(false)
      await later(0)
      expect(scrollTo).not.toHaveBeenCalled()
    })

    it("scrolls for the system bar only once the keyboard is gone", async () => {
      showKeyboard()
      await renderForm()
      await open({ top: 500, height: 300 })
      hideKeyboard()
      await later(0)
      expect(scrollTo).toHaveBeenCalledWith({
        y: SCROLLED + 158,
        animated: true,
      })
    })

    it.each([
      ["before the page moves", 0, 0],
      ["while the page moves", 100, 1],
    ])("drops a part that goes away %s", async (_case, after, scrolls) => {
      let answer = (_reduced: boolean) => {}
      jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockReturnValue(
        new Promise((resolve) => {
          answer = resolve
        }),
      )
      await renderForm()
      const onRevealed = jest.fn()
      const part = placed({ top: 500, height: 300 })
      await ask(part, onRevealed)
      if (after > 0) {
        answer(false)
        await later(after)
      }
      part.isConnected = false
      answer(false)
      await later(1000)
      expect(scrollTo).toHaveBeenCalledTimes(scrolls)
      expect(onRevealed).not.toHaveBeenCalled()
    })

    it("answers the last call only of a part that grows", async () => {
      await renderForm()
      const part = placed({ top: 500, height: 300 })
      const first = jest.fn()
      const second = jest.fn()
      await ask(part, first)
      await later(100)
      await ask(part, second)
      await later(1000)
      expect(first).not.toHaveBeenCalled()
      expect(second).toHaveBeenCalledTimes(1)
    })

    it("goes to the last of two parts, and answers both", async () => {
      await renderForm()
      const first = jest.fn()
      const second = jest.fn()
      await act(async () => {
        reveal(placed({ top: 900, height: 300 }) as unknown as PartRef, first)
        reveal(placed({ top: 500, height: 300 }) as unknown as PartRef, second)
        await jest.advanceTimersByTimeAsync(1000)
      })
      expect(scrollTo).toHaveBeenCalledTimes(1)
      expect(scrollTo).toHaveBeenCalledWith({
        y: SCROLLED + 158,
        animated: true,
      })
      expect(first).toHaveBeenCalledTimes(1)
      expect(second).toHaveBeenCalledTimes(1)
    })

    it.each([
      ["has to be scrolled to", { top: 900, height: 300 }, 2],
      ["shows already", { top: 100, height: 100 }, 1],
    ])(
      "waits for the page to be still when a second part %s",
      async (_case, box, scrolls) => {
        await renderForm()
        const answers: string[] = []
        const part = placed({ top: 500, height: 300 })
        await ask(part, () => answers.push("first, asked before"))
        await later(10)
        await ask(part, () => answers.push("first"))
        await later(10)
        await ask(placed(box), () => answers.push("second"))
        // The scroll for the first part ends 350 ms after it began.
        await later(329)
        expect(scrollTo).toHaveBeenCalledTimes(1)
        expect(answers).toEqual([])
        await later(1)
        expect(scrollTo).toHaveBeenCalledTimes(scrolls)
        if (scrolls === 2) {
          expect(answers).toEqual([])
          await later(350)
        }
        expect(answers).toEqual(["first", "second"])
        await later(1000)
        expect(answers).toEqual(["first", "second"])
        expect(scrollTo).toHaveBeenCalledTimes(scrolls)
      },
    )

    it("does not answer a part again for one that opens later", async () => {
      await renderForm()
      const first = jest.fn()
      const second = jest.fn()
      await open({ top: 500, height: 300 }, first)
      await later(1000)
      await open({ top: 500, height: 300 }, second)
      await later(1000)
      expect(first).toHaveBeenCalledTimes(1)
      expect(second).toHaveBeenCalledTimes(1)
    })

    it("answers a part whose follower goes away", async () => {
      await renderForm()
      const first = jest.fn()
      const second = jest.fn()
      const gone = placed({ top: 900, height: 300 })
      await open({ top: 500, height: 300 }, first)
      await later(100)
      await ask(gone, second)
      gone.isConnected = false
      await later(1000)
      expect(first).toHaveBeenCalledTimes(1)
      expect(second).not.toHaveBeenCalled()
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

    it("does nothing for a part that is gone already", async () => {
      await renderForm()
      const onRevealed = jest.fn()
      await act(async () => {
        reveal(null, onRevealed)
        await jest.advanceTimersByTimeAsync(1000)
      })
      expect(scrollTo).not.toHaveBeenCalled()
      expect(onRevealed).not.toHaveBeenCalled()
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
