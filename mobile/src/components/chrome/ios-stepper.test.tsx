import { act, fireEvent, render, screen } from "@testing-library/react-native"
import { useState } from "react"

import { renderStory } from "@/test-support/gallery"
import { usePlatform } from "@/test-support/platform"
import { StepperStyle } from "@/theme"

import { IosStepper } from "./ios-stepper"
import * as fixture from "./ios-stepper.gallery"

let mockScheme: "light" | "dark" = "light"
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))

const change = jest.fn<void, [number]>()

function Row({
  start,
  max = 365,
  isShown = true,
}: {
  start: number
  max?: number
  isShown?: boolean
}) {
  const [value, setValue] = useState(start)
  if (!isShown) return null
  return (
    <IosStepper
      label="Number of times"
      valueLabel={`${value} times`}
      value={value}
      onChange={(next) => {
        change(next)
        setValue(next)
      }}
      min={1}
      max={max}
      testID="count"
    />
  )
}

type Half = "increase" | "decrease"
const button = (half: Half) => screen.getByTestId(`count-${half}`)
const touch = (half: Half, name: string) =>
  fireEvent(button(half), name, {
    persist: () => {},
    currentTarget: { measure: () => {} },
    nativeEvent: { pageX: 0, pageY: 0 },
  })
const down = (half: Half) => touch(half, "responderGrant")
const lift = (half: Half) => touch(half, "responderRelease")
// In small parts: the row is drawn again at the end of each `act` only.
const wait = async (ms: number) => {
  for (let left = ms; left > 0; left -= 10)
    await act(() => jest.advanceTimersByTimeAsync(Math.min(left, 10)))
}
const values = () => change.mock.calls.map(([value]) => value)
const last = () => values().at(-1)

describe("the buttons of a number on iPhone", () => {
  usePlatform("ios")
  beforeEach(() => {
    jest.useFakeTimers()
    change.mockClear()
    mockScheme = "light"
  })
  afterEach(() => jest.useRealTimers())

  it("step once for a tap", async () => {
    await render(<Row start={10} />)
    await down("increase")
    await wait(80)
    expect(values()).toEqual([])
    await lift("increase")
    await wait(2000)
    expect(values()).toEqual([11])
    await down("decrease")
    await lift("decrease")
    await wait(2000)
    expect(values()).toEqual([11, 10])
  })

  it.each([
    ["increase", 1],
    ["decrease", -1],
  ] as const)(
    "go one by one, then faster, while %s is held",
    async (half, by) => {
      await render(<Row start={200} />)
      await down(half)
      await wait(499)
      expect(values()).toEqual([])
      await wait(1000)
      const first = values().length
      expect(first).toBeGreaterThanOrEqual(8)
      await wait(1000)
      expect(values().length - first).toBeGreaterThan(1.5 * first)
      // No number is skipped or said twice.
      expect(values()).toEqual(values().map((_, i) => 200 + by * (i + 1)))
      await lift(half)
    },
  )

  it.each([
    ["the finger lifts", "responderRelease"],
    ["a scroll takes the touch", "responderTerminate"],
  ])("stop at once when %s", async (_, end) => {
    await render(<Row start={10} />)
    await down("increase")
    await wait(900)
    const count = values().length
    expect(count).toBeGreaterThan(2)
    await touch("increase", end)
    await wait(3000)
    expect(values()).toHaveLength(count)
  })

  it("change nothing when a scroll takes the touch before it is a hold", async () => {
    await render(<Row start={10} />)
    await down("increase")
    await wait(300)
    await touch("increase", "responderTerminate")
    await wait(3000)
    expect(values()).toEqual([])
  })

  it.each([
    ["increase", 4, 6, "decrease"],
    ["decrease", 3, 1, "increase"],
  ] as const)(
    "stop at the limit while %s is held, and dim that sign",
    async (half, start, limit, other) => {
      await render(<Row start={start} max={6} />)
      const signOf = (which: Half) => {
        const [sign] = button(which).children
        if (sign === undefined || typeof sign === "string") throw new Error()
        return sign
      }
      const dim = { opacity: StepperStyle.disabledOpacity }
      expect(signOf(half)).not.toHaveStyle(dim)
      await down(half)
      await wait(5000)
      expect(values()).toHaveLength(Math.abs(limit - start))
      expect(last()).toBe(limit)
      expect(signOf(half)).toHaveStyle(dim)
      expect(signOf(other)).not.toHaveStyle(dim)
      await lift(half)
      await down(half)
      await lift(half)
      await wait(1000)
      expect(last()).toBe(limit)
      expect(values()).toHaveLength(Math.abs(limit - start))
    },
  )

  it.each(["light", "dark"] as const)(
    "get darker under the finger in %s, except at the limit",
    async (scheme) => {
      mockScheme = scheme
      const darker = { backgroundColor: StepperStyle.pressed[scheme] }
      await render(<Row start={1} />)
      expect(button("increase")).not.toHaveStyle(darker)
      await down("increase")
      await wait(200)
      expect(button("increase")).toHaveStyle(darker)
      expect(button("decrease")).not.toHaveStyle(darker)
      await touch("increase", "responderTerminate")
      await wait(200)
      expect(button("increase")).not.toHaveStyle(darker)
      await down("decrease")
      await wait(200)
      expect(button("decrease")).not.toHaveStyle(darker)
    },
  )

  it("fire no step after the row is gone", async () => {
    const view = await render(<Row start={10} />)
    await down("increase")
    await wait(900)
    const count = values().length
    expect(count).toBeGreaterThan(2)
    await view.rerender(<Row start={10} isShown={false} />)
    expect(screen.queryByTestId("count")).toBeNull()
    await wait(3000)
    expect(values()).toHaveLength(count)
  })

  it("are one element for VoiceOver, that stays in its limits", async () => {
    await render(<Row start={5} max={6} />)
    const stepper = () => screen.getByRole("adjustable")
    const swipe = (actionName: string) =>
      fireEvent(stepper(), "accessibilityAction", {
        nativeEvent: { actionName },
      })
    expect(stepper().props.accessible).toBe(true)
    expect(stepper()).toHaveAccessibleName("Number of times")
    expect(stepper()).toHaveAccessibilityValue({ text: "5 times", now: 5 })
    // An iPhone would read them aloud, in English, next to the swipes up and down.
    expect(stepper().props.accessibilityActions).toBeUndefined()
    await swipe("increment")
    expect(stepper()).toHaveAccessibilityValue({ text: "6 times", now: 6 })
    await swipe("increment")
    expect(values()).toEqual([6])
    await swipe("decrement")
    expect(values()).toEqual([6, 5])
    // A double tap is answered here, so it does not reach a button.
    await fireEvent(stepper(), "accessibilityTap")
    expect(values()).toEqual([6, 5])
  })
})

describe("the gallery of the buttons of a number", () => {
  usePlatform("ios")

  it("follows a tap", async () => {
    const view = await renderStory(fixture.Default)
    const unit = () =>
      view.getByTestId("gallery-ios-stepper").props.accessibilityValue.text
    expect(unit()).toMatch(/^10 /u)
    await fireEvent.press(view.getByTestId("gallery-ios-stepper-increase"))
    expect(unit()).toMatch(/^11 /u)
  })
})
