import "fake-indexeddb/auto"
import { forceCloseDatabase } from "fake-indexeddb"
import { Dexie, RangeSet } from "dexie"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DATABASE_NAME, openLocalDatabase } from "./localDatabase"
import { makeEventData } from "../testing/workspace"
import { LOCAL_TABLES, openOlder, putOlder } from "../testing/olderDatabase"
import { LEGACY_STORAGE_KEY } from "./legacyWorkspace"
import { failureOf } from "./storeErrors"
import { setTaskDone } from "./taskEdits"
import type { WorkspaceBackend } from "./workspaceBackend"
import { resetAllSubjects } from "./workspaceEdits"
import type {
  CalendarRow,
  DateMarkRow,
  PersonalEventRow,
  TaskRow,
} from "./workspaceRows"
import { undoWork, writeWorkspace } from "./workspaceWriter"

const calendar: CalendarRow = {
  id: "c1",
  token: "token-one",
  name: "L3",
  color: "#E91E63",
  visible: true,
  position: 0,
}

const tabs: WorkspaceBackend[] = []
const openTab = async (onOutdated = vi.fn()) => {
  const tab = await openLocalDatabase(onOutdated)
  tabs.push(tab)
  return tab
}
const rowsOf = (tab: WorkspaceBackend) =>
  tab.transaction((tables) => tables.all("calendars"))
const nothing = () => Promise.resolve()
const addCalendar = (tab: WorkspaceBackend) =>
  writeWorkspace(tab, (tx) => tx.add("calendars", calendar))

/** The connections that Dexie opened, last one last. */
const connections: IDBDatabase[] = []
const watchConnections = () => {
  const open = indexedDB.open.bind(indexedDB)
  return vi.spyOn(indexedDB, "open").mockImplementation((...args) => {
    const request = open(...args)
    request.addEventListener("success", () => connections.push(request.result))
    return request
  })
}
/** The browser closes the connection by itself. */
const loseConnection = () =>
  forceCloseDatabase(
    connections.at(-1) as unknown as Parameters<typeof forceCloseDatabase>[0],
  )

/** What the next version of the website does to the database. */
const upgrade = () =>
  new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 40)
    request.onupgradeneeded = () => request.result.createObjectStore("later")
    request.onsuccess = () => {
      request.result.close()
      resolve()
    }
    request.onerror = reject
  })

beforeEach(() => localStorage.clear())
afterEach(async () => {
  vi.restoreAllMocks()
  connections.length = 0
  for (const tab of tabs.splice(0)) tab.close()
  await Dexie.delete(DATABASE_NAME)
})

const fail = (error: Error) => {
  throw error
}

const openVersion = (version: 10 | 20) =>
  openOlder(DATABASE_NAME, version, LOCAL_TABLES)

it("says that the first read of a closed database failed", async () => {
  const tab = await openTab()
  tab.close()
  const onRows = vi.fn()
  const onError = vi.fn()
  const stop = tab.watch("calendars", onRows, onError)
  await vi.waitFor(() => expect(onError).toHaveBeenCalled())
  expect(onRows).not.toHaveBeenCalled()
  stop()
})

describe("the update from subjects saved under a cut title", () => {
  const start = "Groupe ".repeat(50)
  const cutKey = `${start.slice(0, 299)}…`.toLowerCase()
  const cut = { key: cutKey, rawTitle: `${start.slice(0, 299)}…`, note: "PC" }
  const orphan = { key: `${"x".repeat(299)}…`, exam: "forced" as const }
  const short = { key: "algo", rawTitle: "Algo", note: "Salle 2" }
  const events = ["A", "B"].map((end) => makeEventData({ title: start + end }))
  const rows = {
    calendars: [calendar],
    subjects: [cut, orphan, short],
    timetables: [
      { token: "token-one", events, syncedAt: "2026-12-11T10:00:00.000Z" },
      {
        token: "not-refreshed",
        events: [makeEventData({ title: cut.rawTitle })],
        syncedAt: "2026-12-10T10:00:00.000Z",
      },
    ],
  }
  const copies = ["A", "B"].map((end) => ({
    key: (start + end).toLowerCase(),
    rawTitle: start + end,
    note: "PC",
  }))
  const subjectsOf = (tab: WorkspaceBackend) =>
    tab.transaction((tables) => tables.all("subjects"))
  const byKey = (all: readonly object[]) => new Set(all)

  it("copies them to every whole title, and keeps the others", async () => {
    const before = await openVersion(10)
    await putOlder(before, rows)
    before.close()
    const tab = await openTab()
    const all = [cut, orphan, short, ...copies]
    expect(byKey(await subjectsOf(tab))).toEqual(byKey(all))
    tab.close()
    expect(byKey(await subjectsOf(await openTab()))).toEqual(byKey(all))
  })

  it("does it all at the next visit when it was interrupted", async () => {
    const before = await openVersion(10)
    await putOlder(before, rows)
    before.close()
    const put = Reflect.get(IDBObjectStore.prototype, "put")
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
      this: IDBObjectStore,
      ...args
    ) {
      const request = put.apply(this, args)
      if (this.name === "subjects") this.transaction.abort()
      return request
    })
    await expect(openTab()).rejects.toBeTruthy()
    vi.restoreAllMocks()
    const untouched = await openVersion(10)
    expect(untouched.version).toBe(10)
    untouched.close()
    expect(await subjectsOf(await openTab())).toHaveLength(5)
  })

  it("waits for a tab of that version, which can no longer write", async () => {
    const before = await openVersion(10)
    before.onversionchange = () => before.close()
    await putOlder(before, rows)
    const tab = await openTab()
    expect(() => before.transaction("subjects", "readwrite")).toThrow()
    await expect(openVersion(10)).rejects.toBeTruthy()
    expect(await subjectsOf(tab)).toHaveLength(5)
  })
})

describe("the update that brings the removed dates of a series", () => {
  const event: PersonalEventRow = {
    id: "dentist",
    title: "Dentiste",
    color: "#445566",
    time: {
      start: "2027-01-12T08:00:00.000Z",
      end: "2027-01-12T09:00:00.000Z",
    },
  }
  const task: TaskRow = {
    id: "card",
    owner: "dentist",
    text: "Carte",
    done: false,
    position: "a0",
  }
  const rows = {
    calendars: [calendar],
    subjects: [{ key: "algo", rawTitle: "Algo", note: "Salle 2" }],
    classMarks: [{ key: "algo-1", hidden: true }],
    timetables: [
      {
        token: "token-one",
        events: [makeEventData()],
        syncedAt: "2026-12-24T10:00:00.000Z",
      },
    ],
    meta: [
      {
        key: "legacyImport",
        value: {
          calendars: {},
          subjects: {},
          subjectExams: {},
          marks: {},
          timetables: {},
          unread: [],
          edited: [],
          newerMarks: {},
          id: "import",
        },
      },
    ],
    personalEvents: [event],
    tasks: [task],
  }
  const readAll = (tab: WorkspaceBackend) =>
    tab.transaction(async ({ all }) => ({
      calendars: await all("calendars"),
      subjects: await all("subjects"),
      classMarks: await all("classMarks"),
      timetables: await all("timetables"),
      meta: await all("meta"),
      personalEvents: await all("personalEvents"),
      tasks: await all("tasks"),
      dateMarks: await all("dateMarks"),
    }))

  it("keeps every row as it was", async () => {
    const before = await openVersion(20)
    await putOlder(before, rows)
    before.close()
    expect(await readAll(await openTab())).toEqual({ ...rows, dateMarks: [] })
  })

  it("keeps the edits of a tab that has the older code open", async () => {
    const before = await openVersion(20)
    before.onversionchange = () => before.close()
    // The last edit of that tab is not saved yet when this one asks.
    const last = putOlder(before, rows)
    const tab = await openTab()
    await last
    expect(() => before.transaction("tasks", "readwrite")).toThrow()
    await addMark(tab)
    expect(await readAll(tab)).toEqual({ ...rows, dateMarks: [mark] })
    // The way back: an older website cannot open it, so it changes nothing.
    await expect(openVersion(20)).rejects.toBeTruthy()
  })
})

const mark: DateMarkRow = {
  id: "mark-1",
  date: { event: "basket", day: "2027-01-25" },
  hidden: true,
}
const addMark = (tab: WorkspaceBackend) =>
  writeWorkspace(tab, (tx) => tx.add("dateMarks", mark))

describe("openLocalDatabase", () => {
  it("keeps every edit of two tabs, and what is saved after they close", async () => {
    const [a, b] = [await openTab(), await openTab()]
    await addCalendar(a)
    await Promise.all(
      Array.from({ length: 80 }, (_, i) =>
        writeWorkspace(i % 2 ? a : b, async (tx) => {
          const key = `subject-${i}`
          await tx.set("subjects", key, { note: `${i}` }, { key })
          const row = await tx.get("calendars", "c1")
          await tx.set("calendars", "c1", { position: row!.position + 1 })
        }),
      ),
    )
    a.close()
    b.close()
    const later = await openTab()
    const subjects = await later.transaction((tables) => tables.all("subjects"))
    expect(subjects).toHaveLength(80)
    expect(await rowsOf(later)).toEqual([{ ...calendar, position: 80 }])
  })

  it("tells a tab the personal events and tasks of another one", async () => {
    const [a, b] = [await openTab(), await openTab()]
    const [onEvents, onTasks] = [vi.fn(), vi.fn()]
    b.watch("personalEvents", onEvents, fail)
    b.watch("tasks", onTasks, fail)
    const event = { id: "event-1", title: "Dentiste" } as PersonalEventRow
    const task = { id: "task-1", owner: "event-1", text: "Bring" } as TaskRow
    await writeWorkspace(a, async (tx) => {
      await tx.add("personalEvents", event)
      await tx.add("tasks", task)
    })
    await vi.waitFor(() => {
      expect(onEvents).toHaveBeenLastCalledWith([event])
      expect(onTasks).toHaveBeenLastCalledWith([task])
    })
  })

  it("tells a tab what another one saved", async () => {
    const [a, b] = [await openTab(), await openTab()]
    const onRows = vi.fn()
    const stop = b.watch("calendars", onRows, fail)
    await vi.waitFor(() => expect(onRows).toHaveBeenLastCalledWith([]))
    await addCalendar(a)
    await vi.waitFor(() => expect(onRows).toHaveBeenLastCalledWith([calendar]))
    stop()
  })

  it("saves nothing of a write that fails, and undoes one that worked", async () => {
    const tab = await openTab()
    await addCalendar(tab)
    await expect(
      writeWorkspace(tab, async (tx) => {
        await tx.set("calendars", "c1", { name: "M1" })
        throw new Error("no")
      }),
    ).rejects.toThrow("no")
    expect(await rowsOf(tab)).toEqual([calendar])
    const { changes } = await writeWorkspace(tab, (tx) =>
      tx.remove("calendars", "c1"),
    )
    await writeWorkspace(tab, undoWork(changes))
    expect(await rowsOf(tab)).toEqual([calendar])
  })

  it("imports the old block once when two tabs start together", async () => {
    const old = { ...calendar, position: undefined }
    localStorage.setItem(
      LEGACY_STORAGE_KEY,
      JSON.stringify({ calendars: [old] }),
    )
    const [a, b] = [await openTab(), await openTab()]
    await Promise.all([a, b].map((tab) => writeWorkspace(tab, nothing)))
    expect(await rowsOf(a)).toEqual([calendar])
  })

  it("says that the storage is full, whichever row does not fit", async () => {
    const tab = await openTab()
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError")
    })
    const failure = await addCalendar(tab).then(() => null, failureOf)
    expect(failure).toBe("full")
  })

  it("opens readTransaction in readonly mode scoped only to requested tables", async () => {
    const tab = await openTab()
    await addCalendar(tab)
    const seen: { mode: IDBTransactionMode; stores: string[] }[] = []
    const origGet = Reflect.get(IDBObjectStore.prototype, "get") as (
      this: IDBObjectStore,
      query: IDBValidKey | IDBKeyRange,
    ) => IDBRequest
    vi.spyOn(IDBObjectStore.prototype, "get").mockImplementation(function (
      this: IDBObjectStore,
      query: IDBValidKey | IDBKeyRange,
    ) {
      seen.push({
        mode: this.transaction.mode,
        stores: [...this.transaction.objectStoreNames],
      })
      return origGet.call(this, query)
    })
    const found = await tab.readTransaction!(["calendars"], (tables) =>
      tables.get!("calendars", "c1"),
    )
    expect(found).toEqual(calendar)
    expect(seen).toEqual([{ mode: "readonly", stores: ["calendars"] }])
  })

  it("re-reads watched tables on Dexie { all } invalidation (bfcache pageshow)", async () => {
    const tab = await openTab()
    const onRows = vi.fn()
    const stop = tab.watch("calendars", onRows, fail)
    await vi.waitFor(() => expect(onRows).toHaveBeenLastCalledWith([]))

    // Write directly to IDB without emitting a table-specific storagemutated
    // notification, as when another tab writes while this tab is in bfcache.
    await new Promise<void>((resolve, reject) => {
      const openReq = indexedDB.open(DATABASE_NAME)
      openReq.onerror = () =>
        reject(openReq.error ?? new Error("Failed to open IDB"))
      openReq.onsuccess = () => {
        const rawDb = openReq.result
        const tx = rawDb.transaction("calendars", "readwrite")
        tx.objectStore("calendars").put(calendar)
        tx.oncomplete = () => {
          rawDb.close()
          resolve()
        }
        tx.onerror = () => {
          rawDb.close()
          reject(tx.error ?? new Error("Failed to write IDB"))
        }
      }
    })

    // Dexie emits `{ all: new RangeSet(-Infinity, Infinity) }` on bfcache `pageshow` restore.
    Dexie.on.storagemutated.fire({ all: new RangeSet(-Infinity, Infinity) })

    await vi.waitFor(() => expect(onRows).toHaveBeenLastCalledWith([calendar]))
    stop()
  })

  it("retries scoped setTaskDone in full scope when a concurrent refresh adds a >300-char title", async () => {
    const tab = await openTab()
    const longPrefix = "Cours ".repeat(55)
    const longTitle = `${longPrefix}A`
    const cutTitle = `${longTitle.slice(0, 299)}…`
    const cutKey = cutTitle.toLowerCase()
    const task: TaskRow = {
      id: "task-1",
      owner: "personal-1",
      text: "Relire le chapitre",
      done: false,
      position: "a0",
    }

    await writeWorkspace(tab, async (tx) => {
      await tx.add("calendars", calendar)
      await tx.add("subjects", {
        key: cutKey,
        rawTitle: cutTitle,
        note: "Apporter PC",
      })
      await tx.add("tasks", task)
    })

    // Starts with no long titles so `canNarrow` chooses a narrow `["tasks", "meta", "classMarks"]`
    // transaction; then a concurrent refresh injects a >300-char title before
    // `writeWorkspace` reaches the cut-subject copy check inside the scoped tx.
    let heldCache: Record<
      string,
      { events: ReturnType<typeof makeEventData>[]; syncedAt: string }
    > = {}

    const baseWork = setTaskDone(task.id, true)
    await writeWorkspace(
      tab,
      async (tx) => {
        await baseWork(tx)
        heldCache = {
          [calendar.token]: {
            events: [makeEventData({ title: longTitle })],
            syncedAt: "2026-12-30T10:00:00.000Z",
          },
        }
      },
      {
        tables: ["tasks"],
        held: () => heldCache,
      },
    )

    const tasks = await tab.transaction((tables) => tables.all("tasks"))
    expect(tasks).toEqual([{ ...task, done: true }])

    const subjects = await tab.transaction((tables) => tables.all("subjects"))
    expect(subjects.find((s) => s.key === longTitle.toLowerCase())).toEqual({
      key: longTitle.toLowerCase(),
      rawTitle: longTitle,
      note: "Apporter PC",
    })
  })
})

// A browser can save half of what a closing page was still asking for.
describe("a page that closes during an edit of many subjects", () => {
  const subjects = Array.from({ length: 141 }, (_, i) => `subject-${i}`)
  const fill = (tab: WorkspaceBackend) =>
    writeWorkspace(tab, async (tx) => {
      for (const key of subjects)
        await tx.set("subjects", key, { note: "PC" }, { key })
    })
  const notesOf = async (tab: WorkspaceBackend) =>
    (await tab.transaction((tables) => tables.all("subjects"))).map(
      ({ note }) => note,
    )

  it("asks for every write at once, after the last read", async () => {
    const tab = await openTab()
    await fill(tab)
    let asked = 0
    let askedAtFirstAnswer = 0
    const put = Reflect.get(IDBObjectStore.prototype, "put") as (
      this: IDBObjectStore,
      row: unknown,
    ) => IDBRequest<IDBValidKey>
    const spy = vi
      .spyOn(IDBObjectStore.prototype, "put")
      .mockImplementation(function (this: IDBObjectStore, row) {
        const request = put.call(this, row)
        asked += 1
        request.addEventListener(
          "success",
          () => (askedAtFirstAnswer ||= asked),
        )
        return request
      })
    const getAll = vi.spyOn(IDBObjectStore.prototype, "getAll")
    await writeWorkspace(tab, resetAllSubjects)
    expect([askedAtFirstAnswer, asked]).toEqual([141, 141])
    const reads = getAll.mock.invocationCallOrder
    const writes = spy.mock.invocationCallOrder
    expect(Math.max(...reads)).toBeLessThan(Math.min(...writes))
  })

  it("saves nothing of it", async () => {
    const tab = await openTab()
    await fill(tab)
    const put = Reflect.get(IDBObjectStore.prototype, "put") as (
      this: IDBObjectStore,
      row: unknown,
    ) => IDBRequest<IDBValidKey>
    const spy = vi
      .spyOn(IDBObjectStore.prototype, "put")
      .mockImplementation(function (this: IDBObjectStore, row) {
        const request = put.call(this, row)
        if (spy.mock.calls.length === 1)
          request.addEventListener("success", () =>
            window.dispatchEvent(new Event("pagehide")),
          )
        return request
      })
    await expect(writeWorkspace(tab, resetAllSubjects)).rejects.toThrow()
    spy.mockRestore()
    expect(new Set(await notesOf(tab))).toEqual(new Set(["PC"]))
    // Nothing is left behind for the next edit.
    await writeWorkspace(tab, resetAllSubjects)
    window.dispatchEvent(new Event("pagehide"))
    expect(new Set(await notesOf(tab))).toEqual(new Set([null]))
  })
})

describe("a read that the browser aborts", () => {
  /** The next `times` reads of the calendars, outside of any write. */
  const abortReads = (times: number) => {
    const getAll = Reflect.get(IDBObjectStore.prototype, "getAll") as (
      this: IDBObjectStore,
    ) => IDBRequest<unknown[]>
    let left = times
    vi.spyOn(IDBObjectStore.prototype, "getAll").mockImplementation(function (
      this: IDBObjectStore,
    ) {
      const request = getAll.call(this)
      if (this.transaction.mode === "readonly" && left > 0) {
        left -= 1
        this.transaction.abort()
      }
      return request
    })
  }

  it("is tried again", async () => {
    const tab = await openTab()
    const onRows = vi.fn()
    const onError = vi.fn()
    tab.watch("calendars", onRows, onError)
    await vi.waitFor(() => expect(onRows).toHaveBeenLastCalledWith([]))
    abortReads(2)
    await addCalendar(tab)
    await vi.waitFor(() => expect(onRows).toHaveBeenLastCalledWith([calendar]))
    expect(onError).not.toHaveBeenCalled()
  })

  it("is reported when it never works, until the next change", async () => {
    const tab = await openTab()
    const onRows = vi.fn()
    const onError = vi.fn()
    tab.watch("calendars", onRows, onError)
    await vi.waitFor(() => expect(onRows).toHaveBeenLastCalledWith([]))
    abortReads(Infinity)
    await addCalendar(tab)
    await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce())
    vi.restoreAllMocks()
    await writeWorkspace(tab, (tx) => tx.set("calendars", "c1", { name: "M1" }))
    await vi.waitFor(() =>
      expect(onRows).toHaveBeenLastCalledWith([{ ...calendar, name: "M1" }]),
    )
  })
})

describe("a connection closed by the browser", () => {
  it("is opened again, and the page goes on", async () => {
    watchConnections()
    const onOutdated = vi.fn()
    const tab = await openTab(onOutdated)
    loseConnection()
    await addCalendar(tab)
    expect(await rowsOf(tab)).toEqual([calendar])
    expect(onOutdated).not.toHaveBeenCalled()
  })

  // Cleared site data: the browser is still deleting when the page opens again.
  it("is opened again at the next edit when the first try fails", async () => {
    const open = watchConnections()
    const tab = await openTab()
    const tries = open.mock.calls.length
    open.mockImplementationOnce(() => {
      throw new DOMException("Deleting", "AbortError")
    })
    loseConnection()
    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(tries + 1))
    await addCalendar(tab)
    expect(await rowsOf(tab)).toEqual([calendar])
  })

  it("is not opened again once the page left the database", async () => {
    const tab = await openTab()
    tab.close()
    await expect(addCalendar(tab)).rejects.toThrow()
  })
})

describe("a page older than the database", () => {
  it("lets the update pass, is told so, and can no longer write", async () => {
    const onOutdated = vi.fn()
    const tab = await openTab(onOutdated)
    await addCalendar(tab)
    await upgrade()
    expect(onOutdated).toHaveBeenCalledOnce()
    await expect(addCalendar(tab)).rejects.toThrow()
  })

  it("is told so, and cannot write, after the browser closed its connection", async () => {
    watchConnections()
    const onOutdated = vi.fn()
    const tab = await openTab(onOutdated)
    await addCalendar(tab)
    vi.restoreAllMocks()
    // Closed first: it does not see the update that comes next.
    loseConnection()
    await upgrade()
    await expect(
      writeWorkspace(tab, (tx) => tx.set("calendars", "c1", { name: "M1" })),
    ).rejects.toMatchObject({ name: "OutdatedPageError" })
    expect(onOutdated).toHaveBeenCalled()
    const later = await openTab()
    const onRows = vi.fn()
    later.watch("calendars", onRows, fail)
    await vi.waitFor(() => expect(onRows).toHaveBeenLastCalledWith([calendar]))
  })

  it("cannot write either when it opens after the update", async () => {
    await openTab().then((tab) => tab.close())
    await upgrade()
    const tab = await openTab()
    await expect(addCalendar(tab)).rejects.toMatchObject({
      name: "OutdatedPageError",
    })
  })

  it("is told so when it opens after the update, and still reads", async () => {
    const first = await openTab()
    await addCalendar(first)
    first.close()
    await upgrade()
    const onOutdated = vi.fn()
    const tab = await openTab(onOutdated)
    expect(onOutdated).toHaveBeenCalledOnce()
    const onRows = vi.fn()
    tab.watch("calendars", onRows, fail)
    await vi.waitFor(() => expect(onRows).toHaveBeenLastCalledWith([calendar]))
  })

  it("rejects readTransaction with OutdatedPageError when opened after the update", async () => {
    const first = await openTab()
    await addCalendar(first)
    first.close()
    await upgrade()
    const onOutdated = vi.fn()
    const tab = await openTab(onOutdated)
    onOutdated.mockClear()
    const work = vi.fn(() => Promise.resolve("never"))
    await expect(
      tab.readTransaction!(["calendars"], work),
    ).rejects.toMatchObject({ name: "OutdatedPageError" })
    expect(onOutdated).toHaveBeenCalledOnce()
    expect(work).not.toHaveBeenCalled()
  })

  it("rejects readTransaction with OutdatedPageError after a lost connection and update", async () => {
    watchConnections()
    const onOutdated = vi.fn()
    const tab = await openTab(onOutdated)
    await addCalendar(tab)
    vi.restoreAllMocks()
    loseConnection()
    await upgrade()
    const work = vi.fn(() => Promise.resolve("never"))
    await expect(
      tab.readTransaction!(["calendars"], work),
    ).rejects.toMatchObject({ name: "OutdatedPageError" })
    expect(onOutdated).toHaveBeenCalled()
    expect(work).not.toHaveBeenCalled()
  })
})
