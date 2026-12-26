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

const TARGET_MARGIN = 4

type View = Awaited<ReturnType<typeof render>>

const giveRoom = (view: View, width: number) =>
  fireEvent(view.getByTestId("days-room"), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width, height: 48 } },
  })

async function open(initial: number[], room = 372) {
  const view = await render(<Days initial={initial} />)
  await giveRoom(view, room)
  return view
}

function linesOf(view: View) {
  const group = view.getByTestId("days")
  const lines = group.children.length === 7 ? [group] : group.children
  return lines.flatMap((line) => (typeof line === "string" ? [] : [line]))
}

// How many days each line holds.
const daysPerLine = (view: View) =>
  linesOf(view).map((line) => line.children.length)

describe("AndroidRoundDays", () => {
  usePlatform("android")

  beforeEach(() => {
    onChange.mockClear()
    Object.assign(mockWindow, { width: 412, fontScale: 1 })
  })

  it("names each button with the whole day and says whether it is picked", async () => {
    const view = await open([1, 4])
    for (const { day, name } of DAYS) {
      const button = view.getByRole("checkbox", { name })
      expect(button.props.accessibilityState.checked).toBe(
        day === 1 || day === 4,
      )
      expect(button).toHaveTextContent(DAYS[day - 1]?.letter ?? "")
    }
  })

  it("adds and removes a day, in the order of the week", async () => {
    const view = await open([4])
    await fireEvent.press(view.getByTestId("days-1"))
    expect(onChange).toHaveBeenLastCalledWith([1, 4])
    await fireEvent.press(view.getByTestId("days-4"))
    expect(onChange).toHaveBeenLastCalledWith([1])
  })

  it("keeps the last picked day", async () => {
    const view = await open([3])
    await fireEvent.press(view.getByTestId("days-3"))
    expect(onChange).not.toHaveBeenCalled()
    expect(view.getByTestId("days-3").props.accessibilityState.checked).toBe(
      true,
    )
  })

  it("fills a picked day with the brand color", async () => {
    const view = await open([3])
    expect(view.getByTestId("days-3").props.colors).toEqual({
      containerColor: Colors.light.backgroundElement,
      contentColor: Colors.light.text,
      checkedContainerColor: Colors.light.primaryStrong,
      checkedContentColor: Colors.light.onPrimary,
    })
  })

  it.each([
    ["one line", 412, 24, 1, [7]],
    ["one line at 360 dp with margins of 16", 360, 16, 1.3, [7]],
    ["two lines at 360 dp with the margins of a page", 360, 24, 1, [4, 3]],
    ["two lines in a narrow window", 320, 24, 1, [4, 3]],
    ["two lines in a dialog of a wide window", 412, 90, 1, [4, 3]],
    ["two lines with the largest text", 412, 24, 2, [4, 3]],
  ])("stands on %s", async (_case, window, margin, fontScale, lines) => {
    Object.assign(mockWindow, { width: window, fontScale })
    const view = await open([1], window - 2 * (margin - TARGET_MARGIN))
    expect(daysPerLine(view)).toEqual(lines)
  })

  it("draws nothing before it knows its room, and follows it", async () => {
    const view = await render(<Days initial={[1]} />)
    expect(view.queryByTestId("days")).toBeNull()
    await giveRoom(view, 335)
    expect(daysPerLine(view)).toEqual([4, 3])
    // 336 dp, through the pixels of a screen.
    await giveRoom(view, 335.99997)
    expect(daysPerLine(view)).toEqual([7])
  })

  // [room, scale of the text, size of a target, gap, days per line]
  it.each([
    [272, 1, 48, 16, [4, 3]],
    [231, 1, 48, 13, [4, 3]],
    [192, 1, 48, 0, [4, 3]],
    [191, 1, 48, 16, [3, 3, 1]],
    [272, 2, 56, 16, [4, 3]],
    [236, 2, 56, 4, [4, 3]],
    [220, 2, 52, 4, [4, 3]],
    [200, 2, 48, 8 / 3, [4, 3]],
    [192, 2, 48, 0, [4, 3]],
    // 192 dp, through the pixels of a screen.
    [191.99997, 2, 48, 0, [4, 3]],
    [191, 2, 56, 11.5, [3, 3, 1]],
    [150, 2, 48, 3, [3, 3, 1]],
    [100, 2, 48, 4, [2, 2, 2, 1]],
  ])(
    "fits in %s dp with a text of %s",
    async (room, fontScale, target, gap, lines) => {
      Object.assign(mockWindow, { fontScale })
      const view = await open([1], room)
      expect(daysPerLine(view)).toEqual(lines)
      for (const { day } of DAYS) {
        // Material keeps a target of 48 dp around a circle without a size.
        const { width, height } = view.getByTestId(`days-${day}`).props
          .size ?? { width: 48, height: 48 }
        expect(width).toBeCloseTo(target)
        expect(height).toBe(width)
        expect(width).toBeGreaterThanOrEqual(48)
      }
      for (const line of linesOf(view)) {
        const { spacedBy } = line.props.horizontalArrangement
        expect(spacedBy).toBeCloseTo(gap)
        expect(spacedBy).toBeGreaterThanOrEqual(0)
        const days = line.children.length
        const taken = days * target + (days - 1) * spacedBy
        expect(taken).toBeLessThanOrEqual(room + 0.1)
      }
    },
  )

  it("holds the height of one line before it knows its room", async () => {
    const view = await render(<Days initial={[1]} />)
    expect(view.getByTestId("days-room")).toHaveStyle({ minHeight: 48 })
  })

  it("widens the circles with the largest text only", async () => {
    const view = await open([3])
    expect(view.getByTestId("days-1").props.size).toBeUndefined()
    Object.assign(mockWindow, { fontScale: 2 })
    const large = await open([3])
    expect(large.getByTestId("days-1").props.size).toEqual({
      width: 56,
      height: 56,
    })
  })
})
