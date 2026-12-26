/** @jest-environment ./jest/node-environment.js */

import {
  checklistItems,
  db,
  eq,
  writeStudentEdits,
  writeSyncOperations,
} from "@/db"
import { commitSync } from "@/features/calendar/data/sync/repository"
import { recordUnknownError } from "@/firebase"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  classRow,
  insertCalendars,
  insertOldTask,
  insertPersonalEvent,
  readTaskRows,
} from "@/test-support/task-database"

import { saveTaskOwnersAtStart } from "./class-copies"
import { saveTaskPositionsAtStart } from "./first-positions"
import {
  addTask,
  attachTask,
  removeTask,
  reorderTasks,
  undoTaskEdit,
} from "./repository"
import { readTasks, type Task } from "./tasks"

// The update that orders the tasks by position: no list may change on the screen.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    jest
      .requireActual<typeof import("node:crypto")>("node:crypto")
      .randomUUID(),
}))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
  database.runSync("PRAGMA user_version = 0")
  jest.mocked(recordUnknownError).mockClear()
  insertCalendars("cal-1")
})

const classes = (prefix: string, count = 1) =>
  Array.from({ length: count }, (_, index) =>
    classRow({
      uid: `${prefix}-${index}`,
      title: `Subject ${index}`,
      start: new Date(Date.UTC(2026, 9, 5 + index, 6)).toISOString(),
    }),
  )

const start = () => {
  saveTaskOwnersAtStart()
  saveTaskPositionsAtStart()
}

const uuidsOf = (event: string) =>
  readTasks()
    .byEvent.get(event)
    ?.map(({ item }) => item.uuid)

/** Every list of the screens: one for each class or event, and the tasks without. */
function lists(sort: (tasks: Task[]) => Task[]): Record<string, string[]> {
  const { byEvent, tasks } = readTasks()
  const all = new Map([...byEvent].map(([uid, own]) => [uid, [...own]]))
  for (const task of tasks) {
    if (task.place !== "notFound") continue
    const key = `without ${task.savedClass?.start ?? ""}`
    all.set(key, [...(all.get(key) ?? []), task])
  }
  return Object.fromEntries(
    [...all].map(([key, own]) => [key, sort(own).map(({ item }) => item.uuid)]),
  )
}

/** The rules of the version before, on the rows as they are stored. */
function listsBefore() {
  const rows = readTaskRows()
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  return lists((tasks) => {
    const own = tasks.map((task) => ({
      ...rows.get(task.item.uuid)!,
      task,
    }))
    const isByPosition =
      tasks[0]!.place !== "notFound" &&
      new Set(own.map(({ eventUid }) => eventUid.trim())).size > 1
    return own
      .sort(
        (a, b) =>
          (isByPosition ? compare(a.position ?? "~", b.position ?? "~") : 0) ||
          a.order - b.order ||
          compare(a.uuid, b.uuid),
      )
      .map(({ task }) => task)
  })
}

const listsNow = () =>
  lists((tasks) => tasks.sort((a, b) => a.item.order - b.item.order))

const setPlace = (
  uuid: string,
  values: { order?: number; position?: string | null },
) =>
  db
    .update(checklistItems)
    .set(values)
    .where(eq(checklistItems.uuid, uuid))
    .run()

const allPositions = () =>
  Object.fromEntries(
    [...readTaskRows()].map(([uuid, { position }]) => [uuid, position]),
  )

describe("a phone with 900 tasks", () => {
  // A small generator, so that a failure comes back.
  let state = 7
  const below = (max: number) => {
    state = (state * 48271) % 2147483647
    return state % max
  }
  const LONG = "é".repeat(2500)

  // Tasks of classes, of classes that are gone, of classes that the school made again,
  // of events with spaces around their id. With the same `order` for several of them.
  async function fill(position: () => string | null) {
    await commitSync(classes("OLD", 40))
    for (let index = 0; index < 20; index += 1)
      insertPersonalEvent(index % 2 ? `  pers-${index} ` : `pers-${index}`)
    const uuids = Array.from({ length: 900 }, (_, index) => `t${index}`)
    for (const [index, uuid] of uuids.slice(0, 700).entries())
      insertOldTask(
        uuid,
        [
          `OLD-${below(40)}`,
          `GONE-${below(10)}`,
          `${index % 2 ? " " : ""}pers-${below(20)}`,
        ][index % 3]!,
        below(12),
        index % 50 === 0 ? LONG : ` text ${uuid} `,
      )
    saveTaskOwnersAtStart()
    // Each class has another id now, and half of them another title too.
    await commitSync(
      classes("NEW", 40).map((row, index) =>
        index % 2 ? row : { ...row, title: "Another subject" },
      ),
    )
    for (const uuid of uuids.slice(700))
      insertOldTask(uuid, `NEW-${below(40)}`, below(12))
    saveTaskOwnersAtStart()
    for (const uuid of uuids) setPlace(uuid, { position: position() })
  }

  const POSITIONS: [string, () => string | null][] = [
    ["none has a position", () => null],
    ["some have one, many the same", () => ["V", "V1", "a", null][below(4)]!],
    ["every one has the same", () => "V"],
  ]

  it.each(POSITIONS)(
    "keeps the order of each list and each text when %s",
    async (_name, position) => {
      await fill(position)
      const before = listsBefore()
      expect(Object.keys(before).length).toBeGreaterThan(70)
      const written = () =>
        [...readTaskRows()].map(
          ([uuid, { order: _order, position: _position, ...rest }]) => [
            uuid,
            rest,
          ],
        )
      const contents = written()

      start()
      expect(recordUnknownError).not.toHaveBeenCalled()
      expect(listsNow()).toEqual(before)
      expect(written()).toEqual(contents)
      expect(Object.values(allPositions())).not.toContain(null)
      expect(
        [...readTaskRows().values()].filter(({ content }) => content === LONG),
      ).toHaveLength(14)

      // The start after changes nothing.
      const positions = allPositions()
      start()
      expect(allPositions()).toEqual(positions)
    },
  )
})

describe("equal positions with the opposite order", () => {
  it("keep the order of one list", async () => {
    await commitSync(classes("C"))
    for (const [index, uuid] of ["c", "b", "a"].entries()) {
      insertOldTask(uuid, "C-0", index + 1)
      setPlace(uuid, { position: "V" })
    }
    start()
    expect(uuidsOf("C-0")).toEqual(["c", "b", "a"])
  })

  it("keep the order of a class that the school made again", async () => {
    await commitSync(classes("OLD"))
    insertOldTask("b", "OLD-0", 1)
    saveTaskOwnersAtStart()
    await commitSync(classes("NEW"))
    insertOldTask("a", "NEW-0", 2)
    for (const uuid of ["a", "b"]) setPlace(uuid, { position: "V" })
    start()
    expect(uuidsOf("NEW-0")).toEqual(["b", "a"])

    // After the update, only the shared rule decides: position, then id.
    for (const uuid of ["a", "b"])
      writeSyncOperations([
        { do: "put", kind: "task", record: uuid, fields: { position: "V" } },
      ])
    expect(uuidsOf("NEW-0")).toEqual(["a", "b"])
    setPlace("a", { order: 2 })
    start()
    expect(uuidsOf("NEW-0")).toEqual(["a", "b"])
  })
})

it("follows an older version that orders and adds, then the update again", async () => {
  await commitSync(classes("C"))
  for (const [index, uuid] of ["a", "b", "c"].entries())
    insertOldTask(uuid, "C-0", index + 1)
  start()
  reorderTasks("C-0", ["b", "c", "a"])

  // The version before only knows `order`.
  for (const [index, uuid] of ["c", "a", "b"].entries())
    setPlace(uuid, { order: index + 1 })
  insertOldTask("0", "C-0", 4)
  start()
  expect(uuidsOf("C-0")).toEqual(["c", "a", "b", "0"])
  const last = addTask("C-0", "Last")
  expect(uuidsOf("C-0")).toEqual(["c", "a", "b", "0", last])
})

it("shows the order of before when the phone has no room, and saves it later", async () => {
  await commitSync(classes("C"))
  for (const [index, uuid] of ["c", "b", "a"].entries())
    insertOldTask(uuid, "C-0", index + 1)
  saveTaskOwnersAtStart()
  const error = new Error("disk full")
  database.onExecute = (source) => {
    if (/^update/iu.test(source)) throw error
  }
  saveTaskPositionsAtStart()
  expect(recordUnknownError).toHaveBeenCalledWith(
    error,
    "event-checklists/save-positions",
  )
  expect(uuidsOf("C-0")).toEqual(["c", "b", "a"])
  expect(() => addTask("C-0", "No room")).toThrow("disk full")

  database.onExecute = undefined
  const last = addTask("C-0", "Last")
  expect(uuidsOf("C-0")).toEqual(["c", "b", "a", last])
  start()
  expect(uuidsOf("C-0")).toEqual(["c", "b", "a", last])
})

describe("a first start that was interrupted", () => {
  const breakSecondUpdate = () => {
    let updates = 0
    database.onExecute = (source) => {
      if (/^update/iu.test(source) && (updates += 1) > 1)
        throw new Error("interrupted")
    }
  }
  const failToStart = () => {
    breakSecondUpdate()
    saveTaskPositionsAtStart()
    database.onExecute = undefined
    expect(recordUnknownError).toHaveBeenCalledTimes(1)
  }

  /** x, y, z in the order of the version before, and positions that say y, x, z. */
  const insertHalfPlaced = (event: string) => {
    for (const [index, uuid] of ["x", "y", "z"].entries())
      insertOldTask(uuid, event, index + 1)
    setPlace("x", { position: "B" })
    setPlace("y", { position: "A" })
  }

  beforeEach(async () => {
    await commitSync(classes("C", 2))
    insertHalfPlaced("C-0")
    saveTaskOwnersAtStart()
    failToStart()
  })

  it("shows the order of the version before", () => {
    expect(uuidsOf("C-0")).toEqual(["x", "y", "z"])
  })

  it("keeps it when a task is deleted, and brought back", () => {
    const undo = removeTask("z")
    expect(uuidsOf("C-0")).toEqual(["x", "y"])
    undoTaskEdit(undo, "Europe/Paris")
    expect(uuidsOf("C-0")).toEqual(["x", "y", "z"])
    start()
    expect(uuidsOf("C-0")).toEqual(["x", "y", "z"])
  })

  it("keeps it when a task goes to another class", () => {
    attachTask("z", "C-1")
    expect(uuidsOf("C-0")).toEqual(["x", "y"])
  })

  it("keeps it when the positions still cannot be saved", () => {
    breakSecondUpdate()
    removeTask("z")
    database.onExecute = undefined
    expect(uuidsOf("C-0")).toEqual(["x", "y"])
    start()
    expect(uuidsOf("C-0")).toEqual(["x", "y"])
  })

  it("keeps it when an account changes a task of the list", () => {
    writeSyncOperations([
      { do: "put", kind: "task", record: "z", fields: { position: "0" } },
    ])
    expect(uuidsOf("C-0")).toEqual(["x", "y", "z"])
    start()
    expect(uuidsOf("C-0")).toEqual(["x", "y", "z"])
  })

  it("asks nothing more of an edit once it is done", () => {
    start()
    const queries: string[] = []
    database.onExecute = (source) => queries.push(source)
    removeTask("z")
    expect(queries.filter((query) => /pragma|over list/iu.test(query))).toEqual(
      [],
    )
  })
})

it("keeps the order of the tasks of an event deleted and brought back before the positions are done", () => {
  insertPersonalEvent("pers-1")
  for (const [index, uuid] of ["x", "y", "z"].entries())
    insertOldTask(uuid, "pers-1", index + 1)
  setPlace("x", { position: "B" })
  setPlace("y", { position: "A" })
  database.onExecute = (source) => {
    if (/^update/iu.test(source)) throw new Error("interrupted")
  }
  saveTaskPositionsAtStart()
  database.onExecute = undefined
  const { undo } = writeStudentEdits([
    { do: "delete", kind: "personalEvent", record: "pers-1" },
  ])
  writeStudentEdits(undo)
  expect(uuidsOf("pers-1")).toEqual(["x", "y", "z"])
})

it.each([
  ["", false],
  [", after a start that failed", true],
])(
  "has nothing to do at the next start when one id holds two lists%s",
  (_name, fails) => {
    insertPersonalEvent("both")
    insertOldTask("lost", "both", 1)
    insertOldTask("found", "both", 2)
    const own = (uuid: string, position: string, owner: object) =>
      db
        .update(checklistItems)
        .set({ position, owner: JSON.stringify(owner) })
        .where(eq(checklistItems.uuid, uuid))
        .run()
    own("lost", "b", { classId: "both" })
    own("found", "a", { personalEvent: "both" })

    if (fails) {
      database.onExecute = (source) => {
        if (/^update/iu.test(source)) throw new Error("interrupted")
      }
      saveTaskPositionsAtStart()
      database.onExecute = undefined
    }
    start()
    const rows = readTaskRows()
    const queries: string[] = []
    database.onExecute = (source) => queries.push(source)
    saveTaskPositionsAtStart()
    expect(queries).toHaveLength(7)
    expect(queries.filter((query) => /^(insert|update)/iu.test(query))).toEqual(
      [],
    )
    expect(readTaskRows()).toEqual(rows)
  },
)

it("reads the table a few times at the first start, whatever the number of classes", () => {
  for (let index = 0; index < 60; index += 1)
    for (const order of [1, 2])
      insertOldTask(`t${index}-${order}`, `GONE-${index}`, order)
  const queries: string[] = []
  database.onExecute = (source) => queries.push(source)
  start()
  database.onExecute = undefined
  expect(
    queries.filter(
      (query) =>
        /^select/iu.test(query) &&
        /from "checklist_items"/iu.test(query) &&
        !/where "checklist_items"."uuid" =/iu.test(query),
    ).length,
  ).toBeLessThan(10)
})

it("asks for the events a few times, whatever the number of tasks without an owner", () => {
  for (let index = 0; index < 30; index += 1) {
    insertPersonalEvent(`pers-${index}`)
    for (const order of [1, 2])
      insertOldTask(`t${index}-${order}`, `pers-${index}`, order)
  }
  const queries: string[] = []
  database.onExecute = (source) => queries.push(source)
  start()
  database.onExecute = undefined
  expect(
    queries.filter((query) =>
      /from "(personal_events|calendar_events)"/iu.test(query),
    ).length,
  ).toBeLessThan(10)
  const rows = [...readTaskRows().values()]
  expect(rows.map(({ position }) => position)).not.toContain(null)
  // The task still waits for its owner.
  expect(new Set(rows.map(({ owner }) => owner))).toEqual(new Set([null]))
})

it("reads the tasks no more at the starts after the update", async () => {
  await commitSync(classes("C"))
  insertOldTask("a", "C-0")
  insertOldTask("b", "C-0")
  start()
  const queries: string[] = []
  database.onExecute = (source) => queries.push(source)
  saveTaskPositionsAtStart()
  // The transaction, one question on the copies in a transaction of its own, whether the
  // update was done, and one question on the order.
  expect(queries).toHaveLength(7)
})

it("keeps the order inside a class that is gone, after an older version", async () => {
  for (const [index, uuid] of ["a", "b", "c", "d"].entries())
    insertOldTask(uuid, index % 2 ? "GONE-1" : "GONE-2", index + 1)
  start()
  expect(listsNow()).toEqual({ "without ": ["a", "b", "c", "d"] })
  setPlace("a", { order: 9 })
  start()
  const [order = []] = Object.values(listsNow())
  expect(order.indexOf("c")).toBeLessThan(order.indexOf("a"))
  expect(order.indexOf("b")).toBeLessThan(order.indexOf("d"))
  const rows = readTaskRows()
  start()
  expect(readTaskRows()).toEqual(rows)
})
