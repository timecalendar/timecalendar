import "fake-indexeddb/auto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { SyncNetwork } from "@timecalendar/client-core/sync"
import {
  closeWorkspace,
  openWorkspace,
  saveEdit,
  useWorkspaceStore,
  workspaceActions,
} from "../../calendar/store/calendarStore"
import { LEGACY_STORAGE_KEY } from "../../calendar/store/legacyWorkspace"
import { DATABASE_NAME } from "../../calendar/store/localDatabase"
import { makeEventData, makeSynced } from "../../calendar/testing/workspace"
import { engine } from "../engine"
import { openAccountDatabase } from "../store/accountDatabase"
import { createAccountStore } from "../store/accountStore"
import { readBrowserStorage } from "../testing/browserStorage"
import { JOINED } from "../testing/memory"
import { queueEdit } from "../testing/queueEdit"
import {
  ACCOUNT_STORAGE_KEY,
  readAccountMarker,
  writeAccountMarker,
} from "./accountMarker"
import {
  closeLeft,
  leaveAccount,
  openAccount,
  useAccountSession,
} from "./accountSession"
import { createSender } from "./sender"

const workspace = () => useWorkspaceStore.getState()
const names = () => workspace().calendars.map(({ name }) => name)
const notes = () => Object.values(workspace().subjects).map(({ note }) => note)
const session = () => useAccountSession.getState()
const storage = () => session().storage!
const databases = async () =>
  (await indexedDB.databases()).map(({ name }) => name!)
const accountDatabase = () => readAccountMarker()!.account!.database

/** What the engine does once the account is joined. */
async function join() {
  const { revision } = await storage().read([])
  await storage().apply([{ do: "remember", memory: JOINED }], revision)
}

/** Closes the page and opens it again. */
async function reload() {
  await closeWorkspace()
  useAccountSession.setState({ storage: null, left: null })
  await openWorkspace()
}

const addCalendar = (token: string, name: string) =>
  workspaceActions.addCalendar(
    { token, name },
    {
      result: makeSynced(token, name, [makeEventData()]),
      syncedAt: "2026-12-14T08:00:00.000Z",
    },
  )

beforeEach(async () => {
  engine.queueEdit = queueEdit
  vi.spyOn(console, "error").mockImplementation(() => {})
  await closeWorkspace()
  useAccountSession.setState({ storage: null, left: null })
  localStorage.clear()
  for (const name of await databases())
    await new Promise((resolve) => {
      indexedDB.deleteDatabase(name).addEventListener("success", resolve)
    })
  await openWorkspace()
  await addCalendar("one", "L3")
  await workspaceActions.saveSubject({ rawTitle: "Réseaux", note: "PC" })
})
afterEach(() => vi.restoreAllMocks())

describe("signed in with the box ticked", () => {
  it("shows what this browser held, and keeps the first copy aside", async () => {
    await openAccount({ keep: true })
    expect(names()).toEqual(["L3"])
    expect(notes()).toEqual(["PC"])
    expect(workspace().eventCache.one?.events).toHaveLength(1)
    await workspaceActions.renameCalendar(workspace().calendars[0]!.id, "Mine")
    await reload()
    expect(names()).toEqual(["Mine"])
    expect(session()).toMatchObject({ storage: { keeps: "device" } })
    await leaveAccount({ before: "erase" })
  })

  it("queues the edits once the account is joined", async () => {
    await openAccount({ keep: true })
    await workspaceActions.saveSubject({ rawTitle: "Réseaux", note: "TP" })
    expect((await storage().read([])).queue).toEqual([])
    await join()
    await workspaceActions.saveSubject({ rawTitle: "Réseaux", note: "TD" })
    expect((await storage().read([])).queue).toMatchObject([
      { kind: "subject", record: "réseaux", action: "set", fields: ["note"] },
    ])
  })

  it("changes nothing when the browser has no room for it", async () => {
    const before = await readBrowserStorage()
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw Object.assign(new Error("Full"), { name: "QuotaExceededError" })
      })
    await expect(openAccount({ keep: true })).rejects.toThrow("Full")
    setItem.mockRestore()
    expect(names()).toEqual(["L3"])
    expect(session()).toEqual({ storage: null, left: null })
    expect(await readBrowserStorage()).toBe(before)
  })

  it("erases what was set aside after 30 days", async () => {
    await openAccount({ keep: true })
    localStorage.setItem(LEGACY_STORAGE_KEY, "{}")
    const { account } = readAccountMarker()!
    const since = new Date(Date.now() - 31 * 86_400_000).toISOString()
    writeAccountMarker({ account: { ...account!, since }, leftovers: [] })
    await reload()
    await vi.waitFor(() =>
      expect(readAccountMarker()?.account?.isAsideErased).toBe(true),
    )
    expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull()
    expect(await readBrowserStorage()).not.toContain(
      '["tc-local",20,[["calendars",[{',
    )
    expect(names()).toEqual(["L3"])
  })
})

describe("the student's own events, with an account", () => {
  const added = {
    title: "Dentiste",
    color: "#E91E63",
    time: {
      startsAt: new Date("2026-12-14T08:30:00.000Z"),
      endsAt: new Date("2026-12-14T09:00:00.000Z"),
    },
    location: "Centre-ville",
    description: null,
  }
  const fields = {
    title: "Dentiste",
    color: "#E91E63",
    time: {
      startsAt: "2026-12-14T08:30:00.000Z",
      endsAt: "2026-12-14T09:00:00.000Z",
    },
    location: "Centre-ville",
  }
  const saved = async () => {
    const { queue, records } = await storage().read("all")
    return {
      queue: queue.map((row) => [row.action, row.record, row.fields]),
      events: records.filter(({ kind }) => kind === "personalEvent"),
    }
  }
  /** The account accepts all that waits, and this browser hears of it. */
  const send = async () => {
    const { queue, revision } = await storage().read([])
    const ids = queue.map(({ id }) => id)
    await storage().apply([{ do: "unqueue", ids }], revision)
  }
  const add = async () => {
    const event = await workspaceActions.addPersonalEvent(added)
    return { id: event!.value, undo: event!.undo }
  }
  const shown = () => workspace().personalEvents

  beforeEach(async () => {
    await openAccount({ keep: true })
    await join()
  })

  it("are created with the fields that were filled in", async () => {
    const { id } = await add()
    expect(await saved()).toEqual({
      queue: [["create", id, ["title", "color", "time", "location"]]],
      events: [{ kind: "personalEvent", record: id, fields }],
    })
  })

  it("send a time whole, and a cleared place as null", async () => {
    const { id } = await add()
    await send()
    const time = { ...added.time, endsAt: new Date("2026-12-14T10:00:00.000Z") }
    await workspaceActions.changePersonalEvent(id, { time })
    await workspaceActions.changePersonalEvent(id, { location: null })
    expect(await saved()).toEqual({
      queue: [
        ["set", id, ["time"]],
        ["set", id, ["location"]],
      ],
      events: [
        {
          kind: "personalEvent",
          record: id,
          fields: {
            ...fields,
            time: { ...fields.time, endsAt: "2026-12-14T10:00:00.000Z" },
            location: null,
          },
        },
      ],
    })
  })

  it("leave only a deletion when an addition not sent yet is undone", async () => {
    const { id, undo } = await add()
    await undo()
    expect(await saved()).toEqual({ queue: [["delete", id, []]], events: [] })
  })

  // The account refuses a deleted id for ever, and this browser cannot know
  // that a request under way did not arrive.
  it.each(["never sent", "sent before the removal", "sent after it"])(
    "come back as a new item, once, when a removal is undone: %s",
    async (when) => {
      const { id } = await add()
      if (when !== "never sent") await send()
      // The website does not show this one: the undo must not lose it.
      const { revision } = await storage().read([])
      const [event] = (await saved()).events
      const whole = { ...event!.fields, exam: "yes" }
      await storage().apply([{ do: "put", ...event!, fields: whole }], revision)
      const removed = await workspaceActions.removePersonalEvent(id)
      await vi.waitFor(() => expect(shown()).toEqual([]))
      expect(await saved()).toEqual({ queue: [["delete", id, []]], events: [] })
      if (when === "sent after it") await send()

      await Promise.all([removed!.undo(), removed!.undo()])
      const { queue, events } = await saved()
      expect(events).toHaveLength(1)
      expect(events[0]!.fields).toEqual(whole)
      const { record } = events[0]!
      expect(record).not.toBe(id)
      await vi.waitFor(() =>
        expect(shown()).toMatchObject([{ id: record, title: "Dentiste" }]),
      )
      expect(queue).toEqual([
        ...(when === "sent after it" ? [] : [["delete", id, []]]),
        ["create", record, expect.arrayContaining(Object.keys(whole))],
      ])
    },
  )
})

describe("signing out with the box ticked", () => {
  beforeEach(async () => {
    localStorage.setItem(LEGACY_STORAGE_KEY, "{}")
    await openAccount({ keep: true })
  })

  it("erases the account and what was given to it", async () => {
    await join()
    await leaveAccount({ before: "erase" })
    expect(session()).toEqual({ storage: null, left: "signedOut" })
    expect(names()).toEqual([])
    expect(await databases()).toEqual([DATABASE_NAME])
    const left = await readBrowserStorage()
    for (const text of ["L3", "PC", "Réseaux", "one", LEGACY_STORAGE_KEY])
      expect(left).not.toContain(text)
    expect(localStorage.getItem(ACCOUNT_STORAGE_KEY)).toBeNull()
    await closeLeft()
    expect(session()).toEqual({ storage: null, left: null })
    expect(names()).toEqual([])
    await addCalendar("two", "M1")
    await reload()
    expect(names()).toEqual(["M1"])
  })

  it("puts back what this browser held, with the edits made meanwhile", async () => {
    await workspaceActions.saveSubject({ rawTitle: "Réseaux", note: "TP" })
    await leaveAccount({ before: "putBack" })
    await closeLeft()
    expect(names()).toEqual(["L3"])
    expect(notes()).toEqual(["TP"])
    expect(await databases()).toEqual([DATABASE_NAME])
  })

  it("puts back only what was there before joining", async () => {
    await join()
    await workspaceActions.saveSubject({ rawTitle: "Réseaux", note: "TP" })
    await leaveAccount({ before: "putBack" })
    await closeLeft()
    expect(notes()).toEqual(["PC"])
  })

  it("is finished by the next page when this one closes in the middle", async () => {
    await join()
    const { account } = readAccountMarker()!
    await closeWorkspace()
    writeAccountMarker({
      account: { ...account!, leaving: "erase" },
      leftovers: [],
    })
    await reload()
    expect(names()).toEqual([])
    expect(readAccountMarker()).toBeNull()
    expect(await databases()).toEqual([DATABASE_NAME])
  })

  it("lets no undo and no late edit into this browser", async () => {
    const edit = await workspaceActions.saveSubject({
      rawTitle: "Réseaux",
      note: "TP",
    })
    await leaveAccount({ before: "erase" })
    await addCalendar("late", "Late")
    await closeLeft()
    await edit?.undo()
    expect(names()).toEqual([])
    expect(await readBrowserStorage()).not.toMatch(/Late|PC|TP/)
  })
})

describe("another page signs out", () => {
  /** What the other page does, up to the deletion of the database. */
  const clearElsewhere = async () => {
    const database = accountDatabase()
    const rows = await openAccountDatabase(
      database,
      () => {},
      () => {},
    )
    const other = createAccountStore(rows, { keeps: "device", queueEdit })
    await other.clear()
    rows.close()
    return database
  }

  it("empties this one when it is told", async () => {
    await openAccount({ keep: true })
    await clearElsewhere()
    localStorage.removeItem(ACCOUNT_STORAGE_KEY)
    window.dispatchEvent(
      new StorageEvent("storage", { key: ACCOUNT_STORAGE_KEY }),
    )
    expect(session()).toEqual({ storage: null, left: "signedOut" })
    await openWorkspace()
    expect(names()).toEqual([])
  })

  it("lets this one write nothing when it was not told", async () => {
    await openAccount({ keep: true })
    await join()
    const asleep = storage()
    const { revision } = await asleep.read([])
    const database = await clearElsewhere()
    expect(await asleep.apply([], revision)).toBe("stale")
    await workspaceActions.saveSubject({ rawTitle: "Algo", note: "TP" })
    expect(session().left).toBe("signedOut")
    await openWorkspace()
    const left = JSON.parse(await readBrowserStorage()) as {
      databases: [string, number, [string, unknown[]][]][]
    }
    const [, , stores] = left.databases.find(([name]) => name === database)!
    expect(stores.flatMap(([, rows]) => rows)).toEqual([])
  })
})

describe("signed in with the box unticked", () => {
  it("leaves the storage of the browser as it was", async () => {
    const before = await readBrowserStorage()
    await openAccount({ keep: false })
    expect(names()).toEqual([])
    expect(storage().keeps).toBe("nothing")
    await join()
    await addCalendar("mine", "M2")
    await workspaceActions.saveSubject({ rawTitle: "Algo", note: "TP" })
    workspaceActions.setPreferences({ sidebarOpen: false })
    expect(names()).toEqual(["M2"])
    expect((await storage().read([])).queue).not.toEqual([])
    expect(await readBrowserStorage()).toBe(before)
    await leaveAccount({ before: "erase" })
    expect(names()).toEqual([])
    expect(await readBrowserStorage()).toBe(before)
    await closeLeft()
    expect(names()).toEqual(["L3"])
    expect(notes()).toEqual(["PC"])
    expect(await readBrowserStorage()).toBe(before)
  })
})

describe("the session of somebody else", () => {
  it("empties the page and erases nothing", async () => {
    await openAccount({ keep: true })
    await join()
    const none = () =>
      Promise.resolve({ status: "none", isOffline: false } as const)
    const network: SyncNetwork = {
      sync: () =>
        Promise.resolve({
          status: "error",
          code: "OTHER_ACCOUNT",
          retryAfter: null,
        }),
      readAccount: none,
      startAccount: none,
      matchCalendars: none,
    }
    const before = await readBrowserStorage()
    const { network: guarded, run } = createSender(network)
    const answer = await run(() => guarded.sync({} as never))
    expect(answer).toMatchObject({ code: "OTHER_ACCOUNT" })
    expect(session()).toEqual({ storage: null, left: "otherAccount" })
    expect(names()).toEqual([])
    await saveEdit((tx) =>
      tx.add("tasks", {
        id: "1",
        owner: "2",
        text: "Late",
        done: false,
        position: "V",
      }),
    )
    expect(await readBrowserStorage()).toBe(before)
  })
})
