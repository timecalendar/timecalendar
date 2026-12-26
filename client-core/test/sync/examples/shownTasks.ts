import { EXCHANGES } from "./exchanges"
import { ACCOUNT_LIMITS } from "../../../src/limits"
import type { AnyChange } from "../../../src/sync/contract"
import { EVENT_TASK } from "./data"

const others = (count: number) =>
  Array.from({ length: count }, (_, index) => `other-${index}`)

/** What a device can write in `tasks`, and whether the task of its event comes back. */
export const SHOWN_TASKS: readonly (readonly [string, unknown, boolean])[] = [
  ["nothing", undefined, false],
  ["the task", [EVENT_TASK], false],
  ["another one", others(1), true],
  [
    "the task, last of those the server reads",
    [...others(ACCOUNT_LIMITS.shownTasks - 1), EVENT_TASK],
    false,
  ],
  [
    "the task, after those the server reads",
    [...others(ACCOUNT_LIMITS.shownTasks), EVENT_TASK],
    true,
  ],
  ["a text", "none", false],
  ["a number", 7, false],
  ["an object", {}, false],
  ["null", null, false],
]

/** The deletion of an event by a device that has read its task, with this `tasks`. */
export function deleteEventShowing(tasks: unknown) {
  const found = EXCHANGES.find(
    ({ name }) => name === "an event deleted with a task it did not know",
  )
  if (!found) throw new Error("No example")
  const { before, request } = found
  const position = before.account.version
  const changes = request.changes.map(
    (change) => ({ ...change, seen: position, tasks }) as AnyChange,
  )
  return { before, request: { ...request, position, changes } }
}
