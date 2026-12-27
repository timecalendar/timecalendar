import { describe, expect, it } from "vitest"
import type { QueueRow } from "../../../src/sync/contract"
import { getOutgoing, getSendable } from "../../../src/sync/engine/request"
import { createRandom } from "../simulator/script"
import { event, row, task } from "./device"

// The account deletes the tasks that it has on a deleted event, with it. So the order
// of the changes in a request decides which tasks stay.

const deletionOf = (record: string) =>
  row({ id: `delete ${record}`, record, action: "delete", fields: [] })
const ofTask = (id: string, record: string, more: Partial<QueueRow> = {}) =>
  row({ id, kind: "task", record, fields: ["owner"], ...more })

const EVENTS = ["A", "B", "C"]
const isDeletion = ({ kind, action }: QueueRow) =>
  kind === "personalEvent" && action === "delete"

/** The event of each task, null for a class. */
type Owners = Readonly<Record<string, string | null>>

/** The ids of one request, with the tasks as this device shows them. */
const getIds = (queue: readonly QueueRow[], owners: Owners) => {
  const tasks = Object.entries(owners).map(([record, owner]) => {
    const { fields, ...ref } = task(record, record, owner ?? "")
    const isForClass = owner === null && { owner: { classId: "math" } }
    return { ...ref, fields: { ...fields, ...isForClass } }
  })
  const events = EVENTS.map((record) => event({}, record))
  const records = [event(), ...events, ...tasks]
  const { changes } = getOutgoing({ queue, records }, Number.POSITIVE_INFINITY)
  return changes.map(({ id }) => id)
}

/** Rows of a queue in any order, and tasks on any event or for a class. */
function drawQueue(seed: number) {
  const { pick, upTo, isTrue } = createRandom(seed)
  const tasks = ["one", "two", "three"]
  const owners: Owners = Object.fromEntries(
    tasks.map((record) => [record, pick([...EVENTS, "stays", null])]),
  )
  const draw = (): QueueRow =>
    pick([
      deletionOf(pick(EVENTS)),
      row({ record: pick(EVENTS), fields: ["title"] }),
      row({ record: pick(EVENTS), action: "create" }),
      row({
        kind: "calendar",
        record: "calendar",
        action: "delete",
        fields: [],
      }),
      ofTask("", pick(tasks)),
      ofTask("", pick(tasks), { fields: ["owner", "text"] }),
      ofTask("", pick(tasks), { fields: ["text"] }),
      ofTask("", pick(tasks), { action: "create", fields: ["owner", "text"] }),
      ofTask("", pick(tasks), { action: "delete", fields: [] }),
    ])
  const rows = Array.from({ length: 2 + upTo(10) }, (_, place) => ({
    ...draw(),
    id: `row ${place}`,
    accepted: isTrue(0.1) ? 42 : null,
    refused: isTrue(0.1) ? [{ field: null, reason: "invalid" as const }] : [],
  }))
  return { rows, owners }
}

describe("the moves of the tasks and the deletions of the events", () => {
  it("sends a move to what stays before the deletions, and no other one", () => {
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
      "title",
      "delete B",
      "comes",
      "comes too",
    ])
  })

  it("keeps the order when a task goes from one deleted event to another", () => {
    const rows = [deletionOf("A"), deletionOf("B"), ofTask("move", "task")]
    expect(getIds(rows, { task: "B" })).toEqual([
      "delete A",
      "delete B",
      "move",
    ])
  })

  it("keeps the order when two tasks cross between two deleted events", () => {
    const rows = [
      deletionOf("A"),
      deletionOf("B"),
      ofTask("to B", "one"),
      ofTask("to A", "other"),
    ]
    expect(getIds(rows, { one: "B", other: "A" })).toEqual([
      "delete A",
      "delete B",
      "to B",
      "to A",
    ])
  })

  // Before its creation, the account would not know the task that moves.
  it("keeps the move of a new task behind its creation", () => {
    const creation = ofTask("creation", "new", {
      action: "create",
      fields: ["owner"],
    })
    const owners = { new: "stays", task: "B" }
    const rows = [
      creation,
      deletionOf("A"),
      deletionOf("B"),
      ofTask("move of the new one", "new"),
      ofTask("move", "task"),
    ]
    expect(getIds(rows, owners)).toEqual([
      "creation",
      "move of the new one",
      "delete A",
      "delete B",
      "move",
    ])
    const others = [deletionOf("A"), creation, ofTask("move", "new")]
    expect(getIds(others, owners)).toEqual(["delete A", "creation", "move"])
  })

  it("changes the place of nothing else, whatever waits", () => {
    let count = 0
    for (let seed = 1; seed <= 1000; seed += 1) {
      const { rows, owners } = drawQueue(seed)
      const before = getSendable(rows)
      const isDeleted = new Set(
        before.filter(isDeletion).map(({ record }) => record),
      )
      const isNew = new Set(
        before
          .filter(({ action }) => action === "create")
          .map(({ record }) => record),
      )
      const goesFirst = ({ kind, action, fields, record }: QueueRow) =>
        kind === "task" &&
        action === "set" &&
        fields.includes("owner") &&
        !isNew.has(record) &&
        !isDeleted.has(owners[record] ?? "")

      const first = before.findIndex(isDeletion)
      const behind = first < 0 ? [] : before.slice(first)
      const moved = behind.filter(goesFirst)
      const others = before.filter((one) => !moved.includes(one))
      others.splice(Math.max(first, 0), 0, ...moved)
      expect(getIds(rows, owners)).toEqual(others.map(({ id }) => id))
      count += moved.length
    }
    expect(count).toBeGreaterThan(100)
  })
})

// The deletion of a task lists its owner when the task goes only because its event does.
it("says of a deletion that its task goes with its event, and of no other one", () => {
  const isDeleted = { action: "delete" as const, record: "gone" }
  const queue = [
    ofTask("with its event", "gone", isDeleted),
    ofTask("by itself", "gone", { ...isDeleted, fields: [] }),
    ofTask("move", "task"),
  ]
  const { changes } = getOutgoing(
    { queue, records: [task("task", "task", "A")] },
    Number.POSITIVE_INFINITY,
  )
  const flags = changes.map((one) => [
    one.id,
    "withEvent" in one && one.withEvent,
  ])
  expect(flags).toEqual([
    ["with its event", true],
    ["by itself", false],
    ["move", false],
  ])
})

it("sends the tasks that an event showed with its deletion, also when there were none", () => {
  const deletion = (id: string, fields: readonly string[], more = {}) => ({
    ...ofTask(id, id, { action: "delete", fields }),
    kind: "personalEvent" as const,
    ...more,
  })
  const queue = [
    deletion("two", ["a", "b"]),
    deletion("none", []),
    // The id of a task is any text, also the name of a field.
    deletion("odd", ["owner"]),
    ofTask("task", "task", { action: "delete", fields: [] }),
  ]
  const { changes } = getOutgoing(
    { queue, records: [] },
    Number.POSITIVE_INFINITY,
  )
  expect(
    changes.map((one) => ({
      id: one.id,
      tasks: "tasks" in one && one.tasks,
      withEvent: "withEvent" in one,
    })),
  ).toEqual([
    { id: "two", tasks: ["a", "b"], withEvent: false },
    { id: "none", tasks: [], withEvent: false },
    { id: "odd", tasks: ["owner"], withEvent: false },
    { id: "task", tasks: false, withEvent: false },
  ])
})
