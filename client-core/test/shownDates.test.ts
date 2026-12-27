import { describe, expect, it } from "vitest"
import { findAgain, findShown, seenOf } from "../src/events"
import { STUDENT } from "./basketDates"
import { lineOf, OPEN_DATE_CASES, playCase } from "./openDateCases"

// Each case in one sync, in several, and in several within the half second where a
// date that is missing can come back.

const WAYS = ["inOne", "apart", "quickly"] as const

describe.each(OPEN_DATE_CASES)("$name", (one) => {
  it.each(WAYS)("%s", async (how) => {
    const shown = await playCase(one, how, (content, seen, isAway) => {
      const find = isAway ? findAgain : findShown
      const date = find(content, seen, STUDENT)
      return (
        date && {
          line: lineOf(date.event.title, date.startsAt),
          seen: seenOf(date),
        }
      )
    })
    expect(shown).toBe(one.shown[how])
  })
})
