import "fake-indexeddb/auto"
import {
  type AnyChange,
  type Fields,
  type SyncNetwork,
  SYNC_FORMAT,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import {
  createSyncClient,
  queueEdit,
} from "@timecalendar/client-core/sync/engine"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"
import { describe, expect, it } from "vitest"
import { createModel } from "../../../../../client-core/test/sync/simulator/server"
import type { WorkspaceBackend } from "../../calendar/store/workspaceBackend"
import { removePersonalEvent } from "../../calendar/store/workspaceEdits"
import type { PersonalEventRow } from "../../calendar/store/workspaceRows"
import {
  undoWork,
  type WorkspaceWork,
  writeWorkspace,
} from "../../calendar/store/workspaceWriter"
import { openAccountDatabase } from "./accountDatabase"
import { createAccountStore } from "./accountStore"

// What a browser writes by itself, and what the student types in the same item.
// One date of a series is such an item: every device gives it the same id, and
// its first copy says what the series says. The databases, the write functions
// and the engine are the real ones, and the server is in memory.

const { person } = IDENTITIES.google
const TABLE = "personalEvents"
const ID = "date-1"
const at = (hour: number) => {
  const time = (value: number) =>
    `2027-01-12T${String(value).padStart(2, "0")}:00:00Z`
  return { start: time(hour), end: time(hour + 1) }
}
const COPY: PersonalEventRow = {
  id: ID,
  title: "Judo",
  color: "#112233",
  time: at(8),
}
const inAccount = ({ start, end }: { start: string; end: string }) => ({
  startsAt: start,
  endsAt: end,
})

function read<T>(given: { answer: T } | { error: string }) {
  if ("error" in given) throw new Error(`The server says ${given.error}`)
  return { status: "ok", answer: given.answer } as const
}

const byRecord = (a: { record: string }, b: { record: string }) =>
  a.record < b.record ? -1 : 1

function openServer() {
  let now = Date.parse("2027-01-10T08:00:00Z")
  const model = createModel({
    now: () => now,
    newId: () => crypto.randomUUID(),
    pageSize: 50,
  })
  const sent: AnyChange[] = []
  let isAnswerLost = false
  const network: SyncNetwork = {
    sync: (request) => {
      sent.push(...request.changes)
      const answer = read(model.sync(person, request))
      return Promise.resolve(
        isAnswerLost ? ({ status: "none", isOffline: true } as const) : answer,
      )
    },
    readAccount: () => Promise.resolve(read(model.readAccount(person))),
    startAccount: (request) =>
      Promise.resolve(read(model.startAccount(person, request))),
    matchCalendars: (request) =>
      Promise.resolve(read(model.matchCalendars(person, request))),
  }
  const clock = () => new Date(now).toISOString()

  /** Another browser of this student, with its own database. */
  async function openBrowser() {
    const fail = () => {
      throw new Error("Not expected")
    }
    const database = `test-${crypto.randomUUID()}`
    const store = createAccountStore(
      await openAccountDatabase(database, fail, fail),
      { keeps: "device", queueEdit, now: clock },
    )
    await store.begin(new Map())
    const client = createSyncClient({
      storage: store.storage,
      network,
      platform: {
        now: () => now,
        newId: () => crypto.randomUUID(),
        random: () => 0.5,
      },
      server: "https://api.example.org",
      whenDeleted: "removeData",
      format: SYNC_FORMAT,
      compare,
    })
    await client.start()
    let step = await client.beginJoin(IDENTITIES.google)
    if (step.step === "ask") step = await client.answerJoin("add")
    expect(step.step).toBe("done")
    await client.syncNow()
    const screen: WorkspaceBackend = {
      ...store.workspace,
      account: { leavesNoTrace: false, check: () => {} },
    }
    const readFields = async () =>
      (await store.storage.read("all")).records.map(({ record, fields }) => ({
        record,
        fields,
      }))
    return {
      client,
      storage: store.storage,
      /** A minute later than all before, and sent at the next turn only. */
      write: (work: WorkspaceWork<void>) => {
        now += 60_000
        return writeWorkspace(screen, work)
      },
      readFields,
    }
  }
  type Browser = Awaited<ReturnType<typeof openBrowser>>
  return {
    openBrowser,
    sent,
    /** The account takes what waits there, and the browser does not hear of it. */
    loseAnswer: async (browser: Browser) => {
      isAnswerLost = true
      await browser.client.syncNow()
      isAnswerLost = false
    },
    /** What each one shows in the end, which is what the account has. */
    settle: async (browsers: readonly Browser[]) => {
      for (const browser of browsers) await browser.client.syncNow()
      const shown = model
        .read(person)
        .map(({ record, fields }) => ({ record, fields }))
        .toSorted(byRecord)
      for (const browser of browsers)
        expect((await browser.readFields()).toSorted(byRecord)).toEqual(shown)
      return shown
    },
  }
}

const queueIn = async ({
  storage,
}: Pick<
  Awaited<ReturnType<ReturnType<typeof openServer>["openBrowser"]>>,
  "storage"
>) =>
  (await storage.read([])).queue.map(({ action, fields, at: time }) => [
    action,
    fields.toSorted().join(),
    time === null ? "repair" : "typed",
  ])

describe("an item that the browser makes by itself", () => {
  it("is sent apart from what the student types in it", async () => {
    const { openBrowser } = openServer()
    const browser = await openBrowser()
    await browser.write(async (tx) => {
      await tx.fill(TABLE, COPY)
      await tx.set(TABLE, ID, { title: "Judo, belt" })
    })
    expect(await queueIn(browser)).toEqual([
      ["create", "color,time,title", "repair"],
      ["set", "title", "typed"],
    ])
  })

  it("stays when the student takes back what they typed in it", async () => {
    const { openBrowser } = openServer()
    const browser = await openBrowser()
    const { changes } = await browser.write(async (tx) => {
      await tx.fill(TABLE, COPY)
      await tx.set(TABLE, ID, { title: "Judo, belt" })
    })
    await browser.write(undoWork(changes))
    const { time, id: _, ...others } = COPY
    expect(await browser.readFields()).toEqual([
      { record: ID, fields: { ...others, time: inAccount(time) } },
    ])
  })

  it("only gets the fields that it never had when it is here", async () => {
    const { openBrowser } = openServer()
    const browser = await openBrowser()
    await browser.write((tx) =>
      tx.add(TABLE, { ...COPY, title: "Mine", description: null }),
    )
    await browser.client.syncNow()
    const { changes } = await browser.write((tx) =>
      tx.fill(TABLE, { ...COPY, description: "Copy", location: "Dojo" }),
    )
    expect(changes).toEqual([])
    expect(await queueIn(browser)).toEqual([["set", "location", "repair"]])
    expect(await browser.readFields()).toMatchObject([
      { fields: { title: "Mine", description: null, location: "Dojo" } },
    ])
  })
})

describe("a field that the browser fills", () => {
  it("has its value from then on, also an empty one", async () => {
    const { openBrowser, settle } = openServer()
    const browser = await openBrowser()
    await browser.write((tx) => tx.add(TABLE, COPY))
    await browser.client.syncNow()
    const fill = (location: string | null) =>
      browser.write((tx) => tx.fill(TABLE, { ...COPY, location }))
    await fill(null)
    await fill("Gym")
    expect(await queueIn(browser)).toEqual([["set", "location", "repair"]])
    expect(await settle([browser])).toMatchObject([
      { fields: { location: null } },
    ])
  })

  it.each([
    { done: true, position: "A" },
    // What a screen shows of a task that says neither.
    { done: false, position: "" },
  ])("is one that a task does not have, though it shows %o", async (fields) => {
    const { openBrowser } = openServer()
    const browser = await openBrowser()
    const { storage, write, readFields } = browser
    const { revision } = await storage.read([])
    const known = { owner: { personalEvent: ID }, text: "Buy a belt" }
    const task = { kind: "task", record: "task-1", fields: known } as const
    expect(await storage.apply([{ do: "put", ...task }], revision)).toBe(
      "applied",
    )
    const filled = { id: "task-1", owner: ID, text: "Another", ...fields }
    await write((tx) => tx.fill("tasks", filled))
    // Then it has them.
    await write((tx) =>
      tx.fill("tasks", { ...filled, done: !fields.done, position: "B" }),
    )
    expect(await readFields()).toEqual([
      { record: "task-1", fields: { ...known, ...fields } },
    ])
    expect(await queueIn(browser)).toEqual([
      ["set", "done", "repair"],
      ["set", "position", "repair"],
    ])
  })
})

describe("an event that was deleted", () => {
  const TASK = {
    id: "task-1",
    owner: ID,
    text: "Buy a belt",
    done: false,
    position: "A",
  }
  const remove: WorkspaceWork<void> = async (tx) => {
    await tx.remove("tasks", TASK.id)
    await tx.remove(TABLE, ID)
  }

  it("is not made again under its id while its deletion waits", async () => {
    const { openBrowser, settle } = openServer()
    const browser = await openBrowser()
    await browser.write(async (tx) => {
      await tx.fill(TABLE, COPY)
      await tx.add("tasks", TASK)
    })
    const before = await settle([browser])
    // Nothing of the write is saved, and the deletion still goes to the account.
    await expect(
      browser.write(async (tx) => {
        await remove(tx)
        await tx.fill(TABLE, COPY)
      }),
    ).rejects.toThrow("deleted")
    expect(await browser.readFields()).toEqual(before)
    await browser.write(remove)
    await expect(
      browser.write(async (tx) => {
        await tx.add(TABLE, { ...COPY, id: "other" })
        await tx.fill(TABLE, COPY)
      }),
    ).rejects.toThrow("deleted")
    expect(await browser.readFields()).toEqual([])
    expect(await settle([browser])).toEqual([])
  })
})

describe("a task that moved to another event before the browser sent anything", () => {
  const TASK = { id: "task-1", text: "Shoes", done: false, position: "A" }
  const moveTo =
    (event: string, id = TASK.id): WorkspaceWork<void> =>
    (tx) =>
      tx.set("tasks", id, { owner: event })
  const removeEvent =
    (event: string): WorkspaceWork<void> =>
    async (tx) => {
      await removePersonalEvent(event)(tx)
    }

  async function begin() {
    const { openBrowser, loseAnswer, settle } = openServer()
    const browser = await openBrowser()
    await browser.write(async (tx) => {
      for (const id of ["basket", "match", "party"])
        await tx.add(TABLE, { ...COPY, id, title: id })
      await tx.add("tasks", { ...TASK, owner: "basket" })
    })
    await browser.client.syncNow()
    return {
      browser,
      loseAnswer: () => loseAnswer(browser),
      /** Each task of the account in the end, with the title of its event. */
      settle: async () => {
        const shown = await settle([browser])
        return shown
          .filter(({ fields }) => fields?.text !== undefined)
          .map(({ fields }) => {
            const { personalEvent } = (fields?.owner ?? {}) as Fields
            const event = shown.find(({ record }) => record === personalEvent)
            return [fields?.text, event?.fields?.title]
          })
      },
    }
  }

  it("goes with the event where it is now, also in the account", async () => {
    const { browser, settle } = await begin()
    await browser.write(moveTo("match"))
    await browser.write(removeEvent("match"))
    expect(await settle()).toEqual([])
  })

  it("comes back once when the student takes this deletion back", async () => {
    const { browser, settle } = await begin()
    await browser.write(moveTo("match"))
    const { changes } = await browser.write(removeEvent("match"))
    await browser.write(undoWork(changes))
    expect(await settle()).toEqual([["Shoes", "match"]])
  })

  it("goes with the event too when the answer to its creation was lost", async () => {
    const { browser, loseAnswer, settle } = await begin()
    await browser.write((tx) =>
      tx.add("tasks", { ...TASK, id: "task-2", text: "Ball", owner: "basket" }),
    )
    await loseAnswer()
    await browser.write(moveTo("match", "task-2"))
    await browser.write(removeEvent("match"))
    expect(await settle()).toEqual([["Shoes", "basket"]])
  })

  it("stays on the last event when the one that it left is deleted in between", async () => {
    const { browser, settle } = await begin()
    await browser.write(moveTo("match"))
    await browser.write(removeEvent("basket"))
    await browser.write(moveTo("party"))
    await browser.write(removeEvent("match"))
    expect(await settle()).toEqual([["Shoes", "party"]])
  })

  it("is offered back when its move is undone after another tab deleted its event", async () => {
    const { browser, settle } = await begin()
    const { changes } = await browser.write(moveTo("match"))
    await browser.client.syncNow()
    await browser.write(removeEvent("basket"))
    await browser.write(undoWork(changes))
    // The account has no task on a deleted event, and the browser keeps its text.
    expect(await settle()).toEqual([])
    const { offers } = await browser.storage.read("all")
    expect(offers).toMatchObject([
      { fields: { text: "Shoes" }, closed: false, restored: false },
    ])
  })
})

describe("a value that only follows the series", () => {
  const typed: WorkspaceWork<void> = (tx) =>
    tx.set(TABLE, ID, { title: "Judo, belt" })
  const followed: WorkspaceWork<void> = (tx) =>
    tx.repair(TABLE, ID, { title: "Judo 2", color: "#445566" })

  it.each([
    { when: "before", works: [typed, followed], behind: "Judo" },
    { when: "after", works: [followed, typed], behind: "Judo 2" },
  ])(
    "gives way to what the student types $when it in the same write",
    async ({ works, behind }) => {
      const { openBrowser, settle } = openServer()
      const browser = await openBrowser()
      await browser.write((tx) => tx.add(TABLE, COPY))
      await browser.client.syncNow()
      const { changes } = await browser.write(async (tx) => {
        for (const work of works) await work(tx)
        await tx.repair(TABLE, "missing", { title: "Judo 2" })
      })
      expect(await queueIn(browser)).toEqual([
        ["set", "color", "repair"],
        ["set", "title", "typed"],
      ])
      const color = "#445566"
      expect(await settle([browser])).toMatchObject([
        { fields: { title: "Judo, belt", color } },
      ])
      // Only what the student did.
      await browser.write(undoWork(changes))
      expect(await settle([browser])).toMatchObject([
        { fields: { title: behind, color } },
      ])
    },
  )

  it("writes nothing when it is there already", async () => {
    const { openBrowser } = openServer()
    const browser = await openBrowser()
    await browser.write((tx) => tx.add(TABLE, COPY))
    const { revision } = await browser.storage.read([])
    const { title, time } = COPY
    await browser.write((tx) => tx.repair(TABLE, ID, { title, time }))
    expect(await browser.storage.read([])).toMatchObject({ revision })
  })
})

describe("two browsers on the same date", () => {
  it("keep the title of one and the hour of the other", async () => {
    const { openBrowser, settle, sent } = openServer()
    const [one, other] = [await openBrowser(), await openBrowser()]
    await one.write(async (tx) => {
      await tx.fill(TABLE, COPY)
      await tx.set(TABLE, ID, { title: "Judo, belt" })
    })
    await other.write(async (tx) => {
      await tx.fill(TABLE, COPY)
      await tx.set(TABLE, ID, { time: at(14) })
    })
    const fields = { title: "Judo, belt", time: inAccount(at(14)) }
    expect(await settle([one, other, one])).toMatchObject([
      { record: ID, fields },
    ])
    // A repair says nothing of when. What has a time names only what was typed.
    expect(
      sent.map((change) => [
        change.at === null ? "repair" : "typed",
        change.set,
      ]),
    ).toEqual([
      ["repair", expect.objectContaining({ time: inAccount(at(8)) })],
      ["typed", { title: "Judo, belt" }],
      ["repair", expect.objectContaining({ title: "Judo" })],
      ["typed", { time: inAccount(at(14)) }],
    ])
  })

  it.each(["first", "last"] as const)(
    "keep what was typed when the repair of the other one arrives %s",
    async (when) => {
      for (const isThere of [false, true]) {
        const { openBrowser, settle } = openServer()
        const [typing, repairing] = [await openBrowser(), await openBrowser()]
        if (isThere) {
          await typing.write((tx) => tx.fill(TABLE, COPY))
          await settle([typing, repairing])
        }
        await typing.write(async (tx) => {
          await tx.fill(TABLE, COPY)
          await tx.set(TABLE, ID, { title: "Judo, belt" })
        })
        await repairing.write((tx) =>
          isThere
            ? tx.repair(TABLE, ID, { title: "Judo 2", time: at(14) })
            : tx.fill(TABLE, COPY),
        )
        const time = inAccount(at(isThere ? 14 : 8))
        expect(
          await settle(
            when === "first"
              ? [repairing, typing, repairing]
              : [typing, repairing, typing],
          ),
        ).toMatchObject([{ fields: { title: "Judo, belt", time } }])
      }
    },
  )
})

// The phone had this fault: an event that the account sent back lost what the
// app keeps without showing it. Here the undo always makes a new item, whole.
it("loses nothing of a deleted event that the account sent back meanwhile", async () => {
  const { openBrowser } = openServer()
  const { storage, write, readFields } = await openBrowser()
  const known: Fields = {
    title: "Judo",
    color: "#112233",
    time: inAccount(at(8)),
  }
  const hidden: Fields = {
    partOf: { event: "event-0", day: "2027-01-12" },
    repeat: null,
    seats: { row: "B" },
  }
  const put = async (fields: Fields) => {
    const { revision } = await storage.read([])
    const event = {
      do: "put",
      kind: "personalEvent",
      record: ID,
      fields,
    } as const
    expect(await storage.apply([event], revision)).toBe("applied")
  }
  await put({ ...known, ...hidden })
  const { changes } = await write((tx) => tx.remove(TABLE, ID))
  await put(known)
  await write(undoWork(changes))
  const [sentBack, ...others] = (await readFields()).toSorted((a) =>
    a.record === ID ? -1 : 1,
  )
  expect(sentBack).toEqual({ record: ID, fields: known })
  expect(others).toEqual([
    { record: expect.any(String) as string, fields: { ...known, ...hidden } },
  ])
})
