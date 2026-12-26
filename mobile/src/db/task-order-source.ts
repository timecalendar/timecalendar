/**
 * What gives the order of the tasks. "position" once each one has the position that
 * matches what the student saw. "integer" when saving them failed: the column `order`,
 * from the version before, is then the only trace of that order, and stays the rule.
 * "unknown" until the app started.
 *
 * In memory, so an edit asks nothing more of the database.
 */
export type TaskOrder = "unknown" | "integer" | "position"

let current: TaskOrder = "unknown"

export const getTaskOrder = (): TaskOrder => current

/** After the transaction that saves the positions, never inside it. */
export const setTaskOrder = (order: "integer" | "position"): void => {
  current = order
}
