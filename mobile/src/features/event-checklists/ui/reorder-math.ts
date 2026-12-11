// The pure math behind the checklist's long-press drag: no React, no Reanimated.
// The gesture runs these on the UI thread at pointer rate, so every export is a
// worklet (the contract suite in reorder-math.test.ts pins that, and
// oxlint.config.mts blesses the names for the no-js-call-in-worklet rule).
//
// Geometry: the checklist rows stack with no gap (each ListCell draws its own
// divider), so a slot's resting top is the sum of the measured heights above
// it. Heights come from each row's onLayout, so a note wrapped onto several
// lines claims exactly its own height — slots are never assumed uniform.

/** Each slot's resting top: the running sum of the heights above it. */
export function slotOffsets(heights: readonly number[]): number[] {
  "worklet"
  const offsets: number[] = []
  let top = 0
  for (const height of heights) {
    offsets.push(top)
    top += height
  }
  return offsets
}

/** `index` clamped into a list of `count` slots (0 for an empty list). */
export function clampIndex(index: number, count: number): number {
  "worklet"
  return Math.min(Math.max(index, 0), Math.max(count - 1, 0))
}

/**
 * The finger's vertical travel, clamped so the lifted row stays over the list:
 * its top never rises above the first slot nor its bottom past the last.
 */
export function clampTranslation(
  heights: readonly number[],
  from: number,
  translationY: number,
  precomputedOffsets?: readonly number[],
  precomputedTotal?: number,
): number {
  "worklet"
  const offsets = precomputedOffsets ?? slotOffsets(heights)
  const top = offsets[from] ?? 0
  const height = heights[from] ?? 0
  let total = precomputedTotal ?? 0
  if (precomputedTotal === undefined) {
    for (const each of heights) total += each
  }
  // `0 - top`, not `-top`: a first row would otherwise clamp to -0.
  return Math.min(Math.max(translationY, 0 - top), total - top - height)
}

/**
 * The slot the lifted row claims after `translationY` of travel. A neighbor
 * gives way once the lifted row's leading edge crosses that neighbor's
 * midpoint — half a row of overlap, as in Reminders — so passing a two-line
 * note takes proportionally more travel than passing a one-line one.
 */
export function targetIndex(
  heights: readonly number[],
  from: number,
  translationY: number,
  precomputedOffsets?: readonly number[],
): number {
  "worklet"
  const offsets = precomputedOffsets ?? slotOffsets(heights)
  const top = (offsets[from] ?? 0) + translationY
  const bottom = top + (heights[from] ?? 0)
  let to = from
  for (let index = from + 1; index < heights.length; index++) {
    const midpoint = (offsets[index] ?? 0) + (heights[index] ?? 0) / 2
    if (bottom <= midpoint) break
    to = index
  }
  if (to !== from) return to
  for (let index = from - 1; index >= 0; index--) {
    const midpoint = (offsets[index] ?? 0) + (heights[index] ?? 0) / 2
    if (top >= midpoint) break
    to = index
  }
  return to
}

/**
 * How far a resting row at `index` slides to open the lifted row's target
 * slot: rows the lifted row passed on its way down rise by its height, rows it
 * passed on its way up drop by it, every other row stays put.
 */
export function siblingShift(
  index: number,
  from: number,
  to: number,
  liftedHeight: number,
): number {
  "worklet"
  if (from < to && index > from && index <= to) return -liftedHeight
  if (to < from && index >= to && index < from) return liftedHeight
  return 0
}

/**
 * The lifted row's translation once it rests in slot `to`. Moving down, the
 * rows it passed closed up above it, so it lands below the last of them;
 * moving up, it takes the top of the slot it claimed.
 */
export function settleTranslation(
  heights: readonly number[],
  from: number,
  to: number,
): number {
  "worklet"
  const offsets = slotOffsets(heights)
  const start = offsets[from] ?? 0
  if (to > from)
    return (
      (offsets[to] ?? 0) + (heights[to] ?? 0) - (heights[from] ?? 0) - start
    )
  return (offsets[to] ?? 0) - start
}

/** `list` with the entry at `from` moved to `to` (the others keep their order). */
export function moveEntry<T>(
  list: readonly T[],
  from: number,
  to: number,
): T[] {
  "worklet"
  const next = [...list]
  const [moved] = next.splice(from, 1)
  if (moved === undefined) return next
  next.splice(clampIndex(to, next.length + 1), 0, moved)
  return next
}

/**
 * `items` shown in the drop's optimistic `order` until the live read catches
 * up. A uuid the order never saw (an item added since) keeps its place after
 * the ordered ones; a uuid no longer read (a deleted item) is skipped.
 */
export function applyOrder<T extends { uuid: string }>(
  items: readonly T[],
  order: readonly string[] | null,
): readonly T[] {
  "worklet"
  if (order === null) return items
  const byUuid = new Map(items.map((item) => [item.uuid, item]))
  const named = new Set(order)
  return [
    ...order.flatMap((uuid) => byUuid.get(uuid) ?? []),
    ...items.filter((item) => !named.has(item.uuid)),
  ]
}

/**
 * True once an optimistic `order` has nothing left to say about the live read:
 * the read now lists exactly that order, or its items changed underneath (an
 * add or a delete since the drop), which makes the read the newer truth.
 */
export function isOrderSettled(
  liveUuids: readonly string[],
  order: readonly string[],
): boolean {
  "worklet"
  if (liveUuids.length !== order.length) return true
  const named = new Set(order)
  if (liveUuids.some((uuid) => !named.has(uuid))) return true
  return liveUuids.every((uuid, index) => order[index] === uuid)
}
