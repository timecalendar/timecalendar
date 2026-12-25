/** @jest-environment ./jest/node-environment.js */
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import {
  checklistItems,
  db,
  personalEvents,
  setTaskOrder,
  syncStorage,
} from "@/db"
import {
  readTasks,
  reorderTasks,
  saveTaskPositionsAtStart,
} from "@/features/event-checklists/data"
import {
  type AppUnderTest,
  openApp,
  readDisk,
  writeDisk,
} from "@/test-support/account-phone"
import {
  type AccountServers,
  createAccountServers,
  type Student,
} from "@/test-support/account-servers"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { resetLoginServer } from "@/test-support/login-server"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { applyToPhone } from "@/test-support/sync-memory"
import {
  insertOldTask,
  insertPersonalEvent,
  readTaskRows,
} from "@/test-support/task-database"

import { putBackCopy } from "./leaving"
import { eraseIdentity } from "./session/identity"

// The copy set aside, and the order of the tasks that it may hold from before the
// positions: the real session, engine and storage of a phone, and the rules of the server.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () => globalThis.crypto.randomUUID(),
}))
jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/login-server")>(
      "@/test-support/login-server",
    ).secureStoreMock,
)

const EVENT = "dentist"

let database: NodeExpoDatabase
let servers: AccountServers
let lea: Student
let tom: Student

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-24T09:00:00Z") })
  jest.spyOn(console, "log").mockImplementation(() => undefined)
  jest.spyOn(console, "error").mockImplementation(() => undefined)
  servers = createAccountServers()
  lea = servers.createStudent("lea", IDENTITIES.google)
  tom = servers.createStudent("tom", IDENTITIES.email)
  newPhone()
  jest
    .spyOn(globalThis, "fetch")
    .mockImplementation((input, init) =>
      Promise.resolve(servers.serve(String(input), init)),
    )
})
afterEach(() => jest.useRealTimers())

function newPhone(): void {
  clearAppDatabase(database)
  database.runSync("PRAGMA user_version = 0")
  resetLoginServer()
  eraseIdentity()
}

const settle = () => jest.advanceTimersByTimeAsync(10_000)

/** The phone has no room for the positions of the tasks, from the start of the app. */
function fillDisk(): void {
  database.onExecute = (source) => {
    if (/^update "checklist_items"/iu.test(source)) throw new Error("disk full")
  }
}
const freeDisk = () => {
  database.onExecute = undefined
}

/** Three tasks of the version before, shown as c, b, a. */
function insertOldTasks(): void {
  insertPersonalEvent(EVENT)
  for (const [index, uuid] of ["c", "b", "a"].entries())
    insertOldTask(uuid, EVENT, index + 1)
}

const shownTasks = () =>
  readTasks()
    .byEvent.get(EVENT)
    ?.map(({ item }) => item.uuid)

const positionsHere = () =>
  [...readTaskRows().values()]
    .sort((a, b) => (a.position! < b.position! ? -1 : 1))
    .map(({ uuid }) => uuid)

const tasksInAccount = () =>
  servers.model
    .read(lea.identity.person)
    .filter(({ kind }) => kind === "task")
    .map(({ record, fields }) => ({
      record: String(record),
      position: String((fields as { position: unknown }).position),
    }))
    .sort((a, b) => (a.position < b.position ? -1 : 1))
    .map(({ record }) => record)

const downloads = () =>
  servers.requests.filter(({ route }) => route === "POST /v1/sync").length

async function join(app: AppUnderTest, choice: "add" | "doNotAdd") {
  await app.signIn(lea)
  await settle()
  app.joining.answer(choice)
  await settle()
  expect(app.joining.getState().step).toBe("done")
  app.joining.leave()
  await settle()
}

async function signOut({ account }: AppUnderTest) {
  await account.client.signOut("keep")
  await settle()
}

const yes = () => Promise.resolve(true)

const eventsHere = () =>
  db
    .select()
    .from(personalEvents)
    .all()
    .map(({ uid }) => uid)

it("says which copy a second joining would replace, and keeps it after [Cancel]", async () => {
  insertPersonalEvent("before")
  const app = await openApp()
  await app.signIn(lea)
  await settle()
  expect(app.joining.getState()).toMatchObject({
    step: "ask",
    sheet: { replaces: null },
  })
  app.joining.answer("doNotAdd")
  await settle()
  app.joining.leave()
  expect(eventsHere()).toEqual([])
  await signOut(app)

  insertPersonalEvent("after")
  await app.signIn(tom)
  await settle()
  const { setAside } = await syncStorage.read([])
  expect(setAside).not.toBeNull()
  expect(app.joining.getState()).toMatchObject({
    step: "ask",
    sheet: { replaces: setAside },
  })
  app.joining.leave()
  await settle()
  expect(eventsHere()).toEqual(["after"])

  expect(await putBackCopy(app.account.client, yes)).toBe(true)
  expect(eventsHere()).toEqual(["before"])
  app.stop()
})

describe("a phone without room for the positions of its tasks", () => {
  it("reads no account, and then sends the order that the student saw", async () => {
    insertOldTasks()
    fillDisk()
    saveTaskPositionsAtStart()
    const app = await openApp()
    await app.signIn(lea)
    await settle()
    expect(app.joining.getState()).toMatchObject({
      step: "failed",
      reason: "noSpace",
    })
    expect(servers.requests).toEqual([])
    expect(shownTasks()).toEqual(["c", "b", "a"])

    freeDisk()
    app.joining.retry()
    await settle()
    app.joining.answer("add")
    await settle()
    expect(app.joining.getState().step).toBe("done")
    expect(tasksInAccount()).toEqual(["c", "b", "a"])
    app.stop()
  })

  it("stops its sync, and never sends an old order over a move made elsewhere", async () => {
    insertOldTasks()
    saveTaskPositionsAtStart()
    const app = await openApp()
    await join(app, "add")
    const before = (await syncStorage.read([])).memory!.position
    app.stop()
    const phone = readDisk(database)

    // Another phone of the student moves a task.
    newPhone()
    const other = await openApp()
    await other.signIn(lea)
    await settle()
    reorderTasks(EVENT, ["a", "c", "b"])
    await other.account.client.syncNow()
    await settle()
    expect(tasksInAccount()).toEqual(["a", "c", "b"])
    other.stop()

    // The first phone starts again, and has no room to check the positions.
    resetLoginServer()
    clearAppDatabase(database)
    writeDisk(database, phone)
    database.runSync("PRAGMA user_version = 0")
    database.onExecute = (source) => {
      if (/^pragma user_version =/iu.test(source)) throw new Error("disk full")
    }
    saveTaskPositionsAtStart()
    const asked = downloads()
    const again = await openApp()
    await settle()
    await again.account.client.syncNow()
    expect(downloads()).toBe(asked)
    expect((await syncStorage.read([])).memory!.position).toBe(before)

    freeDisk()
    await again.account.client.syncNow()
    await settle()
    expect(downloads()).toBeGreaterThan(asked)
    expect(shownTasks()).toEqual(["a", "c", "b"])
    expect(tasksInAccount()).toEqual(["a", "c", "b"])
    again.stop()
  })
})

describe("a copy from before the positions", () => {
  /** Set aside after a first start that failed. The data after it has its positions. */
  async function setOldTasksAside() {
    insertOldTasks()
    // Without a class or an event any more, from two classes: shown together.
    insertOldTask("y", "gone-1", 1)
    insertOldTask("x", "gone-2", 2)
    fillDisk()
    saveTaskPositionsAtStart()
    freeDisk()
    await applyToPhone(
      { do: "setAside", savedAt: "2026-12-24T08:00:00.000Z" },
      { do: "erase", parts: ["records"] },
    )
    saveTaskPositionsAtStart()
  }
  const lost = () =>
    readTasks()
      .tasks.filter(({ place }) => place === "notFound")
      .sort((a, b) => a.item.order - b.item.order)
      .map(({ item }) => item.uuid)

  it("comes back in the order that the student saw, with its positions", async () => {
    await setOldTasksAside()
    const app = await openApp()
    expect(await putBackCopy(app.account.client, yes)).toBe(true)
    expect(shownTasks()).toEqual(["c", "b", "a"])
    expect(lost()).toEqual(["y", "x"])
    const rows = [...readTaskRows().values()]
    expect(rows.map(({ position }) => position)).not.toContain(null)
    expect(positionsHere().filter((id) => "abc".includes(id))).toEqual([
      "c",
      "b",
      "a",
    ])
    app.stop()
  })

  it("keeps that order when there is still no room, and checks again later", async () => {
    await setOldTasksAside()
    const app = await openApp()
    fillDisk()
    expect(await putBackCopy(app.account.client, yes)).toBe(true)
    expect(shownTasks()).toEqual(["c", "b", "a"])
    freeDisk()
    // The next start of the app.
    setTaskOrder("integer")
    saveTaskPositionsAtStart()
    expect(shownTasks()).toEqual(["c", "b", "a"])
    expect(lost()).toEqual(["y", "x"])
    app.stop()
  })

  it("made by a version without a mark, comes back in that order too", async () => {
    await setOldTasksAside()
    database.runSync(
      "DELETE FROM set_aside_rows WHERE table_name = 'user_version'",
    )
    const app = await openApp()
    expect(await putBackCopy(app.account.client, yes)).toBe(true)
    expect(shownTasks()).toEqual(["c", "b", "a"])
    expect(lost()).toEqual(["y", "x"])
    app.stop()
  })

  it("does not order again the tasks that had their positions", async () => {
    insertOldTasks()
    saveTaskPositionsAtStart()
    reorderTasks(EVENT, ["b", "a", "c"])
    const before = db.select().from(checklistItems).all()
    await applyToPhone(
      { do: "setAside", savedAt: "2026-12-24T08:00:00.000Z" },
      { do: "erase", parts: ["records"] },
    )
    const app = await openApp()
    await putBackCopy(app.account.client, yes)
    expect(db.select().from(checklistItems).all()).toEqual(before)
    app.stop()
  })
})
