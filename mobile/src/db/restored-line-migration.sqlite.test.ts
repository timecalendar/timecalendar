/** @jest-environment ./jest/node-environment.js */

import { drizzle } from "drizzle-orm/expo-sqlite"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  dump,
  migrateAppDatabase,
  migrationsUpTo,
} from "@/test-support/app-database"
import { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import migrations from "./migrations/migrations"
import { offeredTexts } from "./schema"
import { toOffer } from "./sync-storage"

// The update of a phone that offers texts already, on a real file, with the app's
// own migrator. Each line stays as it was, and none of them is `restored`.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const RESTORED_LINE = migrations.journal.entries.findIndex(({ tag }) =>
  tag.endsWith("_restored_line"),
)
const previousVersion = migrationsUpTo(RESTORED_LINE)
const thisVersion = migrationsUpTo(RESTORED_LINE + 1)

type Line = readonly [
  kind: string,
  record: string,
  title: string,
  deletedHere: number,
  closed: number,
]

const LINES: readonly Line[] = [
  ["personalEvent", "event-1", "Dentiste 🦷", 1, 0],
  ["personalEvent", "event-2", "Cinéma", 0, 1],
  ["task", "task-1", "À rendre", 0, 0],
]
const AT = "2026-10-01T08:00:00.000Z"
const TASK = { kind: "task", record: "t", fields: { text: "Carte Vitale" } }

let folder: string
let open: NodeExpoDatabase | undefined

const appDatabase = (database: NodeExpoDatabase) =>
  drizzle(database as unknown as Parameters<typeof drizzle>[0])

/** Starts the app: opens the file, then applies the bundle of that version. */
async function start(bundle: typeof migrations): Promise<NodeExpoDatabase> {
  open?.sqlite.close()
  open = new NodeExpoDatabase(join(folder, "timecalendar.db"))
  await migrateAppDatabase(appDatabase(open), bundle)
  return open
}

/** As the previous version writes it: it names its columns. */
const insert = (
  { sqlite }: NodeExpoDatabase,
  ...[kind, record, title, deletedHere, closed]: Line
) =>
  sqlite
    .prepare(
      `INSERT INTO offered_texts (kind, record, fields, tasks, deleted_here, offered_at, closed)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      kind,
      record,
      JSON.stringify({ title }),
      JSON.stringify([TASK]),
      deletedHere,
      AT,
      closed,
    )

const readOffers = (database: NodeExpoDatabase) =>
  appDatabase(database).select().from(offeredTexts).all().map(toOffer)

const EXPECTED = LINES.map(([kind, record, title, deletedHere, closed]) => ({
  kind,
  record,
  fields: { title },
  tasks: [TASK],
  deletedHere: deletedHere === 1,
  offeredAt: AT,
  closed: closed === 1,
  restored: false,
}))

let before: ReturnType<typeof dump>

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), "restored-line-migration-"))
  const database = await start(previousVersion)
  for (const line of LINES) insert(database, ...line)
  database.sqlite.exec(
    `INSERT INTO personal_events (uid, title, color, starts_at, ends_at, exported_at)
     VALUES ('event-3', 'Révision', '#1E88E5', '${AT}', '${AT}', '${AT}')`,
  )
  before = dump(database)
})

afterEach(() => {
  open?.sqlite.close()
  open = undefined
  rmSync(folder, { recursive: true, force: true })
})

it("keeps each line that is there, and none of them is restored", async () => {
  const database = await start(thisVersion)
  expect(readOffers(database)).toEqual(EXPECTED)

  const { offered_texts: lines, ...others } = dump(database)
  const { offered_texts: old, ...othersBefore } = before
  expect(others).toEqual(othersBefore)
  expect(lines).toEqual(
    old!.map((row) => ({ ...(row as object), restored: 0 })),
  )
})

it("does nothing the second time", async () => {
  const once = dump(await start(thisVersion))
  expect(dump(await start(thisVersion))).toEqual(once)
})

it("leaves the lines whole when it stops half way, then finishes", async () => {
  const database = open!
  database.onExecute = (source) => {
    if (source.includes("ALTER TABLE `offered_texts`"))
      throw new Error("disk full")
  }
  await expect(
    migrateAppDatabase(appDatabase(database), thisVersion),
  ).rejects.toMatchObject({ cause: { message: "disk full" } })
  database.onExecute = undefined
  expect(dump(database)).toEqual(before)

  expect(readOffers(await start(thisVersion))).toEqual(EXPECTED)
})

it("accepts a line of the previous version after the update", async () => {
  await start(thisVersion)
  const database = await start(previousVersion)
  insert(database, "task", "task-2", "Écrit après", 0, 0)
  const last = readOffers(await start(thisVersion)).find(
    ({ record }) => record === "task-2",
  )
  expect(last).toMatchObject({ closed: false, restored: false })
})
