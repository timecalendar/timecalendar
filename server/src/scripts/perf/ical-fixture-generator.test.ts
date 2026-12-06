import { findEventChanges } from "modules/calendar-log/models/change-detection/find-event-changes"
import { CalendarEventHelper } from "modules/calendar/helpers/calendar-event.helper"
import { parseIcal } from "modules/fetch/parsers/parse-ical"
import { buildMonsterIcalFixture } from "./ical-fixture-generator"

describe("perf monster iCal fixture generator", () => {
  const eventHelper = new CalendarEventHelper()
  const referenceDate = new Date("2027-01-01T00:00:00.000Z")

  it("is deterministic across calls", () => {
    const a = buildMonsterIcalFixture({
      calendarIndex: 2,
      nonRepeatingCount: 60,
      recurringCount: 10,
      exceptionCount: 10,
      variant: "v1",
    })
    const b = buildMonsterIcalFixture({
      calendarIndex: 2,
      nonRepeatingCount: 60,
      recurringCount: 10,
      exceptionCount: 10,
      variant: "v1",
    })
    expect(a).toBe(b)
  })

  it("produces large diffs between v1 and v2 and detects unstable-uids", () => {
    const opts = {
      calendarIndex: 0,
      nonRepeatingCount: 120,
      recurringCount: 20,
      exceptionCount: 20,
      distinctSubjects: 15,
    }
    const v1 = parseIcal(
      buildMonsterIcalFixture({ ...opts, variant: "v1" }),
    ).map((e) => eventHelper.fromFetcherCalendarEvent(e))
    const v2 = parseIcal(
      buildMonsterIcalFixture({ ...opts, variant: "v2" }),
    ).map((e) => eventHelper.fromFetcherCalendarEvent(e))
    const unstable = parseIcal(
      buildMonsterIcalFixture({ ...opts, variant: "unstable-uids" }),
    ).map((e) => eventHelper.fromFetcherCalendarEvent(e))

    expect(v1).toHaveLength(140)
    const diff = findEventChanges(referenceDate, v1, v2)
    expect(diff.oldItems).toHaveLength(20)
    expect(diff.changedItems).toHaveLength(40)
    expect(diff.newItems).toHaveLength(20)

    const unstableDiff = findEventChanges(referenceDate, v1, unstable)
    expect(unstableDiff).toEqual({
      oldItems: [],
      newItems: [],
      changedItems: [],
    })
  })
})
