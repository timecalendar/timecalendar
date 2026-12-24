import { ACCOUNT_LIMITS } from "../limits"
import { comparePositions, placeAfter } from "../sync/comparison/positions"

// The order of the tasks of one class or one event. A position is a text that is
// compared as it is, so one always fits between two others: moving a task writes
// that task alone, and two devices that move two tasks both keep their edit.

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

export type PlacedTask = { id: string; position: string }

/** By position, then by id, which every device does alike. */
export const compareTasks = (a: PlacedTask, b: PlacedTask) =>
  comparePositions(a.position, b.position) || comparePositions(a.id, b.id)

/**
 * The middle of two positions, null when nothing fits between them. It never ends
 * with a zero, because nothing fits between "V" and "V0".
 */
function positionBetween(before: string, after: string): string | null {
  if (before >= after) return null
  let index = 0
  while (index < after.length) {
    const low = DIGITS.indexOf(before.charAt(index) || "0")
    const high = DIGITS.indexOf(after.charAt(index))
    if (high - low > 1)
      return after.slice(0, index) + DIGITS.charAt((low + high) >> 1)
    // One digit apart: what follows `before` with this first digit is still
    // before `after`.
    if (high !== low)
      return extend(
        after.slice(0, index) + DIGITS.charAt(low),
        before,
        index + 1,
      )
    index += 1
  }
  return null
}

/** Goes on after `start`, the first `index` digits of `before`, to come after it. */
function extend(start: string, before: string, index: number): string {
  const low = DIGITS.indexOf(before.charAt(index) || "0")
  const middle = (low + DIGITS.length) >> 1
  const next = start + DIGITS.charAt(middle)
  return middle > low ? next : extend(next, before, index + 1)
}

/** `count` positions in order between two others; `after` is null at the end. */
function positionsBetween(
  before: string,
  after: string | null,
  count: number,
): string[] | null {
  if (count === 0) return []
  if (after === null) return placeAfter(before, count)
  const middle = positionBetween(before, after)
  if (middle === null || middle.length > ACCOUNT_LIMITS.texts.task.position)
    return null
  const half = count >> 1
  const left = positionsBetween(before, middle, half)
  const right = positionsBetween(middle, after, count - half - 1)
  return left && right && [...left, middle, ...right]
}

/**
 * Puts the task `id`, new or not, at `index` in `tasks`, those of one owner. Gives
 * the positions to save: its own alone, except where nothing fits, because two
 * devices chose the same position or the text would be too long. Its neighbours
 * are then spread with it, until all of them fit.
 */
export function placeTask(
  tasks: readonly PlacedTask[],
  id: string,
  index: number,
): PlacedTask[] {
  const others = tasks.filter((task) => task.id !== id).sort(compareTasks)
  const at = Math.min(Math.max(index, 0), others.length)
  let first = at
  let last = at
  for (;;) {
    const positions = positionsBetween(
      others[first - 1]?.position ?? "",
      others[last]?.position ?? null,
      last - first + 1,
    )
    if (positions) {
      const ids = others.slice(first, last).map((task) => task.id)
      ids.splice(at - first, 0, id)
      return positions.map((position, rank) => ({ id: ids[rank]!, position }))
    }
    if (last < others.length) last += 1
    else first -= 1
  }
}

/** One place up or down. Nothing to save at the end of the list. */
export function moveTask(
  tasks: readonly PlacedTask[],
  id: string,
  direction: "up" | "down",
): PlacedTask[] {
  const from = [...tasks].sort(compareTasks).findIndex((task) => task.id === id)
  const to = from + (direction === "up" ? -1 : 1)
  return from === -1 || to < 0 || to >= tasks.length
    ? []
    : placeTask(tasks, id, to)
}
