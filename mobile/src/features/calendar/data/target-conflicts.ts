import {
  eventInteractionGeometry,
  eventVisualGeometry,
} from "./timeline-geometry"

export interface TargetConflictItem {
  key: string
  startMinute: number
  endMinute: number
  shape: "point" | "interval"
  startX: number
  endX: number
}

export interface TargetRectangle {
  left: number
  right: number
  top: number
  bottom: number
}

/**
 * One rectangle of a day column where two or more targets genuinely overlap.
 * Every point inside it is covered by exactly `items`; nothing outside the
 * overlap is ever claimed, so an unrelated tile is never blanketed.
 */
export interface TargetConflictComponent<T extends TargetConflictItem> {
  key: string
  items: readonly T[]
  rectangle: TargetRectangle
}

function compareItems(left: TargetConflictItem, right: TargetConflictItem) {
  const byStart = left.startMinute - right.startMinute
  if (byStart !== 0) return byStart
  const byEnd = left.endMinute - right.endMinute
  if (byEnd !== 0) return byEnd
  return left.key < right.key ? -1 : left.key > right.key ? 1 : 0
}

/**
 * Edges closer than this are the same edge: pixel-snapped geometry at a
 * fractional scale carries IEEE-754 noise (one ULP), which must never open a
 * phantom zero-height conflict between back-to-back targets.
 */
const EPSILON = 1e-6

function uniqueSorted(values: readonly number[]) {
  const sorted = [...values].sort((left, right) => left - right)
  const unique: number[] = []
  for (const value of sorted) {
    const last = unique.at(-1)
    if (last === undefined || value - last > EPSILON) unique.push(value)
  }
  return unique
}

interface Run {
  left: number
  right: number
  top: number
  bottom: number
  members: readonly number[]
  signature: string
}

/**
 * Plans the tap targets that open the conflict chooser. Target rectangles
 * (with platform minimum heights) are coordinate-compressed into elementary
 * cells; each cell covered by two or more targets is a conflict. Adjacent
 * cells with the exact same covering set merge horizontally, then vertically.
 * Touching edges are not overlap.
 */
export function planTargetConflicts<T extends TargetConflictItem>(input: {
  items: readonly T[]
  pixelsPerHour: number
  platform: "ios" | "android"
}): readonly TargetConflictComponent<T>[] {
  const dayHeight = 24 * input.pixelsPerHour
  const entries = [...input.items].sort(compareItems).map((item) => {
    const vertical = eventInteractionGeometry({
      visual: eventVisualGeometry({
        shape: item.shape,
        startMinute: item.startMinute,
        endMinute: item.endMinute,
        pixelsPerHour: input.pixelsPerHour,
      }),
      dayHeight,
      platform: input.platform,
    })
    return {
      item,
      rectangle: {
        left: item.startX,
        right: item.endX,
        top: vertical.top,
        bottom: vertical.top + vertical.height,
      },
    }
  })
  if (entries.length < 2) return []

  const xs = uniqueSorted(
    entries.flatMap(({ rectangle }) => [rectangle.left, rectangle.right]),
  )
  const ys = uniqueSorted(
    entries.flatMap(({ rectangle }) => [rectangle.top, rectangle.bottom]),
  )

  // Horizontal pass: one row of elementary cells per pair of Y edges.
  const rows: Run[][] = []
  for (let row = 0; row + 1 < ys.length; row += 1) {
    const top = ys[row]!
    const bottom = ys[row + 1]!
    const runs: Run[] = []
    for (let column = 0; column + 1 < xs.length; column += 1) {
      const left = xs[column]!
      const right = xs[column + 1]!
      const members: number[] = []
      entries.forEach(({ rectangle }, index) => {
        if (
          rectangle.left <= left + EPSILON &&
          rectangle.right >= right - EPSILON &&
          rectangle.top <= top + EPSILON &&
          rectangle.bottom >= bottom - EPSILON
        )
          members.push(index)
      })
      if (members.length < 2) continue
      const signature = members.join(",")
      const previous = runs.at(-1)
      if (
        previous !== undefined &&
        Math.abs(previous.right - left) <= EPSILON &&
        previous.signature === signature
      ) {
        previous.right = right
      } else {
        runs.push({ left, right, top, bottom, members, signature })
      }
    }
    rows.push(runs)
  }

  // Vertical pass: extend a run downward while the next row repeats it.
  const open = new Map<string, Run>()
  const regions: Run[] = []
  for (const runs of rows) {
    const next = new Map<string, Run>()
    for (const run of runs) {
      const id = `${run.signature}@${run.left}:${run.right}`
      const above = open.get(id)
      if (above !== undefined && Math.abs(above.bottom - run.top) <= EPSILON) {
        above.bottom = run.bottom
        next.set(id, above)
      } else {
        regions.push(run)
        next.set(id, run)
      }
    }
    open.clear()
    for (const [id, run] of next) open.set(id, run)
  }

  const occurrences = new Map<string, number>()
  return regions
    .sort(
      (left, right) =>
        left.top - right.top ||
        left.left - right.left ||
        (left.signature < right.signature ? -1 : 1),
    )
    .map((region) => {
      const items = region.members.map((index) => entries[index]!.item)
      const setKey = items.map(({ key }) => key).join("|")
      const seen = occurrences.get(setKey) ?? 0
      occurrences.set(setKey, seen + 1)
      return {
        key: seen === 0 ? setKey : `${setKey}#${seen}`,
        items,
        rectangle: {
          left: region.left,
          right: region.right,
          top: region.top,
          bottom: region.bottom,
        },
      }
    })
}
