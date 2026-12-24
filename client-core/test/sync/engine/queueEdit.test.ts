import { describe, expect, it } from "vitest"
import type { QueueEdit, QueueRow } from "../../../src/sync/contract"
import { queueEdit } from "../../../src/sync/engine"
import { createMemoryStorage, STORAGE_CASES } from "../../../src/sync/testing"
import { event, EVENT, iso, MEMORY, NOW, row, setTitle, task } from "./device"

type Context = Parameters<QueueEdit>[1]

const withContext = (more: Partial<Context>): Context => {
  let ids = 0
  return {
    memory: MEMORY,
    rows: [],
    records: [event()],
    offers: [],
    now: iso(NOW),
    newId: () => `new-${++ids}`,
    ...more,
  }
}
const rowsOf = (operations: ReturnType<QueueEdit>): readonly QueueRow[] =>
  operations.flatMap((one) => (one.do === "queue" ? [one.row] : []))

describe("queueEdit in the storage in memory", () => {
  it.each(STORAGE_CASES)("$name", async ({ run }) => {
    for (const keeps of ["nothing", "device"] as const) {
      let isFailing = false
      const storage = createMemoryStorage({
        keeps,
        queueEdit,
        newId: () => crypto.randomUUID(),
        beforeWrite: (operation) => {
          if (isFailing && operation.do === "queue")
            throw new Error("Disk full")
        },
      })
      await run({
        storage,
        save: storage.save,
        failQueueWrites: (fails) => {
          isFailing = fails
          return Promise.resolve()
        },
        reopen: () => Promise.resolve(storage),
      })
    }
  })
})

describe("queueEdit", () => {
  it("names one field in each row, with a time and what the device had seen", () => {
    const rows = rowsOf(
      queueEdit(
        {
          do: "change",
          kind: "personalEvent",
          record: EVENT,
          fields: { title: "a", color: "#000000" },
        },
        withContext({}),
      ),
    )
    expect(rows).toEqual([
      row({ id: "new-1", fields: ["title"] }),
      row({ id: "new-2", fields: ["color"] }),
    ])
  })

  it("counts its own accepted version as seen, for that field only", () => {
    const rows = [row({ id: "old", accepted: 81 })]
    const [title] = rowsOf(queueEdit(setTitle("a"), withContext({ rows })))
    expect(title).toMatchObject({ seen: 81, replaces: ["old"] })
    const color = {
      do: "change",
      kind: "personalEvent",
      record: EVENT,
      fields: { color: "#000000" },
    } as const
    const [other] = rowsOf(queueEdit(color, withContext({ rows })))
    expect(other).toMatchObject({ seen: 41, replaces: [] })
  })

  it("never names a creation that waits", () => {
    const rows = [row({ id: "creation", action: "create", fields: ["title"] })]
    const operations = queueEdit(setTitle("a"), withContext({ rows }))
    expect(operations).toEqual([
      { do: "queue", row: row({ id: "new-1", replaces: [] }) },
    ])
  })

  it("keeps the last 500 ids of a field edited for a long time", () => {
    const replaces = Array.from({ length: 700 }, (_, n) => `edit-${n}`)
    const rows = [row({ id: "last", replaces })]
    const [title] = rowsOf(queueEdit(setTitle("a"), withContext({ rows })))
    expect(title?.replaces).toHaveLength(500)
    expect(title?.replaces.at(-1)).toBe("last")
  })

  it("names the ids of the tasks too when an event is deleted", () => {
    const rows = [
      row({ id: "title" }),
      row({ id: "text", kind: "task", record: "t", fields: ["text"] }),
    ]
    const operations = queueEdit(
      { do: "delete", kind: "personalEvent", record: EVENT },
      withContext({ rows, records: [event(), task("read", "t")] }),
    )
    expect(operations).toEqual([
      { do: "unqueue", ids: ["title", "text"] },
      {
        do: "queue",
        row: row({
          id: "new-1",
          action: "delete",
          fields: [],
          replaces: ["title", "text"],
        }),
      },
    ])
  })

  it("records no deletion while signed out with the data", () => {
    const operations = queueEdit(
      { do: "delete", kind: "personalEvent", record: EVENT },
      withContext({
        memory: { ...MEMORY, status: "kept" },
        rows: [row({ id: "title" })],
      }),
    )
    expect(operations).toEqual([{ do: "unqueue", ids: ["title"] }])
  })

  it("says that a deletion saw no more than the screen showed", () => {
    const [deletion] = rowsOf(
      queueEdit(
        { do: "delete", kind: "personalEvent", record: EVENT },
        withContext({ rows: [row({ id: "repair", at: null, seen: 7 })] }),
      ),
    )
    expect(deletion).toMatchObject({ action: "delete", seen: 7 })
  })

  // The app completes an old mark, known by its id only. It takes the time off
  // the row, because nobody edited this now.
  it("adds a class to a mark in one row, which an app can make a repair", () => {
    const mark = { kind: "classMark", record: "hidden:class-1" }
    const typed = row({ ...mark, id: "typed", fields: ["hidden"] })
    const operations = queueEdit(
      { do: "change", ...mark, fields: { class: { uid: "class-1" } } },
      withContext({
        rows: [typed],
        records: [{ ...mark, fields: { hidden: true } }],
      }),
    )
    expect(operations).toEqual([
      { do: "queue", row: row({ ...mark, id: "new-1", fields: ["class"] }) },
    ])
  })

  it.each([null, { ...MEMORY, status: "deleted" } as const])(
    "records nothing without an account",
    (memory) => {
      expect(queueEdit(setTitle("a"), withContext({ memory }))).toEqual([])
    },
  )
})
