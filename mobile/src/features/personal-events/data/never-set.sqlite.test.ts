/** @jest-environment ./jest/node-environment.js */

import type {
  EventFormValues,
  SeriesAnswer,
  SeriesEdit,
} from "@timecalendar/client-core/events"

import { syncStorage } from "@/db"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  editDates,
  moveHours,
  rename,
  ZONE,
} from "@/test-support/series-requests"
import { readQueue, signIn } from "@/test-support/sync-memory"
import { saveEvents } from "@/test-support/task-database"
import { BASKET } from "@/test-support/weekly-series"

// A field that nobody ever set is absent, and an emptied one is null. The account keeps
// the two apart, so the copy of an event does too.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const NOTE = "Bring water"
const describeAs =
  (description: string) =>
  (opened: EventFormValues): SeriesEdit => ({
    do: "change",
    form: { opened, saved: { ...opened, description }, zone: ZONE },
  })

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(async () => {
  jest.useFakeTimers({ now: new Date("2026-10-12T08:00:00Z") })
  clearAppDatabase(database)
  saveEvents({ rows: [BASKET], marks: [] })
  await signIn()
})
afterEach(() => void jest.useRealTimers())

/** What the engine reads of the changed event, to send it. */
const copy = async () => {
  const { records } = await syncStorage.read("all")
  return records.find(({ fields }) => fields.title === "Handball")
}

it.each<SeriesAnswer>(["this", "following"])(
  "a field that nobody ever set stays so in the copy for %s",
  async (answer) => {
    editDates("10-29", rename, answer)
    const { record, fields } = (await copy())!
    expect(fields).toMatchObject({ location: "Gym" })
    expect(fields).not.toHaveProperty("description")
    expect(fields).not.toHaveProperty("exam")
    const [created] = (await readQueue()).filter((row) => row.includes(record))
    expect(created).toMatch(/^create .*color\+location\+/u)
  },
)

it("an emptied note stays empty in the copy", async () => {
  editDates("10-15", describeAs(NOTE), "all")
  editDates("10-15", describeAs(""), "all")
  editDates("10-29", rename, "this")
  expect((await copy())!.fields).toHaveProperty("description", null)
})

it("a note for all goes to a changed date without one", async () => {
  editDates("10-29", rename, "this")
  editDates("10-15", describeAs(NOTE), "all")
  expect((await copy())!.fields).toHaveProperty("description", NOTE)
})

it.each<SeriesAnswer>(["this", "following", "all"])(
  "a new title for %s says nothing of a note, a place or an exam that nobody set",
  async (answer) => {
    saveEvents({ rows: [{ ...BASKET, location: null }], marks: [] })
    editDates("11-12", moveHours(1), "this")
    editDates("10-29", rename, answer)
    const { records } = await syncStorage.read("all")
    const events = records.filter(({ kind }) => kind === "personalEvent")
    expect(events.length).toBeGreaterThan(1)
    for (const { fields } of events)
      for (const name of ["location", "description", "exam"])
        expect(fields).not.toHaveProperty(name)
    expect((await readQueue()).join(" ")).not.toMatch(
      /location|description|exam/u,
    )
  },
)
