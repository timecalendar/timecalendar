import {
  planTargetConflicts,
  type TargetConflictItem,
  type TargetRectangle,
} from "./target-conflicts"

function item(
  key: string,
  startMinute: number,
  endMinute: number,
  startX = 0,
  endX = 1,
): TargetConflictItem {
  return {
    key,
    startMinute,
    endMinute,
    shape: startMinute === endMinute ? "point" : "interval",
    startX,
    endX,
  }
}

const plan = (
  items: readonly TargetConflictItem[],
  platform: "ios" | "android" = "ios",
) => planTargetConflicts({ items, pixelsPerHour: 60, platform })

const keysOf = (regions: ReturnType<typeof plan>) =>
  regions.map((region) => region.items.map(({ key }) => key))

function covers(rectangle: TargetRectangle, x: number, y: number) {
  return (
    rectangle.left <= x &&
    x <= rectangle.right &&
    rectangle.top <= y &&
    y <= rectangle.bottom
  )
}

function overlaps(left: TargetRectangle, right: TargetRectangle) {
  return (
    left.left < right.right &&
    right.left < left.right &&
    left.top < right.bottom &&
    right.top < left.bottom
  )
}

describe("planTargetConflicts", () => {
  it("plans no conflict target for an ordinary or edge-clamped event", () => {
    expect(plan([item("ordinary", 60, 120)])).toEqual([])
    expect(plan([item("start", 0, 0), item("end", 1440, 1440)])).toEqual([])
  })

  it("covers only the elementary overlap of two targets", () => {
    expect(plan([item("a", 60, 120), item("b", 90, 150)])).toEqual([
      {
        key: "a|b",
        items: [item("a", 60, 120), item("b", 90, 150)],
        rectangle: { left: 0, right: 1, top: 90, bottom: 120 },
      },
    ])
  })

  it("splits a chain into per-set overlap regions instead of one bounding box", () => {
    const regions = plan([
      item("ordinary", 30, 60),
      item("tiny", 60, 62),
      item("point", 80, 80),
    ])
    expect(keysOf(regions)).toEqual([
      ["ordinary", "tiny"],
      ["ordinary", "tiny", "point"],
      ["tiny", "point"],
    ])
    for (let index = 1; index < regions.length; index += 1) {
      expect(regions[index]!.rectangle.top).toBe(
        regions[index - 1]!.rectangle.bottom,
      )
    }
  })

  it("never blankets an unrelated tile beside an overlapping pair", () => {
    const a = item("A", 480, 660, 0, 0.5)
    const b = item("B", 600, 615, 0.25, 1)
    const d = item("D", 480, 540, 0.5, 1)
    const regions = plan([a, b, d])
    expect(keysOf(regions)).toEqual([["A", "B"]])
    const dRectangle = { left: 0.5, right: 1, top: 480, bottom: 540 }
    for (const region of regions) {
      expect(region.items).not.toContain(d)
      expect(overlaps(region.rectangle, dRectangle)).toBe(false)
    }
    // B's 44pt minimum target grows its overlap past the 15 minutes it lasts.
    expect(regions[0]!.rectangle).toMatchObject({ left: 0.25, right: 0.5 })
  })

  it("leaves the non-overlapping body of a long event directly tappable", () => {
    const long = item("A", 480, 660)
    const short = item("C", 650, 665)
    const regions = plan([long, short])
    expect(keysOf(regions)).toEqual([["A", "C"]])
    // Two hours above the short event, the long event owns the tap.
    expect(regions.some(({ rectangle }) => covers(rectangle, 0.5, 530))).toBe(
      false,
    )
    expect(regions[0]!.rectangle.top).toBeGreaterThanOrEqual(630)
  })

  it("merges cells with an identical covering set horizontally then vertically", () => {
    const regions = plan([
      item("a", 60, 180, 0, 1),
      item("b", 60, 180, 0, 0.5),
      item("c", 60, 180, 0.5, 1),
    ])
    expect(regions.map(({ key, rectangle }) => ({ key, rectangle }))).toEqual([
      { key: "a|b", rectangle: { left: 0, right: 0.5, top: 60, bottom: 180 } },
      { key: "a|c", rectangle: { left: 0.5, right: 1, top: 60, bottom: 180 } },
    ])
  })

  it("treats horizontal and vertical boundary touch as non-conflicting", () => {
    expect(
      plan([item("left", 60, 120, 0, 0.5), item("right", 60, 120, 0.5, 1)]),
    ).toEqual([])
    expect(plan([item("early", 60, 104), item("late", 104, 148)])).toEqual([])
  })

  it("uses Android minimum geometry and returns stable ordering", () => {
    const items = [
      item("z", 100, 101),
      item("a", 100, 101),
      item("short", 100, 100),
      item("later", 300, 360),
    ]
    const forward = plan(items, "android")
    const reverse = plan([...items].reverse(), "android")
    expect(reverse).toEqual(forward)
    expect(forward.map(({ key }) => key)).toEqual(["short|a|z", "a|z"])
    expect(
      forward.at(-1)!.rectangle.bottom - forward[0]!.rectangle.top,
    ).toBeGreaterThanOrEqual(48)
  })

  it("keeps equivalent entries stable", () => {
    const duplicate = item("same", 100, 101)
    expect(plan([duplicate, { ...duplicate }])[0]!.items).toHaveLength(2)
  })

  it("never plans a phantom conflict between back-to-back tall events at a fractional scale", () => {
    for (let start = 0; start + 120 <= 1440; start += 15) {
      const regions = planTargetConflicts({
        items: [
          item("a", start, start + 60),
          item("b", start + 60, start + 120),
        ],
        pixelsPerHour: 48.713,
        platform: "android",
      })
      expect(regions).toEqual([])
    }
    for (const region of planTargetConflicts({
      items: [item("a", 60, 180), item("b", 120, 240), item("c", 240, 300)],
      pixelsPerHour: 48.713,
      platform: "ios",
    })) {
      expect(region.rectangle.bottom - region.rectangle.top).toBeGreaterThan(
        1e-6,
      )
    }
  })
})
