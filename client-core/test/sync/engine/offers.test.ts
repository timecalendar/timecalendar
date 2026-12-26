import { describe, expect, it } from "vitest"
import type {
  AnyRecord,
  ChangeResult,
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
import {
  getEarlierId,
  getTexts,
  offerOver,
} from "../../../src/sync/engine/earlierOffers"
import {
  applyDeletions,
  closeRestored,
  getExpiredOffers,
  getRestoredRefs,
  restoreOffer,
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
  discarded: string | null,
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
    deleted: [
      {
        ...TASK,
        ...(discarded !== null && { discarded: taskOf(EVENT, discarded) }),
      },
    ],
    find,
    findComing: () => undefined,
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

  // The student deleted the task that came back, and that deletion still waits.
  it.each([
    ["is only offered", "last", [["task", "last"]]],
    ["is not even offered, with a text that nobody misses", null, []],
  ])("%s while its own deletion waits", (_, discarded, lines) => {
    const seen = { ...TASK, fields: taskOf(EVENT, "seen") }
    const waiting = creationOf(backWith(""), { action: "delete", fields: [] })
    expect(deleteTask([seen], discarded, { queue: [waiting] })).toEqual({
      restored: undefined,
      lines,
    })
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

// A copy of the phone sends what the other phone replaced: the account has the item.
describe("a change that is over, of an item that the account still has", () => {
  const event = { kind: "personalEvent", record: EVENT }
  const rowOf = (ref: RecordRef, more: Partial<QueueRow>) =>
    creationOf(ref, { action: "set", at: NOW, seen: 5, ...more })
  const answer = (
    records: readonly LocalRecord[],
    queue: readonly QueueRow[],
    gone: readonly QueueRow[],
    living: readonly Omit<AnyRecord, "version">[],
  ) => {
    const operations = applyPage(
      {
        revision: 1,
        memory: null,
        queue,
        records,
        download: null,
        offers: [],
        setAside: null,
      },
      {
        changes: gone.map((row) => ({ ...row, set: { text: "typed" } })),
      },
      {
        results: gone.map(({ id }) => ({ id, status: "gone", version: 9 })),
        records: living.map((one) => ({ ...one, version: 9 })),
        position: 9,
        more: false,
      },
      { now: NOW, newId: () => "new" },
    )
    return {
      left: operations.flatMap((one) => (one.do === "unqueue" ? one.ids : [])),
      removed: operations.filter((one) => one.do === "remove"),
      offered: operations.flatMap((one) =>
        one.do === "offer" ? [one.offer] : [],
      ),
    }
  }

  it("leaves an event with its tasks and its other changes", () => {
    const task = { ...TASK, fields: taskOf(EVENT, "on it") }
    const here = { ...event, fields: { title: "typed", notes: "waits" } }
    const title = rowOf(event, { id: "title", fields: ["title"] })
    const notes = rowOf(event, { id: "notes", fields: ["notes"] })
    const text = rowOf(TASK, { id: "text", fields: ["text"] })
    const living = { ...event, fields: { title: "Dentist", notes: "" } }
    expect(
      answer([here, task], [title, notes, text], [title], [living]),
    ).toEqual({
      left: ["title"],
      removed: [],
      offered: [
        expect.objectContaining({ ...event, tasks: [], closed: false }),
      ],
    })
  })

  it("leaves with the others of the same item, its creation too, and one line", () => {
    const creation = creationOf(TASK, { id: "creation" })
    const typed = rowOf(TASK, { id: "typed", fields: ["text"] })
    const moved = rowOf(TASK, { id: "moved", fields: ["owner"] })
    const here = { ...TASK, fields: taskOf(EVENT, "typed") }
    const living = { ...TASK, fields: taskOf(EVENT, "old") }
    const { left, removed, offered } = answer(
      [here],
      [creation, typed, moved],
      [creation, typed],
      [living],
    )
    expect(left.toSorted()).toEqual(["creation", "typed"])
    expect(removed).toEqual([])
    expect(offered).toMatchObject([{ fields: { text: "typed" } }])
  })

  it("makes no line for a text that the item still has", () => {
    const typed = rowOf(TASK, { id: "typed", fields: ["text"] })
    const here = { ...TASK, fields: taskOf(EVENT, "typed") }
    expect(answer([here], [typed], [typed], [here])).toEqual({
      left: ["typed"],
      removed: [],
      offered: [],
    })
  })

  it("ends the deletion of a calendar that was merged into another one", () => {
    const calendar = { kind: "calendar", record: "calendar" }
    const deletion = rowOf(calendar, { id: "deletion", action: "delete" })
    const merged = {
      ...calendar,
      deleted: true,
      mergedInto: "other",
    } as const
    const { left } = answer([], [deletion], [deletion], [merged])
    expect(left).toEqual(["deletion"])
  })

  it("takes the item and all that waits when no record comes with it", () => {
    const typed = rowOf(TASK, { id: "typed", fields: ["text"] })
    const moved = rowOf(TASK, { id: "moved", fields: ["owner"] })
    const here = { ...TASK, fields: taskOf(EVENT, "typed") }
    const { left, removed } = answer([here], [typed, moved], [moved], [])
    expect(left.toSorted()).toEqual(["moved", "typed"])
    expect(removed).toHaveLength(1)
  })
})

it.each([
  ["nothing says where they are", undefined],
  ["the account brings them on this event", taskOf(EVENT, "old")],
])("takes the tasks of a deleted event when %s", (_when, coming) => {
  const event = { kind: "personalEvent", record: EVENT }
  const records = [
    { ...event, fields: { title: "Dentist" } },
    { ...TASK, fields: taskOf(EVENT, "typed") },
  ]
  const draft = new Draft({ records, queue: [], offers: [] })
  applyDeletions({
    draft,
    deleted: [event],
    find: () => undefined,
    findComing: () => coming,
    now: NOW,
    newId: () => "new",
  })
  expect(draft.records).toEqual([])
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
        findComing: () => undefined,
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
    // Nobody can say that an empty one says nothing. An empty known text does.
    expect(getTexts({ ...event, fields: { title, later: "" } })).toEqual([
      ["title", title],
      ["later", ""],
    ])
    expect(getTexts({ ...event, fields: { title, location: "" } })).toEqual([
      ["title", title],
    ])
  })
})

describe("a text brought back into a task that goes with an event deleted here", () => {
  // Another phone gave the task another text, and moved it to an event that this device
  // deletes. The item is not received, so the screen keeps the text that was brought back.
  const position = 47
  const ref = { kind: "task", record: restoredTask } as const
  const asked = backWith("asked")
  const creation = creationOf(asked)
  const deletion: QueueRow = {
    ...creationOf({ kind: "personalEvent", record: "deleted" }),
    action: "delete",
    fields: [],
    at: NOW,
    accepted: 44,
  }
  const waiting = line({ fields: taskOf(EVENT, "asked"), restored: true })

  function readPage(results: readonly ChangeResult[]) {
    const event = { kind: "personalEvent", record: restoredEvent, fields: {} }
    return applyPage(
      {
        revision: 1,
        memory: { status: "on" } as Snapshot["memory"],
        records: [event, asked],
        queue: [deletion, creation],
        download: null,
        offers: [waiting],
        setAside: null,
      },
      {
        changes: [
          { id: creation.id, ...ref, at: null, seen: 0, set: asked.fields },
        ],
      },
      {
        results,
        records: [
          {
            ...ref,
            version: position,
            fields: taskOf("deleted", "renamed"),
          },
        ],
        position,
        more: results.length === 0,
      },
      { now: NOW, newId: () => "new" },
    ).filter((one) => one.do === "offer" || one.do === "dropOffer")
  }

  it("has a line when the deletion and the text are read on one page", () => {
    const taken = { id: creation.id, status: "ok", version: 45 } as const
    const own = {
      record: getEarlierId({ ...TASK, fields: taskOf(EVENT, "asked") }),
    }
    const offer = { ...own, fields: { text: "asked" }, restored: false }
    expect(readPage([taken])).toMatchObject([
      { do: "dropOffer", offer: TASK },
      { do: "offer", offer: { ...offer, closed: false } },
    ])
  })

  it("still waits when the account has not answered about it", () => {
    expect(readPage([])).toEqual([])
  })
})

describe("the line of a text that came back beside another one", () => {
  const ref = { kind: "personalEvent", record: EVENT }
  const eventOf = (title: string, record = EVENT): LocalRecord => ({
    kind: "personalEvent",
    record,
    fields: { title },
  })
  const taskWith = (text: string, record = "task") => ({
    kind: "task",
    record,
    fields: taskOf(EVENT, text),
  })
  const asked = eventOf("asked")
  const line = { kind: "personalEvent", record: getEarlierId(asked) }
  const beside = getRestoredId(line)
  const isBack = {
    records: [eventOf("other", restoredEvent), backWith("text")],
    queue: [creationOf(backWith("text"))],
  }
  const offerOf = (
    fields: Fields,
    more: Partial<OfferedText> = {},
  ): OfferedText => ({
    ...ref,
    fields,
    tasks: [taskWith("text")],
    deletedHere: false,
    offeredAt: NOW,
    closed: true,
    restored: false,
    ...more,
  })

  /** The student brings it back, and its task is on the screen already. */
  function bringBack(
    offer = offerOf(asked.fields),
    { records, queue }: Pick<Snapshot, "records" | "queue"> = isBack,
  ) {
    const draft = new Draft({ records, queue, offers: [offer] })
    let next = 0
    const newId = () => `new ${(next += 1)}`
    restoreOffer({ draft, newId }, offer)
    return draft
  }
  const toSnapshot = ({ records, queue, offers }: Draft) => ({
    records,
    queue,
    offers,
  })
  const find = (draft: Draft) => (one: RecordRef) => draft.record(one)?.fields
  const toLines = ({ offers }: Draft) =>
    offers.map(({ record, fields, tasks, restored }) => ({
      record,
      title: fields.title ?? fields.text,
      tasks: tasks.map((task) => task.fields.text),
      restored,
    }))
  /** A page says this to a device that holds what is in `before`. */
  function read(
    before: Draft,
    change: (draft: Draft) => void,
    deleted: Parameters<typeof applyDeletions>[0]["deleted"] = [],
  ): Draft {
    const held = toSnapshot(before)
    const draft = new Draft(held)
    change(draft)
    const now = NOW
    const newId = () => "new"
    applyDeletions({
      draft,
      deleted,
      find: find(draft),
      findComing: () => undefined,
      now,
      newId,
    })
    closeRestored(draft, find(draft), { ...held, now })
    return draft
  }

  it("has the id that the text came back from, and its task keeps its own", () => {
    const draft = bringBack()
    expect(draft.record({ ...line, record: beside })?.fields).toEqual(
      asked.fields,
    )
    expect(draft.offers).toEqual([
      offerOf(asked.fields, { ...line, restored: true }),
    ])
  })

  it("moves a task alone, when the event has its text", () => {
    const draft = bringBack(offerOf(asked.fields), {
      records: [eventOf("asked", restoredEvent), backWith("other")],
      queue: [],
    })
    const record = getEarlierId(taskWith("text"))
    expect(draft.offers).toMatchObject([
      { ...ref, tasks: [taskWith("text", record)], restored: true },
    ])
  })

  it("has that id too when only its task was still missing", () => {
    const sent = { ...asked, record: beside }
    const draft = bringBack(offerOf(asked.fields), {
      records: [eventOf("other", restoredEvent), sent],
      queue: [creationOf(sent)],
    })
    expect(draft.offers).toEqual([
      offerOf(asked.fields, { ...line, restored: true }),
    ])
  })

  it("stays readable, under its own id, when the event is still missing", () => {
    const draft = bringBack(offerOf(asked.fields), {
      records: [eventOf("other", restoredEvent)],
      queue: [],
    })
    expect(draft.offers).toEqual([offerOf(asked.fields)])
  })

  it("waits for both answers, also after 30 days", () => {
    const draft = bringBack()
    const later = Date.parse(NOW) + 31 * 24 * 60 * 60 * 1000
    const memory = { status: "on" } as Snapshot["memory"]
    const getExpired = (queue: readonly QueueRow[]) =>
      getExpiredOffers({ ...toSnapshot(draft), queue, memory }, later)
    const [forTask, forEvent] = draft.queue
    expect(getExpired([...draft.queue])).toEqual([])
    for (const row of [forTask, forEvent])
      expect(getExpired(row ? [row] : [])).toEqual([])
    expect(getExpired([])).toHaveLength(1)
    expect(read(draft, () => {}).offers).toHaveLength(1)
    expect(read(draft, (one) => one.unqueue(one.queue)).offers).toEqual([])
  })

  it("offers the text again when it loses, and once when it comes back", () => {
    const lost = read(bringBack(), (draft) => {
      const at = draft.queue.filter(({ record }) => record === beside)
      draft.unqueue(at)
      draft.put(eventOf("theirs", beside))
    })
    const again = lost.offers.find(({ restored }) => !restored)
    expect(toLines(lost)).toEqual([
      { ...at(again?.record ?? "", "asked", []), restored: false },
      // The task still waits.
      { ...at(line.record, "theirs", ["text"]), restored: true },
    ])
    if (!again) throw new Error("It is in no line")
    const draft = new Draft(toSnapshot(lost))
    restoreOffer({ draft, newId: () => "new" }, again)
    const shown = draft.records.filter(({ fields }) => fields.title === "asked")
    expect(shown.map(({ record }) => record)).toEqual([getRestoredId(again)])
    const answered = read(draft, (one) => one.unqueue(one.queue))
    expect(answered.offers).toEqual([])
  })
  const at = (record: string, title: string, tasks: readonly string[]) => ({
    record,
    title,
    tasks,
  })

  it("goes on waiting when the item is deleted again with the same text", () => {
    const deleted = [{ ...ref, discarded: asked.fields }]
    const after = read(bringBack(), () => {}, deleted)
    // The line of the item is about that item: one line too many loses nothing.
    expect(toLines(after)).toEqual([
      { ...at(line.record, "asked", ["text"]), restored: true },
      { ...at(EVENT, "asked", []), restored: false },
    ])
    // The text is back beside the other one: both go.
    expect(read(after, (draft) => draft.unqueue(draft.queue)).offers).toEqual(
      [],
    )
  })

  it("stays hidden when the item is deleted again with another text", () => {
    const deleted = [{ ...ref, discarded: { title: "third" } }]
    const after = read(bringBack(), () => {}, deleted)
    expect(toLines(after)).toEqual([
      { ...at(line.record, "asked", ["text"]), restored: true },
      // The item is back with another text, so this one has an id of its own.
      { ...at(getEarlierId(eventOf("third")), "third", []), restored: false },
    ])
  })

  it.each([
    { restored: true, tasks: [["another", "text"]] },
    { restored: false, tasks: [["another"], ["text"]] },
  ])(
    "never hides or drops the tasks of a line that is there, restored: $restored",
    ({ restored, tasks }) => {
      const another = { ...taskWith("another"), record: "another" }
      const there = offerOf(asked.fields, {
        ...line,
        restored,
        tasks: [another],
      })
      const offer = offerOf(asked.fields)
      const draft = new Draft({ ...isBack, offers: [there, offer] })
      restoreOffer({ draft, newId: () => "new" }, offer)
      expect(toLines(draft).map((one) => one.tasks)).toEqual(tasks)
      expect(toLines(draft)[0]?.restored).toBe(restored)
    },
  )

  it.each([
    [false, "gives its text to the open line that says it already"],
    [true, "has a line of its own, when the item of that one is back too"],
  ])("a text that loses, item back too: %s, %s", (isBackToo) => {
    const draft = bringBack()
    const record = getEarlierId({ ...asked, record: line.record })
    const offeredAt = "2026-10-01T08:00:00.000Z"
    const there = {
      ...offerOf(asked.fields, { record, tasks: [], offeredAt }),
      closed: false,
    }
    const open = new Draft({
      ...toSnapshot(draft),
      offers: [...draft.offers, there],
    })
    const after = read(open, (one) => {
      one.unqueue(one.queue)
      one.put(eventOf("theirs", beside))
      const back = getRestoredId({ kind: "personalEvent", record })
      if (isBackToo) one.put(eventOf("newer", back))
    })
    // Its 30 days are new. The line whose item is back closes by itself.
    const next = getEarlierId({ ...asked, record })
    expect(after.offers).toEqual(
      isBackToo
        ? [
            { ...there, closed: true },
            { ...there, record: next, offeredAt: NOW },
          ]
        : [{ ...there, offeredAt: NOW }],
    )
  })

  it("takes the open line of the same text along, and that is one line", () => {
    const draft = bringBack()
    const next = getEarlierId({ ...asked, record: line.record })
    const last = getEarlierId({ ...asked, record: next })
    const open = offerOf(asked.fields, { record: last, closed: false })
    const both = [...draft.offers, open]
    const after = read(
      new Draft({ ...toSnapshot(draft), offers: both }),
      (one) => {
        one.unqueue(one.queue)
        one.put(eventOf("theirs", beside))
        const back = getRestoredId({ kind: "personalEvent", record: last })
        one.put(eventOf("newer", back))
      },
    )
    expect(toLines(after)).toEqual([
      { ...at(next, "asked", ["text"]), restored: false },
    ])
  })

  it("waits under its own id, when a line that is shown has the other one", () => {
    const another = { ...taskWith("another"), record: "another" }
    const there = offerOf(asked.fields, { ...line, tasks: [another] })
    const offer = offerOf(asked.fields)
    const draft = new Draft({ ...isBack, offers: [there, offer] })
    restoreOffer({ draft, newId: () => "new" }, offer)
    const hidden = { ...at(EVENT, "asked", ["text"]), restored: true }
    expect(toLines(draft)).toContainEqual(hidden)
    // The account answers about the task only, then about the event.
    const half = read(draft, (one) =>
      one.unqueue(one.queue.filter(({ kind }) => kind === "task")),
    )
    expect(toLines(half)).toContainEqual(hidden)
    const later = Date.parse(NOW) + 31 * 24 * 60 * 60 * 1000
    const memory = { status: "on" } as Snapshot["memory"]
    const expired = getExpiredOffers({ ...toSnapshot(half), memory }, later)
    expect(expired.map(({ record }) => record)).not.toContain(EVENT)
    const after = read(half, (one) => one.unqueue(one.queue))
    expect(after.offers.map(({ record }) => record)).toEqual([line.record])
  })

  describe("when a line of the same text moves to its id", () => {
    const EARLIER = "2026-10-01T08:00:00.000Z"
    const present = offerOf(asked.fields, { tasks: [], offeredAt: EARLIER })
    /** The item is deleted again, with a third text. */
    const moveOnto = (
      there: OfferedText,
      {
        records = [],
        queue = [],
        from = present,
      }: Partial<Snapshot> & { from?: OfferedText } = {},
    ) => {
      const next = { ...present, fields: { title: "third" }, closed: false }
      const draft = new Draft({ records, queue, offers: [there, from] })
      offerOver(draft, { offers: draft.offers, next, now: NOW })
      return draft
    }

    it("keeps its tasks", () => {
      const hidden = offerOf(asked.fields, { ...line, restored: true })
      expect(toLines(moveOnto(hidden))).toEqual([
        { ...at(line.record, "asked", ["text"]), restored: true },
        { ...at(EVENT, "third", []), restored: false },
      ])
    })

    it("stays open, for a task that nobody has read", () => {
      const open = offerOf(asked.fields, { ...line, closed: false })
      expect(moveOnto(open).offers[0]).toEqual(open)
    })

    it("still waits for the account, also after 30 days", () => {
      const waiting = bringBack()
      const [hidden] = waiting.offers
      if (!hidden) throw new Error("It is in no line")
      // The student deletes the event of the one that moves, and has just closed it.
      const from = { ...present, deletedHere: true, offeredAt: NOW }
      const draft = moveOnto(hidden, { ...toSnapshot(waiting), from })
      expect(draft.offers[0]).toEqual(hidden)
      const later = Date.parse(NOW) + 31 * 24 * 60 * 60 * 1000
      const memory = { status: "on" } as Snapshot["memory"]
      const isExpired = (queue: readonly QueueRow[]) =>
        getExpiredOffers({ ...toSnapshot(draft), queue, memory }, later).some(
          ({ record }) => record === line.record,
        )
      expect(isExpired(draft.queue)).toBe(false)
      expect(isExpired([])).toBe(true)
    })

    it("is open with the date of the one that moves", () => {
      const there = { ...line, offeredAt: EARLIER }
      const draft = moveOnto(offerOf(asked.fields, there), {
        from: { ...present, closed: false, offeredAt: NOW },
      })
      expect(draft.offers[0]).toEqual(
        offerOf(asked.fields, { ...line, closed: false }),
      )
    })

    it("has one more, open, when the one that is there waits", () => {
      const hidden = offerOf(asked.fields, { ...line, restored: true })
      const from = { ...present, closed: false, offeredAt: NOW }
      const draft = moveOnto(hidden, { from })
      const record = getEarlierId({ ...asked, record: line.record })
      expect(draft.offers).toEqual([
        hidden,
        expect.objectContaining({ record: EVENT }),
        { ...from, record },
      ])
    })
  })

  it.each<{ tasks: readonly string[]; more: Partial<OfferedText> }>([
    { tasks: ["text"], more: { closed: false } },
    // The student closed it: it is not in a line that opens.
    { tasks: [], more: {} },
  ])(
    "takes the tasks of a line with the same text: $more",
    ({ tasks, more }) => {
      const there = offerOf(asked.fields, { ...line, ...more })
      const draft = new Draft({ records: [], queue: [], offers: [there] })
      const next = offerOf(asked.fields, { tasks: [], closed: false })
      offerOver(draft, { offers: draft.offers, next, now: NOW })
      expect(toLines(draft)).toEqual([
        { ...at(EVENT, "asked", tasks), restored: false },
      ])
      expect(draft.offers[0]?.closed).toBe(false)
    },
  )
})
