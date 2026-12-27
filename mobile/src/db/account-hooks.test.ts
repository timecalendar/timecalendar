import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import type { Fields } from "@timecalendar/client-core/sync"
import { queueEdit } from "@timecalendar/client-core/sync/engine"
import { drizzle } from "drizzle-orm/expo-sqlite"
/** @jest-environment ./jest/node-environment.js */
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { withRecordImport } from "@/features/legacy-migration/data/record-import"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  applyToPhone,
  describeQueue,
  readQueue,
  SIGNED_IN,
  signIn,
} from "@/test-support/sync-memory"

import {
  db,
  type DeviceWrite,
  legacyMigrationRepository,
  resetBackendDatabase,
  type StudentEdit,
  syncStorage,
  syncUnknown,
  writeDeviceData,
  type WriteResult,
  writeStudentEdits,
} from "./index"
import migrations from "./migrations/migrations"
import { createRecordWriter } from "./write-records"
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
  directory = mkdtempSync(join(tmpdir(), "account-hooks-"))
})
beforeEach(() => clearAppDatabase(database))
afterAll(() => rmSync(directory, { recursive: true }))

const NOW = new Date("2026-12-24T10:00:00.000Z")
const LATER = new Date("2026-12-24T11:00:00.000Z")
const time = {
  startsAt: "2027-01-11T08:00:00.000Z",
  endsAt: "2027-01-11T10:00:00.000Z",
}
const student = (...edits: StudentEdit[]): WriteResult =>
  writeStudentEdits(edits, { now: NOW })

const onServer = {
  id: "server-1",
  token: "token-1",
  name: "L3 Info",
  schoolName: null,
  lastUpdatedAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-09-01T00:00:00.000Z",
}
const newCalendar: StudentEdit = {
  do: "create",
  kind: "calendar",
  record: "sub-1",
  fields: { name: "L3", visible: true },
  calendar: onServer,
}
const newEvent = (record = "event-1"): StudentEdit => ({
  do: "create",
  kind: "personalEvent",
  record,
  fields: { title: "Dentiste", color: "#112233", time },
})
const newTask = (record: string, event = "event-1"): StudentEdit => ({
  do: "create",
  kind: "task",
  record,
  fields: { owner: { personalEvent: event }, text: record },
})
const classCopy = {
  uid: "class-1",
  title: "Algo",
  titleKey: normalizeSubjectKey("Algo"),
  start: "2027-01-11T08:00:00Z",
  end: null,
  location: null,
  calendarId: "server-1",
  hadTwin: false,
}

/** Each thing a student can do to each kind of item. */
const EVERY_EDIT: StudentEdit[] = [
  newCalendar,
  {
    do: "change",
    kind: "calendar",
    record: "sub-1",
    fields: { name: "Licence", visible: false, color: "#112233" },
  },
  {
    do: "change",
    kind: "subject",
    record: "algo",
    fields: {
      rawTitle: "Algo",
      title: "Algorithmique",
      color: "#112233",
      emoji: "📘",
      note: "Salle 4",
      exam: "forced",
      hidden: true,
    },
  },
  {
    do: "change",
    kind: "classMark",
    record: "mark-1",
    fields: { class: classCopy, exam: "dismissed", hidden: true },
  },
  newEvent(),
  {
    do: "change",
    kind: "personalEvent",
    record: "event-1",
    fields: { location: "Centre", exam: "forced" },
  },
  newTask("task-1"),
  newTask("task-2"),
  {
    do: "change",
    kind: "task",
    record: "task-1",
    fields: { done: true, text: "Carte Vitale", position: "k" },
  },
  { do: "delete", kind: "task", record: "task-2" },
  { do: "delete", kind: "personalEvent", record: "event-1" },
  { do: "delete", kind: "calendar", record: "sub-1" },
]

const SYNC_TABLES = [
  "sync_state",
  "sync_queue",
  "sync_unknown",
  "sync_download_records",
  "offered_texts",
]
const syncRows = () => SYNC_TABLES.flatMap((table) => dump(database)[table]!)

/** Everything that writes the data of a student without being an edit. */
const NOT_EDITS: [string, () => void][] = [
  [
    "the import from the old app",
    () => {
      const row = {
        uid: "event-9",
        title: "Dentiste",
        color: "#112233",
        starts_at: time.startsAt,
        ends_at: time.endsAt,
        exported_at: NOW.toISOString(),
      }
      const repository = withRecordImport(legacyMigrationRepository)
      repository.transaction(() => {
        const outcome = repository.applyEntity({
          store: "personal_events",
          id: row.uid,
          line: 1,
          row,
        } as Parameters<typeof repository.applyEntity>[0])
        expect(outcome).toBe("imported")
      })
    },
  ],
  [
    "demo data and an import that uses the function",
    () => void writeDeviceData(EVERY_EDIT.slice(0, 9) as DeviceWrite[]),
  ],
  [
    "a name sent by the server",
    () =>
      void writeDeviceData([
        newCalendar,
        {
          do: "describeCalendar",
          calendarId: "server-1",
          calendar: { name: "L3 Informatique" },
          name: "L3 Informatique",
        },
        {
          do: "describeCalendar",
          calendarId: "server-1",
          unavailableSince: NOW.toISOString(),
        },
      ]),
  ],
  ["a reset", () => resetBackendDatabase()],
]

describe("without an account", () => {
  it("records nothing, whatever the student does", () => {
    for (const edit of EVERY_EDIT) {
      const { records, undo } = student(edit)
      expect(records[0]!.outcome).toBe("saved")
      writeStudentEdits(undo)
      student(edit)
      expect(syncRows()).toEqual([])
    }
  })

  it.each(NOT_EDITS)("records nothing for %s", (_, write) => {
    write()
    expect(syncRows()).toEqual([])
  })

  it("costs one more read for each edit, whatever the phone holds", () => {
    const plain = createRecordWriter(db)
    const count = (write: () => void) => {
      let statements = 0
      database.onExecute = () => (statements += 1)
      write()
      database.onExecute = undefined
      return statements
    }
    student(newEvent())
    const rename = (title: string): StudentEdit[] => [
      {
        do: "change",
        kind: "personalEvent",
        record: "event-1",
        fields: { title },
      },
    ]
    const before = count(() => plain.writeStudentEdits(rename("Médecin")))
    const after = count(() => writeStudentEdits(rename("Dentiste")))
    expect(after - before).toBe(1)
  })

  it("records nothing once the account was deleted", async () => {
    await signIn({ status: "deleted" })
    for (const edit of EVERY_EDIT) student(edit)
    expect(await readQueue()).toEqual([])
  })
})

describe("with an account", () => {
  it("records one row for a new item and one for each changed field", async () => {
    await signIn()
    student(...EVERY_EDIT.slice(0, 9))
    expect(await readQueue()).toEqual([
      "create calendar sub-1 name+visible",
      "set calendar sub-1 name",
      "set calendar sub-1 visible",
      "set calendar sub-1 color",
      "set subject algo rawTitle",
      "set subject algo title",
      "set subject algo color",
      "set subject algo emoji",
      "set subject algo note",
      "set subject algo exam",
      "set subject algo hidden",
      "set classMark mark-1 class",
      "set classMark mark-1 exam",
      "set classMark mark-1 hidden",
      "create personalEvent event-1 color+time+title",
      "set personalEvent event-1 location",
      "set personalEvent event-1 exam",
      "create task task-1 owner+text",
      "create task task-2 owner+text",
      "set task task-1 done",
      "set task task-1 text",
      "set task task-1 position",
    ])
  })

  it.each(NOT_EDITS)("takes %s for no edit", async (_, write) => {
    await signIn()
    write()
    expect(await readQueue()).toEqual([])
  })

  it("records nothing for an edit that changes nothing", async () => {
    await signIn()
    student(newEvent(), newEvent())
    expect(await readQueue()).toHaveLength(1)
  })

  it("deletes an event and its tasks as one edit", async () => {
    student(newEvent(), newTask("task-1"), newTask("task-2"))
    await signIn()
    student({
      do: "change",
      kind: "task",
      record: "task-1",
      fields: { text: "Carte Vitale" },
    })
    student({ do: "delete", kind: "personalEvent", record: "event-1" })
    expect(await readQueue()).toEqual([
      "delete personalEvent event-1 task-1+task-2",
    ])
    expect((await syncStorage.read("all")).records).toEqual([])
  })

  it("moves the open text of a lost task to its event, also with nothing else to say", async () => {
    student(newEvent(), newTask("task-1"))
    await signIn()
    await applyToPhone(
      {
        do: "offer",
        offer: {
          kind: "task",
          record: "lost",
          fields: { owner: { personalEvent: "event-1" }, text: "À rendre" },
          tasks: [],
          deletedHere: false,
          offeredAt: "2026-12-20T10:00:00.000Z",
          closed: false,
          restored: false,
        },
      },
      { do: "remove", kind: "task", record: "lost" },
    )
    student({ do: "delete", kind: "personalEvent", record: "event-1" })
    const { offers } = await syncStorage.read([])
    expect(offers.filter(({ closed }) => !closed)).toEqual([
      expect.objectContaining({
        kind: "personalEvent",
        record: "event-1",
        fields: expect.objectContaining({ title: "Dentiste" }),
        deletedHere: true,
      }),
    ])
    expect(JSON.stringify(offers)).toContain("À rendre")
  })

  it("forgets the fields of a newer version with the item they belong to", async () => {
    const fields = { title: "Dentiste", color: "#112233", time, newer: "kept" }
    await signIn()
    await applyToPhone({
      do: "put",
      kind: "personalEvent",
      record: "event-1",
      fields,
    })
    expect(dump(database).sync_unknown).toHaveLength(1)
    student({ do: "delete", kind: "personalEvent", record: "event-1" })
    expect(dump(database).sync_unknown).toEqual([])
  })

  it("names an event without the blanks of its imported id", async () => {
    student(newEvent())
    database.sqlite.exec("UPDATE personal_events SET uid = '  event-1  '")
    await signIn()
    student({
      do: "change",
      kind: "personalEvent",
      record: "  event-1  ",
      fields: { title: "Médecin" },
    })
    expect(await readQueue()).toEqual(["set personalEvent event-1 title"])
  })

  it("names a subject by the fingerprint of a very long key", async () => {
    await signIn()
    const rawTitle = "Projet ".repeat(120).trim()
    student({
      do: "change",
      kind: "subject",
      record: rawTitle.toLowerCase(),
      fields: { rawTitle, note: "Salle 4" },
    })
    const { queue } = await syncStorage.read([])
    expect(queue.map(({ record }) => record.slice(0, 7))).toEqual([
      "sha256:",
      "sha256:",
    ])
    const { records } = await syncStorage.read(queue)
    expect(records).toEqual([
      expect.objectContaining({ fields: { rawTitle, note: "Salle 4" } }),
    ])
  })
})

describe("a calendar that the server lost, added again", () => {
  const addAgain: StudentEdit = {
    ...newCalendar,
    calendar: { ...onServer, id: "server-2", token: "token-2" },
  }
  const missing: DeviceWrite = {
    do: "describeCalendar",
    calendarId: "server-1",
    unavailableSince: NOW.toISOString(),
  }
  const change = (fields: {
    name?: string
    visible?: boolean
  }): StudentEdit => ({
    do: "change",
    kind: "calendar",
    record: "sub-1",
    fields,
  })

  it("is one row, which sends the link and never the old name", async () => {
    writeDeviceData([newCalendar, { ...change({ visible: false }) }, missing])
    await signIn()
    student(addAgain)
    expect(await readQueue()).toEqual(["create calendar sub-1 visible"])
  })

  it("is one row also when the calendar was shown already", async () => {
    writeDeviceData([newCalendar, missing])
    await signIn()
    student(addAgain)
    expect(await readQueue()).toEqual(["create calendar sub-1 visible"])
  })

  it("leaves a rename that waits, with its own time", async () => {
    writeDeviceData([newCalendar, missing])
    await signIn()
    student(change({ name: "Mon L3" }))
    writeStudentEdits([addAgain], { now: LATER })
    const { queue } = await syncStorage.read([])
    expect(
      queue.map(({ action, fields, at }) => ({ action, fields, at })),
    ).toEqual([
      { action: "set", fields: ["name"], at: NOW.toISOString() },
      { action: "create", fields: ["visible"], at: LATER.toISOString() },
    ])
  })

  it("records nothing without an account", () => {
    writeDeviceData([newCalendar, missing])
    student(addAgain)
    expect(syncRows()).toEqual([])
  })
})

describe("a repair of the device", () => {
  const move = (position: string, isRepair?: true): StudentEdit => ({
    do: "change",
    kind: "task",
    record: "task-1",
    fields: { position },
    isRepair,
  })
  const times = async () =>
    (await syncStorage.read([])).queue.map(({ at }) => at)

  it("has no time, so it never wins over an edit", async () => {
    student(newEvent(), newTask("task-1"))
    await signIn()
    student(move("k", true))
    expect(await readQueue()).toEqual(["set task task-1 position"])
    expect(await times()).toEqual([null])
  })

  it("keeps the time of the edit that it replaces", async () => {
    student(newEvent(), newTask("task-1"))
    await signIn()
    student(move("k"))
    writeStudentEdits([move("z", true)], { now: LATER })
    expect(await times()).toEqual([NOW.toISOString()])
  })

  const copy: StudentEdit = {
    do: "create",
    kind: "personalEvent",
    record: "event-1",
    fields: { title: "Dentiste", color: "#112233", time },
    isRepair: true,
  }
  const type: StudentEdit = {
    do: "change",
    kind: "personalEvent",
    record: "event-1",
    fields: { title: "Dentiste, rue Haute" },
  }

  it("makes an item without a time, apart from what the student types in it", async () => {
    await signIn()
    student(copy, type)
    expect(await readQueue()).toEqual([
      "create personalEvent event-1 color+time+title",
      "set personalEvent event-1 title",
    ])
    expect(await times()).toEqual([null, NOW.toISOString()])
  })

  it("only fills the item when it is here", async () => {
    student(newEvent())
    await signIn()
    student({ ...copy, fields: { ...copy.fields, location: "Centre" } })
    expect(await readQueue()).toEqual(["set personalEvent event-1 location"])
    expect(await times()).toEqual([null])
  })
})

describe("an undo", () => {
  const deleteEvent: StudentEdit = {
    do: "delete",
    kind: "personalEvent",
    record: "event-1",
  }
  const undoDeletion = () => {
    const { undo } = student(deleteEvent)
    return writeStudentEdits(undo).records.map(({ record }) => record)
  }
  const seed = () => student(newEvent(), newTask("task-1"))
  const owners = async () =>
    (await syncStorage.read("all")).records.flatMap(({ kind, fields }) =>
      kind === "task" ? [fields.owner] : [],
    )

  it("gives the same ids back without an account", () => {
    seed()
    expect(undoDeletion()).toEqual(["event-1", "task-1"])
  })

  it("creates new items for an account, which can have the deletion already", async () => {
    seed()
    await signIn()
    const [event, task] = undoDeletion()
    expect([event, task]).not.toContain("event-1")
    expect([event, task]).not.toContain("task-1")
    expect(await owners()).toEqual([{ personalEvent: event }])
    expect(await readQueue()).toEqual([
      "delete personalEvent event-1 task-1",
      expect.stringContaining(`create personalEvent ${event} `),
      expect.stringContaining(`create task ${task} `),
    ])
  })

  it("gives the same ids back after signing out with keep: no deletion was recorded", async () => {
    seed()
    await signIn({ status: "kept" })
    expect(undoDeletion()).toEqual(["event-1", "task-1"])
    expect((await readQueue()).join()).not.toContain(
      "delete personalEvent event-1",
    )
  })

  it("creates new items after signing out with keep when the deletion was recorded before", async () => {
    seed()
    await signIn()
    const { undo } = student(deleteEvent)
    await signIn({ status: "kept" })
    expect(writeStudentEdits(undo).records[0]!.record).not.toBe("event-1")
  })

  it("puts back after signing out with keep exactly what the deletion took", async () => {
    seed()
    await signIn({ status: "kept" })
    const offer = {
      kind: "task",
      record: "lost",
      fields: { owner: { personalEvent: "event-1" }, text: "À rendre" },
      tasks: [],
      deletedHere: false,
      offeredAt: "2026-12-20T10:00:00.000Z",
      closed: false,
      restored: false,
    }
    await applyToPhone(
      { do: "offer", offer },
      { do: "remove", kind: "task", record: "lost" },
    )
    // An edit that waits, and an item that the account never received.
    student(
      {
        do: "change",
        kind: "personalEvent",
        record: "event-1",
        fields: { title: "Dentiste, rue Haute" },
      },
      newTask("task-2"),
    )
    const read = () => ({
      ...dump(database),
      // Its rows are written again, in the same order.
      sync_queue: dump(database).sync_queue!.map((row) => ({
        ...row,
        sequence: 0,
      })),
    })
    const before = read()
    expect(before.sync_queue).toHaveLength(2)
    const { undo } = student(deleteEvent)
    expect(dump(database)).toMatchObject({
      sync_queue: [],
      offered_texts: [{ kind: "personalEvent" }],
    })
    const later = { now: LATER }
    writeStudentEdits(undo, later)
    expect(read()).toEqual(before)
    // Pressed twice, it finds the items there.
    expect(
      writeStudentEdits(undo, later).records.map(({ outcome }) => outcome),
    ).toEqual(["unchanged", "unchanged", "unchanged"])
    expect(read()).toEqual(before)
  })

  // An event and a task each had an edit that waited. Only one of them is here again.
  it.each(["personalEvent", "task"])(
    "puts back nothing of the %s that is here again",
    async (kind) => {
      seed()
      await signIn({ status: "kept" })
      student(
        {
          do: "change",
          kind: "personalEvent",
          record: "event-1",
          fields: { title: "Typed here" },
        },
        {
          do: "change",
          kind: "task",
          record: "task-1",
          fields: { text: "Typed here" },
        },
      )
      const { records, queue } = await syncStorage.read("all")
      const { undo } = student(deleteEvent)
      const isHere = (one: { kind: string }) => one.kind === kind
      await applyToPhone({ do: "put", ...records.find(isHere)! })
      writeStudentEdits(undo)
      const after = await syncStorage.read("all")
      expect(after.records).toEqual(records)
      expect(after.queue).toEqual(queue.filter((row) => !isHere(row)))
      expect(after.queue).toHaveLength(1)
    },
  )

  const place = { title: "École", location: "B12", description: "" }
  /** The item that the account sends back, and how many there are after the undo. */
  const HERE_AGAIN: [string, "personalEvent" | "task", Fields, number][] = [
    ["the same texts", "personalEvent", {}, 1],
    ["another title", "personalEvent", { title: "Dentist" }, 2],
    [
      "another time",
      "personalEvent",
      {
        time: {
          startsAt: "2027-01-11T08:00:00Z",
          endsAt: "2027-01-11T11:00:00Z",
        },
      },
      2,
    ],
    ["no place", "personalEvent", { location: null }, 2],
    ["another text", "task", { text: "Exam" }, 2],
    // The deleted one had none: nothing is lost.
    ["a description", "personalEvent", { description: "Floor 2" }, 1],
    [
      "the same title written otherwise",
      "personalEvent",
      { title: "École".normalize("NFD") },
      1,
    ],
    [
      "the same time written otherwise",
      "personalEvent",
      {
        time: {
          startsAt: "2027-01-11T08:00:00Z",
          endsAt: "2027-01-11T10:00:00Z",
        },
      },
      1,
    ],
    ["another colour", "personalEvent", { color: "#445566" }, 1],
    ["an exam mark", "personalEvent", { exam: "yes" }, 1],
    ["an unknown field", "personalEvent", { repeat: { every: "week" } }, 1],
    ["a tick", "task", { done: true }, 1],
    ["another class", "task", { owner: { classId: "class-2" } }, 1],
    ["another place in the list", "task", { position: "a2" }, 1],
  ]
  it.each(HERE_AGAIN)(
    "of an item that the account sends back with %s",
    async (_, kind, fields, count) => {
      const record = `${kind}-1`
      student(
        {
          do: "create",
          kind: "personalEvent",
          record: "personalEvent-1",
          fields: { ...place, color: "#112233", time },
        },
        {
          do: "create",
          kind: "task",
          record: "task-1",
          fields: { owner: { classId: "class-1" }, text: "Card" },
        },
      )
      await signIn({ status: "kept" })
      const { records } = await syncStorage.read([{ kind, record }])
      const { undo } = student({ do: "delete", kind, record })
      await signIn()
      const [item] = records
      await applyToPhone({
        do: "put",
        ...item!,
        fields: { ...item!.fields, ...fields },
      })
      writeStudentEdits(undo)
      const after = (await syncStorage.read("all")).records.filter(
        (one) => one.kind === kind,
      )
      expect(after).toHaveLength(count)
      // The one of the account stays as it is.
      expect(after.find((one) => one.record === record)).toMatchObject({
        fields: { ...item!.fields, ...fields },
      })
    },
  )

  it("gives a task its event when only that one is new", async () => {
    seed()
    await signIn({ status: "kept" })
    const { records } = await syncStorage.read([
      { kind: "personalEvent", record: "event-1" },
    ])
    const { undo } = student(deleteEvent)
    const [item] = records
    await applyToPhone({
      do: "put",
      ...item!,
      fields: { ...item!.fields, title: "Dentist, moved" },
    })
    const [event, task] = writeStudentEdits(undo).records.map(
      ({ record }) => record,
    )
    expect([event, task]).not.toContain("task-1")
    expect(await owners()).toEqual([{ personalEvent: event }])
    // The account hears of its owner too.
    expect(await readQueue()).toEqual([
      expect.stringContaining(`create personalEvent ${event} `),
      expect.stringContaining(`create task ${task} `),
    ])
  })

  describe("of an item with fields that this version does not know", () => {
    const reminder = { minutesBefore: 15 }
    const copies = () =>
      Object.fromEntries(
        db
          .select()
          .from(syncUnknown)
          .all()
          .map(({ record, fields }) => [record, JSON.parse(fields) as unknown]),
      )
    /** The account sends them, before the phone may sign out. */
    const receive = async () => {
      seed()
      student(newTask("task-2"))
      await signIn()
      await applyToPhone(
        {
          do: "put",
          kind: "personalEvent",
          record: "event-1",
          fields: { reminder },
        },
        {
          do: "put",
          kind: "task",
          record: "task-2",
          fields: { priority: "high" },
        },
      )
    }
    const BEFORE = { "event-1": { reminder }, "task-2": { priority: "high" } }

    it("gives them to the new items, and names them to the account", async () => {
      await receive()
      const { undo } = student(deleteEvent)
      expect(copies()).toEqual({})
      const [event, ...tasks] = writeStudentEdits(undo).records.map(
        ({ record }) => record,
      )
      const { records, queue } = await syncStorage.read("all")
      const second = records.find(
        ({ fields }) => fields.text === "task-2",
      )!.record
      expect(tasks).toContain(second)
      expect([event, second]).not.toContain("event-1")
      expect([event, second]).not.toContain("task-2")
      expect(copies()).toEqual({
        [event!]: { reminder },
        [second]: { priority: "high" },
      })
      const naming = (field: string) =>
        queue.flatMap(({ action, record, fields }) =>
          fields.includes(field) ? [`${action} ${record}`] : [],
        )
      expect(naming("reminder")).toEqual([`create ${event}`])
      expect(naming("priority")).toEqual([`create ${second}`])
    })

    it("gives them back to the same items after signing out with keep", async () => {
      await receive()
      await signIn({ status: "kept" })
      expect(undoDeletion()).toEqual(
        expect.arrayContaining(["event-1", "task-1", "task-2"]),
      )
      expect(copies()).toEqual(BEFORE)
    })

    it("gives them back to the same items without an account", async () => {
      await receive()
      database.sqlite.exec("DELETE FROM sync_state")
      const { undo } = student(deleteEvent)
      expect(copies()).toEqual({})
      writeStudentEdits(undo)
      expect(copies()).toEqual(BEFORE)
    })

    it("gives those of a task that was deleted alone, and takes them again", async () => {
      await receive()
      const { undo } = student({ do: "delete", kind: "task", record: "task-2" })
      expect(copies()).toEqual({ "event-1": { reminder } })
      const back = writeStudentEdits(undo)
      expect(copies()).toEqual({
        "event-1": { reminder },
        [back.records[0]!.record]: { priority: "high" },
      })
      writeStudentEdits(back.undo)
      expect(copies()).toEqual({ "event-1": { reminder } })
    })

    it.each([
      ["signed in", "on"],
      ["signed out", "kept"],
    ] as const)(
      "changes nothing when one of its statements fails, %s",
      async (_, status) => {
        await receive()
        await signIn({ status })
        student(newTask("task-3"))
        const run = (write: () => WriteResult) => {
          const before = dump(database)
          for (let failing = 0; ; failing += 1) {
            let count = 0
            database.onExecute = () => {
              if (count++ === failing) throw new Error("disk full")
            }
            let result: WriteResult | undefined
            try {
              result = write()
            } catch {
              // The failure asked for: what it left behind is what counts.
            }
            database.onExecute = undefined
            if (count <= failing) {
              expect(failing).toBeGreaterThan(15)
              return result!
            }
            expect(result).toBeUndefined()
            expect(dump(database)).toEqual(before)
          }
        }
        const { undo } = run(() => student(deleteEvent))
        expect(copies()).toEqual({})
        run(() => writeStudentEdits(undo))
        expect(Object.values(copies())).toEqual(
          expect.arrayContaining(Object.values(BEFORE)),
        )
      },
    )
  })
})

describe("the edit and its row, together", () => {
  /** What the file holds at a kill, read by the app that starts next. */
  function openAfterKill(path: string) {
    const copy = new NodeExpoDatabase(path)
    const found = {
      events: copy.getAllSync("SELECT uid FROM personal_events").length,
      rows: copy.getAllSync("SELECT record FROM sync_queue").length,
    }
    copy.sqlite.close()
    return found
  }

  it("keeps neither when the app is killed before any of its statements", async () => {
    await signIn()
    const path = join(directory, "killed.db")
    database.sqlite.exec(`VACUUM INTO '${path}'`)
    const running = new NodeExpoDatabase(path)
    const { writeStudentEdits: edit } = createWriters(
      drizzle(running as never),
      queueEdit,
    )
    // Another connection sees what a kill at this moment leaves in the file.
    const found: ReturnType<typeof openAfterKill>[] = []
    const statements: string[] = []
    running.onExecute = (source) => {
      statements.push(source.split(" ").slice(0, 3).join(" "))
      found.push(openAfterKill(path))
    }
    edit([newEvent()])
    running.onExecute = undefined
    running.sqlite.close()

    expect(statements).toEqual(
      expect.arrayContaining([
        'insert into "sync_queue"',
        'insert into "personal_events"',
      ]),
    )
    expect(found).toEqual(found.map(() => ({ events: 0, rows: 0 })))
    expect(openAfterKill(path)).toEqual({ events: 1, rows: 1 })
  })

  it("undoes the edit whichever of its statements fails", async () => {
    student(newEvent(), newTask("task-1"))
    await signIn()
    const edits: StudentEdit[] = [
      newEvent("event-2"),
      {
        do: "change",
        kind: "task",
        record: "task-1",
        fields: { text: "Carte Vitale" },
      },
      { do: "delete", kind: "personalEvent", record: "event-1" },
    ]
    const before = dump(database)
    const statements: string[] = []
    database.onExecute = (source) => statements.push(source)
    writeStudentEdits(edits, { now: NOW })
    const after = dump(database)
    expect(after.sync_queue).toHaveLength(2)

    // The first one opens the transaction, the last one ends it.
    expect(statements.length).toBeGreaterThan(20)
    for (const failing of statements.keys()) {
      clearAppDatabase(database)
      restore(before)
      let count = 0
      database.onExecute = () => {
        if (count++ === failing) throw new Error("disk full")
      }
      expect(() => student(...edits)).toThrow()
      database.onExecute = undefined
      expect(dump(database)).toEqual(before)
    }
  })

  function restore(tables: ReturnType<typeof dump>) {
    for (const [table, rows] of Object.entries(tables))
      for (const row of rows) {
        const names = Object.keys(row)
        database.sqlite
          .prepare(
            `INSERT INTO "${table}" (${names.map((name) => `"${name}"`).join()})
             VALUES (${names.map(() => "?").join()})`,
          )
          .run(...(Object.values(row) as string[]))
      }
  }
})

describe("back to the previous update of the channel, then forward again", () => {
  it("finds the edits that the previous update recorded", async () => {
    // The newer update added a column and wrote a kind that this one does not know.
    const path = join(directory, "rollback.db")
    const newer = new NodeExpoDatabase(path)
    await migrateAppDatabase(drizzle(newer as never))
    const first = createWriters(drizzle(newer as never), queueEdit)
    const { revision } = await first.syncStorage.read([])
    await first.syncStorage.apply(
      [
        { do: "remember", memory: SIGNED_IN },
        { do: "put", kind: "deck", record: "deck-1", fields: { front: "Q" } },
      ],
      revision,
    )
    newer.sqlite.exec(
      "ALTER TABLE sync_queue ADD COLUMN later TEXT; ALTER TABLE personal_events ADD COLUMN later TEXT",
    )
    newer.sqlite.close()

    // The previous update: this code, whose migrations are all applied.
    const previous = new NodeExpoDatabase(path)
    await migrateAppDatabase(drizzle(previous as never), migrations)
    createWriters(drizzle(previous as never), queueEdit).writeStudentEdits([
      newEvent(),
      {
        do: "change",
        kind: "subject",
        record: "algo",
        fields: { note: "Salle 4" },
      },
    ])
    previous.sqlite.close()

    const updated = new NodeExpoDatabase(path)
    const { syncStorage: storage } = createWriters(
      drizzle(updated as never),
      queueEdit,
    )
    const snapshot = await storage.read("all")
    updated.sqlite.close()
    expect(describeQueue(snapshot)).toEqual([
      "create personalEvent event-1 color+time+title",
      "set subject algo note",
    ])
    expect(
      snapshot.records.map(({ kind, record }) => `${kind} ${record}`),
    ).toEqual(["subject algo", "personalEvent event-1", "deck deck-1"])
  })
})

describe("one account, one server", () => {
  const seedQueue = async () => {
    await signIn()
    student(newEvent())
  }

  it("leaves with the account when the app changes server", async () => {
    await seedQueue()
    resetBackendDatabase()
    expect(syncRows()).toEqual([])
    // The student edits on the other server, without an account there.
    student(newEvent("event-2"))
    expect(syncRows()).toEqual([])
  })

  it("leaves with the parts that joining another account erases", async () => {
    await seedQueue()
    await applyToPhone({ do: "erase", parts: ["queue", "memory"] })
    expect(syncRows()).toEqual([])
  })
})
