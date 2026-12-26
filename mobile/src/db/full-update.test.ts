/** @jest-environment ./jest/node-environment.js */

import {
  saveSubscriptionsAtStart,
  setVisible,
  updateName,
  updateNames,
} from "@/features/calendar-sources/data/user-calendars/repository"
import {
  resetAllSubjectOverrides,
  saveSubjectOverride,
} from "@/features/subject-customization/data"
import {
  clearAppDatabase,
  migrateAppDatabase,
  migrationsUpTo,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { changeEvent } from "@/test-support/personal-event-edits"

import { db, readRecord, userCalendars } from "./index"
import migrations from "./migrations/migrations"

// A phone full of calendars, events and subjects takes the update, goes back to the
// version before, and takes the update again. The version before is played by the SQL
// it runs: it writes whole rows, with the columns it knows. The tasks have their own
// test (event-checklists/data/update.test.ts).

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

const CALENDARS = 5
const EVENTS = 1500
const SUBJECTS = 1500
const AT = "2026-06-14T09:00:00.000Z"
const LATER = "2026-07-14T09:00:00.000Z"

let database: NodeExpoDatabase

const saveCalendarAsBefore = (id: string, name: string, visible = 1) =>
  database.runSync(
    `INSERT INTO user_calendars
     (id, token, name, school_name, visible, created_at, last_updated_at)
     VALUES (?, ?, ?, 'School', ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, visible = excluded.visible`,
    id,
    `token-${id}`,
    name,
    visible,
    AT,
    AT,
  )

const saveEventAsBefore = (uid: string, title: string, location: string) =>
  database.runSync(
    `INSERT INTO personal_events
     (uid, title, color, starts_at, ends_at, exported_at, location, description)
     VALUES (?, ?, '#E91E63', ?, ?, ?, ?, NULL)
     ON CONFLICT (uid) DO UPDATE SET title = excluded.title, location = excluded.location`,
    uid,
    title,
    AT,
    LATER,
    AT,
    location,
  )

const saveSubjectAsBefore = (key: string, title: string | null) =>
  database.runSync(
    `INSERT INTO subject_overrides
     (normalized_key, raw_title, custom_title, custom_color, emoji, note, updated_at)
     VALUES (?, ?, ?, '#1565C0', NULL, 'Room 3', ?)
     ON CONFLICT (normalized_key) DO UPDATE SET custom_title = excluded.custom_title`,
    key,
    key.toUpperCase(),
    title,
    AT,
  )

function fillAsBefore(): void {
  for (let index = 0; index < CALENDARS; index += 1)
    saveCalendarAsBefore(`cal-${index}`, `Calendar ${index}`, index % 2)
  for (let index = 0; index < EVENTS; index += 1)
    // The oldest events have blanks around their id.
    saveEventAsBefore(
      index < 10 ? ` pers-${index} ` : `pers-${index}`,
      `Event ${index}`,
      `Room ${index}`,
    )
  for (let index = 0; index < SUBJECTS; index += 1)
    saveSubjectAsBefore(`ue${index}`, `Subject ${index}`)
}

/** Everything, read with the columns that every version has. */
const oldColumns = () => ({
  calendars: database.getAllSync(
    "SELECT id, token, name, school_name, visible, created_at, last_updated_at FROM user_calendars ORDER BY id",
  ),
  events: database.getAllSync(
    "SELECT uid, title, color, starts_at, ends_at, exported_at, location, description FROM personal_events ORDER BY uid",
  ),
  subjects: database.getAllSync(
    "SELECT normalized_key, raw_title, custom_title, custom_color, emoji, note, updated_at FROM subject_overrides ORDER BY normalized_key",
  ),
})

const subscriptions = () =>
  new Map(
    db
      .select()
      .from(userCalendars)
      .all()
      .map(({ id, subscriptionId }) => [id, subscriptionId]),
  )

async function startUpdatedApp(): Promise<void> {
  await migrateAppDatabase()
  saveSubscriptionsAtStart()
}

const hasNewColumns = () =>
  database.sqlite
    .prepare(
      "SELECT 1 FROM pragma_table_info('user_calendars') WHERE name = 'subscription_id'",
    )
    .get() !== undefined

// In this order: the file has one database, and it cannot lose a migration.
describe.each([
  ["an older build, before the new columns", 8, false],
  ["the build before", migrations.journal.entries.length, true],
])("a full phone on %s", (_name, count, knowsColumns) => {
  beforeEach(async () => {
    database = await migrateAppDatabase(db, migrationsUpTo(count))
    if (hasNewColumns() !== knowsColumns) throw new Error("Not that build")
    clearAppDatabase(database)
    database.withTransactionSync(fillAsBefore)
  })

  it("keeps everything through the update, the way back, and the update again", async () => {
    const before = oldColumns()
    expect(before.events).toHaveLength(EVENTS)

    await startUpdatedApp()
    expect(oldColumns()).toEqual(before)
    const given = subscriptions()
    expect(new Set(given.values()).size).toBe(CALENDARS)
    expect([...given.values()]).not.toContain(null)

    // The student edits one of each, one an event with blanks around its id.
    await updateName("cal-0", "Mine")
    await setVisible("cal-1", false)
    await changeEvent({ uid: "pers-1" }, { title: "Edited", location: "" })
    await saveSubjectOverride({ key: "ue1", rawTitle: "UE1", note: undefined })

    // Back on the build before, that writes whole rows.
    saveCalendarAsBefore("cal-0", "Older name")
    database.runSync("DELETE FROM user_calendars WHERE id = 'cal-2'")
    saveCalendarAsBefore("cal-2", "Added again")
    saveCalendarAsBefore("cal-new", "New there")
    saveEventAsBefore("pers-1", "Older title", "Room 9")
    saveEventAsBefore("pers-new", "New there", "Room 1")
    saveSubjectAsBefore("ue1", null)
    const older = oldColumns()

    // And the update again: what the older build wrote stands.
    await startUpdatedApp()
    await startUpdatedApp()
    expect(oldColumns()).toEqual(older)
    expect(older.events).toHaveLength(EVENTS + 1)
    expect(readRecord("personalEvent", "pers-1")).toMatchObject({
      title: "Older title",
      location: "Room 9",
    })
    // An empty column that no new version wrote was never set.
    const { title, ...subject } = readRecord("subject", "ue1") ?? {}
    expect(title).toBeUndefined()
    expect(subject).toMatchObject({ note: null, color: "#1565C0" })
    const again = subscriptions()
    expect(new Set(again.values()).size).toBe(CALENDARS + 1)
    expect([...again.values()]).not.toContain(null)
    for (const id of ["cal-0", "cal-1", "cal-3", "cal-4"])
      expect(again.get(id)).toBe(given.get(id))
    expect(readRecord("calendar", given.get("cal-0")!)).toMatchObject({
      name: "Older name",
    })

    // Nobody had an account: the names that others give still come. The older build
    // wrote the name of "cal-0" alone, and none of the others was ever refreshed.
    const calendars = older.calendars as { id: string; name: string }[]
    await updateNames(calendars.map(({ id, name }) => ({ id, name })))
    await updateNames(calendars.map(({ id }) => ({ id, name: `${id} later` })))
    expect(oldColumns().calendars).toEqual(
      calendars.map((one) => ({ ...one, name: `${one.id} later` })),
    )

    await resetAllSubjectOverrides()
    expect(oldColumns().subjects).toHaveLength(SUBJECTS)
    expect(readRecord("subject", "ue2")).toMatchObject({ title: null })
  })
})
