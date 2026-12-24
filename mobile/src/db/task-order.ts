export interface PlacedTask {
  uuid: string
  position: string | null
}

const compareText = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0

/** By position, then by id. A task without a position comes after the others. */
export const compareTasks = (a: PlacedTask, b: PlacedTask): number =>
  a.position === null || b.position === null
    ? Number(a.position === null) - Number(b.position === null)
    : compareText(a.position, b.position) || compareText(a.uuid, b.uuid)

const isSorted = (tasks: readonly PlacedTask[]): boolean =>
  tasks.every(
    (task, index) => index === 0 || compareTasks(tasks[index - 1]!, task) <= 0,
  )

/**
 * Puts tasks into a list, without changing the order of those already there.
 *
 * `rest` is in the order the student last saw. It can disagree with the positions:
 * an older version moves tasks and knows nothing of positions. So the list is never
 * sorted again. Each task goes where its position fits, and a task that an undo
 * brings back goes to its former place (`at`, from 1).
 */
export function placeTasks<T extends PlacedTask>(
  rest: readonly T[],
  moved: readonly { task: T; at?: number | undefined }[],
): T[] {
  const back = moved
    .filter(({ at }) => at !== undefined)
    .sort((a, b) => a.at! - b.at!)
  const asSeen = [...rest]
  for (const { task, at } of back) asSeen.splice(Math.max(at! - 1, 0), 0, task)

  // When both parts follow the positions and the whole does not, another device
  // changed the list since: the positions win.
  const isPlaceKnown =
    isSorted(asSeen) ||
    !isSorted(rest) ||
    !isSorted(back.map(({ task }) => task))
  const list = isPlaceKnown ? asSeen : [...rest]
  const others = moved
    .filter(({ at }) => !isPlaceKnown || at === undefined)
    .map(({ task }) => task)
    .sort(compareTasks)
  for (const task of others) {
    // Between two tasks when it fits there, else at one of the ends.
    const between = list.findIndex(
      (next, index) =>
        index > 0 &&
        compareTasks(list[index - 1]!, task) <= 0 &&
        compareTasks(task, next) < 0,
    )
    const isFirst = list.length > 0 && compareTasks(task, list[0]!) < 0
    list.splice(between > 0 ? between : isFirst ? 0 : list.length, 0, task)
  }
  return list
}
