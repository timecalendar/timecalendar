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

// An offered text says the event of its task, or the family of its date. Both are the
// ones of the account once they met one there, whatever the student answered.
const RULE = {
  from: "2026-10-05",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: null,
  zone: "Europe/Paris",
}
const LATER = "2026-10-12"
const series = (record: string, shift = 0): LocalRecord => ({
  ...EVENT,
  record,
  fields: { title: "Swim", repeat: { ...RULE, shift } },
})
const toLine = (kind: string, fields: LocalRecord["fields"]): OfferedText => ({
  ...LINE,
  kind,
  record: "00000000-0000-4000-8000-000000000003",
  fields,
  closed: false,
  restored: false,
})
/** The device holds the first of these, and the account the second one. */
const endOffer = (
  [was, now]: readonly [LocalRecord, LocalRecord],
  line: OfferedText,
  after: OfferedText,
) =>
  [true, false].map((isAdded) =>
    endLine(
      { before: toDump(was), account: toDump(now), after: toDump(now) },
      undefined,
      { line, offers: [after], isAdded },
    ),
  )

it("asks that an offered task names the event that its own one met", () => {
  const task = (owner: string) =>
    toLine("task", { text: "Goggles", owner: { personalEvent: owner } })
  const pairs = [
    [EVENT, TWIN],
    [series(EVENT.record), series(TWIN.record)],
  ] as const
  for (const pair of pairs) {
    const line = task(EVENT.record)
    for (const end of endOffer(pair, line, task(TWIN.record)))
      expect(end).not.toThrow()
    for (const end of endOffer(pair, line, line))
      expect(end).toThrow("is no longer offered")
  }
  // It did not meet the other one, so nothing changes.
  const other = { ...TWIN, fields: { title: "Swim" } }
  const line = task(EVENT.record)
  for (const end of endOffer([EVENT, other], line, line))
    expect(end).not.toThrow()
  for (const end of endOffer([EVENT, other], line, task(TWIN.record)))
    expect(end).toThrow("is no longer offered")
})

it("asks that an offered date names the family that its own one met", () => {
  const date = (event: string, day = LATER) =>
    toLine("personalEvent", {
      title: "Match",
      repeat: null,
      partOf: { event, day },
    })
  const line = date(EVENT.record)
  const pair = [series(EVENT.record), series(TWIN.record)] as const
  for (const end of endOffer(pair, line, date(TWIN.record)))
    expect(end).not.toThrow()
  for (const wrong of [line, date(TWIN.record, "2026-10-13")])
    for (const end of endOffer(pair, line, wrong))
      expect(end).toThrow("is no longer offered")
  // The one of the account was moved by a day: its names are those of the day before.
  const moved = [series(EVENT.record), series(TWIN.record, 1)] as const
  for (const end of endOffer(moved, line, date(TWIN.record, "2026-10-11")))
    expect(end).not.toThrow()
  for (const end of endOffer(moved, line, date(TWIN.record)))
    expect(end).toThrow("is no longer offered")
})
