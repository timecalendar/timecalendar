import { describe, expect, it } from "vitest"
import type { Fields, OfferedText, QueueRow } from "../../../src/sync/contract"
import {
  getReplacing,
  hasTextBeside,
  offerOver,
} from "../../../src/sync/engine/earlierOffers"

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

/** The lines after a deletion with this text, by the ids of their items. */
function offerNext(
  before: readonly OfferedText[],
  fields: Fields,
  held: readonly Fields[] = [],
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
      held: held.map((one) => ({
        kind: "personalEvent",
        record: RECORD,
        fields: one,
      })),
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

  it("has one more line when the line of the earlier text waits for another item", () => {
    const [there] = offerNext([line(TEXT)], other).filter(
      ({ record }) => record !== RECORD,
    )
    const waiting = { closed: true, restored: true }
    const lines = offerNext(
      [
        { ...line(TEXT), ...there, ...waiting },
        { ...line(TEXT), ...waiting },
      ],
      other,
    )
    // The one that waits may end with its own item: the text is in an open line too.
    expect(lines).toHaveLength(3)
    expect(lines[0]).toEqual({ ...there, ...waiting })
    expect(lines[2]).toEqual({
      ...line(TEXT),
      record: lines[2]?.record,
      offeredAt: NOW,
    })
    // The same page again adds none.
    expect(offerNext(lines, other)).toHaveLength(3)
  })

  it("moves a line that waits onto the one that the student closed, with its tasks", () => {
    const [there] = offerNext([line(TEXT)], other).filter(
      ({ record }) => record !== RECORD,
    )
    const task = { kind: "task", record: "a task", fields: { text: "closed" } }
    const shut = { ...line(TEXT), ...there, tasks: [task], closed: true }
    const lines = offerNext(
      [shut, { ...line(TEXT), closed: true, restored: true }],
      other,
    )
    expect(lines).toHaveLength(2)
    expect(lines[0]).toEqual(shut)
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

describe("what was typed here, when a deletion brings another text", () => {
  const waiting = (more: Partial<QueueRow> = {}): QueueRow => ({
    kind: "personalEvent",
    record: RECORD,
    id: "waiting",
    action: "set",
    fields: ["title", "description", "color"],
    at: NOW,
    seen: 5,
    replaces: [],
    accepted: null,
    refused: [],
    ...more,
  })
  const typed: Fields = {
    title: "here",
    description: "here",
    color: "#000001",
  }
  const there = { title: "there", description: "there", color: "#000002" }
  const at = (title: number, description: number) => ({
    title,
    description,
    color: 9,
  })
  const getNames = (
    marker: Parameters<typeof getReplacing>[2],
    { rows = [waiting()], own = typed } = {},
  ) => Object.keys(getReplacing({ typed: own, rows }, "personalEvent", marker))

  it("replaces each text that this device had received, and no other", () => {
    const names = (title: number, description: number) =>
      getNames({ discarded: there, discardedVersions: at(title, description) })
    expect(names(5, 5)).toEqual(["title", "description", "color"])
    expect(names(6, 5)).toEqual(["description", "color"])
    expect(names(5, 6)).toEqual(["title", "color"])
    // A color is not a text: the one chosen here stays in the line of the item.
    expect(names(6, 6)).toEqual(["color"])
  })

  it("replaces no other text of a server that says no versions", () => {
    expect(getNames({ discarded: there })).toEqual(["color"])
    expect(getNames({})).toEqual(["title", "description", "color"])
  })

  it("counts what a student typed over this field, and nothing else", () => {
    const discardedVersions = at(6, 5)
    const namesWith = (more: Partial<QueueRow>) =>
      getNames(
        { discarded: there, discardedVersions },
        { rows: [waiting(), waiting({ id: "later", seen: 6, ...more })] },
      )
    expect(namesWith({})).toContain("title")
    expect(namesWith({ at: null })).not.toContain("title")
    expect(namesWith({ fields: ["color"] })).not.toContain("title")
    // Its value came to the account, and another one waits.
    expect(namesWith({ accepted: 7 })).not.toContain("title")
  })

  it("does not say one text twice", () => {
    const own = { title: "Cafe\u0301" }
    const discarded = { title: "Caf\u00e9" }
    expect(getNames({ discarded }, { own })).toEqual(["title"])
  })

  it("counts a text that was cleared here as typed, and never as a text", () => {
    const own = { title: "here", description: null }
    const marker = { discarded: there, discardedVersions: at(5, 5) }
    const rows = [waiting()]
    const replacing = getReplacing(
      { typed: own, rows },
      "personalEvent",
      marker,
    )
    expect(replacing).toEqual(own)
    expect(hasTextBeside("personalEvent", own, {})).toBe(true)
    expect(hasTextBeside("personalEvent", own, { title: "here" })).toBe(false)
    const empty = { description: "", color: "#000001" }
    expect(hasTextBeside("personalEvent", empty, {})).toBe(false)
  })

  it("loses no text to a field that was cleared here", () => {
    const own = { title: "here", description: null }
    const discarded = { title: "here", description: "there" }
    expect(getNames({ discarded }, { own })).toEqual(["title"])
    // Nor does a cleared one of the account take the place of what was typed.
    expect(getNames({ discarded: own }, { own: discarded })).toEqual([
      "title",
      "description",
    ])
  })
})
