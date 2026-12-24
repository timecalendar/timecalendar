/** @jest-environment ./jest/node-environment.js */

import { checklistItems, db, personalEvents } from "@/db"
import { readTasks } from "@/features/event-checklists/data"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import { change, create, findAll, getById, remove } from "./repository"
import type { PersonalEvent } from "./types"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
})

const NOW = new Date("2026-06-20T08:00:00.000Z")

const event: PersonalEvent = {
  uid: "uid-1",
  title: "Lecture",
  color: "#E91E63",
  startsAt: new Date("2026-06-14T09:00:00.000Z"),
  endsAt: new Date("2026-06-14T10:30:00.000Z"),
  exportedAt: new Date("2026-06-14T08:00:00.000Z"),
  location: "Room 12",
  description: undefined,
}

const row = {
  uid: "uid-1",
  title: "Lecture",
  color: "#E91E63",
  startsAt: "2026-06-14T09:00:00.000Z",
  endsAt: "2026-06-14T10:30:00.000Z",
  exportedAt: "2026-06-14T08:00:00.000Z",
  location: "Room 12",
  description: null,
}

const seedEvents = (...uids: string[]) =>
  db
    .insert(personalEvents)
    .values(uids.map((uid) => ({ ...row, uid })))
    .run()

const rows = () => db.select().from(personalEvents).all()

/** Tasks as [uuid, owner]. */
const seedTasks = (...tasks: [string, string][]) =>
  db
    .insert(checklistItems)
    .values(
      tasks.map(([uuid, eventUid]) => ({
        uuid,
        eventUid,
        content: uuid,
        isChecked: false,
        order: 1,
      })),
    )
    .run()

const tasks = () =>
  db
    .select()
    .from(checklistItems)
    .all()
    .map(({ uuid, eventUid }) => [uuid, eventUid])

const tasksOf = (eventUid: string) =>
  readTasks()
    .byEvent.get(eventUid)
    ?.map(({ item }) => item.uuid)

const events = async () =>
  (await findAll()).map(({ uid, title }) => [uid, title])

describe("personal-events repository", () => {
  it("findAll maps every row to domain", async () => {
    seedEvents("uid-1", "uid-2")
    const result = await findAll()
    expect(result.map(({ uid }) => uid)).toEqual(["uid-1", "uid-2"])
    expect(result[0]?.startsAt).toBeInstanceOf(Date)
  })

  it("getById finds one event, or returns undefined", async () => {
    seedEvents("uid-1", "uid-2")
    expect((await getById("uid-2"))?.uid).toBe("uid-2")
    expect(await getById("missing")).toBeUndefined()
  })

  it("getById trims the lookup uid and still finds a legacy padded row", async () => {
    seedEvents(" legacy ")
    expect((await getById("legacy"))?.title).toBe("Lecture")
    expect((await getById(" legacy "))?.title).toBe("Lecture")
    expect(await getById("   ")).toBeUndefined()
  })

  it("create stores a new event, with its dates as ISO text", async () => {
    await create({ ...event, uid: " uid-1 " })
    expect(await getById("uid-1")).toEqual(event)
    expect(rows()).toEqual([expect.objectContaining(row)])
  })

  it("create rejects a blank uid", async () => {
    await expect(create({ ...event, uid: "  " })).rejects.toThrow(TypeError)
    expect(rows()).toEqual([])
  })

  it("change saves only the fields it names, and when", async () => {
    seedEvents("uid-1", "uid-2")
    await change("uid-1", { title: "Edited", location: null }, NOW)
    expect(rows()).toMatchObject([
      {
        ...row,
        title: "Edited",
        location: null,
        exportedAt: NOW.toISOString(),
      },
      { ...row, uid: "uid-2" },
    ])
  })

  it("change saves the start and the end together", async () => {
    seedEvents("uid-1")
    const time = {
      startsAt: new Date("2026-06-15T09:00:00.000Z"),
      endsAt: new Date("2026-06-15T10:00:00.000Z"),
    }
    await change("uid-1", { time }, NOW)
    expect(await getById("uid-1")).toEqual({
      ...event,
      ...time,
      exportedAt: NOW,
    })
  })

  it("change writes nothing when no field changed", async () => {
    seedEvents("uid-1")
    const statements: string[] = []
    database.onExecute = (source) => void statements.push(source)
    await change("uid-1", {}, NOW)
    expect(statements).toEqual([])
  })

  it("change fails for an event deleted meanwhile, and does not bring it back", async () => {
    await expect(change("uid-1", { title: "Edited" })).rejects.toThrow(
      "no longer there",
    )
    expect(rows()).toEqual([])
  })

  it.each([
    ["a clean event", "uid-1"],
    ["an event stored with blanks around its uid", " uid-1 "],
  ])("change keeps the exam mark of %s", async (_, stored) => {
    seedEvents(stored)
    db.update(personalEvents).set({ exam: "forced" }).run()
    await change("uid-1", { title: "Edited" }, NOW)
    expect(rows()).toMatchObject([
      { uid: "uid-1", title: "Edited", exam: "forced" },
    ])
  })

  it.each([
    ["a padded event", " pers-1 ", " pers-1 "],
    ["an event already stored trimmed", "pers-1", "  pers-1  "],
    ["an event padded differently", " pers-1 ", "  pers-1  "],
  ])("change keeps the tasks of %s on it", async (_, stored, owner) => {
    seedEvents(stored)
    seedTasks(["padded", owner], ["trimmed", "pers-1"], ["other", "pers-10"])
    await change("pers-1", { title: "Edited" }, NOW)
    expect(await events()).toEqual([["pers-1", "Edited"]])
    expect(tasksOf("pers-1")).toEqual(["padded", "trimmed"])
    expect(readTasks().tasks).toHaveLength(3)
  })

  it("change keeps the padded event and its tasks when the write fails", async () => {
    seedEvents(" uid-1 ")
    seedTasks(["padded", " uid-1 "])
    const before = [rows(), tasks()]
    database.onExecute = (source) => {
      if (/^(insert into|update) "personal_events"/iu.test(source))
        throw new Error("disk full")
    }
    await expect(change("uid-1", { title: "Edited" })).rejects.toThrow(
      "disk full",
    )
    database.onExecute = undefined
    expect([rows(), tasks()]).toEqual(before)
  })

  it.each([
    ["a clean event", "uid-1"],
    ["a legacy padded event", " uid-1 "],
  ])("remove deletes %s and only its tasks", async (_, stored) => {
    seedEvents(stored, "uid-2")
    seedTasks(["padded", "  uid-1  "], ["trimmed", "uid-1"], ["other", "uid-2"])
    await remove("uid-1")
    expect(await events()).toEqual([["uid-2", "Lecture"]])
    expect(tasks()).toEqual([["other", "uid-2"]])
  })

  it("remove keeps the tasks when the event cannot be deleted", async () => {
    seedEvents("uid-1")
    seedTasks(["task-1", "uid-1"])
    database.onExecute = (source) => {
      if (/^delete from "personal_events"/iu.test(source))
        throw new Error("disk full")
    }
    await expect(remove("uid-1")).rejects.toThrow("disk full")
    expect(await findAll()).toHaveLength(1)
    expect(tasks()).toEqual([["task-1", "uid-1"]])
  })

  it("remove ignores a blank uid", async () => {
    seedEvents("uid-1")
    seedTasks(["task-1", " "])
    await remove("   ")
    expect(await findAll()).toHaveLength(1)
    expect(tasks()).toHaveLength(1)
  })
})
