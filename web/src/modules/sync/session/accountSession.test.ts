import "fake-indexeddb/auto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { getNotInAccount } from "@timecalendar/client-core/sync"
import { LEGACY_STORAGE_KEY } from "../../calendar/store/legacyWorkspace"
import { DATABASE_NAME } from "../../calendar/store/localDatabase"
import { makeEventData, makeSynced } from "../../calendar/testing/workspace"
import { readBrowserStorage } from "../testing/browserStorage"
import { installBrowserLocks } from "../testing/browserLocks"
import { emptyBrowser, openTab, server, type Tab } from "../testing/tabs"
import { ACCOUNT_STORAGE_KEY } from "./accountMarker"

// One page of a browser, where one student signs in and out.

let tab: Tab
const workspace = () => tab.workspace()
const storage = () => tab.storage()
const saveNote = (note: string) => tab.note("Réseaux", note)
const databases = async () =>
  (await indexedDB.databases()).map(({ name }) => name!)
const blockStorage = (...names: ("getItem" | "removeItem" | "setItem")[]) =>
  names.map((name) =>
    vi.spyOn(Storage.prototype, name).mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError")
    }),
  )
/** What the browser's own database holds, but for the row of the account. */
const readBefore = async () => {
  const { databases: all } = JSON.parse(await readBrowserStorage()) as {
    databases: [string, number, [string, { key?: string }[]][]][]
  }
  const [, , tables] = all.find(([name]) => name === DATABASE_NAME)!
  return tables.map(
    ([name, rows]) =>
      [name, rows.filter(({ key }) => key !== "givenToAccount")] as const,
  )
}
const LATE = 31 * 86_400_000

installBrowserLocks()
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  tab = await openTab()
  await tab.addCalendar("one", "L3")
  await saveNote("PC")
})
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  await tab.close()
  await emptyBrowser()
})

describe("signed in with the box ticked", () => {
  it("shows what this browser held, to read until it is joined", async () => {
    await tab.signIn("A")
    expect([tab.calendars(), await tab.notes()]).toEqual([["L3"], ["PC"]])
    expect(workspace().eventCache.one?.events).toHaveLength(1)
    expect(storage().keeps).toBe("device")

    expect(await saveNote("Too early")).toBeNull()
    expect(workspace().failure).toEqual({ reason: "failed" })
    expect(await tab.notes()).toEqual(["PC"])

    await tab.join()
    await saveNote("TD")
    expect((await storage().read([])).queue).toMatchObject([
      { kind: "subject", record: "réseaux", action: "set", fields: ["note"] },
    ])
    await tab.reload()
    expect(await tab.notes()).toEqual(["TD"])
  })

  it("never writes in the calendar of before", async () => {
    const before = await readBefore()
    await tab.signIn("A")
    expect(await readBefore()).toEqual(before)
    await tab.join()
    await saveNote("Of the account")
    await tab.addCalendar("two", "M1")
    expect(await readBefore()).toEqual(before)
  })

  it.each([
    ["no room", () => blockStorage("setItem")],
    [
      "a database that does not open",
      () => {
        tab.onStep((step, name) =>
          step === "open" && name !== DATABASE_NAME
            ? Promise.reject(new Error("Not opened"))
            : undefined,
        )
        return []
      },
    ],
  ])("changes nothing when there is %s", async (_, refuse) => {
    const before = await readBrowserStorage()
    const spies = refuse()
    await expect(tab.signIn("A")).rejects.toThrow(/blocked|Not opened/)
    spies.forEach((spy) => spy.mockRestore())
    expect(tab.calendars()).toEqual(["L3"])
    expect(tab.state()).toEqual({ account: null, question: null, left: null })
    await vi.waitFor(async () =>
      expect(await readBrowserStorage()).toBe(before),
    )
    expect(await saveNote("After")).not.toBeNull()
  })

  it("erases the calendar of before after 30 days, and keeps it closed", async () => {
    localStorage.setItem(LEGACY_STORAGE_KEY, "{}")
    await tab.signIn("A")
    await tab.join()
    await saveNote("Of the account")
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + LATE })
    await tab.reload()
    expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull()
    expect((await readBefore()).flatMap(([, rows]) => rows)).toEqual([])
    expect([tab.calendars(), await tab.notes()]).toEqual([
      ["L3"],
      ["Of the account"],
    ])
    await tab.reload()
    expect(tab.account()?.person).toBe("A")
  })

  it("shows nothing until our server says who came back", async () => {
    await tab.close()
    server.session = { status: "signedIn", person: "A", keep: true }
    tab = await openTab({ isBack: true })
    expect(workspace()).toMatchObject({ status: "loading", calendars: [] })
    expect(await saveNote("Too early")).toBeNull()
    await tab.follow()
    expect(tab.account()?.person).toBe("A")
    expect(await tab.notes()).toEqual(["PC"])
  })
})

describe("the account of the same student", () => {
  const signOutElsewhere = () => {
    server.session = { status: "none" }
  }

  it.each([true, false])(
    "is found again with its edits, box ticked: %s",
    async (keep) => {
      await tab.signIn("A")
      await tab.join()
      await saveNote("Not sent")
      const { id } = tab.account()!
      signOutElsewhere()
      await tab.reload()
      expect(await tab.notes()).toEqual(["Not sent"])

      await tab.signIn("A", keep)
      expect(tab.account()).toMatchObject({ id, person: "A" })
      expect(await tab.notes()).toEqual(["Not sent"])
      expect((await storage().read([])).queue).toHaveLength(1)
    },
  )

  it("is there without our server", async () => {
    await tab.signIn("A")
    await tab.join()
    await saveNote("Offline")
    server.session = { status: "unknown" }
    await tab.reload()
    expect(await tab.notes()).toEqual(["Offline"])
    expect(await saveNote("Again")).not.toBeNull()
  })

  it("leaves without a question when it was never joined", async () => {
    await tab.signIn("A")
    signOutElsewhere()
    await tab.reload()
    expect(tab.state()).toEqual({ account: null, question: null, left: null })
    expect(await saveNote("After")).not.toBeNull()
    await vi.waitFor(async () =>
      expect(await databases()).toEqual([DATABASE_NAME]),
    )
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
    const event = await tab.actions().addPersonalEvent(added)
    return { id: event!.value, undo: event!.undo }
  }
  const shown = () => workspace().personalEvents

  beforeEach(async () => {
    await tab.signIn("A")
    await tab.join()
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
    await tab.actions().changePersonalEvent(id, { time })
    await tab.actions().changePersonalEvent(id, { location: null })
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
      const removed = await tab.actions().removePersonalEvent(id)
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
    await tab.signIn("A")
  })

  it("erases the account and what was given to it", async () => {
    await tab.join()
    const { id } = tab.account()!
    await tab.signOut()
    expect(tab.state()).toEqual({
      account: null,
      question: null,
      left: { because: "signedOut", lost: 0, isCleaned: true },
    })
    expect(tab.calendars()).toEqual([])
    const left = await readBrowserStorage()
    for (const text of ["L3", "PC", "Réseaux", "one", LEGACY_STORAGE_KEY])
      expect(left).not.toContain(text)
    await vi.waitFor(() =>
      expect(localStorage.getItem(ACCOUNT_STORAGE_KEY)).toBeNull(),
    )
    expect(await databases()).toEqual([DATABASE_NAME])
    await tab.closeLeft()
    expect(tab.state().left).toBeNull()
    expect(tab.calendars()).toEqual([])
    await tab.addCalendar("two", "M1")
    await tab.reload()
    expect(tab.calendars()).toEqual(["M1"])
    await tab.signIn("A")
    expect(tab.account()!.id).not.toBe(id)
  })

  it.each([true, false])(
    "gives back exactly what was there when it was not joined, our server answers: %s",
    async (isOnline) => {
      const before = await readBefore()
      if (!isOnline) server.session = { status: "unknown" }
      await tab.signOut()
      expect(await readBefore()).toEqual(before)
      expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBe("{}")
      await tab.closeLeft()
      expect([tab.calendars(), await tab.notes()]).toEqual([["L3"], ["PC"]])
      expect(workspace().eventCache.one?.events).toHaveLength(1)
      expect(await saveNote("After")).not.toBeNull()
    },
  )

  it("gives back what the student did not add to the account", async () => {
    await tab.joinWithoutAdding()
    expect(await tab.notes()).toEqual([])
    await saveNote("Of the account")
    await tab.signOut()
    await tab.closeLeft()
    expect([tab.calendars(), await tab.notes()]).toEqual([["L3"], ["PC"]])
    expect(await readBrowserStorage()).not.toContain("Of the account")
  })

  it("gives back what was there when the student cancels the joining", async () => {
    await tab.joinWithoutAdding()
    await saveNote("Of the account")
    await tab.apply({ do: "putBack" })
    expect(await saveNote("Late")).toBeNull()
    await tab.account()?.leave()
    await tab.closeLeft()
    expect(await tab.notes()).toEqual(["PC"])
  })

  it("lets no undo and no late edit into this browser", async () => {
    await tab.join()
    const edit = await saveNote("TP")
    await tab.signOut()
    await tab.addCalendar("late", "Late")
    await tab.closeLeft()
    await edit!.undo()
    expect(tab.calendars()).toEqual([])
    expect(workspace().failure).toEqual({ reason: "outdated" })
    expect(await readBrowserStorage()).not.toMatch(/Late|PC|TP/)
  })

  it("refuses an edit made just after the engine erased the account", async () => {
    await tab.join()
    await tab.apply({
      do: "erase",
      parts: ["records", "queue", "memory", "download", "offers", "setAside"],
    })
    expect(await saveNote("Late")).toBeNull()
    await vi.waitFor(() => expect(tab.state().left?.because).toBe("signedOut"))
  })
})

describe("a sign-out that cannot erase", () => {
  beforeEach(async () => {
    localStorage.setItem(LEGACY_STORAGE_KEY, "{}")
    await tab.signIn("A")
    await tab.join()
    await saveNote("Secret")
  })
  const refuse = () =>
    tab.onStep((step) =>
      step === "open" ? Promise.reject(new Error("Not opened")) : undefined,
    )

  it.each([
    ["the database", refuse],
    ["the storage", () => void blockStorage("removeItem")],
  ])("of %s empties the page, says so, and goes on later", async (_, block) => {
    block()
    await tab.signOut()
    const left = { because: "signedOut", lost: 0, isCleaned: false }
    expect(tab.state()).toMatchObject({ account: null, left })
    expect(await tab.notes()).toEqual([])
    await tab.closeLeft()
    expect(tab.state().left).toEqual(left)

    vi.restoreAllMocks()
    tab.onStep(null)
    await tab.cleanLeft()
    expect(tab.state().left).toEqual({ ...left, isCleaned: true })
    expect(await readBrowserStorage()).not.toMatch(/Secret|L3|PC/)
    await tab.closeLeft()
    expect(tab.state().left).toBeNull()
  })

  it("is finished by the next page", async () => {
    refuse()
    await tab.signOut()
    vi.spyOn(console, "error").mockImplementation(() => {})
    tab.onStep(null)
    await tab.reload()
    expect([tab.account(), await tab.notes()]).toEqual([null, []])
    expect(await readBrowserStorage()).not.toMatch(/Secret|L3|PC/)
  })

  it("is not needed when only the other pages cannot be told", async () => {
    blockStorage("setItem")
    await tab.signOut()
    expect(tab.state().left).toMatchObject({ isCleaned: true })
    expect(await readBrowserStorage()).not.toMatch(/Secret|L3|PC/)
  })
})

describe("signed in with the box unticked", () => {
  it("leaves the storage of the browser as it was", async () => {
    const before = await readBrowserStorage()
    await tab.signIn("A", false)
    expect(tab.calendars()).toEqual([])
    expect(storage().keeps).toBe("nothing")
    await tab.join()
    await tab.addCalendar("mine", "M2")
    await tab.note("Algo", "TP")
    tab.actions().setPreferences({ sidebarOpen: false })
    expect(tab.calendars()).toEqual(["M2"])
    expect((await storage().read([])).queue).not.toEqual([])
    expect(await readBrowserStorage()).toBe(before)
    await tab.signOut()
    expect(tab.calendars()).toEqual([])
    await tab.closeLeft()
    expect([tab.calendars(), await tab.notes()]).toEqual([["L3"], ["PC"]])
    expect(await readBrowserStorage()).toBe(before)
  })
})

describe("what this browser held before the account", () => {
  /** An old block that was imported, then changed here. */
  beforeEach(async () => {
    const network = { rawTitle: "Réseaux", customTitle: null, note: "Old" }
    localStorage.setItem(
      LEGACY_STORAGE_KEY,
      JSON.stringify({ subjects: { réseaux: network } }),
    )
    await tab.reload()
    expect(await tab.notes()).toEqual(["Old"])
    await saveNote("Newer")
  })

  it("is not imported once more after a sign-in that is cancelled", async () => {
    await tab.signIn("A")
    await tab.signOut()
    await tab.closeLeft()
    expect(await tab.notes()).toEqual(["Newer"])
  })

  it("keeps the last classes of a calendar that the server no longer has", async () => {
    const miss = (token: string, day: number) =>
      tab
        .actions()
        .applySyncResults([], `2026-12-${day}T08:00:00.000Z`, [token])
    const isWhole = () =>
      vi.waitFor(() => {
        expect(workspace().calendars).toMatchObject([
          { token: "new", missingAt: "2026-12-16T08:00:00.000Z" },
        ])
        expect(workspace().eventCache.new?.events).toHaveLength(1)
      })
    await miss("one", 15)
    await tab.actions().replaceCalendar(workspace().calendars[0]!, {
      token: "new",
      name: "L3",
    })
    await miss("new", 16)
    await isWhole()
    await tab.signIn("A")
    await isWhole()
    await tab.signOut()
    await tab.closeLeft()
    await isWhole()
  })

  it("is changed by the next account only when it was added", async () => {
    await tab.signIn("A")
    await tab.joinWithoutAdding()
    await saveNote("Of A")
    await tab.signOut()
    await tab.signIn("B")
    expect(await tab.notes()).toEqual(["Newer"])
    await tab.join()
    await tab.signOut()
    await tab.closeLeft()
    expect(await readBrowserStorage()).not.toMatch(/Of A|Newer|Old/)
  })

  it("cannot come back after 30 days", async () => {
    await tab.signIn("A")
    await tab.joinWithoutAdding()
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + LATE })
    await tab.reload()
    expect(JSON.stringify(await readBefore())).not.toMatch(/Newer|Old|L3/)
    expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull()
  })

  it("is in memory when the browser has no database, and comes back", async () => {
    await tab.close()
    const open = vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new DOMException("blocked", "InvalidStateError")
    })
    tab = await openTab()
    expect(await tab.notes()).toEqual(["Old"])
    await tab.signIn("A")
    expect(storage().keeps).toBe("blocked")
    expect(await tab.notes()).toEqual(["Old"])
    await tab.signOut()
    await tab.closeLeft()
    expect(await tab.notes()).toEqual(["Old"])
    open.mockRestore()
  })
})

describe("a mark on a class that no account can know", () => {
  const long = makeEventData({ uid: "é".repeat(290), title: "Algo" })
  const mark = async () => {
    await vi.waitFor(() => expect(tab.calendars()).toContain("M1"))
    const calendar = workspace().calendars.find(({ name }) => name === "M1")
    return tab
      .actions()
      .setEventExamStatus(
        { ...long, calendarId: calendar!.id },
        true,
        "occurrence",
      )
  }
  const notInAccount = async () =>
    getNotInAccount((await storage().read([])).queue)
  beforeEach(async () => {
    await tab.actions().addCalendar(
      { token: "long", name: "M1" },
      {
        result: makeSynced("long", "M1", [long]),
        syncedAt: "2026-12-14T08:00:00.000Z",
      },
    )
  })

  it("counts among what a sign-out would lose, and says so when saved", async () => {
    await tab.signIn("A")
    await tab.join()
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

  it("stays when a download takes the place of what the account holds", async () => {
    await tab.signIn("A")
    await tab.join()
    await mark()
    const { records } = await storage().read("all")
    await tab.apply(
      { do: "erase", parts: ["records"] },
      ...records.map((record) => ({ do: "put" as const, ...record })),
    )
    expect(await notInAccount()).toMatchObject({ count: 1 })
    await tab.reload()
    expect(workspace().classMarks).toMatchObject([{ exam: "forced" }])
  })

  it("counts too when it was there before joining", async () => {
    await mark()
    await tab.signIn("A")
    expect((await notInAccount()).count).toBe(0)
    await tab.join()
    expect((await notInAccount()).count).toBe(1)
  })
})

describe("an event with a task, removed then put back", () => {
  it.each([true, false])(
    "are both in the account under new ids, kept: %s",
    async (keep) => {
      await tab.signIn("A", keep)
      await tab.join()
      const time = {
        startsAt: new Date("2026-12-14T08:30:00.000Z"),
        endsAt: new Date("2026-12-14T09:00:00.000Z"),
      }
      const event = await tab.actions().addPersonalEvent({
        title: "Dentiste",
        color: "#E91E63",
        time,
        location: null,
        description: null,
      })
      const task = await tab
        .actions()
        .addTask(
          { ...makeEventData(), personalId: event!.value },
          "Carte vitale",
        )
      expect(task).not.toBeNull()
      const { queue } = await storage().read([])
      await tab.apply({ do: "unqueue", ids: queue.map(({ id }) => id) })

      const removed = await tab.actions().removePersonalEvent(event!.value)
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
