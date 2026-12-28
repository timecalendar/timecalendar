/** @jest-environment ./jest/node-environment.js */

import fs from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"

import { saveTaskPositions } from "@/features/event-checklists/data/first-positions"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import {
  emptyAndCloseDatabase,
  rebuildDatabaseFile,
  writeStudentEdits,
} from "./index"

// On a real file: the text of the student is searched in its bytes.
jest.mock("expo-sqlite", () => {
  const { mkdtempSync } =
    jest.requireActual<typeof import("node:fs")>("node:fs")
  const { tmpdir } = jest.requireActual<typeof import("node:os")>("node:os")
  const real = jest.requireActual<
    typeof import("@/test-support/node-expo-sqlite")
  >("@/test-support/node-expo-sqlite")
  return {
    ...real,
    openDatabaseSync: (name: string) =>
      new real.NodeExpoDatabase(
        `${mkdtempSync(`${tmpdir()}/removed-text-`)}/${name}`,
      ),
  }
})
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const OLD = "Appointment at the clinic"
const LAST = "Appointment moved"
const time = {
  startsAt: "2026-12-28T10:00:00.000Z",
  endsAt: "2026-12-28T11:00:00.000Z",
}
// Enough of them that the new texts do not happen to take the place of all the old ones.
const EVENTS = Array.from({ length: 50 }, (_, index) => `event-${index}`)

let database: NodeExpoDatabase
let file: string

function textsInFiles(): string[] {
  const folder = path.dirname(file)
  const bytes = Buffer.concat(
    fs
      .readdirSync(folder)
      .map((name) => fs.readFileSync(path.join(folder, name))),
  )
  return [OLD, LAST].filter((text) => bytes.includes(text))
}

const rows = () => Object.values(dump(database)).flat()

beforeAll(async () => {
  database = await migrateAppDatabase()
  file = database.sqlite.location()!
})

afterAll(() => {
  database.sqlite.close()
  fs.rmSync(path.dirname(file), { recursive: true })
})

describe.each(["delete", "wal"])("with the journal %s", (journal) => {
  beforeEach(() => {
    database.sqlite.exec("PRAGMA query_only = OFF")
    database.sqlite.exec(`PRAGMA journal_mode = ${journal}`)
    database.sqlite.exec("PRAGMA busy_timeout = 0")
    clearAppDatabase(database)
    writeStudentEdits(
      EVENTS.map((record) => ({
        do: "create",
        kind: "personalEvent",
        record,
        fields: { title: OLD, color: "#E91E63", time },
      })),
    )
    writeStudentEdits(
      EVENTS.map((record) => ({
        do: "change",
        kind: "personalEvent",
        record,
        fields: { title: LAST },
      })),
    )
  })

  it("keeps the removed text and the old edits until the file is written again", () => {
    // What every start of the app reads leaves no statement open.
    saveTaskPositions()

    emptyAndCloseDatabase()
    expect(rows()).toEqual([])
    expect(textsInFiles()).toEqual([OLD, LAST])

    rebuildDatabaseFile()
    expect(textsInFiles()).toEqual([])
    expect(rows()).toEqual([])
  })

  it("stays empty, whole and closed when somebody else reads the file, then works", () => {
    emptyAndCloseDatabase()
    const other = new DatabaseSync(file)
    other.exec("BEGIN; SELECT * FROM sqlite_master")

    expect(rebuildDatabaseFile).toThrow()

    expect(() => database.sqlite.exec("DELETE FROM personal_events")).toThrow(
      "readonly",
    )
    expect(rows()).toEqual([])
    expect(database.sqlite.prepare("PRAGMA integrity_check").get()).toEqual({
      integrity_check: "ok",
    })

    other.close()
    rebuildDatabaseFile()
    expect(textsInFiles()).toEqual([])
  })
})
