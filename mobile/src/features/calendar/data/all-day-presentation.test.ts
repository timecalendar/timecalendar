import { bucketAllDayTiles } from "./all-day-presentation"
import {
  type CalendarEvent,
  type CalendarEventSource,
  type DateOnlyCalendarEventV1,
} from "./types"

function timed(
  uid: string,
  startsAt: string,
  endsAt: string,
  source: CalendarEventSource = "synced",
): CalendarEvent {
  return {
    version: 1,
    kind: "timed",
    identity: { source, uid },
    id: uid,
    title: uid,
    color: "#1E88E5",
    startsAt: new Date(startsAt),
    endsAt: new Date(endsAt),
    location: undefined,
    allDay: false,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: undefined,
  }
}

function dateOnly(
  uid: string,
  startDay: string,
  endDay: string,
  title = uid,
): DateOnlyCalendarEventV1 {
  return {
    version: 1,
    kind: "date-only",
    identity: { source: "synced", uid },
    id: uid,
    title,
    color: "#1E88E5",
    startDay,
    endDay,
    startsAt: new Date(`${startDay}T00:00:00Z`),
    endsAt: new Date(`${endDay}T00:00:00Z`),
    location: undefined,
    allDay: true,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: undefined,
  }
}

const UTC = { displayZone: "UTC" }
const uids = (tiles: { identity: { uid: string } }[] | undefined) =>
  tiles?.map((tile) => tile.identity.uid)

describe("bucketAllDayTiles", () => {
  it("projects a multi-day date-only event onto each requested day it covers", () => {
    const lanes = bucketAllDayTiles(
      [dateOnly("trip", "2026-06-15", "2026-06-18")],
      ["2026-06-14", "2026-06-15", "2026-06-17", "2026-06-18"],
      UTC,
    )
    expect([...lanes.keys()]).toEqual(["2026-06-15", "2026-06-17"])
    const [first] = lanes.get("2026-06-15")!
    expect(first).toMatchObject({
      key: "synced:trip:2026-06-15",
      firstDay: "2026-06-15",
      lastDay: "2026-06-17",
      spanDays: 3,
      dayIndex: 0,
      continuesBefore: false,
      continuesAfter: true,
      checklist: undefined,
    })
    expect(lanes.get("2026-06-17")![0]).toMatchObject({
      dayIndex: 2,
      continuesBefore: true,
      continuesAfter: false,
    })
  })

  it("keeps a one-day tile on its source:uid key and a degenerate end on its start day", () => {
    const lanes = bucketAllDayTiles(
      [dateOnly("odd", "2026-06-15", "2026-06-15", "")],
      ["2026-06-15"],
      { ...UTC, localizedNoTitle: "Untitled", checklistProgress: new Map() },
    )
    expect(lanes.get("2026-06-15")![0]).toMatchObject({
      key: "synced:odd",
      spanDays: 1,
      title: "Untitled",
    })
  })

  it("puts 24h+ midnight-crossing timed events on the lane and leaves timeline events off it", () => {
    const lanes = bucketAllDayTiles(
      [
        timed("conference", "2026-06-15T12:00:00Z", "2026-06-16T13:00:00Z"),
        timed("class", "2026-06-15T08:00:00Z", "2026-06-15T09:00:00Z"),
        timed("summit", "2026-06-15T12:00:00Z", "2026-06-17T12:00:00Z"),
      ],
      ["2026-06-15", "2026-06-16"],
      {
        ...UTC,
        checklistProgress: new Map([
          ["conference", { completed: 1, total: 2, isComplete: false }],
        ]),
      },
    )
    expect(uids(lanes.get("2026-06-15"))).toEqual(["summit", "conference"])
    expect(lanes.get("2026-06-16")![1]).toMatchObject({
      kind: "timed",
      checklist: { completed: 1, total: 2, isComplete: false },
    })
  })

  it("projects nothing for an unsupported display zone", () => {
    expect(
      bucketAllDayTiles(
        [timed("conference", "2026-06-15T12:00:00Z", "2026-06-16T13:00:00Z")],
        ["2026-06-15"],
        { displayZone: "Not/AZone" },
      ).size,
    ).toBe(0)
  })

  it("sorts by first day, longer span, date-only first, start, source then uid", () => {
    const day = "2026-06-16"
    const lanes = bucketAllDayTiles(
      [
        timed("t-late", "2026-06-16T06:00:00Z", "2026-06-17T07:00:00Z"),
        timed("t-early", "2026-06-16T01:00:00Z", "2026-06-17T02:00:00Z"),
        timed(
          "t-personal",
          "2026-06-16T01:00:00Z",
          "2026-06-17T02:00:00Z",
          "personal",
        ),
        dateOnly("d-b", day, "2026-06-18"),
        dateOnly("d-a", day, "2026-06-18"),
        dateOnly("d-long", day, "2026-06-20"),
        dateOnly("earlier", "2026-06-15", "2026-06-17"),
      ],
      [day],
      UTC,
    )
    expect(uids(lanes.get(day))).toEqual([
      "earlier",
      "d-long",
      "d-a",
      "d-b",
      "t-personal",
      "t-early",
      "t-late",
    ])
  })
})
