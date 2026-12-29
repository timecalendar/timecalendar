/** @jest-environment ./jest/node-environment.js */

import type { TimetableClass } from "@timecalendar/client-core/classes"
import classExamples from "@timecalendar/client-core/examples/classes.json"
import examples from "@timecalendar/client-core/examples/tasks.json"

import { checklistItems, db, eq, personalEvents, userCalendars } from "@/db"
import { commitSync } from "@/features/calendar/data/sync/repository"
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
} from "@/test-support/task-database"

import { importTasks } from "./import"
import { addTask, reorderTasks } from "./repository"
import { readTasks } from "./tasks"

// The table of examples the website passes too (sharedTasks.test.ts), through the
// app's own refresh, writes and task list on a real database.

let mockNextId: string | undefined
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    mockNextId ??
    jest
      .requireActual<typeof import("node:crypto")>("node:crypto")
      .randomUUID(),
}))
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
  mockNextId = undefined
})

const classes: Readonly<Record<string, TimetableClass>> = classExamples.classes
const uidOf = (name: string) => classes[name]!.uid.trim()

const orderOn = (uid: string) =>
  (readTasks().byEvent.get(uid) ?? []).map(({ item }) => item.uuid)

/** Tasks of one event, with these positions, stored in the opposite order. */
function insertPlaced(positions: Record<string, string | undefined>) {
  insertPersonalEvent("event-1")
  Object.entries(positions)
    .reverse()
    .forEach(([uuid, position], index) => {
      insertOldTask(uuid, "event-1", index)
      db.update(checklistItems)
        .set({
          owner: '{"personalEvent":"event-1"}',
          position: position ?? null,
        })
        .where(eq(checklistItems.uuid, uuid))
        .run()
    })
}

const positionsNow = () =>
  Object.fromEntries(
    db
      .select()
      .from(checklistItems)
      .all()
      .map(({ uuid, position }) => [uuid, position]),
  )

describe("the order of the tasks", () => {
  it.each(examples.orders)("reads $name", ({ tasks, order }) => {
    insertPlaced(tasks)
    expect(orderOn("event-1")).toEqual(order)
  })

  // The phone adds a task at the end; `reorderTasks` puts one in the middle.
  it.each(
    examples.places.filter(
      ({ tasks, index }) => index === Object.keys(tasks).length,
    ),
  )("puts a new task $name", ({ tasks, saved }) => {
    insertPlaced(tasks)
    mockNextId = "new"
    addTask("event-1", "New")
    expect(positionsNow()).toEqual({ ...tasks, ...saved })
  })

  it.each(examples.moves)("moves $name", ({ tasks, order }) => {
    insertPlaced(
      Object.fromEntries(tasks.map((id, rank) => [id, `${rank + 1}V`])),
    )
    const before = positionsNow()
    reorderTasks("event-1", order)
    expect(orderOn("event-1")).toEqual(order)
    const after = positionsNow()
    expect(
      tasks.filter((id) => before[id] !== after[id]).length,
    ).toBeLessThanOrEqual(1)
  })
})

type Owner = { class?: string; personalEvent?: string }

const calendarsOf = (names: readonly string[]) => [
  ...new Set(names.map((name) => classes[name]!.calendarId ?? "cal-1")),
]
const refresh = (names: readonly string[]) =>
  commitSync(names.map((name) => classRow(classes[name]!)))

describe("the class or event of each task", () => {
  it.each(examples.owners)("$name", async ({ expected, ...example }) => {
    const tasks = Object.entries(example.tasks as Record<string, Owner>)
    insertCalendars(...calendarsOf(example.before))
    await refresh(example.before)
    for (const [id, owner] of tasks) {
      const { class: name, personalEvent } = owner
      if (personalEvent !== undefined) insertPersonalEvent(personalEvent)
      mockNextId = id
      addTask(personalEvent ?? uidOf(name ?? "C-1"), id)
      // The id of a class alone, or an owner of a newer version.
      if (name === undefined && personalEvent === undefined)
        db.update(checklistItems)
          .set({ owner: JSON.stringify(owner) })
          .where(eq(checklistItems.uuid, id))
          .run()
    }
    for (const { uid } of db.select().from(personalEvents).all())
      if (!example.personalEvents?.includes(uid))
        db.delete(personalEvents).where(eq(personalEvents.uid, uid)).run()
    db.delete(userCalendars).run()
    insertCalendars(...(example.calendars ?? calendarsOf(example.after)))
    await refresh(example.after)

    const book = readTasks()
    const expectedLists = [
      ...Object.entries(expected.classes as Record<string, string[]>).map(
        ([name, ids]) => [uidOf(name), ids] as const,
      ),
      ...Object.entries(expected.personalEvents as Record<string, string[]>),
    ]
    expect(
      Object.fromEntries(
        [...book.byEvent.keys()].map((id) => [id, orderOn(id)]),
      ),
    ).toEqual(Object.fromEntries(expectedLists))
    expect(
      book.tasks
        .filter(({ place }) => place === "notFound")
        .map(({ item }) => item.uuid),
    ).toEqual(expected.withoutOwner)
  })
})

it("imports the tasks of the old app in their order, after those already there", () => {
  insertPersonalEvent("event-1")
  insertPersonalEvent("event-2")
  mockNextId = "mine"
  addTask("event-1", "Mine")
  const old = (uuid: string, eventUid: string, order: number) => ({
    uuid,
    eventUid,
    text: uuid,
    done: false,
    order,
    createdAt: null,
    updatedAt: null,
  })
  db.transaction((tx) =>
    importTasks(tx, [
      old("a", "event-1", 2),
      old("z", " event-1 ", 1),
      old("c", "event-2", 1),
      old("b", "event-2", 1),
      old("y", "event-1", 0),
    ]),
  )
  expect(orderOn("event-1")).toEqual(["mine", "y", "z", "a"])
  // One place for two tasks: by id, like the old app.
  expect(orderOn("event-2")).toEqual(["b", "c"])
  expect(Object.values(positionsNow())).not.toContain(null)
})
