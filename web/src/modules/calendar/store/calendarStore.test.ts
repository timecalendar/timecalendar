import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
} from "../testing/workspace"
import {
  closeWorkspace,
  openWorkspace,
  saveEdit,
  useWorkspaceStore,
  workspaceActions,
} from "./calendarStore"
import { LEGACY_STORAGE_KEY } from "./legacyWorkspace"
import { requestPersistentStorage } from "./persistentStorage"
import {
  createMemoryBackend,
  type TableAccess,
  type WorkspaceBackend,
} from "./workspaceBackend"
import { writeWorkspace } from "./workspaceWriter"

const state = () => useWorkspaceStore.getState()

const quotaError = () =>
  Object.assign(new Error("Secret title of a class"), {
    name: "QuotaExceededError",
  })

/** A browser without room for `isTooMuch`. */
const fullStorage = (
  isTooMuch: (tables: string) => boolean,
): WorkspaceBackend => {
  const backend = createMemoryBackend()
  const refuse = (tables: TableAccess): TableAccess => ({
    ...tables,
    put: (table, row) =>
      isTooMuch(table) ? Promise.reject(quotaError()) : tables.put(table, row),
    update: (table, key, fields) =>
      isTooMuch(table)
        ? Promise.reject(quotaError())
        : tables.update(table, key, fields),
  })
  return {
    ...backend,
    transaction: (work) =>
      backend.transaction((tables) => work(refuse(tables))),
  }
}

let reported: MockInstance<typeof console.error>
beforeEach(async () => {
  await closeWorkspace()
  localStorage.clear()
  reported = vi.spyOn(console, "error").mockReturnValue()
})
afterEach(() => vi.restoreAllMocks())

describe("openWorkspace", () => {
  it("is loading until everything is read, and only then shows calendars", async () => {
    const backend = createMemoryBackend()
    await writeWorkspace(backend, (tx) =>
      tx.add("calendars", {
        id: "c1",
        token: "token-one",
        name: "L3",
        color: "#E91E63",
        visible: true,
        position: 0,
      }),
    )
    const seen: [string, number][] = []
    const stop = useWorkspaceStore.subscribe(({ status, calendars }) =>
      seen.push([status, calendars.length]),
    )
    expect(state().status).toBe("loading")
    await openWorkspace(() => Promise.resolve(backend))
    stop()
    expect(seen.filter(([status]) => status === "ready")[0]).toEqual([
      "ready",
      1,
    ])
    expect(seen).not.toContainEqual(["ready", 0])
  })

  it("keeps the old block's calendars in memory when the browser blocks its database", async () => {
    const raw = JSON.stringify({
      calendars: [{ id: "c1", token: "token-one", name: "L3" }],
    })
    localStorage.setItem(LEGACY_STORAGE_KEY, raw)
    // jsdom has no IndexedDB.
    await openWorkspace()
    expect(state()).toMatchObject({
      status: "ready",
      storage: "blocked",
      calendars: [{ id: "c1" }],
    })
    await workspaceActions.renameCalendar("c1", "M1")
    expect(state().calendars[0]?.name).toBe("M1")
    expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBe(raw)
    expect(reported).toHaveBeenCalledOnce()
  })
})

describe("saveEdit", () => {
  it("shows what another tab saves, and takes back its own edit only", async () => {
    const backend = await openTestWorkspace()
    const added = await workspaceActions.addCalendar({
      token: "token-one",
      name: "L3",
    })
    const { id } = added!.value
    const renamed = await workspaceActions.renameCalendar(id, "M1")
    await writeWorkspace(backend, (tx) =>
      tx.set("calendars", id, { color: "#10B981" }),
    )
    expect(state().calendars[0]).toMatchObject({
      name: "M1",
      color: "#10B981",
    })
    await renamed?.undo()
    expect(state().calendars[0]).toMatchObject({
      name: "L3",
      color: "#10B981",
    })
  })

  it("does not show an edit that does not fit, and says so without its content", async () => {
    await openTestWorkspace(fullStorage((table) => table === "subjects"))
    const saved = await workspaceActions.saveSubject({
      rawTitle: "Algo",
      note: "Secret note",
    })
    expect(saved).toBeNull()
    expect(state().subjects).toEqual({})
    expect(state().failure).toEqual({ reason: "full" })
    expect(reported.mock.calls).toEqual([
      ["[calendar store] edit: QuotaExceededError"],
    ])
  })

  it("tells the student each time, and not that it is full for another reason", async () => {
    await openTestWorkspace()
    const fail = () => saveEdit(() => Promise.reject(new Error("no")))
    expect(await fail()).toBeNull()
    const first = state().failure
    expect(first).toEqual({ reason: "failed" })
    await fail()
    expect(state().failure).not.toBe(first)
  })

  it("makes room by dropping the timetables, which the open page keeps", async () => {
    let full = false
    const memory = createMemoryBackend()
    const backend: WorkspaceBackend = {
      ...memory,
      transaction: (work) =>
        memory.transaction(async (tables) => {
          const result = await work(tables)
          const kept = await tables.all("timetables")
          if (full && kept.length > 0) throw quotaError()
          return result
        }),
    }
    await openTestWorkspace(backend)
    await workspaceActions.addCalendar(
      { token: "token-one", name: "L3" },
      {
        result: makeSynced("token-one", "L3", [makeEventData()]),
        syncedAt: "2026-12-11T10:00:00.000Z",
      },
    )
    full = true
    const saved = await workspaceActions.saveSubject({
      rawTitle: "Algo",
      note: "PC",
    })
    expect(saved).not.toBeNull()
    expect(state().subjects.algo?.note).toBe("PC")
    expect(state().eventCache["token-one"]?.events).toHaveLength(1)

    // The next refresh does not fit either: it is shown, and its time is kept.
    await workspaceActions.applySyncResults(
      [makeSynced("token-one", "L3", [])],
      "2026-12-11T11:00:00.000Z",
    )
    expect(state().eventCache["token-one"]?.events).toEqual([])
    expect(state().calendars[0]?.lastSyncedAt).toBe("2026-12-11T11:00:00.000Z")
    expect(state().failure).toBeNull()
  })

  it("refuses every write once the page is outdated", async () => {
    await openTestWorkspace()
    await workspaceActions.addCalendar({ token: "token-one", name: "L3" })
    useWorkspaceStore.setState({ outdated: true })
    expect(await workspaceActions.resetAllSubjects()).toBeNull()
    expect(state().failure).toEqual({ reason: "outdated" })
    await workspaceActions.applySyncResults(
      [makeSynced("token-one", "M1", [makeEventData()])],
      "2026-12-11T10:00:00.000Z",
    )
    expect(state().calendars[0]?.name).toBe("L3")
    // The answer is still shown.
    expect(state().eventCache["token-one"]?.events).toHaveLength(1)
    expect(reported).not.toHaveBeenCalled()
  })
})

describe("requestPersistentStorage", () => {
  const original = Object.getOwnPropertyDescriptor(navigator, "storage")
  const setStorage = (descriptor: PropertyDescriptor) =>
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      ...descriptor,
    })

  afterEach(() => {
    if (original) Object.defineProperty(navigator, "storage", original)
    else Reflect.deleteProperty(navigator, "storage")
  })

  it("asks the browser, as a method of its storage", () => {
    const storage = {
      persist: vi.fn(function (this: unknown) {
        return Promise.resolve(this === storage)
      }),
    }
    setStorage({ value: storage })
    requestPersistentStorage()
    expect(storage.persist.mock.contexts).toEqual([storage])
  })

  it("stays silent when the browser cannot, throws or refuses", async () => {
    setStorage({ value: undefined })
    expect(requestPersistentStorage).not.toThrow()
    setStorage({
      get: () => {
        throw new Error("SecurityError")
      },
    })
    expect(requestPersistentStorage).not.toThrow()
    const persist = vi.fn(() => Promise.reject(new Error("Denied")))
    setStorage({ value: { persist } })
    expect(requestPersistentStorage).not.toThrow()
    expect(persist).toHaveBeenCalledOnce()
    await Promise.resolve()
  })
})
