import type { Task, TaskPlace } from "@/features/event-checklists/data"

/** In the order of the screen: the rules of `findClass`, then the other ways. */
export const TASK_PLACES = [
  1,
  2,
  3,
  4,
  "personalEvent",
  "id",
  "notFound",
] as const satisfies readonly TaskPlace[]

export function countTaskPlaces(
  tasks: readonly Pick<Task, "place">[],
): Record<TaskPlace, number> {
  const counts = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    personalEvent: 0,
    id: 0,
    notFound: 0,
  }
  for (const { place } of tasks) counts[place] += 1
  return counts
}
