import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import type {
  Edit,
  LocalRecord,
  SyncOperation,
} from "@timecalendar/client-core/sync"
import { getSubjectRecordId } from "@timecalendar/client-core/sync"
import { queueEdit } from "@timecalendar/client-core/sync/engine"
import { STORAGE_CASES } from "@timecalendar/client-core/sync/testing"
import { getTableName } from "drizzle-orm"
import { drizzle } from "drizzle-orm/expo-sqlite"
/** @jest-environment ./jest/node-environment.js */
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { applyToPhone, readQueue, signIn } from "@/test-support/sync-memory"

import {
  db,
  personalEvents,
  type StudentEdit,
  subjectOverrides,
  syncStorage,
  userCalendars,
  writeDeviceData,
  writeStudentEdits,
} from "./index"
import { KIND_TABLES, type RecordKind } from "./record-kinds"
import { createWriters } from "./writers"

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase
let directory: string
beforeAll(async () => {
  database = await migrateAppDatabase()
  directory = mkdtempSync(join(tmpdir(), "sync-storage-"))
})
beforeEach(() => clearAppDatabase(database))
afterAll(() => rmSync(directory, { recursive: true }))

const readAll = async () => (await syncStorage.read("all")).records

describe("the cases that every storage passes", () => {
  const opened: NodeExpoDatabase[] = []
  afterAll(() => opened.forEach(({ sqlite }) => sqlite.close()))

  it.each(STORAGE_CASES.map(({ name, run }) => [name, run] as const))(
    "%s",
    async (_, run) => {
      await run({
        storage: syncStorage,
        save: async (edits: readonly Edit[]) =>
          void writeStudentEdits(edits as unknown as StudentEdit[]),
        failQueueWrites: async (fails) =>
          database.sqlite.exec(
            fails
              ? `CREATE TRIGGER full BEFORE INSERT ON sync_queue
                 BEGIN SELECT RAISE(ABORT, 'database or disk is full'); END`
              : "DROP TRIGGER full",
          ),
        // The file that a closed app leaves, opened by another one.
        reopen: async () => {
          const path = join(directory, `${opened.length}.db`)
          database.sqlite.exec(`VACUUM INTO '${path}'`)
          const copy = new NodeExpoDatabase(path)
          opened.push(copy)
          return createWriters(drizzle(copy as never), queueEdit).syncStorage
        },
      })
    },
  )
})

const TIME = {
  startsAt: "2027-01-11T08:00:00Z",
  endsAt: "2027-01-11T10:00:00Z",
}

/** One item of each kind, with every field an account has. */
const EVERYTHING: LocalRecord[] = [
  {
    kind: "calendar",
    record: "sub-1",
    fields: { name: "L3", visible: false, color: "#112233" },
    calendar: {
      id: "server-1",
      token: "token-1",
      name: "L3 Info",
      schoolName: "Test University",
      schoolId: "school-1",
      lastUpdatedAt: "2026-12-01T00:00:00Z",
      createdAt: "2026-09-01T00:00:00Z",
    },
  },
  {
    kind: "subject",
    record: "algo",
    fields: {
      rawTitle: "Algo",
      title: "Algorithmique",
      color: "#112233",
      emoji: "📘",
      note: "Salle 4",
      exam: "yes",
      hidden: true,
    },
  },
  {
    kind: "classMark",
    record: "mark-1",
    fields: {
      class: { uid: "class-1", title: "Algo" },
      hidden: null,
      exam: "no",
    },
  },
  {
    kind: "personalEvent",
    record: "event-1",
    fields: {
      title: "Dentiste",
      color: "#112233",
      time: TIME,
      location: "Centre",
      description: null,
      exam: "no",
      repeat: {
        from: "2027-01-11",
        shift: 0,
        every: 1,
        unit: "week",
        weekdays: null,
        until: "2027-06-30",
        zone: "Europe/Paris",
      },
      partOf: { event: "event-0", day: "2027-01-11" },
    },
  },
  {
    kind: "task",
    record: "task-1",
    fields: {
      owner: { personalEvent: "event-1" },
      text: "Carte Vitale",
      done: true,
      position: "V",
    },
  },
  {
    kind: "dateMark",
    record: "date-mark-1",
    fields: { date: { event: "event-1", day: "2027-01-18" }, hidden: true },
  },
]

const put = (record: LocalRecord): SyncOperation => ({ do: "put", ...record })

it("sets every kind aside, erases it, and puts it back", async () => {
  // A kind, or a field, that joins the list has to join `EVERYTHING` too.
  expect(EVERYTHING.map(({ kind }) => kind)).toEqual(Object.keys(KIND_TABLES))
  for (const { kind, fields } of EVERYTHING)
    expect(Object.keys(fields)).toEqual(
      Object.keys(KIND_TABLES[kind as RecordKind].fields),
    )
  await applyToPhone(...EVERYTHING.map(put))
  const tables = Object.values(KIND_TABLES).map(({ table }) =>
    getTableName(table),
  )
  const read = () => {
    const all = dump(database)
    return tables.map((name) => [name, all[name]])
  }
  const before = read()
  const savedAt = "2027-01-02T08:00:00Z"
  await applyToPhone(
    { do: "setAside", savedAt },
    { do: "erase", parts: ["records"] },
  )
  expect(read()).toEqual(tables.map((name) => [name, []]))
  await applyToPhone({ do: "putBack" })
  expect(read()).toEqual(before)
  expect(await readAll()).toEqual(EVERYTHING)
})

describe("the items as an account names them", () => {
  it("gives back every field of every kind as it came", async () => {
    await applyToPhone(...EVERYTHING.map(put))
    expect(await readAll()).toEqual(EVERYTHING)
    expect(await syncStorage.read(EVERYTHING)).toMatchObject({
      records: EVERYTHING,
    })
  })

  it("shows an exam mark under the name that the screens of the phone read", async () => {
    await applyToPhone(...EVERYTHING.map(put))
    expect(db.select().from(subjectOverrides).get()?.exam).toBe("forced")
    expect(db.select().from(personalEvents).get()?.exam).toBe("dismissed")
  })

  it("gives no calendar of the server while the phone has no token for it", async () => {
    const [calendar] = EVERYTHING
    const withoutServer = { ...calendar!, calendar: null }
    await applyToPhone(put(withoutServer))
    expect(await readAll()).toEqual([withoutServer])
    db.update(userCalendars).set({ unavailableSince: null }).run()
    expect(await readAll()).toEqual([withoutServer])
  })

  it("gives the link of a calendar that this phone marked as missing", async () => {
    const [calendar] = EVERYTHING
    await applyToPhone(put(calendar!))
    db.update(userCalendars)
      .set({ unavailableSince: "2026-12-24T09:00:00.000Z" })
      .run()
    expect(await readAll()).toEqual([calendar])
  })

  it("names an event without the blanks that an import left around its id", async () => {
    writeStudentEdits([
      {
        do: "create",
        kind: "personalEvent",
        record: "event-1",
        fields: { title: "Dentiste", color: "#112233", time: TIME },
      },
    ])
    db.update(personalEvents).set({ uid: "  event-1\n" }).run()
    const { records } = await syncStorage.read([
      { kind: "personalEvent", record: "event-1" },
    ])
    expect(records.map(({ record }) => record)).toEqual(["event-1"])
    expect((await readAll()).map(({ record }) => record)).toEqual(["event-1"])
  })

  it("finds a subject again by the fingerprint of a very long key", async () => {
    const rawTitle = "Projet ".repeat(120).trim()
    const key = normalizeSubjectKey(rawTitle)
    writeStudentEdits([
      {
        do: "change",
        kind: "subject",
        record: key,
        fields: { rawTitle, note: "Salle 4" },
      },
    ])
    const record = getSubjectRecordId(key)!
    expect(record).toMatch(/^sha256:/u)
    const fields = { rawTitle, note: "Salle 5" }
    await applyToPhone(put({ kind: "subject", record, fields }))
    expect(db.select().from(subjectOverrides).all()).toEqual([
      expect.objectContaining({ normalizedKey: key, note: "Salle 5" }),
    ])
    expect(await syncStorage.read([{ kind: "subject", record }])).toMatchObject(
      { records: [{ kind: "subject", record, fields }] },
    )

    await applyToPhone({ do: "remove", kind: "subject", record })
    expect(await readAll()).toEqual([])
    // On a phone that never had this subject, the key comes from its title.
    await applyToPhone(put({ kind: "subject", record, fields }))
    expect(db.select().from(subjectOverrides).get()?.normalizedKey).toBe(key)
  })
})

describe("calls in the order they were made", () => {
  it("writes before `apply` returns, so nothing can come between", async () => {
    const { revision } = await syncStorage.read([])
    const applied = syncStorage.apply(EVERYTHING.map(put), revision)
    // Not awaited: the write is in the database already.
    expect(db.select().from(personalEvents).all()).toHaveLength(1)
    const seen = syncStorage.read("all")
    writeDeviceData([{ do: "empty" }])
    expect(await applied).toBe("applied")
    expect((await seen).records).toHaveLength(EVERYTHING.length)
  })

  it.each([
    [
      "an edit of the student",
      () =>
        writeStudentEdits([
          {
            do: "change",
            kind: "subject",
            record: "algo",
            fields: { note: "Salle 5" },
          },
        ]),
    ],
    [
      "a write that uses neither function",
      () => db.update(subjectOverrides).set({ note: "Salle 5" }).run(),
    ],
    [
      "a deletion that uses neither function",
      () => db.delete(subjectOverrides).run(),
    ],
  ])("refuses to write over %s", async (_, write) => {
    await applyToPhone(...EVERYTHING.map(put))
    const { revision } = await syncStorage.read([])
    write()
    const before = dump(database)
    await expect(
      syncStorage.apply(
        [{ do: "remove", kind: "task", record: "task-1" }],
        revision,
      ),
    ).resolves.toBe("stale")
    expect(dump(database)).toEqual(before)
  })

  it("keeps the same revision while nobody writes", async () => {
    await applyToPhone(...EVERYTHING.map(put))
    const { revision } = await syncStorage.read("all")
    await syncStorage.readDownload()
    expect((await syncStorage.read([])).revision).toBe(revision)
  })
})

it("throws a text away and saves it to offer back, or does neither", async () => {
  await applyToPhone(...EVERYTHING.map(put))
  await signIn()
  const before = dump(database)
  const [event, task] = EVERYTHING.slice(3) as [LocalRecord, LocalRecord]
  const page: SyncOperation[] = [
    {
      do: "offer",
      offer: {
        ...event,
        tasks: [task],
        deletedHere: false,
        offeredAt: "2026-12-24T10:00:00.000Z",
        closed: false,
        restored: false,
      },
    },
    { do: "remove", kind: "task", record: "task-1" },
    { do: "remove", kind: "personalEvent", record: "event-1" },
  ]
  for (const statement of [
    /offered_texts/u,
    /checklist_items/u,
    /personal_events/u,
  ]) {
    database.onExecute = (source) => {
      if (/^(insert|delete)/u.test(source) && statement.test(source))
        throw new Error("disk full")
    }
    await expect(applyToPhone(...page)).rejects.toThrow("disk full")
    database.onExecute = undefined
    expect(dump(database)).toEqual(before)
  }
  await applyToPhone(...page)
  const { records, offers, queue } = await syncStorage.read([event, task])
  expect({ records, queue }).toEqual({ records: [], queue: [] })
  expect(offers).toEqual([expect.objectContaining({ record: "event-1" })])
  expect(await readQueue()).toEqual([])
})
