import { describe, expect, it } from "vitest"
import type { Fields, LocalRecord } from "../../../src/sync/contract"
import {
  ACCOUNT,
  CALENDAR,
  DENTIST,
  EPOCH,
  EVENT,
  EVENT_TASK,
  id,
  INFO,
  OTHER_CALENDAR,
  stored,
  storedCalendar,
  VITALE,
} from "../examples/data"
import {
  account,
  BEFORE,
  compareWith,
  find,
  item,
  memory,
  row,
  rowsOf,
} from "./helpers"

// What a newer version wrote, on a device whose version does not know it: a field and a
// kind that no list has. The account may lack them. Only the update can send them, so a
// change waits for it, and the item counts as not in the account until then.

const OTHER_EVENT = id("e", 2)
const event = (record: string) => ({ kind: "personalEvent", record })
const dentist = (more: Fields = {}, record = EVENT) =>
  item("personalEvent", record, { ...DENTIST, ...more })
/** It names its event, which holds a field that is unknown too. */
const mark = item("laterMark", id("f", 1), {
  event: EVENT,
  hidden: true,
})
const KNOWN = ["title", "color", "time", "location"]

type Records = Parameters<typeof account>[1]
const restored = (records: Records, version = 50, position = 50) =>
  account(version, records, {
    account: {
      id: ACCOUNT,
      epoch: EPOCH,
      version,
      restores: [{ epoch: BEFORE, position }],
    },
  })
const AHEAD = memory({ epoch: BEFORE, position: 70 })

/** The two moments when a device compares its data with an account that lacks some. */
const MOMENTS = [
  {
    when: "after a restore",
    compareHere: (records: readonly LocalRecord[], inAccount: Records) =>
      compareWith({ records, memory: AHEAD }, restored(inAccount)),
  },
  {
    when: "at a joining",
    compareHere: (records: readonly LocalRecord[], inAccount: Records) =>
      compareWith({ records }, account(50, inAccount)),
  },
]
const OTHERS = [stored("personalEvent", OTHER_EVENT, 10, DENTIST)]

const waits = (
  { kind, record }: Pick<LocalRecord, "kind" | "record">,
  action: "create" | "set",
  ...fields: string[]
) => ({ kind, record, action, fields, at: null, seen: 50 })

describe.each(MOMENTS)("what this version does not know, $when", (moment) => {
  const { when, compareHere } = moment
  const isJoining = when === "at a joining"

  it("creates the event with the names that it knows, and the field waits", async () => {
    const here = dentist({ title: "Unique", later: "typed" })
    const { after, sent, result } = await compareHere([here], OTHERS)
    const [creation, ...held] = rowsOf(after)
    expect(creation).toMatchObject({ ...event(EVENT), action: "create" })
    expect(creation?.fields.toSorted()).toEqual(KNOWN.toSorted())
    expect(held).toEqual([waits(here, "set", "later")])
    expect(find(sent.records, here)?.fields).toEqual({
      ...DENTIST,
      title: "Unique",
    })
    expect(find(after.records, here)?.fields).toEqual(here.fields)
    if (isJoining) expect(result.sheet?.added.personalEvents).toBe(1)
  })

  it("keeps a change for the field, when that is all that the account lacks", async () => {
    const { after, result } = await compareHere(
      [dentist({ later: "typed" })],
      [stored("personalEvent", EVENT, 20, DENTIST)],
    )
    expect(rowsOf(after)).toEqual([waits(event(EVENT), "set", "later")])
    if (isJoining) expect(result.sheet?.added.personalEvents).toBe(1)
  })

  // Nobody can say here that a student would not miss it.
  it.each([false, ""])("counts the value %j as something", async (later) => {
    const { after, result } = await compareHere(
      [dentist({ later })],
      [stored("personalEvent", EVENT, 20, DENTIST)],
    )
    expect(rowsOf(after)).toEqual([waits(event(EVENT), "set", "later")])
    if (isJoining) expect(result.sheet?.added.personalEvents).toBe(1)
  })

  it("asks about an emptied subject that holds such a field", async () => {
    const here = item("subject", "algebra", { rawTitle: "Algebra", later: 1 })
    const { after, result } = await compareHere([here], OTHERS)
    expect(rowsOf(after)).toMatchObject([
      { action: "create", fields: ["rawTitle"] },
      { action: "set", fields: ["later"] },
    ])
    if (isJoining) expect(result.sheet).not.toBeNull()
  })

  it("keeps a change for an item of a kind that it does not know", async () => {
    const { after, result } = await compareHere([mark], OTHERS)
    expect(rowsOf(after)).toEqual([waits(mark, "create", "event", "hidden")])
    expect(find(after.records, mark)).toEqual(mark)
    if (isJoining) expect(result.sheet).not.toBeNull()
  })

  it("puts such an item behind the event that it may name", async () => {
    const here = dentist({ title: "Unique", later: "typed" })
    const { after } = await compareHere([mark, here], OTHERS)
    expect(after.queue.map(({ kind }) => kind)).toEqual([
      "personalEvent",
      "personalEvent",
      "laterMark",
    ])
  })

  it("keeps a field that the account lacks of such an item", async () => {
    const { after } = await compareHere(
      [mark],
      [stored(mark.kind, mark.record, 20, { event: EVENT })],
    )
    expect(rowsOf(after)).toEqual([waits(mark, "set", "hidden")])
  })

  // Each value has its own time: a rule and the name of its date are two (T09).
  it("keeps one change for each field", async () => {
    const { after } = await compareHere(
      [dentist({ later: "typed", laterToo: 1 })],
      [stored("personalEvent", EVENT, 20, DENTIST)],
    )
    expect(rowsOf(after)).toEqual([
      waits(event(EVENT), "set", "later"),
      waits(event(EVENT), "set", "laterToo"),
    ])
  })

  it.each(["typed there", null])(
    "asks for nothing when the account has a value: %s",
    async (later) => {
      const { after, result } = await compareHere(
        [dentist({ later: "typed" })],
        [stored("personalEvent", EVENT, 20, { ...DENTIST, later })],
      )
      expect(after.queue).toEqual([])
      expect(result.sheet).toBeNull()
      expect(result.differences).toEqual([])
      expect(find(after.records, event(EVENT))?.fields?.["later"]).toBe(later)
    },
  )

  // As for a field that it knows.
  it("sends a cleared field too, and asks nothing for it alone", async () => {
    const { after, result } = await compareHere(
      [dentist({ later: null, description: null })],
      [stored("personalEvent", EVENT, 20, DENTIST)],
    )
    expect(rowsOf(after)).toEqual([
      waits(event(EVENT), "set", "description"),
      waits(event(EVENT), "set", "later"),
    ])
    expect(result.sheet).toBeNull()
  })

  it("has nothing to say of an item that the account deleted", async () => {
    const { after } = await compareHere(
      [mark],
      [{ kind: mark.kind, record: mark.record, version: 20, deleted: true }],
    )
    expect(after.queue).toEqual([])
    expect(after.records).toEqual([])
  })
})

describe("after a second restore", () => {
  it("keeps each change that waits, with its own place in the history", async () => {
    const queue = [
      row(event(EVENT), "held-1", ["later"], { at: null, seen: 45 }),
      row(event(EVENT), "held-2", ["laterToo"], { at: null, seen: 20 }),
    ]
    const { after } = await compareWith(
      {
        records: [dentist({ later: "typed", laterToo: 1 })],
        memory: AHEAD,
        queue,
      },
      restored([stored("personalEvent", EVENT, 20, DENTIST)], 50, 40),
    )
    expect(after.queue).toEqual([{ ...queue[0], seen: 40 }, queue[1]])
  })

  it("sends the event again, and does not name in it what waits already", async () => {
    const held = row(event(EVENT), "held", ["later"], { at: null, seen: 45 })
    const { after } = await compareWith(
      {
        records: [dentist({ later: "typed" })],
        memory: AHEAD,
        queue: [held],
      },
      restored(OTHERS),
    )
    const [creation, ...others] = after.queue
    expect(creation?.action).toBe("create")
    expect(creation?.fields.toSorted()).toEqual(KNOWN.toSorted())
    expect(others).toEqual([held])
  })

  it("keeps the field beside a creation that the student has to correct", async () => {
    const refused = [{ field: "title", reason: "too_long" as const }]
    const creation = row(event(EVENT), "refused", KNOWN, {
      action: "create",
      refused,
    })
    const { after } = await compareWith(
      {
        records: [dentist({ later: "typed" })],
        memory: AHEAD,
        queue: [creation],
      },
      restored(OTHERS),
    )
    expect(after.queue[0]).toEqual(creation)
    expect(rowsOf(after).slice(1)).toEqual([
      waits(event(EVENT), "set", "later"),
    ])
  })

  it("adds nothing to a creation that is accepted above the end of the download", async () => {
    const creation = row(event(EVENT), "accepted", [...KNOWN, "later"], {
      action: "create",
      accepted: 60,
    })
    const { after } = await compareWith(
      {
        records: [dentist({ later: "typed" })],
        memory: memory(),
        queue: [creation],
      },
      account(50, OTHERS),
    )
    expect(after.queue).toEqual([creation])
  })
})

it("deletes an item that waits to be given back, and that the account deleted", async () => {
  const held = row(mark, "held", ["event", "hidden"], {
    action: "create",
    at: null,
  })
  const { after } = await compareWith(
    { records: [mark], memory: memory(), queue: [held] },
    account(50, [
      { kind: mark.kind, record: mark.record, version: 49, deleted: true },
    ]),
  )
  expect(after.queue).toEqual([])
  expect(after.records).toEqual([])
})

describe("equal events when a device joins", () => {
  const task = item("task", EVENT_TASK, VITALE)
  const OWNER = { personalEvent: EVENT }

  // This version cannot say that what it does not know is the same.
  it.each([
    ["the account lacks it", {}],
    ["the account has another value", { later: "typed there" }],
    ["the account has the same value", { later: "typed" }],
  ])("stay two when one holds an unknown field: %s", async (_, more) => {
    const { after, result } = await compareWith(
      { records: [dentist({ later: "typed" }), task] },
      account(50, [
        stored("personalEvent", OTHER_EVENT, 20, { ...DENTIST, ...more }),
      ]),
    )
    const events = after.records.filter(({ kind }) => kind === "personalEvent")
    expect(events.map(({ record }) => record).toSorted()).toEqual(
      [EVENT, OTHER_EVENT].toSorted(),
    )
    expect(find(after.records, task)?.fields?.["owner"]).toEqual(OWNER)
    expect(result.sheet?.added.personalEvents).toBe(1)
  })

  it.each([
    ["the account holds it", {}, { later: "typed there" }],
    ["it was cleared here", { later: null }, {}],
  ])("become one when %s", async (_, here, there) => {
    const { after, result } = await compareWith(
      { records: [dentist(here), task] },
      account(50, [
        stored("personalEvent", OTHER_EVENT, 20, { ...DENTIST, ...there }),
        stored("task", EVENT_TASK, 21, {
          ...VITALE,
          owner: { personalEvent: OTHER_EVENT },
        }),
      ]),
    )
    const events = after.records.filter(({ kind }) => kind === "personalEvent")
    expect(events).toEqual([
      item("personalEvent", OTHER_EVENT, { ...DENTIST, ...here, ...there }),
    ])
    expect(find(after.records, task)?.fields?.["owner"]).toEqual({
      personalEvent: OTHER_EVENT,
    })
    expect(result.sheet).toBeNull()
  })
})

describe("a calendar that the account merged into another one", () => {
  const FIELDS = { name: "L3 Info", visible: true }
  const kept = { kind: "calendar", record: OTHER_CALENDAR }
  const here = item(
    "calendar",
    CALENDAR,
    { ...FIELDS, later: "typed" },
    { calendar: INFO },
  )
  const merged = account(50, [
    {
      kind: "calendar",
      record: CALENDAR,
      version: 41,
      deleted: true,
      mergedInto: OTHER_CALENDAR,
    },
    storedCalendar(OTHER_CALENDAR, 40, FIELDS, INFO.id),
  ])

  it("takes the field along, and what waits for it", async () => {
    const held = row(here, "held", ["later"], { at: null, seen: 45 })
    const { after } = await compareWith(
      { records: [here], memory: memory(), queue: [held] },
      merged,
    )
    expect(after.records).toMatchObject([
      { ...kept, fields: { later: "typed" } },
    ])
    expect(after.queue).toMatchObject([
      { ...kept, action: "set", fields: ["later"], at: null },
    ])
  })

  it("keeps a change for the field when nothing waits yet", async () => {
    const { after } = await compareWith({ records: [here] }, merged)
    expect(rowsOf(after)).toEqual([waits(kept, "set", "later")])
  })
})
