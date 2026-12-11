import * as reorderMath from "./reorder-math"
import {
  applyOrder,
  clampIndex,
  clampTranslation,
  isOrderSettled,
  moveEntry,
  settleTranslation,
  siblingShift,
  slotOffsets,
  targetIndex,
} from "./reorder-math"

// The drag's slot math, proven off-device. Heights are deliberately uneven —
// a one-line note (44), a note wrapped onto two lines (66), a three-line note
// (88) — because slots are measured, never assumed uniform.
const ONE_LINE = 44
const TWO_LINES = 66
const THREE_LINES = 88

describe("slotOffsets", () => {
  it("stacks each slot under the measured heights above it", () => {
    expect(slotOffsets([ONE_LINE, TWO_LINES, THREE_LINES])).toEqual([
      0, 44, 110,
    ])
  })

  it("is empty for an empty list", () => {
    expect(slotOffsets([])).toEqual([])
  })
})

describe("clampIndex", () => {
  it.each([
    [-3, 4, 0],
    [0, 4, 0],
    [2, 4, 2],
    [3, 4, 3],
    [9, 4, 3],
    [5, 0, 0],
  ])("clamps %p into %p slots as %p", (index, count, expected) => {
    expect(clampIndex(index, count)).toBe(expected)
  })
})

describe("clampTranslation", () => {
  const heights = [ONE_LINE, TWO_LINES, ONE_LINE] // tops 0, 44, 110; total 154

  it("passes travel within the list through", () => {
    expect(clampTranslation(heights, 1, 20)).toBe(20)
    expect(clampTranslation(heights, 1, -30)).toBe(-30)
  })

  it("stops the lifted row's top at the first slot", () => {
    expect(clampTranslation(heights, 1, -500)).toBe(-44)
    expect(clampTranslation(heights, 0, -10)).toBe(0)
  })

  it("stops the lifted row's bottom at the last slot", () => {
    // The two-line row (top 44) bottoms out when its top reaches 154 − 66.
    expect(clampTranslation(heights, 1, 500)).toBe(44)
    expect(clampTranslation(heights, 2, 10)).toBe(0)
  })
})

describe("targetIndex", () => {
  const heights = [ONE_LINE, ONE_LINE, ONE_LINE, ONE_LINE]

  it("keeps the row's own slot until it covers half a neighbor", () => {
    expect(targetIndex(heights, 1, 0)).toBe(1)
    expect(targetIndex(heights, 1, 22)).toBe(1)
    expect(targetIndex(heights, 1, -22)).toBe(1)
  })

  it("claims the next slot once past the neighbor's midpoint", () => {
    expect(targetIndex(heights, 1, 23)).toBe(2)
    expect(targetIndex(heights, 1, -23)).toBe(0)
  })

  it("passes several rows in one long drag", () => {
    expect(targetIndex(heights, 0, 44 + 23)).toBe(2)
    expect(targetIndex(heights, 0, 132)).toBe(3)
    expect(targetIndex(heights, 3, -132)).toBe(0)
  })

  it("clamps at the ends of the list", () => {
    expect(targetIndex(heights, 0, -100)).toBe(0)
    expect(targetIndex(heights, 3, 100)).toBe(3)
  })

  it("asks for proportionally more travel to pass a wrapped note", () => {
    // Row 0 (one line) dragging down past a three-line note: its midpoint is
    // 44 below the row's own bottom, so 44 pt is not enough and 45 is.
    const wrapped = [ONE_LINE, THREE_LINES, ONE_LINE]
    expect(targetIndex(wrapped, 0, 44)).toBe(0)
    expect(targetIndex(wrapped, 0, 45)).toBe(1)
    // A two-line row dragging up past a one-line note needs only 23 pt.
    const mixed = [ONE_LINE, TWO_LINES]
    expect(targetIndex(mixed, 1, -22)).toBe(1)
    expect(targetIndex(mixed, 1, -23)).toBe(0)
  })

  it("stays put for a single row", () => {
    expect(targetIndex([ONE_LINE], 0, 300)).toBe(0)
  })
})

describe("siblingShift", () => {
  it("lifts the rows a downward drag passed by the lifted row's height", () => {
    // Row 1 dragged to slot 3: rows 2 and 3 close up, 0 stays.
    expect(siblingShift(0, 1, 3, TWO_LINES)).toBe(0)
    expect(siblingShift(2, 1, 3, TWO_LINES)).toBe(-TWO_LINES)
    expect(siblingShift(3, 1, 3, TWO_LINES)).toBe(-TWO_LINES)
    expect(siblingShift(4, 1, 3, TWO_LINES)).toBe(0)
  })

  it("drops the rows an upward drag passed by the lifted row's height", () => {
    // Row 3 dragged to slot 1: rows 1 and 2 make room, 0 and 4 stay.
    expect(siblingShift(0, 3, 1, ONE_LINE)).toBe(0)
    expect(siblingShift(1, 3, 1, ONE_LINE)).toBe(ONE_LINE)
    expect(siblingShift(2, 3, 1, ONE_LINE)).toBe(ONE_LINE)
    expect(siblingShift(4, 3, 1, ONE_LINE)).toBe(0)
  })

  it("moves nothing while the row hovers over its own slot", () => {
    for (const index of [0, 1, 2]) {
      expect(siblingShift(index, 1, 1, ONE_LINE)).toBe(0)
    }
  })

  it("never shifts a row outside the snapshot", () => {
    expect(siblingShift(-1, 2, 0, ONE_LINE)).toBe(0)
    expect(siblingShift(-1, 0, 2, ONE_LINE)).toBe(0)
  })
})

describe("settleTranslation", () => {
  const heights = [ONE_LINE, THREE_LINES, TWO_LINES, ONE_LINE] // tops 0, 44, 132, 198

  it("lands a downward drop under the rows that closed up above it", () => {
    // Row 0 to slot 2: rows 1 and 2 rise by 44, so it lands at 44 + 88 + 66 − 44.
    expect(settleTranslation(heights, 0, 2)).toBe(154)
  })

  it("lands an upward drop at the top of the claimed slot", () => {
    expect(settleTranslation(heights, 3, 1)).toBe(44 - 198)
    expect(settleTranslation(heights, 2, 0)).toBe(-132)
  })

  it("returns home for a drop on the row's own slot", () => {
    expect(settleTranslation(heights, 2, 2)).toBe(0)
  })

  it("agrees with the shifted siblings: the landed row fills the gap they left", () => {
    // After the drop the lifted row's top + height meets the next row's top.
    const from = 0
    const to = 2
    const offsets = slotOffsets(heights)
    const landedTop =
      (offsets[from] ?? 0) + settleTranslation(heights, from, to)
    const nextTop =
      (offsets[to + 1] ?? 0) + siblingShift(to + 1, from, to, ONE_LINE)
    expect(landedTop + ONE_LINE).toBe(nextTop)
    const lastPassedBottom =
      (offsets[to] ?? 0) +
      siblingShift(to, from, to, ONE_LINE) +
      (heights[to] ?? 0)
    expect(landedTop).toBe(lastPassedBottom)
  })
})

describe("moveEntry", () => {
  it("moves an entry down, closing the gap behind it", () => {
    expect(moveEntry(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"])
  })

  it("moves an entry up", () => {
    expect(moveEntry(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"])
  })

  it("leaves the list as it was for a same-slot move", () => {
    expect(moveEntry(["a", "b"], 1, 1)).toEqual(["a", "b"])
  })

  it("never mutates its input", () => {
    const list = ["a", "b", "c"]
    moveEntry(list, 0, 2)
    expect(list).toEqual(["a", "b", "c"])
  })

  it("clamps a target past the end", () => {
    expect(moveEntry(["a", "b", "c"], 0, 9)).toEqual(["b", "c", "a"])
  })
})

describe("applyOrder", () => {
  const items = [{ uuid: "a" }, { uuid: "b" }, { uuid: "c" }]

  it("returns the live order untouched when nothing is pending", () => {
    expect(applyOrder(items, null)).toBe(items)
  })

  it("shows the items in the dropped order", () => {
    expect(applyOrder(items, ["c", "a", "b"]).map((i) => i.uuid)).toEqual([
      "c",
      "a",
      "b",
    ])
  })

  it("keeps an item the order never saw after it and skips a gone one", () => {
    expect(
      applyOrder(items, ["gone", "b", "a"]).map((item) => item.uuid),
    ).toEqual(["b", "a", "c"])
  })
})

describe("isOrderSettled", () => {
  it("is settled once the live read lists the dropped order", () => {
    expect(isOrderSettled(["b", "a"], ["b", "a"])).toBe(true)
  })

  it("is pending while the live read still lists the old order", () => {
    expect(isOrderSettled(["a", "b"], ["b", "a"])).toBe(false)
  })

  it("is settled when items were added or deleted underneath", () => {
    expect(isOrderSettled(["a", "b", "c"], ["b", "a"])).toBe(true)
    expect(isOrderSettled(["a"], ["b", "a"])).toBe(true)
    expect(isOrderSettled(["a", "c"], ["b", "a"])).toBe(true)
  })
})

// The drag calls this math from gesture callbacks and animated styles on the
// UI thread, so every export must be workletized — a missing directive is a
// UI-thread crash that no mocked Jest render reaches. Babel stamps
// `__workletHash` on the transformed function, the only off-device evidence.
describe("UI-thread (worklet) contract", () => {
  const exportedFunctions: [string, unknown][] = Object.entries(
    reorderMath as Record<string, unknown>,
  ).filter(([, value]) => typeof value === "function")

  it("covers every function export", () => {
    expect(exportedFunctions.length).toBeGreaterThan(0)
  })

  it.each(exportedFunctions)("workletizes %s", (_name, fn) => {
    expect(typeof (fn as { __workletHash?: number }).__workletHash).toBe(
      "number",
    )
  })
})
