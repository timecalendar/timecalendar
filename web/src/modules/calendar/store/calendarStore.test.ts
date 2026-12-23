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

const calendar = { id: "c1", token: "token-one", name: "L3" }
const leave = (block: object) =>
  localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(block))
/** Opens the page once more; the rows outlive it. */
const reopen = async (backend: WorkspaceBackend) => {
  await closeWorkspace()
  return openWorkspace(() => Promise.resolve({ ...backend, close: () => {} }))
}
/** Every state seen while `run` runs. */
const watchReady = async (run: () => Promise<unknown>) => {
  const seen: number[] = []
  const stop = useWorkspaceStore.subscribe(({ status, calendars }) => {
    if (status === "ready") seen.push(calendars.length)
  })
  await run()
  stop()
  return seen
}

describe("the first comparison with the old block", () => {
  it("ends before the page is ready, after a return to the old version", async () => {
    const backend = createMemoryBackend()
    leave({ calendars: [] })
    await reopen(backend)
    leave({ calendars: [calendar] })
    const seen = await watchReady(() => reopen(backend))
    expect(seen.length).toBeGreaterThan(0)
    expect(seen).not.toContain(0)
  })

  it("brings the calendars in without their timetables when those do not fit", async () => {
    const backend = fullStorage((table) => table === "timetables")
    leave({ calendars: [] })
    await reopen(backend)
    leave({
      calendars: [calendar],
      subjects: { algo: { rawTitle: "Algo", note: "PC" } },
      eventCache: {
        "token-one": {
          syncedAt: "2026-12-11T10:00:00.000Z",
          events: [makeEventData()],
        },
      },
    })
    await reopen(backend)
    expect(state().calendars).toHaveLength(1)
    expect(state().subjects.algo?.note).toBe("PC")
    expect(state()).toMatchObject({ storage: "saved", importFailed: false })
  })

  it("says so when it fails, and once a later one worked, no longer", async () => {
    let full = false
    const backend = fullStorage(() => full)
    leave({ calendars: [calendar] })
    await reopen(backend)
    expect(state().importFailed).toBe(false)
    full = true
    leave({
      calendars: [calendar, { ...calendar, id: "c2", token: "token-two" }],
    })
    await reopen(backend)
    expect(state()).toMatchObject({ status: "ready", importFailed: true })
    expect(state().calendars).toHaveLength(1)
    full = false
    window.dispatchEvent(
      new StorageEvent("storage", { key: LEGACY_STORAGE_KEY }),
    )
    await vi.waitFor(() => expect(state().calendars).toHaveLength(2))
    expect(state().importFailed).toBe(false)
  })

  it("shows the old calendars in memory when none can be saved", async () => {
    let full = false
    const backend = fullStorage(() => full)
    leave({ calendars: [] })
    await reopen(backend)
    await workspaceActions.saveSubject({ rawTitle: "Algo", note: "Neuve" })
    full = true
    leave({ calendars: [calendar] })
    const seen = await watchReady(() => reopen(backend))
    expect(seen).not.toContain(0)
    expect(state()).toMatchObject({ status: "ready", storage: "full" })
    expect(state().calendars).toHaveLength(1)
    // What is only in the database is shown too.
    expect(state().subjects.algo?.note).toBe("Neuve")
  })

  it("never gives an empty workspace when the rows cannot be read", async () => {
    const memory = createMemoryBackend()
    await openWorkspace(() =>
      Promise.resolve({
        ...memory,
        watch: (_table, _onRows, onError) => {
          onError(new Error("no"))
          return () => {}
        },
      }),
    )
    expect(state()).toMatchObject({ status: "loading", storage: "saved" })
    expect(reported).toHaveBeenCalledExactlyOnceWith(
      "[calendar store] read: Error",
    )
  })

  it("does not say that an outdated page has no calendar", async () => {
    leave({ calendars: [calendar] })
    await openWorkspace(() => {
      useWorkspaceStore.setState({ outdated: true })
      return Promise.resolve(createMemoryBackend())
    })
    expect(state()).toMatchObject({ status: "loading", outdated: true })
  })
})

describe("a comparison that takes long", () => {
  /** Another tab keeps every write waiting. */
  const busy = (backend: WorkspaceBackend) => {
    let free = () => {}
    const waiting = new Promise<void>((resolve) => (free = resolve))
    return {
      free: () => free(),
      backend: {
        ...backend,
        close: () => {},
        transaction: ((work) =>
          waiting.then(() =>
            backend.transaction(work),
          )) as WorkspaceBackend["transaction"],
      },
    }
  }
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it("shows the saved calendars after a few seconds, and compares later", async () => {
    const backend = createMemoryBackend()
    leave({ calendars: [calendar] })
    await reopen(backend)
    await closeWorkspace()
    leave({ calendars: [{ ...calendar, name: "M1" }] })
    const other = busy(backend)
    const opening = openWorkspace(() => Promise.resolve(other.backend))
    await vi.advanceTimersByTimeAsync(1000)
    expect(state().status).toBe("loading")
    await vi.advanceTimersByTimeAsync(4000)
    expect(state().status).toBe("ready")
    expect(state().calendars[0]?.name).toBe("L3")
    other.free()
    await opening
    await vi.advanceTimersByTimeAsync(0)
    expect(state().calendars[0]?.name).toBe("M1")
  })

  it("stays in loading while there is no calendar to show", async () => {
    leave({ calendars: [calendar] })
    const other = busy(createMemoryBackend())
    const opening = openWorkspace(() => Promise.resolve(other.backend))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(state().status).toBe("loading")
    const seen = await watchReady(async () => {
      other.free()
      await opening
    })
    expect(seen).not.toContain(0)
    expect(state().calendars).toHaveLength(1)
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
