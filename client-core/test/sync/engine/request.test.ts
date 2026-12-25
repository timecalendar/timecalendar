import { describe, expect, it } from "vitest"
import type { QueueRow } from "../../../src/sync/contract"
import { getOutgoing } from "../../../src/sync/engine/request"
import { event, row, task } from "./device"

// The account deletes the tasks that it has on a deleted event, with it. So the order
// of the changes in a request decides which tasks stay.

const deletionOf = (record: string) =>
  row({ id: `delete ${record}`, record, action: "delete", fields: [] })
const ofTask = (id: string, record: string, more: Partial<QueueRow> = {}) =>
  row({ id, kind: "task", record, fields: ["owner"], ...more })

type Owners = Readonly<Record<string, string>>

/** One request, with each task on the event that `owners` says. */
const getChanges = (
  queue: readonly QueueRow[],
  owners: Owners,
  mostBytes = Number.POSITIVE_INFINITY,
) => {
  const tasks = Object.entries(owners).map(([record, owner]) =>
    task(record, record, owner),
  )
  const records = [event(), ...tasks]
  return getOutgoing({ queue, records }, mostBytes).changes
}
const getIds = (...given: Parameters<typeof getChanges>) =>
  getChanges(...given).map(({ id }) => id)
/** With the comma behind it. */
const getSize = (one: QueueRow, owners: Owners) =>
  JSON.stringify(getChanges([one], owners)[0]).length + 1

describe("the moves of the tasks and the deletions of the events", () => {
  it("sends a move before the deletions, but after the one of its own event", () => {
    const rows = [
      ofTask("text", "leaving", { fields: ["text"] }),
      deletionOf("A"),
      row({ id: "title", fields: ["title"] }),
      ofTask("leaves", "leaving"),
      deletionOf("B"),
      ofTask("comes", "coming"),
      ofTask("comes too", "other"),
    ]
    const owners = { leaving: "stays", coming: "A", other: "A" }
    expect(getIds(rows, owners)).toEqual([
      "text",
      "leaves",
      "delete A",
      "comes",
      "comes too",
      "title",
      "delete B",
    ])
  })

  it("sends the deletion of the event where a task goes before the one it leaves", () => {
    const rows = [deletionOf("A"), deletionOf("B"), ofTask("move", "task")]
    expect(getIds(rows, { task: "B" })).toEqual([
      "delete B",
      "move",
      "delete A",
    ])
  })

  it("keeps the order of two deletions when two tasks cross", () => {
    const rows = [
      deletionOf("A"),
      deletionOf("B"),
      ofTask("to B", "one"),
      ofTask("to A", "other"),
    ]
    expect(getIds(rows, { one: "B", other: "A" })).toEqual([
      "delete A",
      "to A",
      "delete B",
      "to B",
    ])
  })

  // The answer to the creation may be lost: then the account has this task already.
  it("moves no deletion further up when a new task moves", () => {
    const rows = [
      ofTask("creation", "new", { action: "create", fields: ["owner"] }),
      deletionOf("A"),
      deletionOf("B"),
      ofTask("move of the new one", "new"),
      ofTask("move", "task"),
    ]
    expect(getIds(rows, { new: "stays", task: "B" })).toEqual([
      "creation",
      "move of the new one",
      "delete A",
      "delete B",
      "move",
    ])
  })

  it("sends a deletion and the moves to its event in one message", () => {
    const rows = [
      row({ id: "title", fields: ["title"] }),
      deletionOf("A"),
      ofTask("move", "one"),
      ofTask("other move", "other"),
    ]
    const owners = { one: "A", other: "A" }
    const [title = 0, ...sizes] = rows.map((one) => getSize(one, owners))
    const ofGroup = sizes.reduce((sum, size) => sum + size, 0)
    expect(getIds(rows, owners, title + ofGroup)).toHaveLength(4)
    expect(getIds(rows, owners, title + ofGroup - 1)).toEqual(["title"])
    // Then it is first, and a message too small for all of it still leaves.
    const rest = rows.slice(1)
    expect(getIds(rest, owners, ofGroup)).toHaveLength(3)
    expect(getIds(rest, owners, ofGroup - 1)).toEqual(["delete A", "move"])
  })
})
