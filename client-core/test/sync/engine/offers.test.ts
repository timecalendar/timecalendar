import { describe, expect, it } from "vitest"
import type {
  Fields,
  LocalRecord,
  OfferedText,
  QueueRow,
  RecordRef,
  Snapshot,
} from "../../../src/sync/contract"
import {
  getDerivedId,
  getRestoredId,
} from "../../../src/sync/engine/derivedIds"
import { applyPage, getRefsToAnswer } from "../../../src/sync/engine/answer"
import { Draft } from "../../../src/sync/engine/draft"
import { getEarlierId } from "../../../src/sync/engine/earlierOffers"
import {
  applyDeletions,
  closeRestored,
  getRestoredRefs,
} from "../../../src/sync/engine/offers"

const EVENT = "event"
const TASK = { kind: "task", record: "task" }
const NOW = "2026-10-20T08:00:00.000Z"
const restoredEvent = getRestoredId({ kind: "personalEvent", record: EVENT })
const restoredTask = getRestoredId(TASK)
const earlierId = (text: string) =>
  getDerivedId("earlier", "task", "task", JSON.stringify([["text", text]]))

const taskOf = (event: string, text: string): Fields => ({
  owner: { personalEvent: event },
  text,
})
const line = (more: Partial<OfferedText>): OfferedText => ({
  ...TASK,
  fields: taskOf(EVENT, "line"),
  tasks: [],
  deletedHere: false,
  offeredAt: NOW,
  closed: false,
  restored: false,
  ...more,
})

const creationOf = (
  { kind, record }: RecordRef,
  more: Partial<QueueRow> = {},
): QueueRow => ({
  kind,
  record,
  id: `create ${record}`,
  action: "create",
  fields: ["owner", "text"],
  at: null,
  seen: 0,
  replaces: [],
  accepted: null,
  refused: [],
  ...more,
})

/**
 * The student brought the event back. Then a page deletes the first task of it,
 * and throws away the text `discarded`.
 */
function deleteTask(
  records: readonly LocalRecord[],
  discarded: string,
  {
    queue = [],
    offers = [],
  }: { queue?: readonly QueueRow[]; offers?: readonly OfferedText[] } = {},
) {
  const event = { kind: "personalEvent", record: restoredEvent, fields: {} }
  const draft = new Draft({ records: [event, ...records], queue, offers })
  const find = (ref: RecordRef) => draft.record(ref)?.fields
  applyDeletions({
    draft,
    deleted: [{ ...TASK, discarded: taskOf(EVENT, discarded) }],
    find,
    now: NOW,
    newId: () => "new",
  })
  closeRestored(draft, find, { offers, records, queue, now: NOW })
  return {
    restored: draft.record({ kind: "task", record: restoredTask })?.fields,
    lines: draft.offers.map(({ record, fields }) => [record, fields.text]),
  }
}
const backWith = (text: string): LocalRecord => ({
  kind: "task",
  record: restoredTask,
  fields: taskOf(restoredEvent, text),
})

describe("a task deleted after its event was brought back", () => {
  it("joins the event, and its line waits for the answer of the account", () => {
    expect(deleteTask([], "last")).toEqual({
      restored: taskOf(restoredEvent, "last"),
      lines: [["task", "last"]],
    })
  })

  it.each([
    ["waits for the answer about its text", {}, ["task"]],
    [
      "stays when the account refused its text, which may be sent again",
      { refused: [{ field: null, reason: "account_full" }] } as const,
      ["task"],
    ],
    ["waits for the page after the answer", { accepted: 3 }, ["task"]],
    ["ends when that page came", null, []],
  ])("has a line that %s", (_, more, left) => {
    const sent = backWith("last")
    const held = {
      offers: [line({ fields: taskOf(EVENT, "last") })],
      records: [sent],
      queue: more ? [creationOf(sent, more)] : [],
    }
    const draft = new Draft(held)
    const find = (ref: RecordRef) => draft.record(ref)?.fields
    closeRestored(draft, find, { ...held, now: NOW })
    expect(draft.offers.map(({ record }) => record)).toEqual(left)
  })

  it("is not offered when the event shows its text already", () => {
    expect(deleteTask([backWith("last")], "last").lines).toEqual([])
  })

  it("has a line of its own for another text, and the first one stays", () => {
    expect(deleteTask([backWith("first")], "last")).toEqual({
      restored: taskOf(restoredEvent, "first"),
      lines: [[earlierId("last"), "last"]],
    })
  })

  it("has no second line for a text that a line shows", () => {
    const offers = [line({ fields: taskOf(EVENT, "last"), closed: true })]
    const { lines } = deleteTask([backWith("first")], "last", { offers })
    expect(lines).toEqual([["task", "last"]])
  })

  it("joins the event, and the text that this device gives back has a line", () => {
    const repair: QueueRow = {
      ...TASK,
      id: "repair",
      action: "set",
      fields: ["text"],
      at: null,
      seen: 0,
      replaces: [],
      accepted: null,
      refused: [],
    }
    const here = { ...TASK, fields: taskOf(EVENT, "only here") }
    expect(deleteTask([here], "last", { queue: [repair] })).toEqual({
      restored: taskOf(restoredEvent, "last"),
      lines: [
        [earlierId("only here"), "only here"],
        ["task", "last"],
      ],
    })
  })
})

it("reads the earlier text of a task that comes back with its event", () => {
  const event = line({
    kind: "personalEvent",
    record: EVENT,
    fields: { title: "Dentist" },
    tasks: [{ ...TASK, fields: taskOf(EVENT, "first") }],
  })
  const alone = line({ fields: taskOf(EVENT, "last") })
  expect(getRestoredRefs([event, alone])).toContainEqual({
    kind: "task",
    record: getRestoredId({ kind: "task", record: earlierId("first") }),
  })
})

describe("a change of a task that the account no longer has", () => {
  const change = {
    ...TASK,
    id: "typed",
    at: "2026-10-20T07:00:00.000Z",
    seen: 5,
  }
  const row: QueueRow = {
    ...change,
    action: "set",
    fields: ["text"],
    replaces: [],
    accepted: null,
    refused: [],
  }
  const here: Snapshot = {
    revision: 1,
    memory: null,
    queue: [row],
    records: [{ ...TASK, fields: taskOf(EVENT, "typed") }],
    download: null,
    offers: [],
    setAside: null,
  }
  const page = {
    results: [{ id: "typed", status: "gone", version: 9 }],
    records: [],
    position: 9,
    more: false,
  } as const

  it("reads what was brought back, so nothing of it is written over", () => {
    const back = [
      { kind: "personalEvent", record: restoredEvent, fields: {} },
      backWith("brought back"),
    ]
    const read = new Set(
      getRefsToAnswer(here, page).map(({ record }) => record),
    )
    const operations = applyPage(
      {
        ...here,
        records: [
          ...here.records,
          ...back.filter(({ record }) => read.has(record)),
        ],
      },
      { changes: [{ ...change, set: { text: "typed" } }] },
      page,
      { now: NOW, newId: () => "new" },
    )
    expect(operations).toMatchObject([
      { do: "remove" },
      { do: "unqueue" },
      {
        do: "offer",
        offer: {
          record: earlierId("typed"),
          fields: taskOf(restoredEvent, "typed"),
          closed: false,
          restored: false,
        },
      },
    ])
  })
})

describe("a value that this version does not know", () => {
  const event: LocalRecord = {
    kind: "personalEvent",
    record: EVENT,
    fields: { title: "Dentist", later: "typed" },
  }
  const waiting = ({ kind, record }: RecordRef): QueueRow => ({
    ...creationOf({ kind, record }),
    action: "set",
    fields: ["later"],
  })

  it("keeps the line of an event that was brought back, while it waits", () => {
    const back = { ...event, record: restoredEvent }
    const lineOf = (queue: readonly QueueRow[]) => {
      const offers = [line({ ...event, closed: true, restored: true })]
      const held = { offers, records: [back], queue }
      const draft = new Draft(held)
      const find = (ref: RecordRef) => draft.record(ref)?.fields
      closeRestored(draft, find, { ...held, now: NOW })
      return draft.offers.map(({ record }) => record)
    }
    expect(lineOf([waiting(back)])).toEqual([EVENT])
    expect(lineOf([])).toEqual([])
  })

  it("makes no line for a kind that has nothing to bring back", () => {
    const deleteItem = (item: LocalRecord) => {
      const queue = [waiting(item)]
      const draft = new Draft({ records: [item], queue, offers: [] })
      applyDeletions({
        draft,
        deleted: [item],
        find: (ref) => draft.record(ref)?.fields,
        now: NOW,
        newId: () => "new",
      })
      return draft.offers
    }
    const fields = { name: "L3", later: "typed" }
    expect(deleteItem(event)).toHaveLength(1)
    expect(deleteItem({ kind: "calendar", record: "c", fields })).toEqual([])
  })

  it("gives an earlier line one id on every device", () => {
    const idOf = (fields: Fields) => getEarlierId({ ...event, fields })
    const title = "Dentist"
    const id = idOf({ title, later: { a: 1, b: { c: 2, d: 3 } }, more: 4 })
    expect(id).toBe(
      idOf({ more: 4, later: { b: { d: 3, c: 2 }, a: 1 }, title }),
    )
    expect(id).not.toBe(idOf({ title, later: { a: 1 }, more: 4 }))
    expect(idOf({ title, later: null })).toBe(idOf({ title }))
  })
})
