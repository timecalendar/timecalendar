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
      line = LINE,
      offers = [],
    }: {
      areKept?: boolean
      isAdded?: boolean
      line?: OfferedText
      offers?: OfferedText[]
    } = {},
  ) =>
  () => {
    const joining: Joining = {
      before: { dump: before, queue: [], offers: [line] },
      after: { dump: after, queue: [], offers },
      account,
      deleted: new Set(),
      setAside: null,
      earlierCopy: null,
      isCopyOver: false,
      addressOf: (token) => token,
      knows: () => true,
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

it("finds a hidden text in the line of the item that was on the screen", () => {
  const line = { ...LINE, record: BACK.record, closed: false, restored: false }
  const before = toDump(BACK)
  const endWith = (after: OfferedText, dump = before) =>
    endLine({ before: dump }, undefined, { offers: [after] })
  expect(endWith(line)).not.toThrow()
  // Another text, a line in no open list, or a text that was not on the screen.
  const another = { ...line, fields: { title: "Dentist" } }
  for (const after of [
    another,
    { ...line, closed: true },
    { ...line, closed: true, restored: true },
  ])
    expect(endWith(after)).toThrow("is no longer offered")
  expect(endWith(line, toDump())).toThrow("is no longer offered")
  // The student had a line on this list, and it is not there any more.
  const open = { ...LINE, closed: false, restored: false }
  expect(
    endLine({ before }, undefined, { line: open, offers: [line] }),
  ).toThrow("is no longer offered")
})

const MOVED = { ...LINE, record: getEarlierId(LINE), restored: false }

it("finds a line that moved, when it has the same text", () => {
  for (const closed of [true, false])
    expect(
      endLine({}, undefined, { offers: [{ ...MOVED, closed }] }),
    ).not.toThrow()
  const another = { ...MOVED, fields: { title: "Dentist" } }
  expect(endLine({}, undefined, { offers: [another] })).toThrow(
    "is no longer offered",
  )
})

it("refuses a line that moved where the student cannot see it", () => {
  const offers = [{ ...MOVED, restored: true }]
  expect(endLine({}, undefined, { offers })).toThrow("is no longer offered")
})

it("refuses a line that moved, and that is not as the student left it", () => {
  for (const closed of [true, false]) {
    const line = { ...LINE, restored: false, closed }
    const endWith = (after: OfferedText) =>
      endLine({}, undefined, { line, offers: [after] })
    expect(endWith({ ...MOVED, closed })).not.toThrow()
    expect(endWith({ ...MOVED, closed: !closed })).toThrow(
      "is no longer offered",
    )
  }
  // Closed, then hidden: it is in no list any more.
  const line = { ...LINE, restored: false }
  expect(endLine({}, undefined, { line, offers: [LINE] })).toThrow(
    "is no longer offered",
  )
})

it("lets a task that moved follow its event, when that one is back", () => {
  const event = { kind: "personalEvent", record: EVENT.record }
  const toTask = (owner: string): OfferedText => ({
    ...LINE,
    kind: "task",
    fields: { text: "typed", owner: { personalEvent: owner } },
  })
  const line = toTask(event.record)
  const endWith = (owner: string, ...shown: readonly LocalRecord[]) => {
    const record = getEarlierId(line)
    const offers = [{ ...toTask(owner), record, restored: false }]
    return endLine({ after: toDump(...shown) }, undefined, { line, offers })
  }
  expect(endWith(BACK.record, BACK)).not.toThrow()
  // The event is not back, it never went, or the task goes to another one.
  expect(endWith(BACK.record)).toThrow("is no longer offered")
  expect(endWith(BACK.record, BACK, EVENT)).toThrow("is no longer offered")
  expect(endWith(TWIN.record, BACK, TWIN)).toThrow("is no longer offered")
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
