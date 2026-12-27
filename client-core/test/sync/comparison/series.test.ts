import { describe, expect, it } from "vitest"
import type { Fields } from "../../../src/sync/contract"
import { getDerivedId } from "../../../src/sync/engine"
import { ACCOUNT, DENTIST, EPOCH, EVENT, field, stored } from "../examples/data"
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
  const rule = { ...RULE, every: 2 }
  /** All that a series can lose there, each with the title that the student reads. */
  const DIFFERENCES = [
    { ...series, field: "repeat", onDevice: RULE, inAccount: rule },
    { ...changed, field: "partOf", onDevice: DATE, inAccount: null },
    {
      ...mark,
      field: "hidden",
      onDevice: true,
      inAccount: false,
      date: {
        // The rule of the account does not give it.
        startsAt: null,
        question: "changed",
        onDevice: "changed",
        inAccount: "shown",
      },
    },
  ].map((one) => ({ ...one, name: DENTIST.title }))
  const other = account(50, [
    stored(series.kind, series.record, 30, { ...DENTIST, repeat: rule }),
    // It began a family of its own there.
    stored(changed.kind, changed.record, 31, {
      ...FIELDS.changed,
      partOf: null,
    }),
    stored(mark.kind, mark.record, 32, { ...FIELDS.mark, hidden: false }),
  ])

  it("says each value that is not kept", async () => {
    const { result, copy } = await compareWith({ records: HERE }, other)
    expect(result.differences).toEqual(DIFFERENCES)
    // The copy holds them.
    expect(result.sheet).toBeNull()
    expect(copy).toEqual(HERE)
  })

  it("shows them on the sheet when no copy can hold them", async () => {
    const setAside = {
      savedAt: "2026-03-12T07:30:00Z",
      records: HERE.slice(0, 1),
    }
    const { result } = await compareWith({ records: HERE, setAside }, other)
    expect(result.sheet?.notKept).toEqual(DIFFERENCES)
    expect(result.differences).toEqual(DIFFERENCES)
  })

  describe("names a date after its event", () => {
    const title = "Orthodontiste"
    const renamed = { ...FIELDS.series, title }
    const setAside = { savedAt: "2026-03-12T07:30:00Z", records: HERE }
    const SHOWN = stored(mark.kind, mark.record, 31, {
      ...FIELDS.mark,
      hidden: false,
    })
    const inBoth = [HERE[0], HERE[2]].filter((one) => one !== undefined)
    const markOnly = HERE.slice(2)
    /** The name in the last screen, which is the one of the sheet. */
    const getName = async (
      records: typeof HERE,
      ...event: Parameters<typeof account>[1]
    ) => {
      const { result } = await compareWith(
        { records, setAside },
        account(50, [SHOWN, ...event]),
      )
      expect(result.sheet?.notKept).toEqual(result.differences)
      const said = result.differences.filter(({ kind }) => kind === mark.kind)
      expect(said).toMatchObject([
        { ...mark, field: "hidden", onDevice: true, inAccount: false },
      ])
      return said[0]?.name
    }

    it.each([
      ["before it, and is new here", 30, markOnly],
      ["after it, and is new here", 32, markOnly],
    ])("when the event comes %s", async (_, version, records) => {
      const event = stored(series.kind, series.record, version, renamed)
      expect(await getName(records, event)).toBe(title)
    })

    it.each([
      ["before it", 30],
      ["after it", 32],
    ])("by no title when each side has its own, %s", async (_, version) => {
      const event = stored(series.kind, series.record, version, renamed)
      expect(await getName(inBoth, event)).toBeNull()
      const same = stored(series.kind, series.record, version, FIELDS.series)
      expect(await getName(inBoth, same)).toBe(FIELDS.series.title)
    })

    it("only when there is one: never received, or deleted", async () => {
      const event = { ...series, version: 32, deleted: true } as const
      expect(await getName(markOnly)).toBeNull()
      expect(await getName(markOnly, event)).toBeNull()
      expect(await getName(inBoth, event)).toBeNull()
    })
  })

  // It only fills, and nobody typed it.
  it("asks nothing for a name that the account never had", async () => {
    const { result, after } = await compareWith(
      { records: HERE.slice(1, 2) },
      account(50, [
        stored(changed.kind, changed.record, 31, {
          ...DENTIST,
          location: "5 quai Nord",
        }),
      ]),
    )
    expect(result.sheet).toBeNull()
    expect(result.differences).toEqual([])
    expect(rowsOf(after)).toMatchObject([
      { ...changed, action: "set", fields: ["partOf"], at: null },
    ])
  })

  it.each([true, false])(
    "asks nothing for a mark alone, which goes only to an account with its series: %s",
    async (hidden) => {
      const records = [item(mark.kind, mark.record, { date: DATE, hidden })]
      const without = await compareWith({ records }, account(50, []))
      expect(without.result.sheet).toBeNull()
      expect(without.after.queue).toEqual([])
      expect(without.after.records).toEqual([])

      const beside = await compareWith(
        { records },
        account(50, [stored(series.kind, series.record, 1, FIELDS.series)]),
      )
      expect(beside.result.sheet).toBeNull()
      expect(beside.after.queue).toMatchObject([mark])
    },
  )
})
