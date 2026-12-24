import "fake-indexeddb/auto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  getNotInAccount,
  type SyncNetwork,
  type SyncOperation,
} from "@timecalendar/client-core/sync"
import {
  closeWorkspace,
  openWorkspace,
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
import { installBrowserLocks } from "../testing/browserLocks"
import { JOINED } from "../testing/memory"
import { queueEdit } from "../testing/queueEdit"
import {
  ACCOUNT_STORAGE_KEY,
  readAccountMarker,
  updateAccountMarker,
} from "./accountMarker"
import { closeLeft, openAccount, useAccountSession } from "./accountSession"
import { createSender } from "./sender"

const workspace = () => useWorkspaceStore.getState()
const names = () => workspace().calendars.map(({ name }) => name)
const notes = () => Object.values(workspace().subjects).map(({ note }) => note)
const session = () => useAccountSession.getState()
const account = () => session().account!
const storage = () => account().storage
/** A sign-in of the same student, unless the test says who. */
const signIn = ({ keep = true, person = "student" } = {}) =>
  openAccount({ keep, person })
/** What the screens do: `leave` empties the page, whatever it shows then. */
const signOut = (before: "erase" | "putBack") => account().leave({ before })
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
  useAccountSession.setState({ account: null, left: null, lost: 0 })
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

installBrowserLocks()
beforeEach(async () => {
  engine.queueEdit = queueEdit
  vi.spyOn(console, "error").mockImplementation(() => {})
  await closeWorkspace()
  useAccountSession.setState({ account: null, left: null, lost: 0 })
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
    await signIn()
    expect(names()).toEqual(["L3"])
    expect(notes()).toEqual(["PC"])
    expect(workspace().eventCache.one?.events).toHaveLength(1)
    await workspaceActions.renameCalendar(workspace().calendars[0]!.id, "Mine")
    await reload()
    expect(names()).toEqual(["Mine"])
    expect(session()).toMatchObject({
      account: { storage: { keeps: "device" } },
    })
    await signOut("erase")
  })

  it("queues the edits once the account is joined", async () => {
    await signIn()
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
    await expect(signIn()).rejects.toThrow("Full")
    setItem.mockRestore()
    expect(names()).toEqual(["L3"])
    expect(session()).toEqual({ account: null, left: null, lost: 0 })
    expect(await readBrowserStorage()).toBe(before)
  })

  it("erases what was set aside after 30 days", async () => {
    await signIn()
    localStorage.setItem(LEGACY_STORAGE_KEY, "{}")
    const since = new Date(Date.now() - 31 * 86_400_000).toISOString()
    updateAccountMarker(({ account: kept }) => ({
      account: { ...kept!, since },
    }))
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
    await signIn()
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
    await signIn()
  })

  it("erases the account and what was given to it", async () => {
    await join()
    await signOut("erase")
    expect(session()).toEqual({ account: null, left: "signedOut", lost: 0 })
    expect(names()).toEqual([])
    expect(await databases()).toEqual([DATABASE_NAME])
    const left = await readBrowserStorage()
    for (const text of ["L3", "PC", "Réseaux", "one", LEGACY_STORAGE_KEY])
      expect(left).not.toContain(text)
    expect(localStorage.getItem(ACCOUNT_STORAGE_KEY)).toBeNull()
    await closeLeft()
    expect(session()).toEqual({ account: null, left: null, lost: 0 })
    expect(names()).toEqual([])
    await addCalendar("two", "M1")
    await reload()
    expect(names()).toEqual(["M1"])
  })

  it("puts back what this browser held, with the edits made meanwhile", async () => {
    await workspaceActions.saveSubject({ rawTitle: "Réseaux", note: "TP" })
    await signOut("putBack")
    await closeLeft()
    expect(names()).toEqual(["L3"])
    expect(notes()).toEqual(["TP"])
    expect(await databases()).toEqual([DATABASE_NAME])
  })

  it("puts back only what was there before joining", async () => {
    await join()
    await workspaceActions.saveSubject({ rawTitle: "Réseaux", note: "TP" })
    await signOut("putBack")
    await closeLeft()
    expect(notes()).toEqual(["PC"])
  })

  it("is finished by the next page when this one closes in the middle", async () => {
    await join()
    const rows = await openAccountDatabase(
      accountDatabase(),
      () => {},
      () => {},
    )
    await createAccountStore(rows, { keeps: "device", queueEdit }).end("erase")
    rows.close()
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
    await signOut("erase")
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
    await signIn()
    await clearElsewhere()
    localStorage.removeItem(ACCOUNT_STORAGE_KEY)
    window.dispatchEvent(
      new StorageEvent("storage", { key: ACCOUNT_STORAGE_KEY }),
    )
    expect(session()).toEqual({ account: null, left: "signedOut", lost: 0 })
    await openWorkspace()
    expect(names()).toEqual([])
  })

  it("lets this one write nothing when it was not told", async () => {
    await signIn()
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
    await signIn({ keep: false })
    expect(names()).toEqual([])
    expect(storage().keeps).toBe("nothing")
    await join()
    await addCalendar("mine", "M2")
    await workspaceActions.saveSubject({ rawTitle: "Algo", note: "TP" })
    workspaceActions.setPreferences({ sidebarOpen: false })
    expect(names()).toEqual(["M2"])
    expect((await storage().read([])).queue).not.toEqual([])
    expect(await readBrowserStorage()).toBe(before)
    await signOut("erase")
    expect(names()).toEqual([])
    expect(await readBrowserStorage()).toBe(before)
    await closeLeft()
    expect(names()).toEqual(["L3"])
    expect(notes()).toEqual(["PC"])
    expect(await readBrowserStorage()).toBe(before)
  })
})

/** A server where the session belongs to somebody else. */
const otherAccount = () =>
  Promise.resolve({
    status: "error",
    code: "OTHER_ACCOUNT",
    retryAfter: null,
  } as const)
const none = () =>
  Promise.resolve({ status: "none", isOffline: false } as const)
const networkOf = (sync: SyncNetwork["sync"]): SyncNetwork => ({
  sync,
  readAccount: none,
  startAccount: none,
  matchCalendars: none,
})
const syncWith = (sync: SyncNetwork["sync"]) => {
  const { network, run } = createSender(networkOf(sync), account())
  return run(() => network.sync({} as never))
}
const saveNote = (note: string) =>
  workspaceActions.saveSubject({ rawTitle: "Réseaux", note })
const apply = async (...operations: SyncOperation[]) => {
  const { revision } = await storage().read([])
  expect(await storage().apply(operations, revision)).toBe("applied")
}
/** A browser that refuses `localStorage`, until the end of the test. */
const blockLocalStorage = () => {
  for (const name of ["getItem", "setItem", "removeItem"] as const)
    vi.spyOn(Storage.prototype, name).mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError")
    })
}

describe("the session of somebody else", () => {
  beforeEach(async () => {
    await signIn({ person: "A" })
    await join()
    await saveNote("Of A")
  })

  it("keeps the data of the first student closed until they are back", async () => {
    expect(await syncWith(otherAccount)).toMatchObject({
      code: "OTHER_ACCOUNT",
    })
    expect(session()).toEqual({ account: null, left: "otherAccount", lost: 0 })
    expect(names()).toEqual([])
    await saveNote("Late")
    await closeLeft()
    expect([names(), notes()]).toEqual([[], []])

    await signIn({ person: "B" })
    expect([names(), notes()]).toEqual([[], []])
    await join()
    await addCalendar("two", "Of B")
    expect((await storage().read("all")).queue).toHaveLength(1)

    await signIn({ person: "A", keep: false })
    expect([names(), notes()]).toEqual([["L3"], ["Of A"]])
    expect((await storage().read([])).queue).toMatchObject([
      { kind: "subject", fields: ["note"] },
    ])
    await reload()
    expect(account().person).toBe("A")
    await signOut("erase")
    expect(await readBrowserStorage()).not.toContain("Of A")
    await signIn({ person: "B" })
    expect(names()).toEqual(["Of B"])
    expect((await storage().read([])).queue).toHaveLength(1)
  })

  it("hides from the first student what the browser held meanwhile", async () => {
    await account().giveWay()
    await closeLeft()
    await addCalendar("two", "Of a visitor")
    await signIn({ person: "A" })
    expect(names()).toEqual(["L3"])
    await signOut("erase")
    await closeLeft()
    expect(names()).toEqual(["Of a visitor"])
  })

  it("is not ended by a sign-out of before that comes late", async () => {
    const first = account()
    await first.giveWay()
    await closeLeft()
    await signIn({ person: "B" })
    await join()
    await saveNote("Of B")
    expect(await first.leave({ before: "erase" })).toEqual({ status: "left" })
    expect(notes()).toEqual(["Of B"])
    expect((await storage().read([])).queue).toHaveLength(1)
    expect(new Set(await databases())).toEqual(
      new Set([accountDatabase(), DATABASE_NAME]),
    )
    expect(await readBrowserStorage()).not.toContain("Of A")
  })

  it.each([true, false])(
    "is not emptied by an answer of before that comes late, kept: %s",
    async (keep) => {
      const { promise, resolve } = Promise.withResolvers<void>()
      const answer = syncWith(() => promise.then(otherAccount))
      await signIn({ person: "B", keep })
      await join()
      await saveNote("Of B")
      resolve()
      expect(await answer).toEqual({ status: "none", isOffline: false })
      await vi.waitFor(() => expect(notes()).toEqual(["Of B"]))
      expect((await storage().read([])).queue).toHaveLength(1)
    },
  )

  it("gives this browser its own data back when nothing was joined", async () => {
    await signOut("erase")
    await closeLeft()
    await addCalendar("two", "M1")
    await signIn({ person: "A" })
    await account().giveWay()
    await closeLeft()
    expect(names()).toEqual(["M1"])
  })
})

describe("a sign-out that cannot erase", () => {
  beforeEach(async () => {
    await signIn()
    await join()
    await saveNote("Secret")
  })

  it("empties the page, says so, and can be done again", async () => {
    blockLocalStorage()
    const leaving = account()
    expect(await leaving.leave({ before: "erase" })).toEqual({
      status: "notCleaned",
    })
    expect(session()).toMatchObject({ account: null, left: "signedOut" })
    expect(notes()).toEqual([])
    expect(await closeLeft()).toEqual({ status: "notCleaned" })
    expect(session().left).toBe("signedOut")

    vi.restoreAllMocks()
    expect(await leaving.leave({ before: "erase" })).toEqual({ status: "left" })
    expect(await readBrowserStorage()).not.toMatch(/Secret|L3|PC/)
    expect(await closeLeft()).toEqual({ status: "left" })
  })

  it("is finished by the next page", async () => {
    blockLocalStorage()
    await signOut("erase")
    vi.restoreAllMocks()
    vi.spyOn(console, "error").mockImplementation(() => {})
    await reload()
    expect([session().account, notes()]).toEqual([null, []])
    expect(await readBrowserStorage()).not.toMatch(/Secret|L3|PC/)
  })

  it("leaves nothing to read when only the marker cannot be written", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError")
    })
    expect(await signOut("erase")).toEqual({ status: "left" })
    expect(notes()).toEqual([])
    vi.restoreAllMocks()
    await reload()
    expect(session().account).toBeNull()
    expect(await readBrowserStorage()).not.toMatch(/Secret|L3|PC/)
  })
})

describe("what this browser held before the account", () => {
  /** An old block that was imported, then changed here. */
  beforeEach(async () => {
    const math = { rawTitle: "Réseaux", customTitle: null, note: "Old" }
    localStorage.setItem(
      LEGACY_STORAGE_KEY,
      JSON.stringify({ subjects: { réseaux: math } }),
    )
    await reload()
    expect(notes()).toEqual(["Old"])
    await saveNote("Newer")
  })

  it("is exactly the same after a sign-in that is cancelled", async () => {
    // A field that is null and one that is not there are the same for a row.
    const read = async () =>
      JSON.parse(await readBrowserStorage(), (_, value: unknown) =>
        value === null ? undefined : value,
      ) as unknown
    const before = await read()
    await signIn()
    await signOut("putBack")
    expect(await read()).toEqual(before)
    await closeLeft()
    expect(notes()).toEqual(["Newer"])
    expect(workspace().eventCache.one?.events).toHaveLength(1)
  })

  it("comes back from the copy that joining set aside", async () => {
    await signIn()
    await apply(
      { do: "setAside", savedAt: new Date().toISOString() },
      { do: "erase", parts: ["records", "queue", "offers"] },
      { do: "remember", memory: JOINED },
    )
    await saveNote("Of the account")
    await apply({ do: "putBack" })
    await signOut("putBack")
    await closeLeft()
    expect([names(), notes()]).toEqual([["L3"], ["Newer"]])
    expect(workspace().eventCache.one?.events).toHaveLength(1)
  })

  it("keeps the last classes of a calendar that the server no longer has", async () => {
    const miss = (token: string, day: number) =>
      workspaceActions.applySyncResults([], `2026-12-${day}T08:00:00.000Z`, [
        token,
      ])
    const isWhole = () =>
      vi.waitFor(() => {
        expect(workspace().calendars).toMatchObject([
          { token: "new", missingAt: "2026-12-16T08:00:00.000Z" },
        ])
        expect(workspace().eventCache.new?.events).toHaveLength(1)
      })
    await miss("one", 15)
    await workspaceActions.replaceCalendar(workspace().calendars[0]!, {
      token: "new",
      name: "L3",
    })
    await miss("new", 16)
    await isWhole()
    await signIn()
    await isWhole()
    await signOut("putBack")
    await closeLeft()
    await isWhole()
    expect(await readBrowserStorage()).toContain('"ofReplaced":true')
  })

  it("comes back with the edits of an account that stayed in memory", async () => {
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("blocked", "SecurityError")
      })
    await signIn()
    setItem.mockRestore()
    expect(storage().keeps).toBe("blocked")
    await saveNote("Changed")
    await signOut("putBack")
    await closeLeft()
    expect([names(), notes()]).toEqual([["L3"], ["Changed"]])
    await reload()
    expect(notes()).toEqual(["Changed"])
  })

  it("cannot be put back any more after 30 days, from any copy", async () => {
    const savedAt = new Date(Date.now() - 31 * 86_400_000).toISOString()
    await signIn()
    await apply(
      { do: "setAside", savedAt },
      { do: "erase", parts: ["records", "queue", "offers"] },
      { do: "remember", memory: JOINED },
    )
    updateAccountMarker(({ account: kept }) => ({
      account: { ...kept!, since: savedAt },
    }))
    await reload()
    expect((await storage().read([])).setAside).toBeNull()
    expect(await readBrowserStorage()).not.toMatch(/Newer|Old|L3/)
    await signOut("putBack")
    await closeLeft()
    expect([names(), notes()]).toEqual([[], []])
  })
})

describe("an edit of the screens, at the moment of a sign-out", () => {
  it("is refused once the engine erased the account", async () => {
    await signIn()
    await join()
    await apply({
      do: "erase",
      parts: ["records", "queue", "memory", "download", "offers", "setAside"],
    })
    expect(await saveNote("Late")).toBeNull()
    expect(session().left).toBe("signedOut")
  })
})

describe("a mark on a class that no account can know", () => {
  const long = makeEventData({ uid: "é".repeat(290), title: "Algo" })
  const mark = async () => {
    const [calendar] = workspace().calendars
    return workspaceActions.setEventExamStatus(
      { ...long, calendarId: calendar!.id },
      true,
      "occurrence",
    )
  }
  const notInAccount = async () =>
    getNotInAccount((await storage().read([])).queue)
  beforeEach(async () => {
    await signIn()
    await workspaceActions.addCalendar(
      { token: "long", name: "M1" },
      {
        result: makeSynced("long", "M1", [long]),
        syncedAt: "2026-12-14T08:00:00.000Z",
      },
    )
  })

  it("counts among what a sign-out would lose, and says so when saved", async () => {
    await join()
    const edit = await mark()
    expect(edit).not.toBeNull()
    expect(workspace().keptHere).not.toBeNull()
    expect(await notInAccount()).toMatchObject({
      waiting: [],
      refused: [{ kind: "classMark" }],
      count: 1,
    })
    await edit!.undo()
    expect((await notInAccount()).count).toBe(0)
  })

  it("counts too when it was there before joining", async () => {
    await mark()
    expect((await notInAccount()).count).toBe(0)
    await join()
    expect((await notInAccount()).count).toBe(1)
  })
})

describe("an event with a task, removed then put back", () => {
  it.each([true, false])(
    "are both in the account under new ids, kept: %s",
    async (keep) => {
      await signIn({ keep })
      await join()
      const time = {
        startsAt: new Date("2026-12-14T08:30:00.000Z"),
        endsAt: new Date("2026-12-14T09:00:00.000Z"),
      }
      const event = await workspaceActions.addPersonalEvent({
        title: "Dentiste",
        color: "#E91E63",
        time,
        location: null,
        description: null,
      })
      const task = await workspaceActions.addTask(
        { ...makeEventData(), personalId: event!.value },
        "Carte vitale",
      )
      expect(task).not.toBeNull()
      const { queue } = await storage().read([])
      await apply({ do: "unqueue", ids: queue.map(({ id }) => id) })

      const removed = await workspaceActions.removePersonalEvent(event!.value)
      await removed!.undo()
      const { records, queue: waiting } = await storage().read("all")
      const back = records.find(({ kind }) => kind === "personalEvent")!
      const its = records.find(({ kind }) => kind === "task")!
      expect(back.record).not.toBe(event!.value)
      expect(its.fields).toMatchObject({
        text: "Carte vitale",
        owner: { personalEvent: back.record },
      })
      expect(waiting.map(({ action, record }) => [action, record])).toEqual([
        ["delete", event!.value],
        ["create", back.record],
        ["create", its.record],
      ])
    },
  )
})
