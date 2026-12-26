import { readUserCalendars } from "@/features/calendar-sources/data"
import { readChecklistProgress } from "@/features/event-checklists"
import { readPersonalEventRowsInRange } from "@/features/personal-events"

import { readCalendarWindow } from "./calendar-window-reader"
import {
  selectSyncedDateOnlyRowsInRange,
  selectSyncedTimedRowsInRange,
} from "./sync/hooks"
import { chunkRange } from "./window-chunks"

jest.mock("@/features/calendar-sources/data", () => ({
  readUserCalendars: jest.fn(),
}))
jest.mock("@/features/event-checklists", () => ({
  readChecklistProgress: jest.fn(),
}))
jest.mock("@/features/personal-events", () => ({
  readPersonalEventRowsInRange: jest.fn(),
}))
jest.mock("./sync/hooks", () => ({
  selectSyncedTimedRowsInRange: jest.fn(),
  selectSyncedDateOnlyRowsInRange: jest.fn(),
}))

const mockCalendars = readUserCalendars as jest.Mock
const mockChecklist = readChecklistProgress as jest.Mock
const mockPersonal = readPersonalEventRowsInRange as jest.Mock
const mockSynced = selectSyncedTimedRowsInRange as jest.Mock
const mockDateOnly = selectSyncedDateOnlyRowsInRange as jest.Mock

/** The query that a select gives, with these rows in the database. */
const answers = (select: jest.Mock, rows: readonly object[]) =>
  select.mockReturnValue({ all: () => rows })

function dateOnlyRow(uid: string, startDay: string, endDay: string) {
  return {
    ...syncedRow(uid, `${startDay}T00:00:00.000Z`, `${endDay}T00:00:00.000Z`),
    allDay: true,
  }
}

function chunkUids(read: ReturnType<typeof readCalendarWindow>, start: number) {
  return read.chunks.get(start)?.events.map((event) => event.identity.uid)
}

function syncedRow(uid: string, startsAt: string, endsAt: string) {
  return {
    uid,
    title: uid,
    color: "#112233",
    groupColor: "#112233",
    startsAt,
    endsAt,
    exportedAt: "2026-09-13T08:00:00.000Z",
    location: null,
    description: null,
    allDay: false,
    teachers: "[]",
    tags: "[]",
    fields: null,
    type: "cm",
    userCalendarId: "cal-1",
  }
}

const first = chunkRange(20_724, "UTC")
const second = chunkRange(20_752, "UTC")

beforeEach(() => {
  jest.clearAllMocks()
  answers(mockDateOnly, [])
  answers(mockSynced, [
    syncedRow(
      "in-first",
      "2026-09-28T08:00:00.000Z",
      "2026-09-28T09:00:00.000Z",
    ),
    syncedRow(
      "in-second",
      "2026-10-26T08:00:00.000Z",
      "2026-10-26T09:00:00.000Z",
    ),
    syncedRow("bad", "not-a-date", "2026-10-26T09:00:00.000Z"),
  ])
  mockPersonal.mockReturnValue([
    {
      uid: "personal",
      title: "Study",
      color: "#334455",
      startsAt: "2026-10-27T10:00:00.000Z",
      endsAt: "2026-10-27T11:00:00.000Z",
      exportedAt: "2026-09-13T08:00:00.000Z",
      location: null,
      description: null,
    },
  ])
  mockCalendars.mockReturnValue([
    { id: "cal-1", visible: true },
    { id: "cal-2", visible: false },
  ])
  mockChecklist.mockReturnValue(
    new Map([["personal", { completed: 1, total: 1, isComplete: true }]]),
  )
})

describe("readCalendarWindow", () => {
  it("scans each table once over the union of the chunks and splits rows per chunk", () => {
    const read = readCalendarWindow({
      chunks: [second, first],
      displayZone: "UTC",
    })

    expect(mockSynced).toHaveBeenCalledTimes(1)
    expect(mockSynced).toHaveBeenCalledWith({ from: first.from, to: second.to })
    expect(mockDateOnly).toHaveBeenCalledTimes(1)
    expect(mockDateOnly).toHaveBeenCalledWith({
      fromDay: "2026-09-28",
      toDay: "2026-11-23",
    })
    expect(mockPersonal).toHaveBeenCalledWith({
      from: first.from,
      to: second.to,
    })
    expect(mockChecklist).toHaveBeenCalledWith([
      "in-first",
      "in-second",
      "personal",
    ])
    expect(
      read.chunks.get(first.start)?.events.map((event) => event.identity.uid),
    ).toEqual(["in-first"])
    expect(
      read.chunks.get(second.start)?.events.map((event) => event.identity.uid),
    ).toEqual(["in-second", "personal"])
    expect(read.chunks.get(first.start)?.checklist.size).toBe(0)
    expect(read.chunks.get(second.start)?.checklist.get("personal")).toEqual({
      completed: 1,
      total: 1,
      isComplete: true,
    })
    expect(Object.isFrozen(read.chunks.get(first.start)?.events)).toBe(true)
    expect([...read.visibleCalendarIds]).toEqual(["cal-1"])
    expect(read.rejectedCounts["invalid-start"]).toBe(1)
  })

  it("gives an overnight event crossing a chunk boundary to both chunks", () => {
    answers(mockSynced, [
      syncedRow(
        "overnight",
        "2026-10-25T23:00:00.000Z",
        "2026-10-26T01:00:00.000Z",
      ),
    ])
    const read = readCalendarWindow({
      chunks: [first, second],
      displayZone: "UTC",
    })
    expect(chunkUids(read, first.start)).toEqual(["overnight"])
    expect(chunkUids(read, second.start)).toEqual(["overnight", "personal"])
  })

  it.each(["America/New_York", "UTC", "Asia/Tokyo"])(
    "splits date-only rows per chunk on floating civil days in %s",
    (zone) => {
      answers(mockSynced, [])
      mockPersonal.mockReturnValue([])
      answers(mockDateOnly, [
        dateOnlyRow("first-day", "2026-09-28", "2026-09-29"),
        dateOnlyRow("last-day", "2026-10-25", "2026-10-26"),
        dateOnlyRow("across", "2026-10-24", "2026-10-28"),
        dateOnlyRow("next-chunk", "2026-10-26", "2026-10-27"),
        dateOnlyRow("before", "2026-09-27", "2026-09-28"),
      ])
      const read = readCalendarWindow({
        chunks: [chunkRange(20_724, zone), chunkRange(20_752, zone)],
        displayZone: zone,
      })
      expect(chunkUids(read, 20_724)).toEqual([
        "first-day",
        "last-day",
        "across",
      ])
      expect(chunkUids(read, 20_752)).toEqual(["across", "next-chunk"])
    },
  )

  it("scans each contiguous run separately, never the unrequested gap between", () => {
    // A jump of three months: two runs, not one scan over the months between.
    const far = chunkRange(20_836, "UTC")
    const farNext = chunkRange(20_864, "UTC")
    const spanning = syncedRow(
      "spanning",
      "2026-09-01T00:00:00.000Z",
      "2027-03-01T00:00:00.000Z",
    )
    answers(mockSynced, [spanning])
    mockPersonal.mockReturnValue([])
    const read = readCalendarWindow({
      chunks: [farNext, first, far, second],
      displayZone: "UTC",
    })

    expect(mockSynced).toHaveBeenCalledTimes(2)
    expect(mockSynced).toHaveBeenNthCalledWith(1, {
      from: first.from,
      to: second.to,
    })
    expect(mockSynced).toHaveBeenNthCalledWith(2, {
      from: far.from,
      to: farNext.to,
    })
    expect(mockDateOnly.mock.calls).toEqual([
      [{ fromDay: "2026-09-28", toDay: "2026-11-23" }],
      [{ fromDay: "2027-01-18", toDay: "2027-03-15" }],
    ])
    expect(mockPersonal.mock.calls).toEqual([
      [{ from: first.from, to: second.to }],
      [{ from: far.from, to: farNext.to }],
    ])
    expect(mockCalendars).toHaveBeenCalledTimes(1)
    // The event spanning the gap comes back from both scans but is read once.
    expect(mockChecklist).toHaveBeenCalledWith(["spanning"])
    for (const chunk of [first, second, far, farNext]) {
      expect(chunkUids(read, chunk.start)).toEqual(["spanning"])
    }
  })

  it("keeps one event per trimmed uid so padded duplicates never share an id", () => {
    answers(mockSynced, [
      syncedRow("dup", "2026-09-28T08:00:00.000Z", "2026-09-28T09:00:00.000Z"),
      syncedRow(
        " dup ",
        "2026-09-28T10:00:00.000Z",
        "2026-09-28T11:00:00.000Z",
      ),
      syncedRow("   ", "2026-09-28T12:00:00.000Z", "2026-09-28T13:00:00.000Z"),
    ])
    mockPersonal.mockReturnValue([])
    const read = readCalendarWindow({
      chunks: [first],
      displayZone: "UTC",
    })
    expect(chunkUids(read, first.start)).toEqual(["dup"])
    // The blank uid still reaches the decoder, which rejects it.
    expect(read.rejectedCounts["invalid-identity"]).toBe(1)
  })

  it("throws when a table read fails", () => {
    mockPersonal.mockImplementation(() => {
      throw new Error("locked")
    })
    expect(() =>
      readCalendarWindow({ chunks: [first], displayZone: "UTC" }),
    ).toThrow("locked")
  })
})
