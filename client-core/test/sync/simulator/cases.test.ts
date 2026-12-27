import { describe, expect, it } from "vitest"
import { ALL_CASES } from "./allCases"
import { BOTH_TEXTS } from "./bothTextsCases"
import type { Case } from "./cases"
import { CLOSED_LINE_CASES } from "./closedLineCases"
import { RESTORED_LINE_CASES } from "./restoredLineCases"
import { JOINING_CASES } from "./joiningCases"
import { LINE_CASES } from "./lineCases"
import { LINE_END_CASES } from "./lineEndCases"
import { MOVED_TASKS } from "./movedTaskCases"
import { MOVED_TO_DELETED } from "./movedToDeletedCases"
import { OFFER_CASES } from "./offerCases"
import { runCase } from "./runCase"

async function play(one: Case): Promise<void> {
  const { failure, used } = await runCase(one)
  expect(failure).toBeNull()
  expect(used).toEqual(one.accepts)
}

describe("the scripts written by hand", () => {
  it.each(ALL_CASES)("$name", play)
})

/** They stop after some pages, so the size of a page is a part of the script. */
const STOP_BETWEEN_PAGES = [
  "restored line: its event is gone, and the deletion of the task comes a page later",
  "line: the other text was restored before, and a second restore deletes it again",
  "offer: a comparison closes the line of an event that came back, without a second request",
  "line: a task joins the event that is back, and the account has another text there",
  "line: a task joins the event that is back, and a full download has another text there",
  "line: a task joins the event that is back, and the account has another text there after 31 days",
  "line: the 30 days of a text that is sent begin when it leaves the screen",
  "line: the student closes the line of a text that is sent, and the text loses",
  "line: a closed line has the text of a task that joins the event, and the text loses",
  "calendars: the answer of a merge is lost, a rename, a deletion, and a copy repeats it all",
]

// The deletions of an event and of its tasks nearly always come in one page: that
// of the server is large. A page that is full ends between them.
describe.each([1, 1000])("the same scripts, in pages of %i", (page) => {
  const cases = [
    ...CLOSED_LINE_CASES,
    ...RESTORED_LINE_CASES,
    ...LINE_CASES,
    // The others stop after some pages.
    ...LINE_END_CASES.filter((one) => one.script.page > 1),
    ...OFFER_CASES,
    ...JOINING_CASES,
  ].filter(
    ({ name, script }) =>
      script.page !== page && !STOP_BETWEEN_PAGES.includes(name),
  )
  it.each(cases)("$name", (one) =>
    play({ ...one, script: { ...one.script, page } }),
  )
})

// In pages of 1, the account takes an edit and a deletion in two messages.
describe.each([1, 2, 50])("a task that changed event, in pages of %i", (page) =>
  it.each([...MOVED_TASKS, ...MOVED_TO_DELETED, ...BOTH_TEXTS])(
    "$name",
    (one) => play({ ...one, script: { ...one.script, page } }),
  ),
)
