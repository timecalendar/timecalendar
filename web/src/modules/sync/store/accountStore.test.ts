import "fake-indexeddb/auto"
import {
  type Edit,
  type LocalRecord,
  type OfferedText,
  type QueueEdit,
} from "@timecalendar/client-core/sync"
import { queueEdit } from "@timecalendar/client-core/sync/engine"
import { STORAGE_CASES } from "@timecalendar/client-core/sync/testing"
import { describe, expect, it, vi } from "vitest"
import { subjectKeyOf } from "../../calendar/business/longTitles"
import { markClass } from "../../calendar/store/classMarkEdits"
import { classMarkOf } from "../../calendar/store/workspaceRows"
import { ClosedCalendarError } from "../../calendar/store/storeErrors"
import { undoWork, writeWorkspace } from "../../calendar/store/workspaceWriter"
import { makeEventData } from "../../calendar/testing/workspace"
import {
  createMemoryBackend,
  type Backend,
  type WorkspaceBackend,
} from "../../calendar/store/workspaceBackend"
import { join, JOINED, offerOf } from "../testing/memory"
import { saveEdits } from "../testing/saveEdits"
import { openAccountDatabase } from "./accountDatabase"
import type { AccountRows } from "./accountRows"
import { type AccountStore, createAccountStore } from "./accountStore"

/** Rows whose table of the queue can refuse to be written, as on a full disk. */
function breakable(rows: Backend<AccountRows>, keeps: "device" | "nothing") {
  let isBroken = false
  return {
    failQueueWrites: (fails: boolean) => {
      isBroken = fails
      return Promise.resolve()
    },
    rows: {
      ...rows,
      transaction: (work) =>
        rows.transaction((tables) =>
          work({
            ...tables,
            save: (writes) => {
              if (!isBroken || !writes.has("queue")) return tables.save(writes)
              if (keeps === "nothing") throw new Error("Memory is full")
              // No database can write a function: the others are under way.
              const refused = { id: "refused", order: () => {} }
              return tables.save(
                new Map([
                  ...writes,
                  ["queue", new Map([["refused", refused]])],
                ]),
              )
            },
          }),
        ),
    } satisfies Backend<AccountRows>,
  }
}

const fail = () => {
  throw new Error("Not expected")
}
const OPEN = { key: "status", value: "open" }

async function openStorage(keeps: "device" | "nothing") {
  const name = `test-${crypto.randomUUID()}`
  const open = () =>
    keeps === "device"
      ? openAccountDatabase(name, fail, fail)
      : Promise.resolve(createMemoryBackend<AccountRows>())
  const { rows, failQueueWrites } = breakable(await open(), keeps)
  const { storage, workspace, begin } = createAccountStore(rows, {
    keeps,
    queueEdit,
  })
  await begin(new Map())
  // The cases start with an account that can be edited.
  await rows.transaction(({ save }) =>
    save(new Map([["state", new Map([["status", OPEN]])]])),
  )
  return {
    storage,
    workspace,
    save: (edits: readonly Edit[]) => saveEdits(workspace, edits),
    failQueueWrites,
    reopen: async () => {
      workspace.close()
      return createAccountStore(await open(), { keeps, queueEdit }).storage
    },
  }
}

describe.each(["device", "nothing"] as const)("a storage of %s", (keeps) => {
  it.each(STORAGE_CASES)("$name", async ({ run }) => {
    await expect(run(await openStorage(keeps))).resolves.toBeUndefined()
  })
})

describe("an edit that is under way when the page is done with the account", () => {
  const history = { key: "history", value: "kept" } as never
  const closeInTheMiddle = ({ workspace }: AccountStore) =>
    workspace.transaction(async (tables) => {
      workspace.close()
      await tables.save(new Map([["meta", new Map([["history", history]])]]))
    })

  it("is saved in a database", async () => {
    const name = `test-${crypto.randomUUID()}`
    const open = async () =>
      createAccountStore(await openAccountDatabase(name, fail, fail), {
        keeps: "device",
        queueEdit,
      })
    const store = await open()
    await store.begin(new Map())
    await join(store.storage)
    await closeInTheMiddle(store)
    const { workspace } = await open()
    expect(await workspace.transaction(({ all }) => all("meta"))).toEqual([
      history,
    ])
    workspace.close()
  })

  it("is not confirmed in memory, where it went with the page", async () => {
    const store = createAccountStore(createMemoryBackend<AccountRows>(), {
      keeps: "nothing",
      queueEdit,
    })
    await store.begin(new Map())
    await join(store.storage)
    await expect(closeInTheMiddle(store)).rejects.toThrow(ClosedCalendarError)
  })
})

const EVENT = "11111111-1111-4111-8111-111111111111"
const TIME = {
  startsAt: "2026-10-20T13:00:00Z",
  endsAt: "2026-10-20T13:30:00Z",
}
const event: LocalRecord = {
  kind: "personalEvent",
  record: EVENT,
  fields: { title: "Dentiste", color: "#2F6FED", time: TIME },
}
const taskOf = (record: string, owner: object): LocalRecord => ({
  kind: "task",
  record,
  fields: { owner, text: record, done: false, position: "V" } as never,
})

/** The two tabs of one browser, with an account that was joined. */
async function openTabs() {
  const name = `test-${crypto.randomUUID()}`
  const spy = vi.fn<QueueEdit>(queueEdit)
  const open = async () =>
    createAccountStore(await openAccountDatabase(name, fail, fail), {
      keeps: "device",
      queueEdit: spy,
    })
  const [one, two] = [await open(), await open()]
  await one.begin(new Map())
  const apply = async (
    ...operations: Parameters<typeof one.storage.apply>[0]
  ) => {
    const { revision } = await one.storage.read([])
    expect(await one.storage.apply(operations, revision)).toBe("applied")
  }
  await apply({ do: "remember", memory: JOINED })
  return { one, two, spy, apply }
}
/** The write of the screens: with an account, `writeWorkspace` asks for this. */
const screen = ({
  workspace,
}: Pick<AccountStore, "workspace">): WorkspaceBackend => ({
  ...workspace,
  account: { leavesNoTrace: false, check: () => {} },
})
const put = (record: LocalRecord) => ({ do: "put" as const, ...record })

describe("a sign-out while another tab edits", () => {
  it("erases nothing when an edit comes after the warning", async () => {
    const { one, two, apply } = await openTabs()
    await apply(put(event))
    const warned = await one.storage.read([])
    expect(warned.queue).toEqual([])
    await writeWorkspace(screen(two), (tx) =>
      tx.set("personalEvents", EVENT, { title: "Médecin" }),
    )
    const erase = [
      { do: "erase", parts: ["records", "queue", "memory"] },
    ] as const
    expect(await one.storage.apply(erase, warned.revision)).toBe("stale")
    const again = await one.storage.read("all")
    expect(again.records).toMatchObject([{ fields: { title: "Médecin" } }])
    expect(again.queue).toMatchObject([{ fields: ["title"] }])
    expect(await one.storage.apply(erase, again.revision)).toBe("applied")
    expect((await two.storage.read("all")).records).toEqual([])
  })
})

describe("an event deleted with its tasks", () => {
  it("is one edit, that also gets the tasks and their open offers", async () => {
    const { one, spy, apply } = await openTabs()
    const mine = taskOf("mine", { personalEvent: EVENT })
    const others = taskOf("others", { classId: "c-1" })
    const offer: OfferedText = {
      kind: "task",
      record: "gone",
      fields: { owner: { personalEvent: EVENT }, text: "Avant" },
      tasks: [],
      deletedHere: false,
      offeredAt: "2026-10-04T08:55:02.000Z",
      closed: false,
      restored: false,
    }
    await apply(put(event), put(mine), put(others), { do: "offer", offer })
    spy.mockClear()
    await writeWorkspace(screen(one), async (tx) => {
      // Whatever the order: a screen can remove the tasks first.
      await tx.remove("tasks", "mine")
      await tx.remove("personalEvents", EVENT)
    })
    expect(spy).toHaveBeenCalledTimes(1)
    const [edit, context] = spy.mock.calls[0]!
    expect(edit).toEqual({
      do: "delete",
      kind: "personalEvent",
      record: EVENT,
    })
    expect(context.records).toEqual([event, mine])
    expect(context.offers).toEqual([offer])
    const { records, offers, queue } = await one.storage.read("all")
    expect(records).toEqual([others])
    expect(queue).toMatchObject([
      { action: "delete", record: EVENT, fields: ["mine"] },
    ])
    expect(offers).toMatchObject([{ record: EVENT, deletedHere: true }])
  })
})

describe("a line written by a page that did not know `restored`", () => {
  it.each(["device", "nothing"] as const)(
    "is not restored, in %s",
    async (keeps) => {
      const rows =
        keeps === "device"
          ? await openAccountDatabase(`test-${crypto.randomUUID()}`, fail, fail)
          : createMemoryBackend<AccountRows>()
      const spy = vi.fn<QueueEdit>(queueEdit)
      const store = createAccountStore(rows, { keeps, queueEdit: spy })
      await store.begin(new Map())
      await join(store.storage)
      await store.storage.apply(
        [put(event)],
        (await store.storage.read([])).revision,
      )
      const { restored: _, ...old } = offerOf(EVENT, {
        kind: "personalEvent",
      }).offer
      const row = { key: JSON.stringify(["personalEvent", EVENT]), offer: old }
      await rows.transaction(({ save }) =>
        save(new Map([["offers", new Map([[row.key, row]])]])),
      )

      const { offers } = await store.storage.read([])
      expect(offers).toEqual([{ ...old, restored: false }])
      await writeWorkspace(screen(store), (tx) =>
        tx.set("personalEvents", EVENT, { title: "Médecin" }),
      )
      expect(spy.mock.calls[0]?.[1].offers).toEqual(offers)
    },
  )
})

describe("how many items are not in the account", () => {
  it("has the texts still offered, closed ones too, and each item once", async () => {
    const { one, apply } = await openTabs()
    const unsent = async () => (await one.readState()).unsent
    await apply(put(event))
    expect(await unsent()).toBe(0)
    const { kind, record, fields } = event
    const tasks = [taskOf("mine", { personalEvent: EVENT })]
    await apply(offerOf(record, { kind, fields, tasks }))
    expect(await unsent()).toBe(1)
    await apply(offerOf("closed", { closed: true }))
    expect(await unsent()).toBe(2)
    await writeWorkspace(screen(one), (tx) =>
      tx.set("personalEvents", EVENT, { title: "Médecin" }),
    )
    expect((await one.storage.read([])).queue).toHaveLength(1)
    expect(await unsent()).toBe(2)
    await apply({ do: "dropOffer", offer: { kind, record } })
    expect(await unsent()).toBe(2)
    await apply({ do: "dropOffer", offer: { kind: "task", record: "closed" } })
    expect(await unsent()).toBe(1)
  })

  it("has a text that was brought back once, as the item that waits", async () => {
    const { one, apply } = await openTabs()
    await apply(put(event))
    await writeWorkspace(screen(one), (tx) =>
      tx.set("personalEvents", EVENT, { title: "Médecin" }),
    )
    expect((await one.storage.read([])).queue).toHaveLength(1)
    await apply(offerOf("before", { closed: true, restored: true }))
    expect((await one.readState()).unsent).toBe(1)
  })

  it("has the item of a copy, although its text was brought back", async () => {
    const rows = createMemoryBackend<AccountRows>()
    const store = createAccountStore(rows, { keeps: "device", queueEdit })
    await store.begin(new Map())
    const { offer } = offerOf("mine", { closed: true, restored: true })
    const { kind, record, fields } = offer
    const key = JSON.stringify([kind, record])
    await rows.transaction(({ save }) =>
      save(
        new Map<string, Map<string, object>>([
          [
            "state",
            new Map([
              ["status", OPEN],
              ["ownCopy", { key: "ownCopy", value: "notAdded" }],
            ]),
          ],
          ["aside", new Map([[key, { key, kind, record, fields }]])],
          ["offers", new Map([[key, { key, offer }]])],
        ]) as never,
      ),
    )
    expect(await store.readState()).toMatchObject({ unsent: 1, aside: 1 })
  })

  it("gives back a series that was set aside, with its rule and its marks", async () => {
    const { one, apply } = await openTabs()
    const day = "2026-10-27"
    const mark = { date: { event: EVENT, day }, hidden: true }
    const repeat = { unit: "a rule that no version knows" }
    const { kind, record, fields } = event
    await apply(
      put({ kind, record, fields: { ...fields, repeat } }),
      put({ kind: "dateMark", record: "mark-1", fields: mark }),
      { do: "setAside", savedAt: "2026-10-20T13:00:00Z" },
      { do: "erase", parts: ["records"] },
    )
    const read = async () => {
      const rows = await one.readRows()
      return [rows.get("personalEvents"), rows.get("dateMarks")].map(
        (found) => [...found!.values()],
      )
    }
    expect(await read()).toEqual([[], []])
    await apply({ do: "putBack" })
    expect(await read()).toMatchObject([
      [{ id: EVENT, repeat }],
      [{ id: "mark-1", ...mark }],
    ])
    await one.clear()
    expect(await read()).toEqual([[], []])
  })

  // The next page can still say that another device won.
  it.each([
    ["alone", []],
    [
      "with its text brought back",
      [offerOf(EVENT, { kind: "personalEvent", closed: true, restored: true })],
    ],
  ])(
    "has an edit accepted before the last page came, %s",
    async (_, offers) => {
      const { one, apply } = await openTabs()
      await apply(put(event))
      const before = await one.readState()
      await apply(
        {
          do: "queue",
          row: {
            id: "accepted-row",
            kind: "personalEvent",
            record: EVENT,
            action: "create",
            fields: ["description"],
            at: null,
            seen: 0,
            replaces: [],
            accepted: JOINED.position + 1,
            refused: [],
          },
        },
        ...offers,
      )
      const state = await one.readState()
      expect(state.unsent).toBe(1)
      // A question that was open must ask again.
      expect(state.losing).not.toBe(before.losing)
      expect(state.losing).toContain("accepted-row")

      await apply({ do: "unqueue", ids: ["accepted-row"] })
      expect((await one.readState()).losing).not.toContain("accepted-row")
    },
  )
})

describe.each(["device", "nothing"] as const)(
  "two equal events that become one, in a storage of %s",
  (keeps) => {
    it("keep the task of the one that goes, with a new owner alone", async () => {
      const { storage } = await openStorage(keeps)
      const kept = { ...event, record: "kept" }
      const task = taskOf("mine", { personalEvent: EVENT })
      const fields = { ...task.fields, text: "Lire", done: true, position: "K" }
      const before = await storage.read([])
      await storage.apply(
        [put(event), put(kept), put({ ...task, fields })],
        before.revision,
      )
      const { revision } = await storage.read([])
      const owner = { personalEvent: "kept" }
      await storage.apply(
        [
          { do: "remove", kind: "personalEvent", record: EVENT },
          put({ ...task, fields: { owner } }),
        ],
        revision,
      )
      const { records } = await storage.read("all")
      const expected: LocalRecord[] = [
        kept,
        { ...task, fields: { ...fields, owner } },
      ]
      expect(records).toHaveLength(2)
      expect(new Map(records.map((one) => [one.record, one]))).toEqual(
        new Map(expected.map((one) => [one.record, one])),
      )
    })
  },
)

describe("a field of an event that no screen writes", () => {
  it("stays as it came when the event is edited here", async () => {
    const { one, apply } = await openTabs()
    const fields = { ...event.fields, exam: "yes", later: null }
    await apply(put({ ...event, fields }))
    const time = { start: "2026-10-21T13:00:00Z", end: "2026-10-21T14:00:00Z" }
    await writeWorkspace(screen(one), (tx) =>
      tx.set("personalEvents", EVENT, {
        title: "Médecin",
        time,
        location: "Lyon",
      }),
    )
    const { records, queue } = await one.storage.read("all")
    expect(records).toEqual([
      {
        ...event,
        fields: {
          ...fields,
          title: "Médecin",
          time: { startsAt: time.start, endsAt: time.end },
          location: "Lyon",
        },
      },
    ])
    expect(queue.flatMap((row) => row.fields)).toEqual([
      "title",
      "time",
      "location",
    ])
  })
})

describe("the copy of a class added to an old mark", () => {
  const { key, uid } = classMarkOf("class-1")
  const copy = {
    uid: "class-1",
    title: "Réseaux",
    start: "2026-10-12T06:00:00Z",
    end: "2026-10-12T08:00:00Z",
    calendars: ["a"],
  }
  const link = (title: string) =>
    ({ class: { ...copy, title } }) as { exam?: null }

  it("is a repair, and never takes the place of another copy", async () => {
    const { one, two } = await openTabs()
    await writeWorkspace(screen(one), (tx) =>
      tx.set("classMarks", key, { exam: "forced" }, { key, uid }),
    )
    await writeWorkspace(screen(one), (tx) =>
      tx.set("classMarks", key, link("Réseaux")),
    )
    await writeWorkspace(screen(two), (tx) =>
      tx.set("classMarks", key, link("Another class")),
    )
    const { records, queue } = await one.storage.read("all")
    expect(records).toMatchObject([{ fields: { exam: "yes", class: copy } }])
    expect(queue.map(({ fields, at }) => [fields, at === null])).toEqual([
      [["exam"], false],
      [["class"], true],
    ])
  })
})

describe("a storage that is full", () => {
  it.each(["device", "nothing"] as const)(
    "of %s keeps the account and lets the timetables go",
    async (keeps) => {
      const rows =
        keeps === "device"
          ? await openAccountDatabase(crypto.randomUUID(), fail, fail)
          : createMemoryBackend<AccountRows>()
      let isFull = false
      const { storage, workspace, begin } = createAccountStore(
        {
          ...rows,
          transaction: (work) =>
            rows.transaction((tables) =>
              work({
                ...tables,
                save: async (writes) => {
                  const present = await tables.all("timetables")
                  const rows = new Map<string, object | null>([
                    ...present.map((row) => [row.token, row] as const),
                    ...(writes.get("timetables") ?? []),
                  ])
                  if (isFull && rows.get("one"))
                    throw new DOMException("full", "QuotaExceededError")
                  await tables.save(writes)
                },
              }),
            ),
        },
        { keeps, queueEdit },
      )
      const timetables = [
        { token: "one", events: [], syncedAt: "" },
        { token: "missing", events: [], syncedAt: "" },
        { token: "again", events: [], syncedAt: "", ofReplaced: true },
      ]
      const calendar = {
        id: "calendar-1",
        token: "one",
        name: "L3",
        color: "#2F6FED",
        visible: true,
        position: 0,
      }
      const calendars = [
        calendar,
        { ...calendar, id: "calendar-2", token: "missing", missingAt: "2026" },
        { ...calendar, id: "calendar-3", token: "again" },
      ]
      /** The two that the server cannot send again. */
      const spared = [
        expect.objectContaining({ token: "again", ofReplaced: true }),
        expect.objectContaining({ token: "missing" }),
      ]
      const saved = async () => {
        const kept = await workspace.transaction(({ all }) => all("timetables"))
        return kept.toSorted((a, b) => (a.token < b.token ? -1 : 1))
      }
      isFull = true
      await begin(
        new Map<"calendars" | "timetables", Map<string, object>>([
          ["calendars", new Map(calendars.map((row) => [row.id, row]))],
          ["timetables", new Map(timetables.map((row) => [row.token, row]))],
        ]),
      )
      expect(await saved()).toEqual(spared)

      isFull = false
      await join(storage)
      await workspace.transaction(({ save }) =>
        save(new Map([["timetables", new Map([["one", timetables[0]!]])]])),
      )
      isFull = true
      const { revision, records } = await storage.read("all")
      expect(records.map(({ record }) => record)).toEqual(
        calendars.map(({ id }) => id),
      )
      expect(
        await storage.apply([{ do: "remember", memory: JOINED }], revision),
      ).toBe("applied")
      expect(await saved()).toEqual(spared)
    },
  )
})

describe("an undo", () => {
  it("removes the item that the edit added, whatever its other side", async () => {
    const { one } = await openTabs()
    const { changes } = await writeWorkspace(screen(one), (tx) =>
      tx.add("tasks", {
        id: "task-1",
        owner: EVENT,
        text: "Lire",
        done: false,
        position: "V",
      }),
    )
    await writeWorkspace(screen(one), undoWork(changes))
    expect((await one.storage.read("all")).records).toEqual([])
  })

  it("brings an event and its tasks back together, under new ids", async () => {
    const { one, apply } = await openTabs()
    const mine = taskOf("mine", { personalEvent: EVENT })
    await apply(put(event), put(mine))
    const { changes } = await writeWorkspace(screen(one), async (tx) => {
      await tx.set("personalEvents", EVENT, { title: "Médecin" })
      await tx.remove("personalEvents", EVENT)
      await tx.remove("tasks", "mine")
    })
    await writeWorkspace(screen(one), undoWork(changes))
    const { records, queue } = await one.storage.read("all")
    const back = records.find(({ kind }) => kind === "personalEvent")!
    const task = records.find(({ kind }) => kind === "task")!
    expect(records).toHaveLength(2)
    expect(back.fields).toEqual(event.fields)
    expect(task.fields).toEqual({
      ...mine.fields,
      owner: { personalEvent: back.record },
    })
    const deleted = queue.filter(({ action }) => action === "delete")
    expect(deleted.map(({ record }) => record)).toEqual([EVENT])
    expect([EVENT, "mine"]).not.toContain(back.record)
    expect([EVENT, "mine"]).not.toContain(task.record)
  })
})

describe("a mark on a class", () => {
  const { start, end } = {
    start: "2026-10-12T06:00:00Z",
    end: "2026-10-12T08:00:00Z",
  }
  const algo = {
    ...makeEventData({ uid: "algo-1", title: "Algo TD" }),
    start,
    end,
  }
  const event = { ...algo, calendarId: "calendar-1", calendarName: "L3" }

  /** Two tabs of an account whose calendar has one class. */
  async function openWithClass(
    before: (tab: AccountStore) => Promise<unknown> = () => Promise.resolve(),
  ) {
    const tabs = await openTabs()
    await before(tabs.one)
    await writeWorkspace(screen(tabs.one), async (tx) => {
      await tx.add("calendars", {
        id: "calendar-1",
        token: "one",
        name: "L3",
        color: "#2F6FED",
        visible: true,
        position: 0,
      })
      await tx.keep("timetables", {
        token: "one",
        events: [algo],
        syncedAt: "",
      })
    })
    return tabs
  }
  const marksIn = async ({ storage }: AccountStore) => {
    const { records, queue } = await storage.read("all")
    return {
      records: records.filter(({ kind }) => kind === "classMark"),
      queue: queue.filter(({ kind }) => kind === "classMark"),
    }
  }

  it.each([true, false])(
    "is cleared in the account when undone, sent before: %s",
    async (isSent) => {
      const { one, apply } = await openWithClass()
      const { changes } = await writeWorkspace(screen(one), (tx) =>
        markClass(tx, event, { hidden: true }),
      )
      const made = await marksIn(one)
      expect(made.records).toMatchObject([
        { fields: { hidden: true, class: { uid: "algo-1" } } },
      ])
      if (isSent)
        await apply({ do: "unqueue", ids: made.queue.map(({ id }) => id) })
      await writeWorkspace(screen(one), undoWork(changes))

      const undone = await marksIn(one)
      expect(undone.records).toMatchObject([
        { fields: { hidden: null, class: { uid: "algo-1" } } },
      ])
      expect(undone.queue.at(-1)).toMatchObject({
        action: "set",
        fields: ["hidden"],
      })
      expect(undone.queue.at(-1)!.at).not.toBeNull()
    },
  )

  it("known by its id alone gets the copy of its class once, as a repair", async () => {
    const mark = classMarkOf("algo-1")
    const { one, two } = await openWithClass((tab) =>
      writeWorkspace(screen(tab), (tx) =>
        tx.set("classMarks", mark.key, { exam: "forced" }, mark),
      ),
    )
    for (const tab of [one, two, one])
      await writeWorkspace(screen(tab), (tx) =>
        tx.set("calendars", "calendar-1", { color: "#C62828" }),
      )
    const { records, queue } = await marksIn(one)
    expect(records).toMatchObject([
      { record: mark.key, fields: { exam: "yes", class: { uid: "algo-1" } } },
    ])
    expect(queue.map(({ fields, at }) => [fields, at === null])).toEqual([
      [["exam"], false],
      [["class"], true],
    ])
  })

  it("with an older mark that gets its copy keeps the newer choice", async () => {
    const mark = classMarkOf("algo-1")
    const { one } = await openWithClass()
    await writeWorkspace(screen(one), (tx) =>
      markClass(tx, event, { exam: "dismissed" }),
    )
    // It comes from a phone that did not link it.
    await writeWorkspace(screen(one), (tx) =>
      tx.set("classMarks", mark.key, { exam: "forced" }, mark),
    )
    await writeWorkspace(screen(one), (tx) => tx.all("classMarks"))
    const { records, queue } = await marksIn(one)
    expect(new Set(records.map(({ fields }) => fields.exam))).toEqual(
      new Set(["no", "yes"]),
    )
    expect(queue.filter(({ fields }) => fields.includes("exam"))).toHaveLength(
      2,
    )
  })

  it("whose key is only of this browser is shown here and never sent", async () => {
    const mark = classMarkOf("é".repeat(290))
    expect(mark.key).toMatch(/^id:/)
    const { one, apply } = await openTabs()
    await writeWorkspace(screen(one), (tx) =>
      tx.set("classMarks", mark.key, { exam: "forced" }, mark),
    )
    await apply({ do: "remember", memory: { ...JOINED, position: 13 } })
    const { records, queue } = await marksIn(one)
    expect(records).toEqual([])
    // A refused edit is never sent, and counts in the warning of a sign-out.
    expect(queue).toMatchObject([
      { action: "create", refused: [{ field: null, reason: "too_long" }] },
    ])
    expect(
      await one.workspace.transaction(({ all }) => all("classMarks")),
    ).toEqual([{ ...mark, exam: "forced" }])
  })
})

describe("a subject under a cut title", () => {
  const whole = `${"Groupe ".repeat(50)}A`
  const cut = `${whole.slice(0, 299)}…`
  const token = "token-one"
  const key = subjectKeyOf(cut)
  const events = [makeEventData({ uid: "1", title: whole })]
  const syncedAt = "2026-12-14T08:00:00.000Z"
  const openWithNote = async () => {
    const { one } = await openTabs()
    await writeWorkspace(screen(one), async (tx) => {
      await tx.add("calendars", {
        id: "calendar-1",
        token,
        name: "L3",
        color: "#2F6FED",
        visible: true,
        position: 0,
      })
      await tx.set("subjects", key, { rawTitle: cut, note: "PC" }, { key })
    })
    const { queue } = await one.storage.read([])
    return { one, before: queue }
  }

  it("is copied under the whole one as a repair", async () => {
    const { one, before } = await openWithNote()
    await writeWorkspace(screen(one), (tx) =>
      tx.keep("timetables", { token, syncedAt, events }),
    )
    const { queue, records } = await one.storage.read("all")
    const added = queue.slice(before.length)
    expect(added).toMatchObject([{ kind: "subject", action: "create" }])
    expect(added.map(({ at }) => at)).toEqual([null])
    expect(
      records.find(({ fields }) => fields.rawTitle === whole),
    ).toMatchObject({ kind: "subject", fields: { note: "PC" } })
  })

  it("is copied from a timetable that this page only shows", async () => {
    const { one, before } = await openWithNote()
    const held = () => ({ [token]: { syncedAt, events } })
    const added = async () =>
      (await one.storage.read([])).queue.slice(before.length)
    await writeWorkspace(screen(one), () => Promise.resolve(), { held })
    expect(await added()).toMatchObject([{ action: "create", at: null }])

    // What the student does to the copy is an edit, with its time.
    await writeWorkspace(
      screen(one),
      (tx) => tx.set("subjects", subjectKeyOf(whole), { note: "TD" }),
      { held },
    )
    expect(await added()).toMatchObject([
      { action: "create", at: null },
      { action: "set", fields: ["note"], at: expect.any(String) as string },
    ])
  })
})

describe("read-only transactions on an account database", () => {
  it("reads status, summary and storage snapshots in readonly mode without full-table scans", async () => {
    const store = createAccountStore(
      await openAccountDatabase(`ro-${crypto.randomUUID()}`, fail, fail),
      { keeps: "device", queueEdit },
    )
    try {
      await store.begin(new Map())
      await join(store.storage)

      const seen: { op: "get" | "getAll"; mode: string; stores: string[] }[] =
        []
      const origGet = Reflect.get(IDBObjectStore.prototype, "get") as (
        this: IDBObjectStore,
        query: IDBValidKey | IDBKeyRange,
      ) => IDBRequest
      const origGetAll = Reflect.get(IDBObjectStore.prototype, "getAll") as (
        this: IDBObjectStore,
      ) => IDBRequest<unknown[]>
      vi.spyOn(IDBObjectStore.prototype, "get").mockImplementation(function (
        this: IDBObjectStore,
        query: IDBValidKey | IDBKeyRange,
      ) {
        seen.push({
          op: "get",
          mode: this.transaction.mode,
          stores: [...this.transaction.objectStoreNames],
        })
        return origGet.call(this, query)
      })
      vi.spyOn(IDBObjectStore.prototype, "getAll").mockImplementation(function (
        this: IDBObjectStore,
      ) {
        seen.push({
          op: "getAll",
          mode: this.transaction.mode,
          stores: [...this.transaction.objectStoreNames],
        })
        return origGetAll.call(this)
      })

      expect(await store.readStatus()).toBe("open")
      expect(seen).toEqual([{ op: "get", mode: "readonly", stores: ["state"] }])

      seen.length = 0
      expect((await store.readSummary()).status).toBe("open")
      expect(seen).toEqual([
        { op: "getAll", mode: "readonly", stores: ["state"] },
      ])

      seen.length = 0
      expect((await store.storage.read([])).memory).not.toBeNull()
      expect(seen.every((entry) => entry.mode === "readonly")).toBe(true)
      expect(
        seen.every(
          (entry) => entry.stores.toSorted().join(",") === "offers,queue,state",
        ),
      ).toBe(true)
    } finally {
      vi.restoreAllMocks()
      store.close()
    }
  })
})
