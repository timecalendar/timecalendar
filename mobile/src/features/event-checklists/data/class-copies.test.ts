/** @jest-environment ./jest/node-environment.js */

import { calendarEvents, db, eq, userCalendars } from "@/db"
import {
  commitSync,
  replaceAll,
} from "@/features/calendar/data/sync/repository"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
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
import { importTasks } from "./import"
import { attachTask, removeTask, undoTaskEdit } from "./repository"
import { readTasks } from "./tasks"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const START = "2026-10-05T06:00:00Z"
const algebra = classRow({ uid: "C-1" })
const chemistry = (uid: string) =>
  classRow({ uid, title: "Chimie TP", start: "2026-10-07T06:00:00.000Z" })

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
})

const insertClasses = (...rows: (typeof algebra)[]) =>
  void db.insert(calendarEvents).values(rows).run()

const placeOf = (uuid: string) =>
  readTasks().tasks.find(({ item }) => item.uuid === uuid)?.place

describe("the first refresh after the update", () => {
  beforeEach(() => {
    insertCalendars("cal-1")
    insertClasses(algebra)
    insertOldTask("t1", "C-1")
  })

  it("copies the class before the school's new answer replaces it", async () => {
    // Never started before: the refresh is what the update meets first.
    await commitSync([classRow({ ...algebra, uid: "NEW", location: "C3" })])
    expect(ownerOf("t1")).toMatchObject({
      class: { uid: "C-1", title: "Algèbre TD", start: START },
    })
    expect(readTasks().tasks[0]).toMatchObject({
      place: 3,
      item: { eventUid: "NEW", content: "Task t1" },
    })
  })

  it.each([
    ["gets a new id", classRow({ uid: "NEW", location: "C3" }), 3],
    ["has its id reused for another class", chemistry("C-1"), "notFound"],
  ] as const)(
    "keeps the previous copy while a second calendar loads and the class %s",
    async (_, next, place) => {
      insertCalendars("cal-2")
      await commitSync([next])
      expect(ownerOf("t1")).toMatchObject({
        class: { uid: "C-1", title: "Algèbre TD", start: START },
      })
      expect(placeOf("t1")).toBe(place)
    },
  )

  it("copies it before replacing the whole table too", async () => {
    await replaceAll([])
    expect(ownerOf("t1")).toMatchObject({ class: { uid: "C-1" } })
    expect(placeOf("t1")).toBe("notFound")
  })

  it("copies it at the start, before a calendar can be removed", async () => {
    saveTaskOwnersAtStart()
    db.delete(calendarEvents).run()
    db.delete(userCalendars).run()
    expect(readTasks().tasks[0]).toMatchObject({
      place: "notFound",
      savedClass: { title: "Algèbre TD", start: START },
    })
  })

  it.each([
    ["while the copies are written", /^update "checklist_items"/iu],
    ["when the old classes are removed", /^delete from "calendar_events"/iu],
    ["while the new classes are written", /^insert into "calendar_events"/iu],
  ])("changes nothing when it fails %s", async (_name, statement) => {
    const before = dump(database)
    database.onExecute = (source) => {
      if (statement.test(source)) throw new Error("disk full")
    }
    await expect(commitSync([chemistry("C-2")])).rejects.toThrow("disk full")
    expect(dump(database)).toEqual(before)

    database.onExecute = undefined
    await commitSync([chemistry("C-2")])
    expect(ownerOf("t1")).toMatchObject({ class: { uid: "C-1" } })
  })

  it("does not change what the student sees as the date of the task", async () => {
    const { updatedAt } = readTaskRows().get("t1")!
    await commitSync([algebra])
    expect(readTaskRows().get("t1")).toMatchObject({
      updatedAt,
      fieldStates: null,
    })
  })

  it("writes the copy once", async () => {
    await commitSync([algebra])
    const before = readTaskRows()
    const written: string[] = []
    database.onExecute = (source) => {
      if (/^update "checklist_items"/iu.test(source)) written.push(source)
    }
    await commitSync([classRow({ ...algebra, title: "Renamed" })])
    saveTaskOwnersAtStart()
    expect(written).toEqual([])
    expect(readTaskRows()).toEqual(before)
  })
})

describe("a task whose class was already gone", () => {
  it("keeps the id, without a name, and never follows it later", async () => {
    insertCalendars("cal-1")
    insertClasses(chemistry("C-2"))
    insertOldTask("t1", "C-1")
    saveTaskOwnersAtStart()
    expect(ownerOf("t1")).toEqual({ classId: "C-1" })

    // The school gives the id to another class.
    await commitSync([chemistry("C-1")])
    expect(readTasks().tasks[0]).toMatchObject({
      place: "notFound",
      savedClass: null,
    })
  })

  it("does not go to a class of a calendar added later that has the same id", async () => {
    insertCalendars("cal-1")
    insertClasses(chemistry("C-2"))
    insertOldTask("t1", "C-1")
    saveTaskOwnersAtStart()
    insertCalendars("cal-2")
    await commitSync([
      chemistry("C-2"),
      classRow({ uid: "C-1", title: "Other school", calendarId: "cal-2" }),
    ])
    expect(ownerOf("t1")).toEqual({ classId: "C-1" })
    expect(placeOf("t1")).toBe("notFound")
  })

  it("waits while a calendar shows no class yet", async () => {
    insertCalendars("cal-1", "cal-2")
    insertClasses(chemistry("C-2"))
    insertOldTask("t1", "C-1")
    saveTaskOwnersAtStart()
    expect(ownerOf("t1")).toBeNull()
    expect(placeOf("t1")).toBe("notFound")

    await commitSync([
      chemistry("C-2"),
      classRow({ ...algebra, calendarId: "cal-2" }),
    ])
    expect(placeOf("t1")).toBe(1)
  })
})

describe("the tasks of the old app", () => {
  const importOne = () =>
    db.transaction((tx) =>
      importTasks(tx, [
        {
          uuid: "t1",
          eventUid: " C-1 ",
          text: "Revise",
          done: false,
          order: 1,
          createdAt: null,
          updatedAt: null,
        },
      ]),
    )

  it("take the copy with the first refresh that brings their class", async () => {
    insertCalendars("cal-1")
    importOne()
    // Nobody can say yet that its class is gone.
    expect(ownerOf("t1")).toBeNull()
    expect(placeOf("t1")).toBe("notFound")
    await commitSync([algebra])
    expect(ownerOf("t1")).toMatchObject({
      class: { uid: "C-1", title: "Algèbre TD" },
    })
    expect(placeOf("t1")).toBe(1)
  })

  it("still wait for it after the student removed one and took that back", async () => {
    insertCalendars("cal-1")
    importOne()
    undoTaskEdit(removeTask("t1"), "Europe/Paris")
    await commitSync([algebra])
    expect(placeOf("t1")).toBe(1)
  })

  it("say that the class is gone once every calendar has its classes", async () => {
    insertCalendars("cal-1")
    importOne()
    await commitSync([chemistry("C-2")])
    expect(ownerOf("t1")).toEqual({ classId: "C-1" })
  })

  it("take it at once when the class is there", () => {
    insertCalendars("cal-1")
    insertClasses(algebra)
    importOne()
    expect(ownerOf("t1")).toMatchObject({ class: { uid: "C-1" } })
  })

  it("show on an event of the student that has the id, and go to the class that comes", async () => {
    insertCalendars("cal-1")
    insertPersonalEvent("  C-1  ")
    importOne()
    expect(ownerOf("t1")).toBeNull()
    expect(placeOf("t1")).toBe("personalEvent")
    await commitSync([algebra])
    await deleteEvent({ uid: "C-1" })
    expect(ownerOf("t1")).toMatchObject({ class: { uid: "C-1" } })
    expect(placeOf("t1")).toBe(1)
  })

  it.each([
    ["on no class", () => undefined, { classId: "C-1" }, "notFound"],
    [
      "on the event of the student",
      () => insertPersonalEvent("C-1"),
      { personalEvent: "C-1" },
      "personalEvent",
    ],
  ])(
    "stay %s when a calendar that had loaded without the class uses its id",
    async (_, prepare, owner, place) => {
      insertCalendars("cal-1", "cal-2")
      prepare()
      importOne()
      await commitSync([chemistry("C-2")])
      expect(ownerOf("t1")).toBeNull()
      await commitSync([chemistry("C-2"), algebra])
      expect(ownerOf("t1")).toEqual(owner)
      await commitSync([chemistry("C-2"), algebra])
      expect(placeOf("t1")).toBe(place)
    },
  )
})

it("leaves the task where the student put it, and undo brings the old class back", async () => {
  insertCalendars("cal-1")
  insertClasses(algebra, chemistry("C-2"))
  insertOldTask("t1", "C-1")
  await commitSync([chemistry("C-2")])
  expect(placeOf("t1")).toBe("notFound")

  const undo = attachTask("t1", "C-2")
  await commitSync([chemistry("C-2"), algebra])
  expect(readTasks().byEvent.get("C-2")?.[0]?.item.uuid).toBe("t1")

  undoTaskEdit(undo, "Europe/Paris")
  expect(readTasks().byEvent.get("C-1")?.[0]?.item.uuid).toBe("t1")
})

it("finds a class whose calendar was replaced by another one", async () => {
  insertCalendars("cal-1")
  insertClasses(algebra)
  insertOldTask("t1", "C-1")
  saveTaskOwnersAtStart()
  db.delete(calendarEvents).run()
  db.delete(userCalendars).where(eq(userCalendars.id, "cal-1")).run()
  insertCalendars("cal-9")
  await commitSync([
    classRow({ ...algebra, uid: "OTHER", calendarId: "cal-9" }),
  ])
  expect(readTasks().byEvent.get("OTHER")).toHaveLength(1)
})

describe("an old task whose id is the one of a class and of an event", () => {
  it("goes to the class, which is the page that this id opens", async () => {
    insertCalendars("cal-1")
    insertClasses(algebra)
    insertPersonalEvent("C-1")
    insertOldTask("t1", "C-1")
    expect(placeOf("t1")).toBe("id")
    saveTaskOwnersAtStart()
    expect(ownerOf("t1")).toMatchObject({ class: { uid: "C-1" } })
  })

  it("stays when the event is deleted before it has an owner", async () => {
    insertCalendars("cal-1")
    insertClasses(algebra)
    insertPersonalEvent("C-1")
    insertOldTask("t1", "C-1")
    await deleteEvent({ uid: "C-1" })
    expect(readTaskRows().has("t1")).toBe(true)
  })
})
