/** @jest-environment ./jest/node-environment.js */
import type {
  AnyRecord,
  Restore,
  SyncMemory,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"

import { recordUnknownError } from "@/firebase"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { withoutKnowing } from "@/test-support/older-version"
import {
  applyToPhone,
  readQueue,
  SIGNED_IN,
  signIn,
} from "@/test-support/sync-memory"

import {
  type StudentEdit,
  syncStorage,
  writeDeviceData,
  writeStudentEdits,
} from "./index"
import { runMigrations } from "./migrate"

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

// A version that knows one more field, or one more kind, on a phone where an account
// had already sent it to the version before.

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  jest.mocked(recordUnknownError).mockClear()
})

const start = runMigrations
const tables = () => dump(database)

const time = {
  startsAt: "2027-01-11T08:00:00Z",
  endsAt: "2027-01-11T10:00:00Z",
}
const event = (fields: object = {}) => ({
  do: "put" as const,
  kind: "personalEvent",
  record: "event-1",
  fields: { title: "Dentiste", color: "#112233", time, ...fields },
})
const task = (fields: object = {}) => ({
  do: "put" as const,
  kind: "task",
  record: "task-1",
  fields: {
    owner: { personalEvent: "event-1" },
    text: "Carte Vitale",
    ...fields,
  },
})
const type = (location: string): StudentEdit => ({
  do: "change",
  kind: "personalEvent",
  record: "event-1",
  fields: { location },
})
const fieldsOf = async (kind: string, record: string) =>
  (await syncStorage.read([{ kind, record }])).records[0]?.fields

/** What the version before received, when it did not know where an event is. */
const receiveEarlier = (location: unknown, others: object = {}) =>
  withoutKnowing("personalEvent", "location", () =>
    applyToPhone(event({ location, ...others })),
  )

describe("a field that this version learned", () => {
  beforeEach(() => signIn())

  it("goes to its column at the start, without a download", async () => {
    await receiveEarlier("B12")
    const before = await syncStorage.read("all")
    await start()
    expect(tables().personal_events).toMatchObject([{ location: "B12" }])
    expect(tables().sync_unknown).toEqual([])
    // The account has it already: for the sync, nothing changed.
    const { records, queue } = await syncStorage.read("all")
    expect(records).toEqual(before.records)
    expect(queue).toEqual([])
  })

  it("leaves the edits that wait and the date of the item", async () => {
    await withoutKnowing("task", "done", async () => {
      await applyToPhone(event(), task({ done: true }))
      writeStudentEdits([
        {
          do: "change",
          kind: "task",
          record: "task-1",
          fields: { text: "Typed" },
        },
      ])
    })
    const { sync_queue: queue, checklist_items: before } = tables()
    expect(queue).toHaveLength(1)
    await start()
    expect(tables().sync_queue).toEqual(queue)
    expect(tables().checklist_items).toEqual([
      { ...before![0], is_checked: 1, field_states: null },
    ])
  })

  it("keeps an emptied one emptied, in the words of this phone", async () => {
    await withoutKnowing("personalEvent", "exam", () =>
      receiveEarlier(null, { exam: "yes" }),
    )
    await start()
    expect(tables().personal_events).toMatchObject([
      { location: null, exam: "forced" },
    ])
    expect(await fieldsOf("personalEvent", "event-1")).toMatchObject({
      location: null,
      exam: "yes",
    })
    expect(tables().sync_unknown).toEqual([])
  })

  it("leaves in the copy what is still unknown", async () => {
    await receiveEarlier("B12", { newer: "kept" })
    await start()
    expect(tables().sync_unknown).toMatchObject([
      { fields: '{"newer":"kept"}', whole: 0 },
    ])
    expect(await fieldsOf("personalEvent", "event-1")).toMatchObject({
      location: "B12",
      newer: "kept",
    })
  })

  it("is found by the subscription of a calendar, not by its id", async () => {
    const calendar = {
      id: "server-1",
      token: "token-1",
      name: "L3 Info",
      schoolName: null,
      lastUpdatedAt: "2026-12-01T00:00:00.000Z",
      createdAt: "2026-09-01T00:00:00.000Z",
    }
    await withoutKnowing("calendar", "color", () =>
      applyToPhone({
        do: "put",
        kind: "calendar",
        record: "sub-1",
        fields: { name: "L3", visible: true, color: "#00AA00" },
        calendar,
      }),
    )
    await start()
    expect(tables().user_calendars).toMatchObject([
      {
        id: "server-1",
        subscription_id: "sub-1",
        token: "token-1",
        color: "#00AA00",
        unavailable_since: null,
      },
    ])
    expect(tables().sync_unknown).toEqual([])
  })

  it("gives way to a name that the school changed", async () => {
    const calendar = {
      id: "server-1",
      token: "token-1",
      name: "L3 Info",
      schoolName: null,
      lastUpdatedAt: "2026-12-01T00:00:00.000Z",
      createdAt: "2026-09-01T00:00:00.000Z",
    }
    const put = { do: "put" as const, kind: "calendar", record: "sub-1" }
    const fields = { name: "L3", visible: true }
    await applyToPhone({ ...put, fields, calendar })
    await withoutKnowing("calendar", "name", () =>
      applyToPhone({ ...put, fields: { name: "Older" } }),
    )
    writeDeviceData([
      { do: "describeCalendar", calendarId: "server-1", name: "Newer" },
    ])
    await start()
    expect(tables().user_calendars).toMatchObject([{ name: "Newer" }])
    expect(tables().sync_unknown).toEqual([])
  })

  it("takes the value of a new download, and leaves no copy", async () => {
    await receiveEarlier("B12")
    const { fields } = event({ location: "C3" })
    await applyToPhone({ ...event(), fields })
    expect(await fieldsOf("personalEvent", "event-1")).toEqual(fields)
    expect(tables().personal_events).toMatchObject([{ location: "C3" }])
    expect(tables().sync_unknown).toEqual([])
  })

  it("is what the student typed, even when no start could place the copy", async () => {
    await receiveEarlier("B12", { newer: "kept" })
    writeStudentEdits([type("Typed")])
    expect(await readQueue()).toEqual(["set personalEvent event-1 location"])
    expect(await fieldsOf("personalEvent", "event-1")).toMatchObject({
      location: "Typed",
      newer: "kept",
    })
    await start()
    expect(tables().personal_events).toMatchObject([{ location: "Typed" }])
  })

  it("is what the student typed without an account", async () => {
    await receiveEarlier("B12")
    await applyToPhone({ do: "erase", parts: ["memory"] })
    writeStudentEdits([type("Typed")])
    expect(tables().sync_unknown).toEqual([])
    await start()
    expect(tables().personal_events).toMatchObject([{ location: "Typed" }])
  })

  it("wins over its column, which has what came before it", async () => {
    await applyToPhone(event({ location: "Old" }))
    await withoutKnowing("personalEvent", "location", () =>
      applyToPhone({ ...event(), fields: { location: "New" } }),
    )
    await start()
    expect(tables().personal_events).toMatchObject([{ location: "New" }])
  })

  it("comes out of a copy that was set aside before the update", async () => {
    await receiveEarlier("B12")
    await applyToPhone(
      { do: "setAside", savedAt: "2027-01-10T08:00:00.000Z" },
      { do: "erase", parts: ["records"] },
    )
    await start()
    await applyToPhone({ do: "putBack" })
    expect(tables().personal_events).toMatchObject([{ location: "B12" }])
    expect(tables().sync_unknown).toEqual([])
  })

  it.each([
    ["one statement fails", false],
    ["SQLite undoes the transaction by itself", true],
  ])("puts nothing back when %s", async (_, isAllUndone) => {
    const other = { ...event(), record: "event-2" }
    await withoutKnowing("personalEvent", null, () => applyToPhone(event()))
    await applyToPhone(
      { do: "setAside", savedAt: "2027-01-10T08:00:00.000Z" },
      { do: "erase", parts: ["records"] },
      other,
    )
    const before = tables()
    let hasFailed = false
    database.onExecute = (source) => {
      if (hasFailed || !source.startsWith('insert into "personal_events"'))
        return
      if (!source.includes("json_extract")) {
        hasFailed = true
        // As SQLite does for some errors of the disk.
        if (isAllUndone) database.sqlite.exec("ROLLBACK")
        throw new Error("disk I/O error")
      }
    }
    await expect(applyToPhone({ do: "putBack" })).rejects.toThrow()
    database.onExecute = undefined
    expect(hasFailed).toBe(true)
    expect(tables()).toEqual(before)
  })

  it("stays in the copy when its column refuses it, alone", async () => {
    await withoutKnowing("personalEvent", "description", () =>
      receiveEarlier({ room: "B12" }, { description: "Ordonnance" }),
    )
    await start()
    expect(tables().personal_events).toMatchObject([
      { location: null, description: "Ordonnance" },
    ])
    expect(tables().sync_unknown).toMatchObject([
      { fields: '{"location":{"room":"B12"}}' },
    ])
    // For the sync, the phone still has what the account has.
    expect(await fieldsOf("personalEvent", "event-1")).toMatchObject({
      location: { room: "B12" },
      description: "Ordonnance",
    })
  })
})

/** A download that the engine compares with this phone, after a restore or a joining. */
async function compareWith(
  location: unknown,
  { memory, restores }: { memory: SyncMemory | null; restores: Restore[] },
) {
  const { kind, record, fields } = event({ location })
  const device = await syncStorage.read("all")
  const { sheet, differences, add } = compare({
    device: { ...device, memory },
    download: {
      account: SIGNED_IN.account,
      epoch: "epoch-2",
      position: 50,
      restores,
      count: 1,
    },
    downloaded: [{ kind, record, fields, version: 5 } as AnyRecord],
    account: "open",
    person: SIGNED_IN.person,
    calendarMatches: [],
    now: "2027-01-10T08:00:00.000Z",
    newId: () => "row-1",
  })
  // A joining always sets a copy of the phone aside, and nothing else here.
  const writes = add.filter((operation) => operation.do !== "setAside")
  return { sheet, differences, writes }
}

const JOINING = { memory: null, restores: [] }
const RESTORED = {
  memory: SIGNED_IN,
  restores: [{ epoch: SIGNED_IN.epoch, position: SIGNED_IN.position - 1 }],
}

/** Runs `work` on a disk that is full for the writes of this table. */
async function withFullDisk(table: string, work: () => Promise<unknown>) {
  database.onExecute = (source) => {
    if (
      /^(?:insert into|update) /u.test(source) &&
      source.includes(`"${table}"`)
    )
      throw new Error("database or disk is full")
  }
  await work()
  database.onExecute = undefined
}

describe("a copy that found no place, on a full disk", () => {
  beforeEach(async () => {
    await signIn()
    await applyToPhone(event({ location: "Old" }))
    await withoutKnowing("personalEvent", "location", () =>
      applyToPhone({ ...event(), fields: { location: "New" } }),
    )
    await withFullDisk("personal_events", start)
  })

  it("is still the value of the item, and the next start places it", async () => {
    expect(jest.mocked(recordUnknownError).mock.calls).toEqual([
      [expect.anything(), "Placing the learned fields failed at startup"],
    ])
    expect(tables().personal_events).toMatchObject([{ location: "Old" }])
    expect(await fieldsOf("personalEvent", "event-1")).toMatchObject({
      location: "New",
    })
    await start()
    expect(tables().personal_events).toMatchObject([{ location: "New" }])
    expect(tables().sync_unknown).toEqual([])
  })

  it.each([
    ["a restore of the server", RESTORED],
    ["a joining", JOINING],
  ])("sends no older value as a repair after %s", async (_, moment) => {
    expect(await compareWith("New", moment)).toEqual({
      sheet: null,
      differences: [],
      writes: [],
    })
  })

  it("finds its place with the next edit, which alone goes to the account", async () => {
    writeStudentEdits([
      {
        do: "change",
        kind: "personalEvent",
        record: "event-1",
        fields: { title: "Typed" },
      },
    ])
    expect(tables().personal_events).toMatchObject([
      { title: "Typed", location: "New" },
    ])
    expect(tables().sync_unknown).toEqual([])
    expect(await readQueue()).toEqual(["set personalEvent event-1 title"])
  })

  it("gives the copy back when an edit is undone", async () => {
    const { undo } = writeStudentEdits([type("Typed")])
    expect(tables().personal_events).toMatchObject([{ location: "Typed" }])
    writeStudentEdits(undo)
    await start()
    expect(tables().personal_events).toMatchObject([{ location: "New" }])
  })
})

describe.each([
  ["signed in", true],
  ["signed out", false],
])("an item that is edited before its copy found a place, %s", (_, isIn) => {
  const subject = {
    do: "put" as const,
    kind: "subject",
    record: "anglais",
    fields: { rawTitle: "Anglais", note: "Salle B12" },
  }
  const failToPlace = async (table: string) => {
    await withFullDisk(table, start)
    expect(tables().sync_unknown).not.toEqual([])
    if (!isIn) await applyToPhone({ do: "erase", parts: ["memory"] })
  }
  const deleteAndUndo = (kind: "personalEvent" | "task", record: string) => {
    const { undo } = writeStudentEdits([{ do: "delete", kind, record }])
    expect(tables().sync_unknown).toEqual([])
    return writeStudentEdits(undo).records[0]!.record
  }
  beforeEach(() => signIn())

  it("gives back a ticked task when its deletion is undone", async () => {
    await applyToPhone(event())
    await withoutKnowing("task", "done", () =>
      applyToPhone(task({ done: true })),
    )
    await failToPlace("checklist_items")
    deleteAndUndo("task", "task-1")
    expect(tables().checklist_items).toMatchObject([{ is_checked: 1 }])
    const { records } = await syncStorage.read("all")
    expect(records.find(({ kind }) => kind === "task")).toMatchObject({
      fields: { done: true },
    })
  })

  it("gives back an event with its notes, and a task that came to it", async () => {
    await applyToPhone(
      { ...event(), record: "event-2" },
      task({ owner: { personalEvent: "event-2" } }),
    )
    await withoutKnowing("personalEvent", "description", () =>
      applyToPhone(event({ description: "Ordonnance" })),
    )
    await withoutKnowing("task", "owner", () =>
      applyToPhone({
        ...task(),
        fields: { owner: { personalEvent: "event-1" } },
      }),
    )
    await failToPlace("personal_events")
    const uid = deleteAndUndo("personalEvent", "event-1")
    expect(tables().personal_events).toContainEqual(
      expect.objectContaining({ uid, description: "Ordonnance" }),
    )
    expect(tables().checklist_items).toMatchObject([
      { event_uid: uid, content: "Carte Vitale" },
    ])
  })

  it("forgets the note of a subject that is reset", async () => {
    await withoutKnowing("subject", "note", () => applyToPhone(subject))
    await failToPlace("subject_overrides")
    const fields = { title: null, color: null, emoji: null, note: null }
    writeStudentEdits([
      { do: "change", kind: "subject", record: "anglais", fields },
    ])
    expect(await readQueue()).toEqual(isIn ? ["set subject anglais note"] : [])
    await start()
    expect(tables().subject_overrides).toMatchObject([{ note: null }])
  })
})

describe("a value that its column refuses, for the sync", () => {
  const refused = { room: "B12" }
  const withRefused = event({ location: refused })
  beforeEach(async () => {
    await signIn()
    // Emptied here, then changed elsewhere by a later version.
    await applyToPhone(event({ location: null }))
    await applyToPhone({ ...event(), fields: { location: refused } })
    await start()
  })

  it("is not an empty one, and an edit of another field leaves it out", async () => {
    expect(tables().personal_events).toMatchObject([{ location: null }])
    expect(await fieldsOf("personalEvent", "event-1")).toEqual(
      withRefused.fields,
    )
    writeStudentEdits([
      {
        do: "change",
        kind: "personalEvent",
        record: "event-1",
        fields: { title: "Typed" },
      },
    ])
    expect(await readQueue()).toEqual(["set personalEvent event-1 title"])
    expect(await fieldsOf("personalEvent", "event-1")).toEqual({
      ...withRefused.fields,
      title: "Typed",
    })
  })

  it.each([
    ["when the phone joins the account again", JOINING],
    ["when the server went back to a backup", RESTORED],
  ])("is no difference %s", async (_, moment) => {
    expect(await compareWith(refused, moment)).toEqual({
      sheet: null,
      differences: [],
      writes: [],
    })
  })

  it("gives way to what the student types, signed out too", async () => {
    await applyToPhone({ do: "erase", parts: ["memory"] })
    writeStudentEdits([type("Typed")])
    await start()
    expect(tables().personal_events).toMatchObject([{ location: "Typed" }])
    expect(tables().sync_unknown).toEqual([])
  })

  it("comes back with its event, over the older value of the column", async () => {
    await applyToPhone({ ...event(), fields: { location: "Column" } })
    await applyToPhone({ ...event(), fields: { location: refused } })
    const { undo } = writeStudentEdits([
      { do: "delete", kind: "personalEvent", record: "event-1" },
    ])
    const { record } = writeStudentEdits(undo).records[0]!
    await start()
    expect(await fieldsOf("personalEvent", record)).toEqual(withRefused.fields)
  })

  it("leaves the copy when the account has the value of the column again", async () => {
    await applyToPhone({ ...event(), fields: { location: null } })
    expect(await fieldsOf("personalEvent", "event-1")).toEqual(
      event({ location: null }).fields,
    )
    expect(tables().sync_unknown).toEqual([])
  })

  it("does not stop a download that has it", async () => {
    await applyToPhone({
      ...event(),
      fields: { title: "Newer", location: { room: "C3" }, exam: "maybe" },
    })
    expect(tables().personal_events).toMatchObject([
      { title: "Newer", location: null, exam: null },
    ])
    expect(await fieldsOf("personalEvent", "event-1")).toMatchObject({
      title: "Newer",
      location: { room: "C3" },
      exam: "maybe",
    })
  })
})

describe("a kind that this version learned", () => {
  beforeEach(() => signIn())

  const mark = {
    do: "put" as const,
    kind: "classMark",
    record: "mark-1",
    fields: { class: { uid: "class-1" }, exam: "yes", newer: "kept" },
  }

  it("goes to its table at the start", async () => {
    await withoutKnowing("classMark", null, () => applyToPhone(mark))
    expect(tables().class_marks).toEqual([])
    const before = await syncStorage.read("all")
    await start()
    expect(tables().class_marks).toMatchObject([
      { key: "mark-1", exam: "forced" },
    ])
    expect(tables().sync_unknown).toMatchObject([
      { fields: '{"newer":"kept"}', whole: 0 },
    ])
    const { records, queue } = await syncStorage.read("all")
    expect(records).toEqual(before.records)
    expect(queue).toEqual([])
  })

  it("keeps a task whose event is not here yet", async () => {
    await withoutKnowing("task", null, () =>
      applyToPhone(task({ done: true, position: "V" })),
    )
    await start()
    expect(tables().checklist_items).toMatchObject([
      { uuid: "task-1", event_uid: "event-1", is_checked: 1, order: 1 },
    ])
    await applyToPhone(event())
    expect(await fieldsOf("task", "task-1")).toMatchObject({
      owner: { personalEvent: "event-1" },
    })
  })

  it("stays whole without a field that its table needs", async () => {
    await withoutKnowing("task", null, () =>
      applyToPhone({ ...task(), fields: { text: "Whose?" } }),
    )
    const before = tables()
    await start()
    expect(tables()).toEqual(before)
  })

  it("stays whole when its table refuses it, and the app starts", async () => {
    await withoutKnowing("personalEvent", null, () =>
      applyToPhone(event({ time: "tomorrow" }), {
        ...event(),
        record: "event-2",
      }),
    )
    await start()
    expect(tables().personal_events).toMatchObject([{ uid: "event-2" }])
    expect(tables().sync_unknown).toMatchObject([
      { record: "event-1", whole: 1 },
    ])
  })

  it("leaves no half of an item when one of its statements fails", async () => {
    await applyToPhone(event())
    await withoutKnowing("task", null, () => applyToPhone(task()))
    const before = tables()
    const statements: string[] = []
    // The task is inserted, and its place in the list then fails.
    database.onExecute = (source) => {
      statements.push(source)
      if (source.startsWith('update "checklist_items"'))
        throw new Error("no place")
    }
    await start()
    database.onExecute = undefined
    expect(statements).toContainEqual(
      expect.stringMatching(/^insert into "checklist_items"/u),
    )
    expect(tables()).toEqual(before)
  })

  it("goes to its table without the one value that is refused", async () => {
    await withoutKnowing("personalEvent", null, () =>
      applyToPhone(event({ location: { room: "B12" }, exam: "no" })),
    )
    await start()
    expect(tables().personal_events).toMatchObject([
      { title: "Dentiste", location: null, exam: "dismissed" },
    ])
    expect(tables().sync_unknown).toMatchObject([
      { fields: '{"location":{"room":"B12"}}', whole: 0 },
    ])
  })
})

describe("the start", () => {
  it("reports once the names of what was refused, never a value", async () => {
    await signIn()
    await withoutKnowing("personalEvent", null, () =>
      applyToPhone(
        event({ location: { room: "Secret" } }),
        { ...event({ location: { room: "Secret" } }), record: "event-2" },
        { ...event({ time: "Secret" }), record: "event-3" },
      ),
    )
    await start()
    const { calls } = jest.mocked(recordUnknownError).mock
    expect(calls).toHaveLength(1)
    const text = calls[0]!.join(" ")
    expect(text).toContain("personalEvent.location")
    expect(text).toContain("personalEvent.time")
    expect(text).not.toMatch(/Secret|event-\d/u)
  })

  it("reports nothing when nothing was refused", async () => {
    await signIn()
    await receiveEarlier("B12", { newer: "kept" })
    await start()
    expect(recordUnknownError).not.toHaveBeenCalled()
  })

  /** Counts the statements of a start, and stops at one of them. */
  async function startKilledAt(killed: number): Promise<boolean> {
    let count = 0
    database.onExecute = () => {
      count += 1
      if (count >= killed) throw new Error("killed")
    }
    await start().catch(() => undefined)
    database.onExecute = undefined
    // What SQLite does when it opens the file again.
    if (database.sqlite.isTransaction) database.sqlite.exec("ROLLBACK")
    return count >= killed
  }

  it("places everything or nothing when it is killed at any step", async () => {
    await signIn()
    await receiveEarlier("B12", { newer: "kept" })
    await withoutKnowing("task", null, () => applyToPhone(task()))
    const before = tables()
    let killed = 1
    while (await startKilledAt(killed)) {
      expect([killed, tables()]).toEqual([killed, before])
      killed += 1
    }
    expect(killed).toBeGreaterThan(20)
    expect(tables().sync_unknown).toMatchObject([
      { fields: '{"newer":"kept"}' },
    ])
    const after = tables()
    await start()
    expect(tables()).toEqual(after)
  })

  it("writes nothing on a phone without an account", async () => {
    await receiveEarlier("B12")
    database.sqlite.exec("DELETE FROM sync_unknown")
    const before = tables()
    const written = () =>
      database.sqlite.prepare("SELECT total_changes() AS count").get()
    const count = written()
    const statements: string[] = []
    database.onExecute = (source) => statements.push(source)
    await start()
    database.onExecute = undefined
    expect(statements.filter((one) => one.includes("sync_unknown"))).toEqual([
      expect.stringMatching(/^select .* limit \?$/u),
    ])
    expect(written()).toEqual(count)
    expect(tables()).toEqual(before)
  })
})
