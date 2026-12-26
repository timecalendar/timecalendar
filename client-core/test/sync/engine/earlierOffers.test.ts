import { describe, expect, it } from "vitest"
import type {
  Fields,
  LocalRecord,
  OfferedText,
} from "../../../src/sync/contract"
import { offerOver } from "../../../src/sync/engine/earlierOffers"

const RECORD = "3f2504e0-4f89-41d3-9a0c-0305e82c3301"
const NOW = "2026-10-20T08:00:00.000Z"

const line = (fields: Fields): OfferedText => ({
  kind: "personalEvent",
  record: RECORD,
  fields,
  tasks: [],
  deletedHere: false,
  offeredAt: "2026-10-04T08:00:00.000Z",
  closed: false,
  restored: false,
})

const toItem = (fields: Fields): LocalRecord => ({
  kind: "personalEvent",
  record: RECORD,
  fields,
})

/** The lines after a deletion with this text, by the ids of their items. */
function offerNext(
  before: readonly OfferedText[],
  fields: Fields,
  held: readonly Fields[] = [],
  asked: readonly Fields[] = [],
): readonly OfferedText[] {
  const lines = new Map(before.map((one) => [one.record, one]))
  offerOver(
    {
      offer: (one) => lines.set(one.record, one),
      dropOffer: ({ record }) => lines.delete(record),
    },
    {
      offers: before,
      next: { ...line(fields), offeredAt: NOW },
      held: held.map(toItem),
      asked: asked.map(toItem),
      now: NOW,
    },
  )
  return [...lines.values()]
}

const time = (startsAt: string, endsAt: string) => ({ startsAt, endsAt })
const TEXT = {
  title: "Caf\u00e9",
  time: time("2026-10-04T09:00:00Z", "2026-10-04T10:00:00Z"),
}

// One text for a student, stored in two ways.
const FORMS: readonly (readonly [string, Fields])[] = [
  ["a text that is empty", { ...TEXT, description: "" }],
  ["a text that was cleared", { ...TEXT, description: null }],
  [
    "an instant with milliseconds",
    {
      ...TEXT,
      time: time("2026-10-04T09:00:00.000Z", "2026-10-04T10:00:00.000Z"),
    },
  ],
  ["an accent in two characters", { ...TEXT, title: "Cafe\u0301" }],
]

describe("two texts for one item", () => {
  const other = { title: "Dentist" }
  const idOf = (lines: readonly OfferedText[]) =>
    lines.find(({ record }) => record !== RECORD)?.record

  it.each(FORMS)("gives the earlier line the same id with %s", (_, fields) => {
    const id = idOf(offerNext([line(TEXT)], other))
    expect(id).toBeDefined()
    expect(idOf(offerNext([line(fields)], other))).toBe(id)
    expect(idOf(offerNext([], other, [fields]))).toBe(id)
  })

  it.each(FORMS)(
    "has one line for a text and the same with %s",
    (_, fields) => {
      expect(offerNext([line(TEXT)], fields)).toHaveLength(1)
      expect(offerNext([line(fields)], TEXT)).toHaveLength(1)
      // The earlier line is there already, and the device holds the other form.
      const lines = offerNext([line(TEXT)], other)
      expect(offerNext(lines, other, [fields])).toHaveLength(2)
      // It is thrown away once more, and takes the line of the item again.
      expect(offerNext(lines, fields)).toHaveLength(2)
    },
  )

  it("never changes the id of a text, for two versions of the app", () => {
    expect(idOf(offerNext([line(TEXT)], other))).toBe(
      "bd02c4f3-6088-8a7f-93fd-51b7dcc96701",
    )
  })

  // A device has the rule as it wrote it, or as the database of the server gives it.
  it("gives one id to a rule, whatever the order of its parts", () => {
    const repeat = {
      from: "2026-10-04",
      shift: 0,
      every: 1,
      unit: "week",
      weekdays: null,
      until: null,
      zone: "Europe/Paris",
    }
    const [first, second] = [
      repeat,
      Object.fromEntries(Object.entries(repeat).toReversed()),
    ].map((one) => idOf(offerNext([line({ ...TEXT, repeat: one })], other)))
    expect(first).toBeDefined()
    expect(second).toBe(first)
    expect(first).not.toBe(idOf(offerNext([line(TEXT)], other)))
  })

  it("has one line when one text is the other one and a note", () => {
    const whole = { ...TEXT, description: "Bring the card" }
    for (const lines of [
      offerNext([line(whole)], TEXT),
      offerNext([line(TEXT)], whole),
      offerNext([], TEXT, [whole]),
    ])
      expect(lines.map(({ fields }) => fields)).toEqual([whole])
  })

  it("gives a line that was brought back its place in the lists again", () => {
    const back = { ...line(other), closed: true, restored: true }
    const lines = offerNext([back], TEXT)
    expect(lines).toHaveLength(2)
    expect(lines.map(({ restored }) => restored)).toEqual([false, false])
  })

  it("has a line for each text when each has a note of its own", () => {
    const [first, second] = ["first", "second"].map((description) => ({
      ...TEXT,
      description,
    }))
    const lines = offerNext([line(first ?? {})], TEXT, [second ?? {}])
    expect(lines.map(({ fields }) => fields)).toEqual(
      expect.arrayContaining([first, second]),
    )
    expect(lines).toHaveLength(2)
  })
})

describe("a line that the student closed", () => {
  const other = { title: "Dentist" }
  const closed = { ...line(TEXT), closed: true }
  const brought = { ...closed, restored: true }
  const isOpen = (lines: readonly OfferedText[], { title }: Fields) =>
    lines
      .filter(({ fields }) => fields.title === title)
      .map((one) => !one.closed && !one.restored)

  it.each([
    ["stays closed", closed, [], [false]],
    ["is open, once it was brought back", brought, [], [true]],
    [
      "is open, when its text was asked for in another line",
      closed,
      [TEXT],
      [true],
    ],
  ])("%s, and its text is thrown away again", (_, before, asked, expected) => {
    expect(isOpen(offerNext([before], TEXT, [], asked), TEXT)).toEqual(expected)
  })

  it.each([
    ["stays closed", closed, [], [false]],
    ["is open, once it was brought back", brought, [], [true]],
    [
      "is open, when its text was asked for in another line",
      closed,
      [TEXT],
      [true],
    ],
  ])("%s, and moves aside for another text", (_, before, asked, expected) => {
    const lines = offerNext([before], other, asked, asked)
    expect(isOpen(lines, TEXT)).toEqual(expected)
    expect(isOpen(lines, other)).toEqual([true])
  })

  it("has 30 new days, as an earlier line that is asked for again", () => {
    const lines = offerNext([line(TEXT)], other).map((one) => ({
      ...one,
      closed: true,
    }))
    const after = offerNext(lines, other, [TEXT], [TEXT])
    expect(
      after.map((one) => [one.fields.title, one.closed, one.offeredAt]),
    ).toEqual(
      expect.arrayContaining([
        [TEXT.title, false, NOW],
        [other.title, true, expect.any(String)],
      ]),
    )
    expect(after).toHaveLength(2)
  })
})
