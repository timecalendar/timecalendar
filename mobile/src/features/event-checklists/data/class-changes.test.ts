/** @jest-environment ./jest/node-environment.js */

import type { TimetableClass } from "@timecalendar/client-core/classes"
import examples from "@timecalendar/client-core/examples/classes.json"

import { calendarEvents, db, userCalendars } from "@/db"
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
  shownId,
} from "@/test-support/task-database"

import { addTask } from "./repository"
import { readTasks } from "./tasks"

// The table of examples of client-core, through the app's own refresh and task list
// on a real database: a class changes at the school, and its task follows or not.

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

type Example = (typeof examples.changes)[number] & { calendars?: string[] }

const classes: Readonly<Record<string, TimetableClass>> = examples.classes
const open = (names: readonly string[]) => names.map((name) => classes[name]!)

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
})

const calendarsOf = (events: readonly TimetableClass[]) =>
  new Set(events.map(({ calendarId }) => calendarId || "cal-1"))

const refresh = (events: readonly TimetableClass[]) =>
  commitSync(events.map(classRow))

// Within one calendar only the first class with an id is stored. Blank ids are skipped.
const STORED_OTHERWISE: Readonly<Record<string, Example["expected"]>> = {
  "a class with an impossible offset": null,
  "a class with an invalid start": null,
  "a class without id at its title and time": { rule: 3, found: [1] },
}

// The old app saves the id of a class, and nothing else of it. When two classes have this
// id, no class can be chosen: see "the class or event of each task".
const hasOneClass = ({ before }: Example): boolean => {
  const [first, ...others] = open(before)
  return others.every(({ uid }) => uid !== first!.uid)
}

async function follow({ before, after, calendars }: Example, isOld: boolean) {
  const old = open(before)
  const now = open(after)
  insertCalendars(...calendarsOf(old))
  await refresh(old)
  // As the table gives it back: a broken character is repaired there.
  const uid = db.select().from(calendarEvents).get()!.uid
  if (isOld) insertOldTask("task", uid)
  else addTask(shownId(old[0]!), "Read chapter 3")
  db.delete(userCalendars).run()
  insertCalendars(...(calendars ?? calendarsOf(now)))
  await refresh(now)
  return readTasks().tasks[0]!
}

describe.each([
  ["a task of the old app", true],
  ["a new task", false],
])("%s", (_name, isOld) => {
  it.each(
    (examples.changes as Example[]).filter(
      (example) => !isOld || hasOneClass(example),
    ),
  )("follows a class: $name", async (example) => {
    const now = open(example.after)
    const { item, place, savedClass } = await follow(example, isOld)
    expect(savedClass?.start).toBeTruthy()
    const expected =
      example.name in STORED_OTHERWISE
        ? STORED_OTHERWISE[example.name]
        : example.expected
    if (!expected) {
      expect(place).toBe("notFound")
      return
    }
    expect({ place, uid: item.eventUid }).toEqual({
      place: expected.rule,
      uid: shownId(now[expected.found[0]!]!),
    })
  })
})
