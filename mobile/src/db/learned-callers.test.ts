import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
/** @jest-environment ./jest/node-environment.js */
import { globSync, readFileSync } from "node:fs"
import { join } from "node:path"

import {
  addAgain,
  nameToShare,
  saveSubscriptionsAtStart,
  setOwnName,
  updateNames,
  upsert,
} from "@/features/calendar-sources/data/user-calendars/repository"
import type { UserCalendar } from "@/features/calendar-sources/data/user-calendars/types"
import { commitSync } from "@/features/calendar/data/sync/repository"
import {
  hideSubject,
  setClassExam,
  setSubjectExam,
  startClassMarks,
} from "@/features/class-marks/data"
import {
  addTask,
  attachTask,
  importTasks,
  readTasks,
  saveTaskOwnersAtStart,
  saveTaskPositionsAtStart,
} from "@/features/event-checklists/data"
import { getById } from "@/features/personal-events/data"
import {
  askSeries,
  EventChangedError,
  holdDate,
} from "@/features/personal-events/data/series-edits"
import {
  resetAllSubjectOverrides,
  saveSubjectOverride,
} from "@/features/subject-customization/data/repository"
import { recordUnknownError } from "@/firebase"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { withoutKnowing } from "@/test-support/older-version"
import { changeEvent, deleteEvent } from "@/test-support/personal-event-edits"
import { applyToPhone, readQueue, signIn } from "@/test-support/sync-memory"
import {
  classRow,
  insertCalendars,
  insertOldTask,
  insertPersonalEvent,
  ownerOf,
} from "@/test-support/task-database"
import { BASKET_RULE } from "@/test-support/weekly-series"

import { db, setTaskOrder, syncStorage, writeStudentEdits } from "./index"
import { runMigrations } from "./migrate"

// Code that reads a column to decide what to write, on a phone where the start could not
// place what an account had sent to the version before. The column has an older value.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  database.runSync("PRAGMA user_version = 0")
  setTaskOrder("position")
  jest.mocked(recordUnknownError).mockClear()
})

const tables = () => dump(database)
const fieldsOf = async (kind: string, record: string) =>
  (await syncStorage.read([{ kind, record }])).records[0]?.fields

/** What the app does at its start, in its order (`_layout.tsx`). */
async function start(): Promise<void> {
  await runMigrations()
  saveTaskOwnersAtStart()
  saveTaskPositionsAtStart()
  saveSubscriptionsAtStart()
  startClassMarks()
}

/** The first `times` placements fail, and SQLite undoes each transaction by itself. */
async function withFullDisk(
  times: number,
  work: () => Promise<unknown>,
): Promise<void> {
  let failures = 0
  database.onExecute = (source) => {
    if (!/^(?:delete from|insert into|update) "sync_unknown"/u.test(source))
      return
    if (failures === times) return
    failures += 1
    if (database.sqlite.isTransaction) database.sqlite.exec("ROLLBACK")
    throw new Error("database or disk is full")
  }
  try {
    await work()
  } finally {
    database.onExecute = undefined
  }
  expect(failures).toBe(times)
}

const ONCE = 1
const event = (record: string) => ({
  do: "put" as const,
  kind: "personalEvent",
  record,
  fields: {
    title: "Dentiste",
    color: "#112233",
    time: {
      startsAt: "2027-01-11T08:00:00Z",
      endsAt: "2027-01-11T10:00:00Z",
    },
  },
})
const task = (record: string, fields: object = {}) => ({
  do: "put" as const,
  kind: "task",
  record,
  fields: { owner: { personalEvent: "event-1" }, text: record, ...fields },
})

describe("the name of a calendar that belongs to the student", () => {
  const onServer = {
    id: "server-1",
    token: "token-1",
    name: "School",
    schoolName: null,
    lastUpdatedAt: "2026-12-01T00:00:00.000Z",
    createdAt: "2026-09-01T00:00:00.000Z",
  }
  const calendar = (id = "server-1"): UserCalendar => ({
    ...onServer,
    id,
    schoolName: undefined,
    schoolId: undefined,
    lastUpdatedAt: new Date(onServer.lastUpdatedAt),
    createdAt: new Date(onServer.createdAt),
    visible: true,
  })
  /** The column has the shared name, and the copy the one of the student. */
  const receive = async (available = true) => {
    await signIn()
    const put = { do: "put" as const, kind: "calendar", record: "sub-1" }
    await applyToPhone({
      ...put,
      fields: { name: "School", visible: false },
      calendar: onServer,
    })
    if (!available) await applyToPhone({ ...put, fields: {}, calendar: null })
    await withoutKnowing("calendar", "name", () =>
      applyToPhone({ ...put, fields: { name: "Mine" } }),
    )
  }
  const expectMine = async () => {
    await start()
    expect(tables().user_calendars).toMatchObject([
      { subscription_id: "sub-1", name: "Mine", visible: 1 },
    ])
    expect(await fieldsOf("calendar", "sub-1")).toMatchObject({ name: "Mine" })
    expect(tables().sync_unknown).toEqual([])
  }

  describe.each([
    ["signed in", "on"],
    ["after keeping the data", "kept"],
    ["when the phone forgot the account", null],
  ] as const)("%s", (_, status) => {
    const arrive = async (available?: boolean) => {
      await receive(available)
      await withFullDisk(ONCE, runMigrations)
      if (status === null)
        await applyToPhone({ do: "erase", parts: ["memory"] })
      else await signIn({ status })
    }
    const queueOf = (...edits: string[]) => (status === null ? [] : edits)

    it("stays when the calendar is added a second time", async () => {
      await arrive()
      await upsert(calendar())
      expect(await readQueue()).toEqual(queueOf("set calendar sub-1 visible"))
      await expectMine()
    })

    it("stays when a missing calendar is imported again", async () => {
      await arrive(false)
      await addAgain("sub-1", calendar("server-2"))
      expect(await readQueue()).toEqual(
        queueOf("create calendar sub-1 visible"),
      )
      expect(tables().user_calendars).toMatchObject([{ id: "server-2" }])
      await expectMine()
    })

    it("stays when a refresh brings another shared name", async () => {
      await arrive()
      await updateNames([{ id: "server-1", name: "School v2" }])
      expect(await readQueue()).toEqual([])
      expect(tables().user_calendars).toMatchObject([
        { name: "Mine", server_name: "School v2" },
      ])
    })
  })

  it("takes the place of the shared one, which stays, on a calendar of an older version", async () => {
    await receive()
    database.runSync("UPDATE user_calendars SET server_name = NULL")
    await start()
    const names = { name: "Mine", server_name: "School" }
    expect(tables().user_calendars).toMatchObject([names])
    expect(await nameToShare("sub-1")).toBe("School")
    await applyToPhone({ do: "erase", parts: ["memory"] })
    await updateNames([{ id: "server-1", name: "School v2" }])
    expect(tables().user_calendars).toMatchObject([
      { name: "Mine", server_name: "School v2" },
    ])
  })

  it("keeps the shared one of an older version when the student renames it first", async () => {
    await receive()
    database.runSync("UPDATE user_calendars SET server_name = NULL")
    await withFullDisk(ONCE, start)
    await setOwnName("server-1", "Mine again")
    expect(tables().user_calendars).toMatchObject([
      { name: "Mine again", server_name: "School" },
    ])
  })

  it.each([
    ["an import", () => upsert(calendar())],
    ["an import again", () => addAgain("sub-1", calendar("server-2"))],
    ["a refresh", () => updateNames([{ id: "server-1", name: "School v2" }])],
  ])("makes %s fail whole while it finds no place", async (_, work) => {
    await receive(false)
    const before = tables()
    await withFullDisk(ONCE, () => expect(work()).rejects.toThrow())
    expect(tables()).toEqual(before)
  })
})

describe("the start of the app, after a placement that failed", () => {
  /** A task of a class C-1, that the account put on an event of the student. */
  const receiveOwner = async () => {
    insertCalendars("cal-1")
    await commitSync([classRow({ uid: "C-1" })])
    await signIn()
    await applyToPhone(event("event-1"))
    insertOldTask("task-1", "C-1")
    await withoutKnowing("task", "owner", () =>
      applyToPhone({
        ...task("task-1"),
        fields: { owner: { personalEvent: "event-1" } },
      }),
    )
  }
  const receivePositions = async () => {
    await signIn()
    await start()
    await applyToPhone(event("event-1"))
    await withoutKnowing("task", "position", () =>
      applyToPhone(
        task("task-a", { position: "Z" }),
        task("task-b", { position: "C" }),
      ),
    )
  }
  const shown = () =>
    readTasks()
      .byEvent.get("event-1")
      ?.map(({ item }) => item.uuid)
  const expectPositions = async () => {
    expect(shown()).toEqual(["task-b", "task-a"])
    expect(await fieldsOf("task", "task-a")).toMatchObject({ position: "Z" })
    expect(await fieldsOf("task", "task-b")).toMatchObject({ position: "C" })
    expect(await readQueue()).toEqual([])
  }

  it("leaves a task on the event that the account names", async () => {
    await receiveOwner()
    await withFullDisk(ONCE, start)
    expect(ownerOf("task-1")).toEqual({ personalEvent: "event-1" })
    await start()
    expect(ownerOf("task-1")).toEqual({ personalEvent: "event-1" })
    expect(await fieldsOf("task", "task-1")).toMatchObject({
      owner: { personalEvent: "event-1" },
    })
    // It had none.
    expect(await readQueue()).toEqual(["set task task-1 position"])
  })

  it("leaves the tasks in the order of the account", async () => {
    await receivePositions()
    await withFullDisk(ONCE, start)
    await expectPositions()
    await start()
    await expectPositions()
  })

  it("repairs nothing while there is no room, and a refresh does it", async () => {
    await receiveOwner()
    const read = () => [tables().checklist_items, tables().sync_unknown]
    const before = read()
    // The migrations, the owners, the positions and the marks.
    await withFullDisk(4, start)
    expect(read()).toEqual(before)
    expect(recordUnknownError).toHaveBeenCalledTimes(4)
    await withFullDisk(ONCE, () =>
      expect(commitSync([classRow({ uid: "C-1" })])).rejects.toThrow(),
    )
    expect(read()).toEqual(before)
    await commitSync([classRow({ uid: "C-1" })])
    expect(ownerOf("task-1")).toEqual({ personalEvent: "event-1" })
  })

  it("gives the order of the account with the first edit of a list", async () => {
    await receivePositions()
    await withFullDisk(4, start)
    expect(shown()).toEqual(["task-a", "task-b"])
    const last = addTask("event-1", "Last")
    expect(shown()).toEqual(["task-b", "task-a", last])
    expect(await fieldsOf("task", "task-a")).toMatchObject({ position: "Z" })
    expect(await fieldsOf("task", "task-b")).toMatchObject({ position: "C" })
    expect(await readQueue()).toEqual([
      `create task ${last} owner+position+text`,
    ])
  })

  it("leaves a mark on the class that the account names", async () => {
    insertCalendars("cal-1")
    await commitSync([classRow({ uid: "C-1" })])
    await signIn()
    const mark = {
      do: "put" as const,
      kind: "classMark",
      record: "mark-1",
      fields: { hidden: true },
    }
    await applyToPhone(mark)
    database.runSync("UPDATE class_marks SET class_uid = 'C-1'")
    const saved = {
      uid: "C-9",
      title: "Physique",
      titleKey: "physique",
      start: "2026-10-06T06:00:00.000Z",
      end: "2026-10-06T08:00:00.000Z",
      location: null,
      calendarId: null,
      hadTwin: false,
    }
    await withoutKnowing("classMark", "class", () =>
      applyToPhone({ ...mark, fields: { class: saved } }),
    )
    await withFullDisk(ONCE, start)
    expect(await fieldsOf("classMark", "mark-1")).toEqual({
      class: saved,
      hidden: true,
    })
    expect(await readQueue()).toEqual([])
  })
})

// The old app gave a task any id, and an account has it as it is.
describe.each([
  ["spaces around it", " t "],
  ["a no-break space before it", "\u00a0t"],
  ["a tab after it", "t\t"],
])("a task whose id has %s, moved to another event", (_, id) => {
  const deleteFormerEvent = () =>
    writeStudentEdits([
      { do: "delete", kind: "personalEvent", record: "event-1" },
    ])
  /** Another task has the clean id, and stays on the first event. */
  const receive = async (hasTwin: boolean) => {
    insertPersonalEvent("event-1")
    insertPersonalEvent("event-2")
    db.transaction((tx) =>
      importTasks(
        tx,
        (hasTwin ? ["t", id] : [id]).map((uuid, order) => ({
          uuid,
          eventUid: "event-1",
          text: uuid,
          done: false,
          order,
          createdAt: null,
          updatedAt: null,
        })),
      ),
    )
    await signIn()
    await withoutKnowing("task", "owner", () =>
      applyToPhone({
        ...task(id),
        fields: { owner: { personalEvent: "event-2" } },
      }),
    )
  }
  const expectKept = async () => {
    expect(tables().checklist_items).toMatchObject([
      { uuid: id, event_uid: "event-2" },
    ])
    expect(await fieldsOf("task", id)).toMatchObject({
      owner: { personalEvent: "event-2" },
    })
    expect(tables().sync_unknown).toEqual([])
  }

  it.each([
    ["signed in", "on", false],
    ["after keeping the data", "kept", false],
    ["when the phone forgot the account", null, false],
    ["beside a task with the clean id", "on", true],
  ] as const)(
    "stays when the former one is deleted, %s",
    async (__, status, hasTwin) => {
      await receive(hasTwin)
      await start()
      if (status === null)
        await applyToPhone({ do: "erase", parts: ["memory"] })
      else await signIn({ status })
      deleteFormerEvent()
      await expectKept()
      await start()
      await expectKept()
    },
  )

  it("stays when no start could place it", async () => {
    await receive(true)
    await withFullDisk(4, start)
    deleteFormerEvent()
    await expectKept()
  })
})

it("finds an event that was imported with blanks around its id", async () => {
  insertPersonalEvent(" event-1\t")
  await signIn()
  await withoutKnowing("personalEvent", "location", () =>
    applyToPhone({ ...event("event-1"), fields: { location: "Room B12" } }),
  )
  await start()
  expect(tables().personal_events).toMatchObject([
    { uid: "event-1", location: "Room B12" },
  ])
  expect(tables().sync_unknown).toEqual([])
})

it("places what waits with the class that is hidden, or not at all", async () => {
  await signIn()
  await withoutKnowing("personalEvent", "location", () =>
    applyToPhone({
      ...event("event-1"),
      fields: { ...event("event-1").fields, location: "Room B12" },
    }),
  )
  const before = tables()
  database.onExecute = (source) => {
    if (source.startsWith('insert into "subject_overrides"'))
      throw new Error("interrupted")
  }
  expect(() => hideSubject("Anglais")).toThrow("interrupted")
  database.onExecute = undefined
  expect(tables()).toEqual(before)
  hideSubject("Anglais")
  expect(tables().personal_events).toMatchObject([{ location: "Room B12" }])
  expect(tables().sync_unknown).toEqual([])
})

it("reads as often for one copy that stays as for a hundred", async () => {
  await signIn()
  await applyToPhone(event("event-1"))
  /** Tasks with a field that no version knows here, and others without an owner. */
  const receive = (from: number, to: number) =>
    applyToPhone(
      ...Array.from({ length: to - from }, (_, index) => [
        task(`task-${from + index}`, { priority: 1 }),
        { ...task(`part-${from + index}`), fields: { text: "A part" } },
      ]).flat(),
    )
  const edit = (customTitle: string) =>
    saveSubjectOverride({ key: "anglais", rawTitle: "Anglais", customTitle })
  const countReads = async (work: () => Promise<unknown>) => {
    let reads = 0
    database.onExecute = (source) => {
      if (/^\s*select/iu.test(source)) reads += 1
    }
    await work()
    database.onExecute = undefined
    return reads
  }
  let edits = 0
  const count = async () => {
    await start()
    await edit("First")
    // An undo gives another id.
    await applyToPhone(event("event-2"))
    return {
      start: await countReads(start),
      edit: await countReads(() => edit(`Edit ${(edits += 1)}`)),
      hide: await countReads(async () => hideSubject(`Class ${edits}`)),
      deletion: await countReads(async () => {
        const { undo } = writeStudentEdits([
          { do: "delete", kind: "personalEvent", record: "event-2" },
        ])
        writeStudentEdits(undo)
      }),
      refresh: await countReads(() => commitSync([])),
    }
  }
  await receive(0, 1)
  const one = await count()
  await receive(1, 100)
  expect(await count()).toEqual(one)
  expect(tables().sync_unknown).toHaveLength(200)
})

describe("a subject whose name at the school waits in a copy", () => {
  const subject = { do: "put" as const, kind: "subject", record: "anglais" }
  beforeEach(async () => {
    await signIn()
    await applyToPhone({ ...subject, fields: { color: "#112233" } })
    await withoutKnowing("subject", "rawTitle", () =>
      applyToPhone({ ...subject, fields: { rawTitle: "ANGLAIS" } }),
    )
    await withFullDisk(ONCE, runMigrations)
  })

  it.each([
    [
      "edited",
      "title",
      () =>
        saveSubjectOverride({
          key: "anglais",
          rawTitle: "Anglais",
          customTitle: "English",
        }),
    ],
    ["hidden", "hidden", async () => void hideSubject("Anglais")],
  ])("keeps it when it is %s", async (_, field, work) => {
    await work()
    expect(await readQueue()).toEqual([`set subject anglais ${field}`])
    expect(await fieldsOf("subject", "anglais")).toMatchObject({
      rawTitle: "ANGLAIS",
    })
  })

  it("is reset with the others", async () => {
    await withoutKnowing("subject", null, () =>
      applyToPhone({
        ...subject,
        record: "maths",
        fields: { rawTitle: "Maths", note: "Salle B12" },
      }),
    )
    await resetAllSubjectOverrides()
    expect(await fieldsOf("subject", "maths")).toMatchObject({ note: null })
  })
})

describe("an event whose rule waits, after a start that never found room", () => {
  const ON_SCREEN = {
    uid: "event-1",
    startsAt: new Date("2027-01-11T08:00:00Z"),
    zone: "Europe/Paris",
  }
  const askDeletion = () => {
    const open = { event: ON_SCREEN.uid, day: null }
    const shownAt = ON_SCREEN.startsAt
    const request = { open, shownAt, edit: { do: "delete" as const } }
    const { status } = askSeries(request, "Europe/Paris")
    if (status !== "asked") throw new EventChangedError()
  }

  /** The event shows as one that is there once, with its task and without its rule. */
  beforeEach(async () => {
    await signIn()
    await applyToPhone(
      event("event-1"),
      event("event-2"),
      task("task-1", { position: "V" }),
      task("task-2", { owner: { personalEvent: "event-2" }, position: "V" }),
    )
    await withoutKnowing("personalEvent", "repeat", () =>
      applyToPhone({ ...event("event-1"), fields: { repeat: BASKET_RULE } }),
    )
    await withFullDisk(4, start)
  })

  const WRITES: [string, () => unknown][] = [
    ["a deletion", () => deleteEvent({ uid: "event-1" })],
    ["a change", () => changeEvent({ uid: "event-1" }, { title: "Mine" })],
    ["the question of a deletion", async () => askDeletion()],
    [
      "an event of its own for its date",
      async () => db.transaction((tx) => holdDate(tx, ON_SCREEN)),
    ],
    ["a new task on its date", async () => addTask(ON_SCREEN, "Shoes")],
    [
      "a task of another event on its date",
      async () => attachTask("task-2", ON_SCREEN),
    ],
    ["an exam mark on its date", async () => setClassExam(ON_SCREEN, "forced")],
    ["a new task", async () => addTask("event-1", "Shoes")],
    ["a task of another event", async () => attachTask("task-2", "event-1")],
    ["an exam mark", async () => setClassExam("event-1", "forced")],
    [
      "a mark on a subject that takes the place of its own",
      async () => {
        database.runSync(
          "UPDATE personal_events SET exam = 'forced' WHERE uid = 'event-1'",
        )
        setSubjectExam(normalizeSubjectKey("Sport"), "forced", "event-1")
      },
    ],
  ]

  it.each(WRITES)("refuses %s, and leaves every date", async (_, write) => {
    expect((await getById("event-1"))?.series).toBeUndefined()
    const stored = tables().personal_events
    await expect(write()).rejects.toThrow(/no longer shows this date/u)
    expect(await readQueue()).toEqual([])
    expect(tables().personal_events).toHaveLength(stored!.length)
    expect(tables().checklist_items).toHaveLength(2)
    await start()
    expect((await getById("event-1"))?.series).toMatchObject({ isOwn: false })
  })

  it.each(WRITES)(
    "writes nothing of %s while it finds no place",
    async (_, write) => {
      await withFullDisk(ONCE, () => expect(write()).rejects.toThrow())
      expect(await readQueue()).toEqual([])
      expect(tables().personal_events).toHaveLength(2)
    },
  )
})

// A new file that writes what the student did has to say here how it meets what waits.
it("knows every file that writes an edit of the student", () => {
  const root = join(__dirname, "..", "..")
  const files = globSync("src/features/**/*.{ts,tsx}", { cwd: root }).filter(
    (file) =>
      !/\.test\.tsx?$/u.test(file) &&
      readFileSync(join(root, file), "utf8").includes("writeStudentEdits("),
  )
  expect(files.sort()).toEqual([
    "src/features/calendar-sources/data/user-calendars/repository.ts",
    "src/features/class-marks/data/copies.ts",
    "src/features/class-marks/data/import.ts",
    "src/features/class-marks/data/store.ts",
    "src/features/event-checklists/data/class-copies.ts",
    "src/features/event-checklists/data/first-positions.ts",
    "src/features/event-checklists/data/repository.ts",
    "src/features/personal-events/data/repository.ts",
    "src/features/personal-events/data/series-edits.ts",
    "src/features/subject-customization/data/repository.ts",
  ])
})
