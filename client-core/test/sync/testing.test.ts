import { describe, expect, it, vi } from "vitest"
import type {
  Edit,
  QueueEdit,
  QueueRow,
  SyncStatus,
} from "../../src/sync/contract"
import {
  createMemoryStorage,
  createStandInClient,
  DIFFERENCES,
  IDENTITIES,
  NOT_IN_ACCOUNT,
  OFFERS,
  REFUSED,
  SHEETS,
  STATES,
  STORAGE_CASES,
} from "../../src/sync/testing"
import { queueEdit as engineQueueEdit } from "../../src/sync/engine"

/** A storage in memory as `STORAGE_CASES` need it, closed and opened again. */
function openStorage(
  keeps: "device" | "nothing",
  queueEdit: QueueEdit = engineQueueEdit,
) {
  let isFailing = false
  const storage = createMemoryStorage({
    keeps,
    queueEdit,
    newId: () => crypto.randomUUID(),
    beforeWrite: (operation) => {
      if (isFailing && operation.do === "queue") throw new Error("Disk full")
    },
  })
  return {
    storage,
    save: storage.save,
    failQueueWrites: (fails: boolean) => {
      isFailing = fails
      return Promise.resolve()
    },
    reopen: () => Promise.resolve(storage),
  }
}

const failuresOf = async (open: () => ReturnType<typeof openStorage>) => {
  const failed: string[] = []
  for (const { name, run } of STORAGE_CASES)
    await run(open()).catch(() => failed.push(name))
  return failed
}

describe("the storage in memory", () => {
  it.each(STORAGE_CASES)("$name", async ({ run }) => {
    await expect(run(openStorage("nothing"))).resolves.toBeUndefined()
    await expect(run(openStorage("device"))).resolves.toBeUndefined()
  })

  it("writes the rows of an edit with the edit", async () => {
    const row: QueueRow = {
      kind: "task",
      record: "a",
      id: "1",
      action: "set",
      fields: ["done"],
      at: "2026-10-04T08:55:02Z",
      seen: 0,
      replaces: [],
      accepted: null,
      refused: [],
    }
    const queueEdit = vi.fn(() => [{ do: "queue" as const, row }])
    const storage = createMemoryStorage({
      queueEdit,
      now: () => "2026-10-04T08:55:02Z",
      newId: () => "1",
    })
    const edit = { do: "change", kind: "task", record: "a" } as const
    await storage.save([{ ...edit, fields: { done: true } }])
    await storage.save([{ ...edit, fields: { done: false } }])
    expect(queueEdit).toHaveBeenLastCalledWith(
      { ...edit, fields: { done: false } },
      expect.objectContaining({ memory: null, rows: [row] }),
    )
    const { queue, records } = await storage.read("all")
    expect(queue).toEqual([row])
    expect(records).toEqual([
      { kind: "task", record: "a", fields: { done: false } },
    ])
  })
})

describe("the cases of a storage", () => {
  it("fail for a storage that never queues an edit", async () => {
    const failed = await failuresOf(() => openStorage("nothing", () => []))
    expect(failed).toEqual(
      expect.arrayContaining([
        "saves an edit and its row together, or neither",
        "queues a new item as one row, and a later edit as its own",
      ]),
    )
  })

  it("fail for a storage that says it keeps, and loses everything", async () => {
    const failed = await failuresOf(() => ({
      ...openStorage("device"),
      reopen: () => Promise.resolve(openStorage("device").storage),
    }))
    expect(failed).toEqual([
      "finds everything again once reopened, when it keeps anything",
    ])
  })
})

describe("the cases of a write function", () => {
  const firstFieldOnly = (edit: Edit): Edit =>
    edit.do === "change"
      ? {
          ...edit,
          fields: Object.fromEntries(Object.entries(edit.fields).slice(0, 1)),
        }
      : edit

  it("fail when both rows are queued but one value is saved", async () => {
    const failed = await failuresOf(() => {
      const whole = new Map<Edit, Edit>()
      const opened = openStorage("nothing", (edit, context) =>
        engineQueueEdit(whole.get(edit) ?? edit, context),
      )
      const save = (edits: readonly Edit[]) =>
        opened.save(
          edits.map((edit) => {
            const saved = firstFieldOnly(edit)
            whole.set(saved, edit)
            return saved
          }),
        )
      return { ...opened, save }
    })
    expect(failed).toEqual([
      "queues one row for each field, and replaces the one that waits",
    ])
  })

  it("fail when only the first edit of a list is saved", async () => {
    const failed = await failuresOf(() => {
      const opened = openStorage("nothing")
      const save = (edits: readonly Edit[]) => opened.save(edits.slice(0, 1))
      return { ...opened, save }
    })
    expect(failed).toEqual([
      "tells what the device makes from what the student types in it",
      "gives no time to a value that the device changes by itself",
      "makes nothing by itself under the id of an item whose deletion waits",
      "saves every edit of one action, in order, with its rows",
    ])
  })

  it("fail when what the device writes by itself is given as typed", async () => {
    const failed = await failuresOf(() =>
      openStorage("nothing", (edit, context) =>
        engineQueueEdit(
          edit.do === "delete" ? edit : { ...edit, isRepair: undefined },
          context,
        ),
      ),
    )
    expect(failed).toEqual([
      "tells what the device makes from what the student types in it",
      "gives no time to a value that the device changes by itself",
      "makes nothing by itself under the id of an item whose deletion waits",
    ])
  })

  it("fail when the open offers are not given to the engine", async () => {
    const failed = await failuresOf(() =>
      openStorage("nothing", (edit, context) =>
        engineQueueEdit(edit, { ...context, offers: [] }),
      ),
    )
    expect(failed).toEqual([
      "turns the open offer of a task into the one of its event, deleted here",
    ])
  })
})

describe("the stand-in client", () => {
  const statuses = Object.keys(STATES) as SyncStatus[]

  it("starts signed out", () => {
    expect(createStandInClient().getState().status).toBe("signedOut")
  })

  it("goes through every state, and tells the screens", () => {
    const client = createStandInClient()
    const seen: SyncStatus[] = []
    const stop = client.subscribe(() => seen.push(client.getState().status))
    for (const status of statuses) client.show({ state: STATES[status] })
    expect(seen).toEqual(statuses)
    for (const status of statuses) expect(STATES[status].status).toBe(status)
    stop()
    client.show({ state: STATES.offline })
    expect(seen).toHaveLength(statuses.length)
  })

  it("keeps the same state object until something changes", () => {
    const client = createStandInClient({ state: STATES.waiting })
    expect(client.getState()).toBe(client.getState())
  })

  it("shows the joining sheet, then the values that differed", async () => {
    const result = { contents: SHEETS.full.inAccount, differences: DIFFERENCES }
    const client = createStandInClient({
      state: STATES.joining,
      joinStep: { step: "ask", sheet: SHEETS.full },
      joinResult: result,
    })
    expect(await client.beginJoin(IDENTITIES.apple)).toEqual({
      step: "ask",
      sheet: SHEETS.full,
    })
    expect(await client.answerJoin("add")).toEqual({ step: "done", result })
    expect(client.calls).toEqual([
      ["beginJoin", IDENTITIES.apple],
      ["answerJoin", "add"],
    ])
    await client.cancelJoin()
    expect(client.getState().status).toBe("signedOut")
  })

  it("signs out, and keeps the way back to the data set aside", async () => {
    const setAside = { savedAt: "2026-03-12T07:30:00Z" }
    const client = createStandInClient({
      state: { ...STATES.upToDate, setAside },
      notInAccount: NOT_IN_ACCOUNT,
    })
    const { count, revision } = await client.prepareSignOut()
    expect(count).toBe(3)
    expect(await client.signOut("keep")).toEqual({ step: "done" })
    expect(client.getState()).toEqual({ ...STATES.signedOut, setAside })
    expect(await client.putBack(revision)).toEqual({ step: "done" })
    expect(client.getState()).toEqual(STATES.signedOut)
  })

  it("asks again before erasing what the sheet did not show", async () => {
    const client = createStandInClient({ state: STATES.upToDate })
    const { revision } = await client.prepareSignOut()
    client.show({ notInAccount: NOT_IN_ACCOUNT })
    const asked = await client.signOut("remove", revision)
    expect(asked).toMatchObject({
      step: "ask",
      list: { ...NOT_IN_ACCOUNT, offered: [] },
    })
    expect(await client.putBack(revision)).toEqual(asked)
    expect(client.getState()).toEqual(STATES.upToDate)
    if (asked.step !== "ask") throw new Error("It must ask")
    await client.signOut("remove", asked.list.revision)
    expect(client.getState()).toEqual(STATES.signedOut)
  })

  it("counts the texts that it offers, and asks again when they change", async () => {
    const [event, task] = OFFERS
    if (!event || !task) throw new Error("Two offers are needed")
    const isRefused = { kind: event.kind, record: event.record }
    const client = createStandInClient({
      state: STATES.upToDate,
      notInAccount: { waiting: [], refused: [isRefused], count: 1 },
      offers: [event],
    })
    const { revision, ...list } = await client.prepareSignOut()
    expect(list).toMatchObject({ offered: [event], count: 1 })
    client.show({ offers: OFFERS })
    expect(await client.signOut("remove", revision)).toMatchObject({
      step: "ask",
      list: { offered: OFFERS, count: 2 },
    })
    client.show({ notInAccount: { waiting: [], refused: [], count: 0 } })
    expect(await client.putBack(revision)).toMatchObject({
      step: "ask",
      list: { offered: OFFERS, count: 2 },
    })
  })

  it("lists what was refused, and restores or closes a text", async () => {
    const client = createStandInClient({ refused: REFUSED, offers: OFFERS })
    expect(await client.listRefused()).toEqual(REFUSED)
    const [event, task] = OFFERS
    if (!event || !task) throw new Error("Two offers are needed")
    await client.closeOffer(task)
    expect(await client.listOffers()).toEqual([
      event,
      { ...task, closed: true },
    ])
    await client.restoreOffer(event)
    expect(await client.listOffers()).toEqual([{ ...task, closed: true }])
  })

  it("says that the account was deleted, until the line is closed", async () => {
    const client = createStandInClient({ state: STATES.upToDate })
    await client.accountDeleted()
    expect(client.getState().status).toBe("accountDeleted")
    await client.closeAccountDeleted()
    expect(client.getState().status).toBe("signedOut")
  })

  it("keeps the data set aside when the account is deleted", async () => {
    const setAside = { savedAt: "2026-03-12T07:30:00Z" }
    const client = createStandInClient({
      state: { ...STATES.upToDate, setAside },
    })
    await client.accountDeleted()
    expect(client.getState()).toEqual({ ...STATES.accountDeleted, setAside })
    await client.closeAccountDeleted()
    expect(client.getState()).toEqual({ ...STATES.signedOut, setAside })
  })

  it("answers a sync with the state it was given", async () => {
    const client = createStandInClient({ state: STATES.offline })
    await client.start()
    expect(await client.syncNow()).toEqual({
      state: STATES.offline,
      retryAfterMs: null,
    })
    await client.sessionEnded()
    expect(client.calls).toEqual([["start"], ["syncNow"], ["sessionEnded"]])
  })
})
