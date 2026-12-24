import { describe, expect, it } from "vitest"
import examples from "../examples/tasks.json"

/** What `move` does to a list of ids: the package's rule, or the phone's. */
export type MoveInList = (
  ids: readonly string[],
  moved: string,
  direction: "up" | "down",
) => string[]

/** Runs the moves of the table (examples/tasks.json) on one copy of the rule. */
export function describeTaskMoves(name: string, move: MoveInList) {
  describe(name, () => {
    it.each(examples.moves)("moves $name", (example) => {
      const direction = example.direction === "up" ? "up" : "down"
      expect(move(example.tasks, example.moved, direction)).toEqual(
        example.order,
      )
    })
  })
}
