import { describe, expect, it } from "vitest"
import type { Fields } from "../../../src/sync/contract"
import { getDerivedId } from "../../../src/sync/engine"
import {
  ACCOUNT,
  DENTIST,
  EPOCH,
  EVENT,
  field,
  id,
  stored,
} from "../examples/data"
import {
  account,
  BEFORE,
  compareWith,
  find,
  item,
  memory,
  rowsOf,
} from "./helpers"

// A series, an event that replaces one of its dates, and the mark that hides it.

const RULE = {
  from: "2026-10-20",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: null,
  zone: "Europe/Paris",
}
const DATE = { event: EVENT, day: "2026-10-27" }
const series = { kind: "personalEvent", record: EVENT }
const changed = {
  kind: "personalEvent",
  record: getDerivedId("changedDate", DATE.event, DATE.day),
}
const mark = {
  kind: "dateMark",
  record: getDerivedId("dateMark", DATE.event, DATE.day),
}

const FIELDS = {
  series: { ...DENTIST, repeat: RULE },
  changed: { ...DENTIST, location: "5 quai Nord", partOf: DATE },
  mark: { date: DATE, hidden: true },
} satisfies Record<string, Fields>

const HERE = [
  item(series.kind, series.record, FIELDS.series),
  item(changed.kind, changed.record, FIELDS.changed),
  item(mark.kind, mark.record, FIELDS.mark),
]

/** As the database of the server gives it: the names in another order. */
const reordered = (value: object) =>
  Object.fromEntries(Object.entries(value).toReversed())

const restored = (records: Parameters<typeof account>[1], version = 50) =>
  account(version, records, {
    account: {
      id: ACCOUNT,
      epoch: EPOCH,
      version,
      restores: [{ epoch: BEFORE, position: 50 }],
    },
  })
const AHEAD = memory({ epoch: BEFORE, position: 70 })

describe("a series in a full download", () => {
  it("finds no difference when the account has the same", async () => {
    const { result, after } = await compareWith(
      { records: HERE, memory: memory() },
      account(50, [
        stored(series.kind, series.record, 30, {
          ...DENTIST,
          repeat: reordered(RULE),
        }),
        stored(changed.kind, changed.record, 31, {
          ...FIELDS.changed,
          partOf: reordered(DATE),
        }),
        stored(mark.kind, mark.record, 32, {
          date: reordered(DATE),
          hidden: true,
        }),
      ]),
    )
    expect(result.differences).toEqual([])
    expect(after.queue).toEqual([])
  })

  it("comes back whole after a restore that lost it", async () => {
    const { after, sent } = await compareWith(
      { records: HERE, memory: AHEAD },
      restored([]),
    )
    expect(rowsOf(after)).toMatchObject([
      { ...series, action: "create", at: null },
      { ...changed, action: "create", at: null },
      { ...mark, action: "create", fields: ["date", "hidden"], at: null },
    ])
    expect(find(sent.records, series)?.fields).toEqual(FIELDS.series)
    expect(find(sent.records, changed)?.fields).toEqual(FIELDS.changed)
    expect(find(sent.records, mark)?.fields).toEqual(FIELDS.mark)
  })

  it("gives back a rule and a name that an old app did not send", async () => {
    const { after, sent } = await compareWith(
      { records: HERE, memory: AHEAD },
      restored([
        stored(series.kind, series.record, 20, DENTIST),
        stored(changed.kind, changed.record, 21, {
          ...DENTIST,
          location: "5 quai Nord",
        }),
        stored(mark.kind, mark.record, 22, { ...FIELDS.mark, hidden: false }),
      ]),
    )
    expect(rowsOf(after)).toEqual([
      { ...series, action: "set", fields: ["repeat"], at: null, seen: 50 },
      { ...changed, action: "set", fields: ["partOf"], at: null, seen: 50 },
      { ...mark, action: "set", fields: ["hidden"], at: null, seen: 50 },
    ])
    expect(find(sent.records, series)?.fields).toEqual(FIELDS.series)
    expect(find(sent.records, changed)?.fields).toEqual(FIELDS.changed)
    expect(find(sent.records, mark)?.fields).toEqual(FIELDS.mark)
  })

  // The account would answer `older` each time, and the two would differ for ever.
  it("never sends the date of a mark again", async () => {
    const other = { ...DATE, day: "2026-11-03" }
    const { after } = await compareWith(
      {
        records: [item(mark.kind, mark.record, FIELDS.mark)],
        memory: AHEAD,
      },
      restored([
        stored(mark.kind, mark.record, 20, { date: other, hidden: true }),
      ]),
    )
    expect(after.queue).toEqual([])
    expect(find(after.records, mark)?.fields?.["date"]).toEqual(other)
  })

  it("keeps a rule changed in the account after the restore", async () => {
    const newer = { ...RULE, every: 2 }
    const { after, sent } = await compareWith(
      { records: HERE.slice(0, 1), memory: AHEAD },
      restored(
        [
          stored(series.kind, series.record, 20, DENTIST, {
            repeat: field(newer, 55),
          }),
        ],
        60,
      ),
    )
    expect(after.queue.map(({ seen }) => seen)).toEqual([50])
    expect(find(sent.records, series)?.fields?.["repeat"]).toEqual(newer)
  })
})

describe("a series when a device joins", () => {
  it("says that the rule differs, and nothing about a name", async () => {
    const elsewhere = { ...DATE, event: id("e", 9) }
    const { result } = await compareWith(
      { records: HERE },
      account(50, [
        stored(series.kind, series.record, 30, {
          ...DENTIST,
          repeat: { ...RULE, every: 2 },
        }),
        stored(changed.kind, changed.record, 31, {
          ...FIELDS.changed,
          partOf: elsewhere,
        }),
        stored(mark.kind, mark.record, 32, { date: elsewhere, hidden: true }),
      ]),
    )
    expect(result.differences).toMatchObject([
      { ...series, name: "Dentiste", field: "repeat", onDevice: RULE },
    ])
  })

  it.each([
    [false, false],
    [true, true],
  ])("asks for a mark alone when it hides: %s", async (hidden, isAsked) => {
    const { result, after } = await compareWith(
      { records: [item(mark.kind, mark.record, { date: DATE, hidden })] },
      account(50, []),
    )
    expect(result.sheet !== null).toBe(isAsked)
    expect(after.queue).toHaveLength(1)
  })
})
