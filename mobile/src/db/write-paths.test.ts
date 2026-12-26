/** @jest-environment ./jest/node-environment.js */

import { globSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { Script } from "node:vm"

import { clientOf, migrateAppDatabase } from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { insertPersonalEvent } from "@/test-support/task-database"
import { takeUnlistedWrites, WRITERS } from "@/test-support/write-guard"

import { db, personalEvents, writeStudentEdits } from "."
import { createStatements, type Statements } from "./statements"
import writePaths from "./write-paths.json"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

// A write that uses neither function never reaches an account. Those that remain
// are listed, each with the ticket that converts it, and no new one can appear.

const ROOT = join(__dirname, "..", "..")
const KIND_OF_TABLE: Record<string, string> = {
  personalEvents: "personalEvent",
  checklistItems: "task",
  userCalendars: "calendar",
  subjectOverrides: "subject",
  classMarks: "classMark",
  dateMarks: "dateMark",
}

const read = (file: string) => readFileSync(join(ROOT, file), "utf8")

const WRITE = new RegExp(
  String.raw`\.(?:insert|update|delete)\(\s*(${Object.keys(KIND_OF_TABLE).join("|")})\b`,
  "gu",
)

/** The writes of these tables through Drizzle, as "function kind". */
const writesIn = (source: string): string[] =>
  [...source.matchAll(WRITE)].map((match) => {
    const name = [
      ...source
        .slice(0, match.index)
        .matchAll(/^(?:export )?(?:async )?function (\w+)/gmu),
    ].at(-1)?.[1]
    return `${name} ${KIND_OF_TABLE[match[1]!]}`
  })

function writesFound(): string[] {
  const found: string[] = []
  for (const file of globSync("src/**/*.{ts,tsx}", { cwd: ROOT })) {
    if (WRITERS.has(file) || /\.test\.tsx?$|^src\/test-support\//u.test(file))
      continue
    found.push(...writesIn(read(file)).map((write) => `${file} ${write}`))
  }
  return found
}

const PATHS: readonly { file: string; function: string; kinds: string[] }[] =
  writePaths
const listed = new Set(
  PATHS.flatMap(({ file, function: name, kinds }) =>
    kinds.map((kind) => `${file} ${name} ${kind}`),
  ),
)

it("recognizes a write", () => {
  expect(
    writesIn(
      "export async function add() {\n  await db\n    .insert(\n checklistItems)\n db.select().from(classMarks) }",
    ),
  ).toEqual(["add task"])
})

it("finds no write that is not listed", () => {
  expect(writesFound().filter((path) => !listed.has(path))).toEqual([])
})

const checkInventory = (
  paths: readonly { file: string; function: string }[],
) => {
  // Not `it.each`: it refuses an empty list.
  for (const { file, function: name } of paths)
    it(`${file} still has ${name}`, () => {
      expect(read(file)).toMatch(new RegExp(String.raw`\b${name}\b`, "u"))
    })
}

checkInventory(PATHS)

it("second review, 5: an empty inventory is accepted", () => {
  expect(() => checkInventory([])).not.toThrow()
})

describe("the triggers of a test database", () => {
  beforeAll(async () => {
    await migrateAppDatabase()
  })

  it("let the rows of a test and the writes of the two functions through", () => {
    insertPersonalEvent("pers-1")
    writeStudentEdits([
      { do: "delete", kind: "personalEvent", record: "pers-1" },
    ])
    expect(takeUnlistedWrites()).toEqual([])
  })

  it("find a write that goes around them", () => {
    const file = "src/features/new/data/repository.ts"
    const save = new Script(
      `(function save(client) { client.runSync("UPDATE personal_events SET title = 'Mine'") })`,
      { filename: join(ROOT, file) },
    ).runInThisContext() as (client: NodeExpoDatabase) => void
    insertPersonalEvent("pers-1")
    save(clientOf(db))
    expect(takeUnlistedWrites()).toEqual([`${file} save personal_events`])
  })

  it("find a write that is awaited, without its function", async () => {
    const save = new Script(
      `(async function save(db, table) { await db.update(table).set({ title: "Mine" }) })`,
      { filename: join(ROOT, "src/features/new/data/repository.ts") },
    ).runInThisContext() as (
      client: typeof db,
      table: typeof personalEvents,
    ) => Promise<void>
    insertPersonalEvent("pers-3")
    await save(db, personalEvents)
    expect(takeUnlistedWrites()).toEqual(["? ? personal_events"])
  })

  it("find who gave a write to the prepared statements", () => {
    const file = "src/features/new/data/repository.ts"
    const save = new Script(
      `(function save(statements, table) { statements.update(table, { title: "Mine" }, table.uid, "pers-2") })`,
      { filename: join(ROOT, file) },
    ).runInThisContext() as (
      statements: Statements,
      table: typeof personalEvents,
    ) => void
    insertPersonalEvent("pers-2")
    save(createStatements(db), personalEvents)
    expect(takeUnlistedWrites()).toEqual([`${file} save personal_events`])
  })
})
