import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest"
import { storeContent } from "../../sync/testing/seriesContent"
import {
  ask,
  BASKETS,
  moveBy,
  requestOn,
  type Write,
} from "../../sync/testing/seriesElsewhere"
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
import { createMemoryBackend, type WorkspaceBackend } from "./workspaceBackend"
import type { PersonalEventRow, TaskRow } from "./workspaceRows"
import { writeWorkspace } from "./workspaceWriter"

const state = () => useWorkspaceStore.getState()

const quotaError = () =>
  Object.assign(new Error("Secret title of a class"), {
    name: "QuotaExceededError",
  })

/** A browser without room for `isTooMuch`. */
const fullStorage = (
  isTooMuch: (table: string) => boolean,
): WorkspaceBackend => {
  const backend = createMemoryBackend()
  return {
    ...backend,
    transaction: (work) =>
      backend.transaction((tables) =>
        work({
          ...tables,
          save: (writes) =>
            [...writes].some(
              ([table, rows]) =>
                isTooMuch(table) && [...rows.values()].some(Boolean),
            )
              ? Promise.reject(quotaError())
              : tables.save(writes),
        }),
      ),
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

  it("keeps the workspace unpublished when only metadata read fails", async () => {
    const memory = createMemoryBackend()
    await writeWorkspace(memory, (tx) =>
      tx.add("calendars", {
        id: "c1",
        token: "token-one",
        name: "L3",
        color: "#E91E63",
        visible: true,
        position: 0,
      }),
    )
    const brokenMeta: WorkspaceBackend = {
      ...memory,
      readTransaction: (tables, work) => {
        if (tables.includes("meta")) {
          return Promise.reject(new Error("meta unreadable"))
        }
        return memory.readTransaction!(tables, work)
      },
    }
    await openWorkspace(() => Promise.resolve(brokenMeta))
    expect(state()).toMatchObject({
      status: "loading",
      storage: "saved",
      calendars: [],
    })
    expect(reported).toHaveBeenCalledExactlyOnceWith(
      "[calendar store] read: Error",
    )
  })

  it("keeps the workspace unpublished when metadata read fails with a legacy block present", async () => {
    const memory = createMemoryBackend()
    await writeWorkspace(memory, (tx) =>
      tx.add("calendars", {
        id: "c1",
        token: "token-one",
        name: "L3",
        color: "#E91E63",
        visible: true,
        position: 0,
      }),
    )
    leave({ calendars: [calendar] })
    const brokenMeta: WorkspaceBackend = {
      ...memory,
      transaction: (work) =>
        memory.transaction((tables) =>
          work({
            ...tables,
            all: (table) =>
              table === "meta"
                ? Promise.reject(new Error("meta unreadable"))
                : tables.all(table),
            get: (table, key) =>
              table === "meta"
                ? Promise.reject(new Error("meta unreadable"))
                : tables.get!(table, key),
          }),
        ),
      readTransaction: (tables, work) => {
        if (tables.includes("meta")) {
          return Promise.reject(new Error("meta unreadable"))
        }
        return memory.readTransaction!(tables, work)
      },
    }
    await openWorkspace(() => Promise.resolve(brokenMeta))
    expect(state()).toMatchObject({
      status: "loading",
      storage: "saved",
      calendars: [],
    })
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

describe("a personal event and its tasks", () => {
  const personalEvent: PersonalEventRow = {
    id: "event-1",
    title: "Dentiste",
    color: "#E91E63",
    time: {
      start: "2026-12-14T08:30:00.000Z",
      end: "2026-12-14T09:00:00.000Z",
    },
  }
  const task = (position: string): TaskRow => ({
    id: `task-${position}`,
    owner: "event-1",
    text: `Task ${position}`,
    done: false,
    position,
  })
  const tasks = [task("V"), task("k")]
  const saveAll = () =>
    saveEdit(async (tx) => {
      await tx.add("personalEvents", personalEvent)
      for (const row of tasks) await tx.add("tasks", row)
    })

  it("are removed, and brought back, in one edit", async () => {
    await openTestWorkspace()
    await saveAll()
    expect(state()).toMatchObject({ personalEvents: [personalEvent], tasks })
    const removed = await saveEdit((tx) =>
      Promise.all([
        tx.remove("personalEvents", "event-1"),
        ...tasks.map(({ id }) => tx.remove("tasks", id)),
      ]),
    )
    expect(state()).toMatchObject({ personalEvents: [], tasks: [] })
    await removed?.undo()
    expect(state().personalEvents).toEqual([personalEvent])
    expect(state().tasks).toHaveLength(2)
    expect(state().tasks).toEqual(expect.arrayContaining(tasks))
  })

  it("are shown in a visit that cannot save", async () => {
    let full = false
    const backend = fullStorage(() => full)
    await reopen(backend)
    await saveAll()
    full = true
    leave({ calendars: [calendar] })
    await reopen(backend)
    expect(state()).toMatchObject({
      storage: "full",
      personalEvents: [personalEvent],
      tasks,
    })
  })
})

it("stays in loading while another tab keeps the import waiting", async () => {
  leave({ calendars: [calendar] })
  const backend = createMemoryBackend()
  let free = () => {}
  const waiting = new Promise<void>((resolve) => (free = resolve))
  const held: WorkspaceBackend = {
    ...backend,
    transaction: (work) => waiting.then(() => backend.transaction(work)),
  }
  const opening = openWorkspace(() => Promise.resolve(held))
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(state().status).toBe("loading")
  const seen = await watchReady(async () => {
    free()
    await opening
  })
  expect(seen).not.toContain(0)
  expect(state().calendars).toHaveLength(1)
})

describe("rows that cannot be read again", () => {
  it("are told to the student until a read works", async () => {
    const memory = createMemoryBackend()
    let fail = () => {}
    await openTestWorkspace({
      ...memory,
      watch: (table, onRows, onError) => {
        if (table === "calendars") fail = () => onError(new Error("no"))
        return memory.watch(table, onRows, onError)
      },
    })
    fail()
    expect(state().readFailed).toBe(true)
    await workspaceActions.saveSubject({ rawTitle: "Algo", note: "PC" })
    expect(state().readFailed).toBe(true)
    await workspaceActions.addCalendar({ token: "token-one", name: "L3" })
    expect(state().readFailed).toBe(false)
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

describe("an edit that moves the dates of a series", () => {
  it("is on the screens at once: its dates, and where it put the open one", async () => {
    const backend = createMemoryBackend()
    const write: Write = (work) => writeWorkspace(backend, work)
    await write(storeContent(BASKETS))
    await openWorkspace(() => Promise.resolve(backend))
    const request = await requestOn(write, "10-29", moveBy(7))
    const asked = await ask(write, request)

    const [before] = state().personalEvents
    const seen: [isMoved: boolean, isSaid: boolean][] = []
    const stop = useWorkspaceStore.subscribe(({ personalEvents, moves }) =>
      seen.push([
        personalEvents[0]!.time.start !== before!.time.start,
        moves.length > 0,
      ]),
    )
    await workspaceActions.editSeries(request, asked, "all")
    stop()
    // The date of the week before is now on 29 October: with these rows alone, what is
    // open there would take it for its own.
    expect(seen).toContainEqual([true, true])
    expect(seen).not.toContainEqual([true, false])
    expect(seen).not.toContainEqual([false, true])
  })

  it("lets the edits of other tabs come in again, also when it fails", async () => {
    const backend = createMemoryBackend()
    await openWorkspace(() => Promise.resolve(backend))
    await saveEdit(() => Promise.reject(new Error("broken")))
    await writeWorkspace(backend, storeContent(BASKETS))
    expect(state().personalEvents).toHaveLength(BASKETS.events.length)
    expect(state().moves).toEqual([])
  })

  it("does not miss a concurrent cross-tab edit landing between bootstrap snapshot and publish", async () => {
    const memory = createMemoryBackend()
    await writeWorkspace(memory, (tx) =>
      tx.add("calendars", {
        id: "c1",
        token: "token-one",
        name: "L3",
        color: "#E91E63",
        visible: true,
        position: 0,
      }),
    )

    let raced = false
    const racingBackend: WorkspaceBackend = {
      ...memory,
      readTransaction: async (tables, work) => {
        const result = await memory.readTransaction!(tables, work)
        if (!raced) {
          raced = true
          // Simulate another tab committing a write right after the bootstrap
          // snapshot was taken, before openWorkspace finishes publishing.
          await writeWorkspace(memory, (tx) =>
            tx.add("calendars", {
              id: "c2",
              token: "token-two",
              name: "M1",
              color: "#3B82F6",
              visible: true,
              position: 1,
            }),
          )
        }
        return result
      },
    }

    await openWorkspace(() => Promise.resolve(racingBackend))
    expect(state().status).toBe("ready")
    expect(
      state()
        .calendars.map(({ id }) => id)
        .toSorted(),
    ).toEqual(["c1", "c2"])
  })
})
