import { fireEvent, render } from "@testing-library/react-native"
import { useState } from "react"

import { usePlatform } from "@/test-support/platform"
import { Colors } from "@/theme"

import { type AndroidRoundDay, AndroidRoundDays } from "./android-round-days"

const mockWindow = { width: 412, height: 915, scale: 2.6, fontScale: 1 }

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}))

const DAYS: AndroidRoundDay[] = [
  ["L", "lundi"],
  ["M", "mardi"],
  ["M", "mercredi"],
  ["J", "jeudi"],
  ["V", "vendredi"],
  ["S", "samedi"],
  ["D", "dimanche"],
].map(([letter = "", name = ""], index) => ({ day: index + 1, letter, name }))

const onChange = jest.fn()

function Days({ initial }: { initial: number[] }) {
  const [picked, setPicked] = useState(initial)
  return (
    <AndroidRoundDays
      days={DAYS}
      picked={picked}
      onChange={(next) => {
        onChange(next)
        setPicked(next)
      }}
      testID="days"
    />
  )
}

// How many days each line holds.
async function linesAt(window: { width: number; fontScale: number }) {
  Object.assign(mockWindow, window)
  const view = await render(<Days initial={[1]} />)
  const group = view.getByTestId("days")
  const lines = group.children.length === 7 ? [group] : group.children
  return lines.map((line) =>
    typeof line === "string" ? 0 : line.children.length,
  )
}

describe("AndroidRoundDays", () => {
  usePlatform("android")

  beforeEach(() => {
    onChange.mockClear()
    Object.assign(mockWindow, { width: 412, fontScale: 1 })
  })

  it("names each button with the whole day and says whether it is picked", async () => {
    const view = await render(<Days initial={[1, 4]} />)
    for (const { day, name } of DAYS) {
      const button = view.getByRole("checkbox", { name })
      expect(button.props.accessibilityState.checked).toBe(
        day === 1 || day === 4,
      )
      expect(button).toHaveTextContent(DAYS[day - 1]?.letter ?? "")
    }
  })

  it("adds and removes a day, in the order of the week", async () => {
    const view = await render(<Days initial={[4]} />)
    await fireEvent.press(view.getByTestId("days-1"))
    expect(onChange).toHaveBeenLastCalledWith([1, 4])
    await fireEvent.press(view.getByTestId("days-4"))
    expect(onChange).toHaveBeenLastCalledWith([1])
  })

  it("keeps the last picked day", async () => {
    const view = await render(<Days initial={[3]} />)
    await fireEvent.press(view.getByTestId("days-3"))
    expect(onChange).not.toHaveBeenCalled()
    expect(view.getByTestId("days-3").props.accessibilityState.checked).toBe(
      true,
    )
  })

  it("fills a picked day with the brand color", async () => {
    const view = await render(<Days initial={[3]} />)
    expect(view.getByTestId("days-3").props.colors).toEqual({
      containerColor: Colors.light.backgroundElement,
      contentColor: Colors.light.text,
      checkedContainerColor: Colors.light.primaryStrong,
      checkedContentColor: Colors.light.onPrimary,
    })
  })

  it.each([
    ["one line", 412, 1, [7]],
    ["one line on a phone of 360 dp", 360, 1.3, [7]],
    ["two lines with the largest text", 412, 2, [4, 3]],
    ["two lines in a narrow window", 320, 1, [4, 3]],
  ])("stands on %s", async (_case, width, fontScale, lines) => {
    expect(await linesAt({ width, fontScale })).toEqual(lines)
  })

  it("widens the circles with the largest text only", async () => {
    const view = await render(<Days initial={[3]} />)
    expect(view.getByTestId("days-1").props.size).toBeUndefined()
    Object.assign(mockWindow, { fontScale: 2 })
    const large = await render(<Days initial={[3]} />)
    expect(large.getByTestId("days-1").props.size).toEqual({
      width: 56,
      height: 56,
    })
  })
})
