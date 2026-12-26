import { expect, it } from "vitest"
import type { LocalRecord, OfferedText } from "../../../src/sync/contract"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"
import { getEarlierId } from "../../../src/sync/engine/earlierOffers"
import { Judge } from "./judge"

const START = Date.UTC(2026, 9, 1, 8)
const LATER = START + 10 * 24 * 60 * 60 * 1000
const lineOf = (
  record: string,
  state: Partial<OfferedText> = {},
): OfferedText => ({
  kind: "personalEvent",
  record,
  fields: { title: "asked" },
  tasks: [],
  deletedHere: false,
  offeredAt: new Date(START).toISOString(),
  closed: false,
  restored: false,
  ...state,
})
const closed = { closed: true }
const back = (record: string, title = "asked"): LocalRecord => ({
  kind: "personalEvent",
  record: getRestoredId({ kind: "personalEvent", record }),
  fields: { title },
})
const toDump = (...items: readonly LocalRecord[]) =>
  new Map(items.map((item) => [`${item.kind}/${item.record}`, item]))

/** The student asked for the first line, and its text leaves the screen now. */
const leave =
  (
    others: readonly OfferedText[],
    after: readonly OfferedText[],
    shown: readonly LocalRecord[] = [],
    decidedAt = LATER,
  ) =>
  () => {
    let now = START
    const judge = new Judge(
      () => now,
      (token) => token,
    )
    const first = lineOf("first")
    const dump = toDump(back("first"))
    const offers = [{ ...first, ...closed, restored: true }]
    judge.gaveBack(0, 1, first, toDump(), { dump, offers })
    now = LATER
    judge.keepsAsked(
      0,
      { dump, offers: [...offers, ...others] },
      { dump: toDump(...shown), offers: after },
      decidedAt,
    )
  }
const NO_LINE = "has no open line with 30 new days"

it("asks for an open line when a text asked for leaves the screen", () => {
  const offeredAt = new Date(LATER).toISOString()
  expect(leave([], [lineOf("first", { offeredAt })])).not.toThrow()
  expect(leave([], [lineOf("first", closed)])).toThrow(NO_LINE)
  expect(leave([], [lineOf("first")])).toThrow(NO_LINE)
})

it("counts the 30 days from when the app decided, and not from an earlier line", () => {
  const second = LATER - 1000
  const since = (at: number) => [
    lineOf("first", { offeredAt: new Date(at).toISOString() }),
  ]
  expect(leave([], since(second), [], second)).not.toThrow()
  expect(leave([], since(second), [], LATER)).toThrow(NO_LINE)
  expect(leave([], since(second - 1), [], second)).toThrow(NO_LINE)
})

it("accepts a line that was open or closed before", () => {
  const open = lineOf("other")
  expect(leave([open], [open])).not.toThrow()
  expect(
    leave([lineOf("other", closed)], [lineOf("other", closed)]),
  ).not.toThrow()
})

it("refuses an open line that closes, unless all of it is back", () => {
  const before = [lineOf("other"), lineOf("third", closed)]
  const after = before.map((line) => ({ ...line, ...closed }))
  expect(leave(before, after)).toThrow(NO_LINE)
  expect(leave(before, after, [back("other", "later")])).not.toThrow()
  expect(leave(before, after, [back("third", "later")])).toThrow(NO_LINE)
})

it("refuses an open line that closes for the item of another line with its text", () => {
  const other = lineOf("other")
  const beside = getEarlierId(other)
  const after = [{ ...other, ...closed }]
  expect(leave([other], after, [back(beside, "later")])).toThrow(NO_LINE)
})
