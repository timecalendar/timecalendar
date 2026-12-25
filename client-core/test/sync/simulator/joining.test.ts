import { expect, it } from "vitest"
import type { LocalRecord, OfferedText } from "../../../src/sync/contract"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"
import { getEarlierId } from "../../../src/sync/engine/earlierOffers"
import { checkOffers, type GoneBy, type Joining } from "./joining"
import type { Dump } from "./judge"

// Another rule often sees the same loss later. So each reason that a hidden line
// may go with is tried here alone.

const EVENT = {
  kind: "personalEvent",
  record: "00000000-0000-4000-8000-000000000001",
  fields: { title: "Dentist", description: "typed" },
}
const LINE: OfferedText = {
  ...EVENT,
  tasks: [],
  deletedHere: false,
  offeredAt: "2026-10-01T08:00:00Z",
  closed: true,
  restored: true,
}
const BACK = { ...EVENT, record: getRestoredId(EVENT) }
const TWIN = { ...EVENT, record: "00000000-0000-4000-8000-000000000002" }

const toDump = (...items: readonly LocalRecord[]): Dump =>
  new Map(items.map((item) => [`${item.kind}/${item.record}`, item]))

/** The line ends with this join, or not. Its item is on the screen, or is not. */
const endLine =
  (
    { before = toDump(), account = toDump(), after = toDump() },
    reason?: GoneBy,
    {
      areKept = true,
      isAdded = true,
      offers = [],
    }: { areKept?: boolean; isAdded?: boolean; offers?: OfferedText[] } = {},
  ) =>
  () => {
    const joining: Joining = {
      before: { dump: before, queue: [], offers: [LINE] },
      after: { dump: after, queue: [], offers },
      account,
      deleted: new Set(),
      setAside: null,
      earlierCopy: null,
      isCopyOver: false,
      addressOf: (token) => token,
    }
    return checkOffers(joining, { areKept, isAdded, whyGone: () => reason })
  }

it.each(["damaged", "setAside", "deleted"] as const)(
  "lets the line go when its item was %s",
  (reason) => {
    expect(endLine({}, reason)).not.toThrow()
  },
)

it("refuses it when nothing explains where the item is", () => {
  expect(endLine({})).toThrow("is no longer offered")
})

it("refuses it when the item is on the screen, whatever happened before", () => {
  expect(endLine({ before: toDump(BACK) }, "damaged")).toThrow(
    "is no longer offered",
  )
})

it("lets it go with an event of the account that took all that was typed", () => {
  const before = toDump(BACK)
  const account = toDump({ ...TWIN, fields: { title: "Dentist" } })
  const after = toDump(TWIN)
  expect(endLine({ before, account, after })).not.toThrow()
})

it("lets a value go that was on the screen: the join has rules for it", () => {
  const before = toDump(BACK)
  const account = toDump({ ...TWIN, fields: { title: "Dentist" } })
  const joining = { before, account, after: account }
  expect(endLine(joining)).not.toThrow()
  // A return to the own account, or [Do not add]: no such rule looks there.
  expect(endLine(joining, undefined, { isAdded: false })).toThrow(
    "is no longer offered",
  )
})

it("refuses it when a value was neither on the screen nor in the account", () => {
  const before = toDump({ ...BACK, fields: { title: "Dentist" } })
  const account = toDump({ ...TWIN, fields: { title: "Dentist" } })
  expect(endLine({ before, account, after: account })).toThrow(
    "is no longer offered",
  )
})

it("refuses it when the join cannot have put the two together", () => {
  const before = toDump(BACK)
  const account = toDump({
    ...TWIN,
    fields: { title: "Dentist", description: "another" },
  })
  expect(endLine({ before, account, after: account })).toThrow(
    "is no longer offered",
  )
})

it("refuses it when the item was gone before it could meet that event", () => {
  const twin = toDump(TWIN)
  expect(endLine({ account: twin, after: twin })).toThrow(
    "is no longer offered",
  )
})

it("finds a line that moved, when it has the same text", () => {
  const moved = { ...LINE, record: getEarlierId(LINE) }
  expect(endLine({}, undefined, { offers: [moved] })).not.toThrow()
  const another = { ...moved, fields: { title: "Dentist" } }
  expect(endLine({}, undefined, { offers: [another] })).toThrow(
    "is no longer offered",
  )
})

it("never lets a line go on to another student, whatever the reason", () => {
  const kept = { areKept: false, offers: [LINE] }
  const twin = toDump(TWIN)
  for (const reason of ["damaged", "setAside", "deleted"] as const)
    expect(endLine({}, reason, kept)).toThrow("still offered to somebody else")
  // The same event of the account changes nothing.
  expect(endLine({ account: twin, after: twin }, "damaged", kept)).toThrow(
    "still offered to somebody else",
  )
})
