import "fake-indexeddb/auto"
import { forceCloseDatabase } from "fake-indexeddb"
import { Dexie } from "dexie"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DATABASE_NAME, openLocalDatabase } from "./localDatabase"
import { importLegacyBlock } from "./legacyImport"
import { LEGACY_STORAGE_KEY } from "./legacyWorkspace"
import type { WorkspaceBackend } from "./workspaceBackend"
import type { CalendarRow } from "./workspaceRows"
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
    const request = indexedDB.open(DATABASE_NAME, 20)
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
    await Promise.all(
      [a, b].map((tab) => writeWorkspace(tab, importLegacyBlock())),
    )
    expect(await rowsOf(a)).toEqual([calendar])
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
})
