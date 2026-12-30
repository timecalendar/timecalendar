/** @jest-environment ./jest/node-environment.js */
import type { SyncOperation } from "@timecalendar/client-core/sync"

import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { applyToPhone, signIn } from "@/test-support/sync-memory"

import { db, writeStudentEdits } from "./index"
import { classMarks } from "./schema"
import { createStatements } from "./statements"
import type { StudentEdit } from "./write-records"

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => clearAppDatabase(database))
afterEach(() => jest.restoreAllMocks())

const statements = createStatements(db)
const readMarks = () => dump(database).class_marks

const hide = (from: number, count: number, hidden: boolean | null) =>
  Array.from({ length: count }, (_, index): StudentEdit => ({
    do: "change",
    kind: "classMark",
    record: `class-${from + index}`,
    fields: { hidden },
  }))

/** Events of the account, each with a task. */
const itemsFrom = (from: number, count: number): SyncOperation[] =>
  Array.from({ length: count }, (_, index) => `${from + index}`).flatMap(
    (id): SyncOperation[] => [
      {
        do: "put",
        kind: "personalEvent",
        record: `event-${id}`,
        fields: { title: "Dentiste", color: "#112233", time },
      },
      {
        do: "put",
        kind: "task",
        record: `task-${id}`,
        fields: { owner: { personalEvent: `event-${id}` }, text: "Lire" },
      },
    ],
  )
const time = {
  startsAt: "2027-01-11T08:00:00Z",
  endsAt: "2027-01-11T10:00:00Z",
}

describe("a null, on a column that holds a yes or a no", () => {
  const values = { key: "a", hidden: true } as const

  it("is written as null, before and after a value", () => {
    const write = (key: string, hidden: boolean | null) =>
      statements.insert(classMarks, { ...values, key, hidden })
    write("a", null)
    write("b", false)
    write("c", null)
    expect(readMarks()).toMatchObject([
      { key: "a", hidden: null },
      { key: "b", hidden: 0 },
      { key: "c", hidden: null },
    ])
  })

  it("replaces the value that was there", () => {
    const set = (hidden: boolean | null) => {
      statements.update(classMarks, { hidden }, classMarks.key, "a")
      return readMarks()
    }
    statements.insert(classMarks, values)
    expect(set(false)).toMatchObject([{ hidden: 0 }])
    expect(set(null)).toMatchObject([{ hidden: null }])
    expect(set(true)).toMatchObject([{ hidden: 1 }])
  })
})

it("leaves a column alone when it has no value", () => {
  statements.insert(classMarks, { key: "a", hidden: true })
  const set = { hidden: undefined, exam: "forced" }
  statements.update(classMarks, set, classMarks.key, "a")
  expect(readMarks()).toMatchObject([{ hidden: 1, exam: "forced" }])
})

it.each([
  ["without an account", async () => {}],
  ["with an account", signIn],
])("prepares nothing more for each edit, %s", async (_, start) => {
  await start()
  const prepare = jest.spyOn(database, "prepareSync")
  const countFor = (edits: StudentEdit[]) => {
    prepare.mockClear()
    writeStudentEdits(edits)
    return prepare.mock.calls.length
  }
  const forOne = countFor(hide(0, 1, true))
  expect(countFor(hide(1, 50, true))).toBe(forOne)
  // The second edit of a class replaces the first one in the queue.
  const forOneMore = countFor(hide(0, 1, false))
  expect(countFor(hide(1, 50, false))).toBe(forOneMore)
})

it("prepares nothing more for each item that an account sends", async () => {
  await signIn()
  const prepare = jest.spyOn(database, "prepareSync")
  const countFor = async (from: number, count: number) => {
    prepare.mockClear()
    await applyToPhone(...itemsFrom(from, count))
    return prepare.mock.calls.length
  }
  const forOne = await countFor(0, 1)
  expect(await countFor(1, 50)).toBe(forOne)
  expect(dump(database).checklist_items).toHaveLength(51)
})

it("reuses one prepared statement when holding many download records", async () => {
  await signIn()
  const prepare = jest.spyOn(database, "prepareSync")
  const holdOp = (count: number): SyncOperation => ({
    do: "hold",
    download: {
      account: "account-1",
      epoch: "epoch-1",
      position: count,
      restores: [],
      count,
    },
    records: Array.from({ length: count }, (_, index) => ({
      kind: "task",
      record: `held-${index}`,
      version: 1,
      fields: { text: `Task ${index}` },
    })),
  })
  prepare.mockClear()
  await applyToPhone(holdOp(1))
  const forOne = prepare.mock.calls.length
  prepare.mockClear()
  await applyToPhone(holdOp(50))
  expect(prepare.mock.calls.length).toBe(forOne)
  expect(dump(database).sync_download_records).toHaveLength(50)
})

it("reads no whole table for each item that an account sends", async () => {
  await signIn()
  const readsFor = async (from: number, count: number) => {
    const sources: string[] = []
    database.onExecute = (source) => sources.push(source)
    await applyToPhone(...itemsFrom(from, count)).finally(() => {
      database.onExecute = undefined
    })
    const reads = sources.filter((source) => /^select/iu.test(source))
    const readsAll = reads.filter((source) =>
      database.sqlite
        .prepare(`EXPLAIN QUERY PLAN ${source}`)
        .all()
        .some(({ detail }) =>
          /^SCAN (?:personal_events|checklist_items)/u.test(`${detail}`),
        ),
    )
    return { reads: reads.length, readsAll }
  }
  const forOne = await readsFor(0, 1)
  const forMany = await readsFor(1, 50)
  // New records take the putAll fast-path and issue O(1) reads regardless of batch size.
  expect(forMany.reads).toBe(forOne.reads)
  expect(forMany.readsAll).toEqual(forOne.readsAll)
  expect(dump(database).checklist_items).toHaveLength(51)
})

it("still writes after the tables changed", () => {
  writeStudentEdits(hide(0, 1, true))
  database.execSync("ALTER TABLE class_marks ADD COLUMN later text")
  try {
    writeStudentEdits(hide(1, 1, true))
    expect(readMarks()).toMatchObject([
      { key: "class-0", hidden: 1 },
      { key: "class-1", hidden: 1, later: null },
    ])
  } finally {
    database.execSync("ALTER TABLE class_marks DROP COLUMN later")
  }
})

it("writes again after a statement that failed", () => {
  const row = { key: "a", hidden: true } as const
  statements.insert(classMarks, row)
  expect(() =>
    db.transaction(() => statements.insert(classMarks, row)),
  ).toThrow("UNIQUE")
  statements.insert(classMarks, { ...row, key: "b" })
  expect(readMarks()).toHaveLength(2)
})
