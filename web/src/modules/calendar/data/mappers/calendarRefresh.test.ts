import { describe, expect, it } from "vitest"
import { refreshAnswer } from "../../testing/refreshAnswer"
import { makeSynced } from "../../testing/workspace"
import { parseCalendarRefresh } from "./calendarRefresh"

const rawClass = {
  uid: "evt-1",
  title: "Réseaux",
  startsAt: "2026-12-14T08:30:00.000Z",
  endsAt: "2026-12-14T10:30:00.000Z",
  type: "cm",
}
const rawCalendar = (token: string, events: unknown = [rawClass]) => ({
  ...makeSynced(token, "L3"),
  events,
})
const tokensOf = (refresh: ReturnType<typeof parseCalendarRefresh>) =>
  refresh.calendars.map(({ calendar }) => calendar.token)

describe("parseCalendarRefresh", () => {
  it("gives the calendars that came back and the missing ones", () => {
    const refresh = parseCalendarRefresh(
      refreshAnswer([rawCalendar("one")], ["two"]),
      ["one", "two"],
    )
    expect(tokensOf(refresh)).toEqual(["one"])
    expect(refresh.calendars[0]?.events).toHaveLength(1)
    expect(refresh.missing).toEqual(["two"])
  })

  it("ignores the status of a calendar that was not asked for", () => {
    const answer = refreshAnswer([rawCalendar("one")], ["other"])
    expect(parseCalendarRefresh(answer, ["one"]).missing).toEqual([])
  })

  it.each([
    ["the bare list of the previous route", [rawCalendar("one")]],
    ["nothing", null],
    ["a page of text", "<html></html>"],
    ["no status", { calendars: [] }],
    ["no calendars", { statuses: [{ token: "one", status: "not_found" }] }],
    [
      "an unknown status",
      { calendars: [], statuses: [{ token: "one", status: "gone" }] },
    ],
    ["a calendar without its status", refreshAnswer([], ["two"])],
  ])("refuses %s", (_, payload) => {
    expect(() => parseCalendarRefresh(payload, ["one"])).toThrow()
  })

  it.each([
    ["no classes", undefined],
    ["classes that are not a list", {}],
    ["classes that are all unreadable", [{ title: "?" }]],
  ])("does not take %s for an empty timetable", (_, events) => {
    const answer = refreshAnswer([rawCalendar("one", events ?? null)])
    expect(parseCalendarRefresh(answer, ["one"])).toEqual({
      calendars: [],
      missing: [],
      unread: ["one"],
    })
  })

  it("lets the others through when a calendar that is found is not there", () => {
    const answer = refreshAnswer([rawCalendar("two")])
    answer.statuses.push({ token: "one", status: "found" })
    const refresh = parseCalendarRefresh(answer, ["one", "two"])
    expect(tokensOf(refresh)).toEqual(["two"])
    expect(refresh).toMatchObject({ missing: [], unread: ["one"] })
  })

  it("accepts the same status twice", () => {
    const answer = refreshAnswer([], ["one", "one"])
    expect(parseCalendarRefresh(answer, ["one"]).missing).toEqual(["one"])
  })

  it.each([
    [
      "a missing calendar that is there",
      {
        calendars: [rawCalendar("one")],
        statuses: [{ token: "one", status: "not_found" }],
      },
    ],
    [
      "a missing calendar that is there and cannot be read",
      {
        calendars: [{ calendar: { token: "one" } }],
        statuses: [{ token: "one", status: "not_found" }],
      },
    ],
    [
      "two statuses for one calendar",
      {
        calendars: [],
        statuses: [
          { token: "one", status: "found" },
          { token: "one", status: "not_found" },
        ],
      },
    ],
    [
      "a calendar that was not asked for",
      refreshAnswer([rawCalendar("one"), rawCalendar("other")]),
    ],
    [
      "two timetables for one calendar",
      refreshAnswer([rawCalendar("one"), rawCalendar("one", [])]),
    ],
  ])("refuses an answer that contradicts itself: %s", (_, payload) => {
    expect(() => parseCalendarRefresh(payload, ["one"])).toThrow()
  })

  it("keeps a timetable that is really empty", () => {
    const answer = refreshAnswer([rawCalendar("one", [])])
    expect(tokensOf(parseCalendarRefresh(answer, ["one"]))).toEqual(["one"])
  })
})
