import { describe, expect, it } from "vitest"
import type { Fields, OfferedText } from "../../../src/sync/contract"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"
import { Draft } from "../../../src/sync/engine/draft"
import { offerOver } from "../../../src/sync/engine/earlierOffers"
import { restoreOffer } from "../../../src/sync/engine/offers"
import { DENTIST, id } from "../examples/data"

// A series that comes back joins its family again: it has a new id, and says the family
// and the day that it had (docs/projects/repeating-events/design.md).

const NOW = "2026-10-20T08:00:00.000Z"
const kind = "personalEvent"
const FAMILY = id("e", 1)
const RULE = {
  from: "2026-10-20",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: null,
  zone: "Europe/Paris",
}
const SERIES = { ...DENTIST, repeat: RULE }

const line = (fields: Fields, record = FAMILY): OfferedText => ({
  kind,
  record,
  fields,
  tasks: [],
  deletedHere: false,
  offeredAt: NOW,
  closed: false,
  restored: false,
})
/** The event as it comes back from its line. */
function bringBack(fields: Fields, record = FAMILY) {
  const offer = line(fields, record)
  const draft = new Draft({ records: [], queue: [], offers: [offer] })
  restoreOffer({ draft, newId: () => "new" }, offer)
  const back = draft.record({ kind, record: getRestoredId(offer) })
  if (!back) throw new Error("It is not back")
  return { ...back, sent: draft.queue.flatMap((row) => row.fields) }
}

describe("a series that comes back", () => {
  it.each([
    ["the day of its first date", RULE, "2026-10-20"],
    [
      "the day that its dates are named after, once it was moved",
      { ...RULE, from: "2026-10-22", shift: 2 },
      "2026-10-20",
    ],
  ])("says its family and %s", (_, repeat, day) => {
    const { fields, sent } = bringBack({ ...SERIES, repeat })
    const partOf = { event: FAMILY, day }
    expect(fields).toEqual({ ...SERIES, repeat, partOf })
    expect(sent).toContain("partOf")
  })

  it("keeps this name each time that it is deleted and comes back again", () => {
    let back = bringBack(SERIES)
    const { partOf } = back.fields
    for (const _ of [1, 2, 3]) back = bringBack(back.fields, back.record)
    expect(back.fields["partOf"]).toEqual(partOf)
  })

  it("is as it was when it began in the middle of a family", () => {
    const partOf = { event: id("e", 9), day: "2026-10-27" }
    expect(bringBack({ ...SERIES, partOf }).fields).toEqual({
      ...SERIES,
      partOf,
    })
  })

  // Its first date shows, as in an app from before.
  it("says nothing of a rule that this version cannot read", () => {
    const repeat = { ...RULE, unit: "moon" }
    expect(bringBack({ ...SERIES, repeat }).fields).toEqual({
      ...SERIES,
      repeat,
    })
  })
})

it("a changed date comes back in the place of its date, without a rule", () => {
  const partOf = { event: FAMILY, day: "2026-10-27" }
  const { fields, sent } = bringBack({ ...DENTIST, partOf })
  // With `partOf` alone in the account, a joining could give it the rule of another device.
  expect(fields).toEqual({ ...DENTIST, partOf, repeat: null })
  expect(sent).toEqual(expect.arrayContaining(["partOf", "repeat"]))
})

it("an event that never repeated comes back as it was", () => {
  expect(bringBack(DENTIST).fields).toEqual(DENTIST)
})

// Two texts of one series are two lines. The earlier one has an id made from its text, so
// nothing would say any more which family it began.
it("the earlier text of a series says its family in a line of its own", () => {
  const lines = new Map<string, OfferedText>()
  const earlier = line({ ...SERIES, title: "Natation" })
  offerOver(
    {
      offer: (one) => lines.set(one.record, one),
      dropOffer: ({ record }) => lines.delete(record),
    },
    { offers: [earlier], next: line(SERIES), now: NOW },
  )
  const [newer, moved] = [
    lines.get(FAMILY),
    [...lines.values()].find(({ record }) => record !== FAMILY),
  ]
  expect(newer?.fields).toEqual(SERIES)
  expect(moved?.fields).toEqual({
    ...SERIES,
    title: "Natation",
    partOf: { event: FAMILY, day: "2026-10-20" },
  })
})

// A phone from before gave the event back to the account without its rule or its family, and
// this device still has all of it (seed 449781233).
describe("a line made from the text of an older app", () => {
  const partOf = { event: id("e", 9), day: "2026-10-27" }
  const offerFrom = (held: Fields, next: Fields = DENTIST) => {
    const lines: OfferedText[] = []
    offerOver(
      { offer: (one) => lines.push(one), dropOffer: () => undefined },
      {
        offers: [],
        next: line(next),
        held: [{ kind, record: FAMILY, fields: held }],
        now: NOW,
      },
    )
    return lines
  }

  it("takes the rule and the family of a part of a series", () => {
    const [one, ...others] = offerFrom({ ...SERIES, partOf })
    expect(others).toEqual([])
    expect(one?.fields).toEqual({ ...SERIES, partOf })
    expect(bringBack(one?.fields ?? {}).fields).toEqual({ ...SERIES, partOf })
  })

  // An app from before brings the line back as it is: without the null, `partOf` alone.
  it("takes the family of a changed date, and that it does not repeat", () => {
    const [one] = offerFrom({ ...DENTIST, repeat: null, partOf })
    expect(one?.fields).toEqual({ ...DENTIST, repeat: null, partOf })
  })

  it("keeps the family that the newer text says, also when it left it", () => {
    const [one] = offerFrom({ ...SERIES, partOf }, { ...SERIES, partOf: null })
    expect(one?.fields).toEqual({ ...SERIES, partOf: null })
  })

  it("says nothing of a family to an event that never had one", () => {
    expect(offerFrom(DENTIST)[0]?.fields).toEqual(DENTIST)
  })
})
