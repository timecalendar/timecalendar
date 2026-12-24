// The position of a task, as an account stores it: 1 to 128 characters among
// 0-9A-Za-z, compared as text. A new one fits between two others, so moving a task
// writes that task only.

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
const BASE = DIGITS.length
const MAX_LENGTH = 128

// Positions given one after the other use the first 4 digits and leave room.
const WIDTH = 4
const SPACE = BASE ** WIDTH
const STEP = BASE ** 2

export interface Positioned {
  uuid: string
  position: string | null
}

function toPosition(value: number): string {
  let text = ""
  for (let rest = value; text.length < WIDTH; rest = Math.floor(rest / BASE))
    text = DIGITS.charAt(rest % BASE) + text
  // Nothing fits between "A" and "A0".
  return text.replace(/0+$/u, "")
}

const toValue = (position: string): number =>
  [...position.slice(0, WIDTH).padEnd(WIDTH, "0")].reduce(
    (value, digit) => value * BASE + DIGITS.indexOf(digit),
    0,
  )

/**
 * A position after `before` and before `after`, null when there is no room left.
 * `null` stands for the start or the end of the list.
 */
export function positionBetween(
  before: string | null,
  after: string | null,
): string | null {
  if (after === null && before !== null) {
    const next = toValue(before) + STEP
    if (next < SPACE) return toPosition(next)
  }
  let text = ""
  let end = after
  while (text.length < MAX_LENGTH) {
    const index = text.length
    const low =
      index < (before ?? "").length ? DIGITS.indexOf(before![index]!) : 0
    const high =
      end === null
        ? BASE
        : index < end.length
          ? DIGITS.indexOf(end[index]!)
          : -1
    if (high < low) return null
    const middle = Math.floor((low + high) / 2)
    if (middle > low) return text + DIGITS.charAt(middle)
    text += DIGITS.charAt(low)
    if (high > low) end = null
  }
  return null
}

/** `count` positions in order, with the same room between them. */
export function spreadPositions(count: number): string[] {
  const step = Math.max(Math.min(STEP, Math.floor(SPACE / (count + 1))), 1)
  return Array.from({ length: count }, (_, index) =>
    toPosition((index + 1) * step),
  )
}

/** Every task has a position, and they are in the order of the list. */
const isInOrder = (tasks: readonly Positioned[]): boolean =>
  tasks.every(
    ({ position }, index) =>
      position !== null &&
      (index === 0 || (tasks[index - 1]!.position ?? "") < position),
  )

function spread(tasks: readonly Positioned[]): Positioned[] {
  const positions = spreadPositions(tasks.length)
  return tasks.map(({ uuid }, index) => ({ uuid, position: positions[index]! }))
}

/** The tasks that keep their place: the longest run already in order. */
function findStill(tasks: readonly Positioned[]): Set<string> {
  // Short lists: the simple version is enough.
  const lengths: number[] = []
  const previous: number[] = []
  let last = -1
  for (const [index, task] of tasks.entries()) {
    lengths[index] = 1
    previous[index] = -1
    for (let i = 0; i < index; i++) {
      if (
        tasks[i]!.position! < task.position! &&
        lengths[i]! >= lengths[index]!
      ) {
        lengths[index] = lengths[i]! + 1
        previous[index] = i
      }
    }
    if (last < 0 || lengths[index]! > lengths[last]!) last = index
  }
  const still = new Set<string>()
  for (let i = last; i >= 0; i = previous[i]!) still.add(tasks[i]!.uuid)
  return still
}

export interface PositionPlan {
  /** Positions given by the device, in the order the student already sees. */
  repairs: Positioned[]
  /** What the student moved. */
  moves: Positioned[]
}

/** The fewest moves that put `list`, as it is shown, in the order of `target`. */
export function planOrder(
  list: readonly Positioned[],
  target: readonly string[],
): PositionPlan {
  const place = (from: readonly Positioned[]): Positioned[] | null => {
    const positions = new Map(from.map((task) => [task.uuid, task.position]))
    const wanted = target.map((uuid) => ({
      uuid,
      position: positions.get(uuid) ?? null,
    }))
    const still = findStill(wanted)
    const moves: Positioned[] = []
    let before: string | null = null
    for (const [index, { uuid, position }] of wanted.entries()) {
      if (still.has(uuid)) {
        before = position
        continue
      }
      const next = wanted.slice(index).find((task) => still.has(task.uuid))
      before = positionBetween(before, next?.position ?? null)
      if (before === null) return null
      moves.push({ uuid, position: before })
    }
    return moves
  }

  const asIs = isInOrder(list) ? place(list) : null
  if (asIs) return { repairs: [], moves: asIs }
  const evenly = spread(list)
  return { repairs: evenly, moves: place(evenly) ?? [] }
}

/** The place after the last task of `list`, as it is shown. */
export function planLast(list: readonly Positioned[]): {
  repairs: Positioned[]
  position: string
} {
  const last = list.at(-1)?.position ?? null
  const position = last && isInOrder(list) ? positionBetween(last, null) : null
  if (position) return { repairs: [], position }
  const positions = spreadPositions(list.length + 1)
  return { repairs: spread(list), position: positions.at(-1)! }
}
