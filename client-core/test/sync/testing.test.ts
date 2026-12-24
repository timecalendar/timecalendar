import { describe, expect, it, vi } from "vitest"
import type { QueueRow, SyncStatus } from "../../src/sync/contract"
import {
  createMemoryStorage,
  createStandInClient,
  DIFFERENCES,
  NOT_IN_ACCOUNT,
  OFFERS,
  REFUSED,
  SHEETS,
  STATES,
  STORAGE_CASES,
} from "../../src/sync/testing"

describe("the storage in memory", () => {
  it.each(STORAGE_CASES)("$name", async ({ run }) => {
    const storage = createMemoryStorage()
    await expect(run({ storage, save: storage.save })).resolves.toBeUndefined()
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
    expect(await client.beginJoin()).toEqual({
      step: "ask",
      sheet: SHEETS.full,
    })
    expect(await client.answerJoin("add")).toEqual({ step: "done", result })
    expect(client.calls).toEqual([["beginJoin"], ["answerJoin", "add"]])
    await client.cancelJoin()
    expect(client.getState().status).toBe("signedOut")
  })

  it("signs out, and keeps the way back to the data set aside", async () => {
    const setAside = { savedAt: "2026-03-12T07:30:00Z" }
    const client = createStandInClient({
      state: { ...STATES.upToDate, setAside },
      notInAccount: NOT_IN_ACCOUNT,
    })
    expect((await client.prepareSignOut()).count).toBe(3)
    await client.signOut("keep")
    expect(client.getState()).toEqual({ ...STATES.signedOut, setAside })
    await client.putBack()
    expect(client.getState()).toEqual(STATES.signedOut)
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
