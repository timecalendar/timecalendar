import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { toDayKey } from "./dates.ts"
import { findNextWeekWithEvents, hasEventsInWeek } from "./next-week.ts"
import { makeEvent } from "./test-fixtures.ts"

const WEEK = new Date("2026-12-07T00:00:00") // Monday

const key = (date: Date | null) => (date ? toDayKey(date) : null)

describe("findNextWeekWithEvents", () => {
  it("returns null when nothing is scheduled later", () => {
    const events = [
      makeEvent("past", "2026-12-08T08:00:00", "2026-12-08T10:00:00"),
    ]
    assert.equal(findNextWeekWithEvents(events, WEEK), null)
    assert.equal(findNextWeekWithEvents([], WEEK), null)
  })

  it("skips empty weeks (e.g. holidays) to the first week with events", () => {
    const events = [
      makeEvent("now", "2026-12-08T08:00:00", "2026-12-08T10:00:00"),
      makeEvent("january", "2027-01-06T08:00:00", "2027-01-06T10:00:00"),
      makeEvent("later", "2027-01-20T08:00:00", "2027-01-20T10:00:00"),
    ]
    assert.equal(key(findNextWeekWithEvents(events, WEEK)), "2027-01-04")
  })

  it("does not depend on event order", () => {
    const events = [
      makeEvent("later", "2027-01-20T08:00:00", "2027-01-20T10:00:00"),
      makeEvent("january", "2027-01-06T08:00:00", "2027-01-06T10:00:00"),
    ]
    assert.equal(key(findNextWeekWithEvents(events, WEEK)), "2027-01-04")
  })

  it("ignores events of the current week, even on Sunday night", () => {
    const events = [
      makeEvent("sunday", "2026-12-13T20:00:00", "2026-12-13T22:00:00"),
      makeEvent("next", "2026-12-15T08:00:00", "2026-12-15T10:00:00"),
    ]
    assert.equal(key(findNextWeekWithEvents(events, WEEK)), "2026-12-14")
  })

  it("counts an event that runs into the next week", () => {
    const events = [
      makeEvent("overnight", "2026-12-13T22:00:00", "2026-12-14T02:00:00"),
    ]
    assert.equal(key(findNextWeekWithEvents(events, WEEK)), "2026-12-14")
  })

  it("accepts any day of the week as the reference", () => {
    const events = [
      makeEvent("next", "2026-12-16T08:00:00", "2026-12-16T09:00:00"),
    ]
    assert.equal(
      key(findNextWeekWithEvents(events, new Date("2026-12-10T15:00:00"))),
      "2026-12-14",
    )
  })
})

describe("hasEventsInWeek", () => {
  it("detects events within the week only", () => {
    const events = [
      makeEvent("a", "2026-12-14T08:00:00", "2026-12-14T09:00:00"),
    ]
    assert.equal(hasEventsInWeek(events, WEEK), false)
    assert.equal(hasEventsInWeek(events, new Date("2026-12-14T00:00:00")), true)
  })
})
