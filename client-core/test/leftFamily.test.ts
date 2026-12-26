import { describe, expect, it } from "vitest"
import {
  dateFormValuesOf,
  planAnswer,
  type RuleChange,
  type SeenDate,
  seenOf,
  type SeriesAnswer,
  type SeriesContent,
  stateOfSeen,
} from "../src/events"
import {
  ask,
  BASKETS,
  changeOn,
  dateOn,
  editElsewhere,
  mergeOf,
  requestOn,
  STUDENT,
} from "./basketDates"
import { createIds, receiveAll } from "./seriesEdits"

// What a page says of its date when that one has the name of a family that its event left.
// Added again after "gone", a date that is still there would show twice.

const isOf = (content: SeriesContent, seen: SeenDate) =>
  stateOfSeen(content, seen, STUDENT).is

/** Two devices cut the series on 29 October, and one of them a day earlier in the week. */
const cut = (hours: number, title: string) =>
  editElsewhere(
    BASKETS,
    changeOn(BASKETS, "2026-10-29", hours, title),
    "following",
  )
const TWO = mergeOf(BASKETS, cut(0, "Handball"), cut(-24, "Swimming"))

const remove = (
  content: SeriesContent,
  day: string,
  answer: SeriesAnswer = "this",
) => editElsewhere(content, requestOn(content, day), answer)
const change = (content: SeriesContent, day: string, hours = 0) =>
  editElsewhere(content, changeOn(content, day, hours), "this")
/** What its first task gives to a date: an event of its own. */
const own = (content: SeriesContent, day: string) =>
  editElsewhere(content, requestOn(content, day, { do: "own" }), "this")
const repeat = (
  content: SeriesContent,
  day: string,
  rule: RuleChange | null,
  answer: SeriesAnswer,
) => {
  const opened = dateFormValuesOf(dateOn(content, day))
  const form = { opened, saved: opened, zone: "Europe/Paris" }
  const edit = { do: "change" as const, form, repeat: rule }
  return editElsewhere(content, requestOn(content, day, edit), answer)
}
/** Deleted, then made again by the undo. */
const madeAgain = (content: SeriesContent, day: string) => {
  const request = requestOn(content, day)
  const asked = ask(content, request)
  const given = { asked, answer: "all" as const, ids: createIds() }
  const { plan } = planAnswer(content, request, given, STUDENT)!
  return receiveAll(receiveAll(content, plan.writes), plan.undo)
}

describe.each([
  { part: "Handball", day: "2026-10-29", other: "2026-10-28" },
  { part: "Swimming", day: "2026-10-28", other: "2026-10-29" },
])(
  "a date of $part, when two parts of one day leave",
  ({ part, day, other }) => {
    const date = dateOn(TWO, day)
    const seen = seenOf(date)

    it.each<[string, SeriesContent, string]>([
      ["it is there", TWO, "found"],
      ["the other one is changed", change(TWO, other), "found"],
      ["it gets its first task", own(TWO, day), "changed"],
      ["it has another title", change(TWO, day), "changed"],
      ["it has other hours", change(TWO, day, 2), "changed"],
      ["it is on another day", change(TWO, day, 48), "changed"],
      [
        "it gets a task once they are apart",
        own(change(TWO, other), day),
        "changed",
      ],
      ["it is deleted", remove(TWO, day), "gone"],
      ["it is deleted with its task", remove(own(TWO, day), day), "gone"],
      ["its series is deleted", remove(TWO, day, "all"), "gone"],
      [
        "its series is deleted with its task",
        remove(own(TWO, day), day, "all"),
        "gone",
      ],
    ])("%s", (_, content, is) => {
      expect(date.event.title).toBe(part)
      expect(seen.name?.event).toBe("basket")
      expect(isOf(content, seen)).toBe(is)
    })
  },
)

describe("a date that is deleted elsewhere", () => {
  const CUT = cut(0, "Handball")
  const RENAMED = change(BASKETS, "2026-10-29")
  it.each([
    ["of a first series", BASKETS, "2026-10-15"],
    ["of a series, later on", BASKETS, "2026-10-29"],
    ["of a later part, its first one", CUT, "2026-10-29"],
    ["of a later part, later on", CUT, "2026-11-05"],
    ["that was changed", RENAMED, "2026-10-29"],
  ])("is gone, alone or with its series: %s", (_, content, day) => {
    const seen = seenOf(dateOn(content, day))
    expect(isOf(content, seen)).toBe("found")
    expect(isOf(remove(content, day), seen)).toBe("gone")
    if (seen.isOnce) return
    expect(isOf(remove(content, day, "all"), seen)).toBe("gone")
  })
})

describe("a later part that is stopped, and repeats again since", () => {
  const CUT = cut(0, "Handball")
  const seen = seenOf(dateOn(CUT, "2026-10-29"))
  const stopped = repeat(CUT, "2026-10-29", null, "following")
  const again = repeat(
    stopped,
    "2026-10-29",
    { every: 1, unit: "week", zone: "Europe/Paris" },
    "this",
  )

  it("has its date when an undo made it again under another id", () => {
    const back = madeAgain(again, "2026-10-29")
    expect(back.events.some(({ id }) => id === seen.event)).toBe(false)
    expect(isOf(back, seen)).toBe("changed")
  })

  it("has it no more once it is deleted", () => {
    expect(isOf(remove(again, "2026-10-29", "all"), seen)).toBe("gone")
  })
})
