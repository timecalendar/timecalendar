/** @jest-environment ./jest/node-environment.js */

import { ACCOUNT_LIMITS } from "@timecalendar/client-core/limits"

import {
  calendarEvents,
  checklistItems,
  db,
  eq,
  writeSyncOperations,
} from "@/db"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import {
  holdChanges,
  type NodeExpoDatabase,
} from "@/test-support/node-expo-sqlite"
import { deleteEvent } from "@/test-support/personal-event-edits"
import {
  classRow,
  insertCalendars,
  insertOldTask,
  insertPersonalEvent,
  ownerOf,
  readTaskRows,
} from "@/test-support/task-database"

import { saveTaskOwnersAtStart } from "./class-copies"
import {
  addTask,
  attachTask,
  removeTask,
  reorderTasks,
  setTaskDone,
  setTaskText,
  undoTaskEdit,
} from "./repository"
import { readTasks } from "./tasks"
import * as timetable from "./timetable"
import { readTimetable } from "./timetable"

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

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
  insertCalendars("cal-1")
  db.insert(calendarEvents)
    .values([
      classRow({ uid: "C-1" }),
      classRow({
        uid: "C-2",
        title: "Chimie TP",
        start: "2026-10-07T06:00:00.000Z",
      }),
    ])
    .run()
  insertPersonalEvent("pers-1")
})

/** The last position there is. */
const FULL = "z".repeat(ACCOUNT_LIMITS.texts.task.position)

const listOf = (event: string) =>
  readTasks()
    .byEvent.get(event)
    ?.map(({ item }) => item) ?? []
const texts = (event: string) => listOf(event).map(({ content }) => content)

/** A task that an account sent without a position. */
const learnUnplaced = (record: string, personalEvent: string) =>
  writeSyncOperations([
    {
      do: "put",
      kind: "task",
      record,
      fields: { owner: { personalEvent }, text: `Task ${record}` },
    },
  ])

describe("addTask", () => {
  it("keeps a copy of the class, and puts the task last", () => {
    const first = addTask(" C-1 ", "First")
    addTask("C-1", "Second")
    expect(texts("C-1")).toEqual(["First", "Second"])
    expect(ownerOf(first)).toMatchObject({
      class: { uid: "C-1", title: "Algèbre TD", start: "2026-10-05T06:00:00Z" },
    })
  })

  it("puts the task on an event of the student, whatever the spaces of its id", () => {
    const uuid = addTask("pers-1", "Call")
    expect(ownerOf(uuid)).toEqual({ personalEvent: "pers-1" })
    expect(texts("pers-1")).toEqual(["Call"])
  })

  it("puts it on the class when an event has the same id, and keeps it without the event", async () => {
    insertPersonalEvent("C-1")
    const uuid = addTask("C-1", "From the page of the class")
    expect(ownerOf(uuid)).toMatchObject({ class: { uid: "C-1" } })
    await deleteEvent({ uid: "C-1" })
    expect(texts("C-1")).toEqual(["From the page of the class"])
  })

  it("keeps the task when a refresh took the class away in the meantime", () => {
    addTask("GONE", "Still here")
    expect(readTasks().tasks[0]).toMatchObject({
      place: "notFound",
      item: { content: "Still here" },
    })
  })

  it("reads the classes of today, also when the phone is slow to tell that they changed", () => {
    readTimetable()
    const tell = holdChanges()
    db.update(calendarEvents)
      .set({ title: "Physique" })
      .where(eq(calendarEvents.uid, "C-1"))
      .run()
    const uuid = addTask("C-1", "Notebook")
    tell()
    expect(ownerOf(uuid)).toMatchObject({ class: { title: "Physique" } })
    expect(texts("C-1")).toEqual(["Notebook"])
  })

  it("comes after the tasks that an account sent without a position", () => {
    insertOldTask("z", "pers-1", 1)
    learnUnplaced("b", "pers-1")
    learnUnplaced("a", "pers-1")
    expect(texts("pers-1")).toEqual(["Task z", "Task a", "Task b"])
    addTask("pers-1", "Last")
    expect(texts("pers-1")).toEqual(["Task z", "Task a", "Task b", "Last"])
    // They have one now, and stay where the student saw them.
    const rows = [...readTaskRows().values()]
    expect(rows.map(({ position }) => position)).not.toContain(null)
  })
})

describe("changes of a task", () => {
  beforeEach(() => {
    insertOldTask("a", "C-1", 1)
    insertOldTask("b", "C-1", 2)
    insertOldTask("c", "C-1", 3)
    saveTaskOwnersAtStart()
  })

  it("change the text and the tick of that task only", () => {
    const before = readTaskRows()
    setTaskText("a", "Revise")
    setTaskDone("a", true)
    const after = readTaskRows()
    expect(after.get("a")).toMatchObject({ content: "Revise", isChecked: true })
    expect(after.get("a")?.updatedAt).not.toBe(before.get("a")?.updatedAt)
    expect(after.get("b")).toEqual(before.get("b"))
  })

  it("reorder writes only the task that moved", () => {
    reorderTasks("C-1", ["a", "c", "b"])
    expect(texts("C-1")).toEqual(["Task a", "Task c", "Task b"])

    const before = readTaskRows()
    reorderTasks("C-1", ["b", "a", "c"])
    const after = readTaskRows()
    expect(texts("C-1")).toEqual(["Task b", "Task a", "Task c"])
    for (const uuid of ["a", "c"])
      expect(after.get(uuid)?.position).toBe(before.get(uuid)?.position)
  })

  it("case 37: spreads equal positions before a task goes between them", () => {
    db.update(checklistItems).set({ position: "V" }).run()
    reorderTasks("C-1", ["b", "a", "c"])
    expect(texts("C-1")).toEqual(["Task b", "Task a", "Task c"])
    const positions = [...readTaskRows().values()].map(
      ({ position }) => position,
    )
    expect(new Set(positions).size).toBe(3)
  })

  it("the neighbours that make room are not edits of the student", () => {
    db.update(checklistItems).set({ position: "V" }).run()
    const before = readTaskRows()
    reorderTasks("C-1", ["b", "a", "c"])
    const after = readTaskRows()
    expect(after.get("a")!.updatedAt).not.toBe(before.get("a")!.updatedAt)
    expect(after.get("c")!.position).not.toBe("V")
    for (const uuid of ["b", "c"])
      expect(after.get(uuid)!.updatedAt).toBe(before.get(uuid)!.updatedAt)
  })

  it("undo of an attach leaves the neighbours where another device put them", () => {
    const there = addTask("C-2", "Already there")
    const put = (position: string) =>
      writeSyncOperations([
        { do: "put", kind: "task", record: there, fields: { position } },
      ])
    // Nothing fits after it: the task that comes takes the room of this one.
    put(FULL)
    const { updatedAt } = readTaskRows().get(there)!
    const undo = attachTask("b", "C-2")
    expect(texts("C-2")).toEqual(["Already there", "Task b"])
    expect(readTaskRows().get(there)).toMatchObject({ updatedAt })
    expect(readTaskRows().get(there)!.position).not.toBe(FULL)

    put("k")
    undoTaskEdit(undo, "Europe/Paris")
    expect(readTaskRows().get(there)!.position).toBe("k")
    expect(texts("C-1")).toEqual(["Task a", "Task b", "Task c"])
  })

  it("reorder keeps the tasks it was not told about, and changes nothing when it fails", () => {
    reorderTasks("C-1", ["c", "gone"])
    expect(texts("C-1")).toEqual(["Task c", "Task a", "Task b"])

    const before = readTaskRows()
    database.onExecute = (source) => {
      if (/^update/iu.test(source)) throw new Error("disk full")
    }
    expect(() => reorderTasks("C-1", ["b", "a", "c"])).toThrow("disk full")
    expect(readTaskRows()).toEqual(before)
  })

  it("remove deletes the row, and undo puts it back where it was", () => {
    reorderTasks("C-1", ["c", "a", "b"])
    const before = readTaskRows()
    const undo = removeTask("a")
    expect([...readTaskRows().keys()].sort()).toEqual(["b", "c"])
    undoTaskEdit(undo, "Europe/Paris")
    expect(texts("C-1")).toEqual(["Task c", "Task a", "Task b"])
    expect(readTaskRows().get("a")).toMatchObject({
      owner: before.get("a")!.owner,
      createdAt: before.get("a")!.createdAt,
    })
  })

  it("case 39: undo takes back what the action changed, and keeps what another device did since", () => {
    const undo = attachTask("b", "C-2", "Bring the coat")
    writeSyncOperations([
      { do: "put", kind: "task", record: "b", fields: { done: true } },
    ])
    undoTaskEdit(undo, "Europe/Paris")
    expect(texts("C-1")).toEqual(["Task a", "Task b", "Task c"])
    expect(readTaskRows().get("b")).toMatchObject({
      content: "Task b",
      isChecked: true,
    })
  })

  it("attach moves the task and its new text in one edit, and undo both", () => {
    addTask("C-2", "Already there")
    const undo = attachTask("b", "C-2", "Bring the coat")
    expect(texts("C-2")).toEqual(["Already there", "Bring the coat"])
    expect(texts("C-1")).toEqual(["Task a", "Task c"])
    expect(ownerOf("b")).toMatchObject({ class: { uid: "C-2" } })

    undoTaskEdit(undo, "Europe/Paris")
    expect(texts("C-1")).toEqual(["Task a", "Task b", "Task c"])
    expect(texts("C-2")).toEqual(["Already there"])
  })

  it("attach keeps nothing of a task that had no class yet, and undo lets it wait again", () => {
    insertCalendars("cal-2")
    insertOldTask("waits", "LATER")
    undoTaskEdit(attachTask("waits", "C-2"), "Europe/Paris")
    expect(readTaskRows().get("waits")).toMatchObject({
      owner: null,
      eventUid: "LATER",
    })
  })

  // An undo can give the task another id: only a position keeps its place.
  it.each([
    ["on an event", "pers-1"],
    ["on nothing that the phone has", "gone"],
  ])("undo keeps the order of tasks without a position, %s", (_name, event) => {
    for (const uuid of ["x", "y", "z"]) learnUnplaced(uuid, event)
    const shown = () =>
      readTasks()
        .tasks.filter(({ item }) => "xyz".includes(item.uuid))
        .map(({ item, position }) => [item.uuid, position !== null])
    const placed = ["x", "y", "z"].map((uuid) => [uuid, true])

    undoTaskEdit(attachTask("z", "C-2"), "Europe/Paris")
    expect(shown()).toEqual(placed)

    for (const uuid of ["x", "y", "z"]) {
      removeTask(uuid)
      learnUnplaced(uuid, event)
    }
    undoTaskEdit(removeTask("y"), "Europe/Paris")
    expect(shown()).toEqual(placed)
  })

  it("a task without a position takes one after the others, which move only without room", () => {
    const place = (position: string) =>
      writeSyncOperations([
        { do: "put", kind: "task", record: "a", fields: { position } },
      ])
    for (const uuid of ["a", "y", "z"]) learnUnplaced(uuid, "gone")
    place("W0V")
    removeTask("z")
    expect(readTaskRows().get("a")!.position).toBe("W0V")
    expect(readTaskRows().get("y")!.position! > "W0V").toBe(true)

    learnUnplaced("z", "gone")
    place(FULL)
    writeSyncOperations([{ do: "remove", kind: "task", record: "y" }])
    undoTaskEdit(attachTask("z", "C-2"), "Europe/Paris")
    const rows = readTaskRows()
    expect(rows.get("a")!.position).not.toBe(FULL)
    expect(rows.get("a")!.position! < rows.get("z")!.position!).toBe(true)
  })

  it("attach puts the task on an event of the student", () => {
    attachTask("a", "pers-1")
    expect(ownerOf("a")).toEqual({ personalEvent: "pers-1" })
  })
})

it("orders the tasks of a class that the school made again under another id", () => {
  insertOldTask("a", "C-1", 1)
  insertOldTask("b", "C-1", 2)
  saveTaskOwnersAtStart()
  reorderTasks("C-1", ["b", "a"])
  db.update(calendarEvents)
    .set({ uid: "NEW" })
    .where(eq(calendarEvents.uid, "C-1"))
    .run()
  addTask("NEW", "Later")
  expect(texts("NEW")).toEqual(["Task b", "Task a", "Later"])
  expect(listOf("NEW").map(({ order }) => order)).toEqual([1, 2, 3])

  const uuid = listOf("NEW")[2]!.uuid
  reorderTasks("NEW", ["b", uuid, "a"])
  expect(texts("NEW")).toEqual(["Task b", "Later", "Task a"])
})

it("loads the timetable at most once per fallback call with multiple class-owned tasks", () => {
  addTask("C-1", "C1 task 1")
  addTask("C-1", "C1 task 2")
  addTask("C-2", "C2 task 1")
  addTask("C-2", "C2 task 2")
  addTask("C-2", "C2 task 3")
  learnUnplaced("unplaced-1", "pers-1")
  // Re-issue C-1 under a new uid so targeting NEW triggers the full fallback path.
  db.update(calendarEvents)
    .set({ uid: "NEW" })
    .where(eq(calendarEvents.uid, "C-1"))
    .run()

  const spy = jest.spyOn(timetable, "loadTimetable")
  try {
    addTask("NEW", "Fallback add")
    expect(spy).toHaveBeenCalledTimes(1)

    spy.mockClear()
    attachTask("unplaced-1", "NEW")
    expect(spy).toHaveBeenCalledTimes(1)
  } finally {
    spy.mockRestore()
  }
})
