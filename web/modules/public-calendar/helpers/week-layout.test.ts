import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { fromDayKey, startOfWeek, toDayKey } from "./dates.ts"
import { makeEvent } from "./test-fixtures.ts"
import {
  DEFAULT_GRID_END_MINUTE,
  DEFAULT_GRID_START_MINUTE,
  eventsInRange,
  gridBounds,
  isAllDayLane,
  layoutDay,
  segmentOnDay,
  visibleWeekDays,
} from "./week-layout.ts"

// Thursday 10 December 2026; its week starts Monday 7 December.
const THURSDAY = new Date("2026-12-10T12:00:00")
const MONDAY = startOfWeek(THURSDAY)

const columnsOf = (positioned: ReturnType<typeof layoutDay>) =>
  Object.fromEntries(
    positioned.map((item) => [
      item.event.uid,
      [item.column, item.columns, item.span],
    ]),
  )

describe("startOfWeek", () => {
  it("returns the local Monday at midnight", () => {
    assert.equal(toDayKey(MONDAY), "2026-12-07")
    assert.equal(MONDAY.getHours(), 0)
    assert.equal(
      toDayKey(startOfWeek(new Date("2026-12-13T23:59:00"))),
      "2026-12-07",
    )
    assert.equal(
      toDayKey(startOfWeek(new Date("2026-12-14T00:00:00"))),
      "2026-12-14",
    )
  })

  it("keeps day boundaries across the DST change", () => {
    // 29 March 2026 is the spring-forward Sunday in Europe/Paris.
    assert.equal(
      toDayKey(startOfWeek(new Date("2026-03-29T12:00:00"))),
      "2026-03-23",
    )
    assert.equal(
      toDayKey(startOfWeek(new Date("2026-03-30T00:30:00"))),
      "2026-03-30",
    )
  })
})

describe("fromDayKey", () => {
  it("round-trips valid keys and rejects invalid ones", () => {
    assert.equal(toDayKey(fromDayKey("2026-02-28")!), "2026-02-28")
    assert.equal(fromDayKey("2026-02-30"), null)
    assert.equal(fromDayKey("not-a-day"), null)
  })
})

describe("layoutDay", () => {
  it("gives a lone event the full width", () => {
    const positioned = layoutDay(
      [makeEvent("a", "2026-12-10T08:00:00", "2026-12-10T10:00:00")],
      THURSDAY,
    )
    assert.deepEqual(columnsOf(positioned), { a: [0, 1, 1] })
    assert.equal(positioned[0].startMinute, 8 * 60)
    assert.equal(positioned[0].endMinute, 10 * 60)
  })

  it("puts two concurrent events side by side", () => {
    const positioned = layoutDay(
      [
        makeEvent("a", "2026-12-10T08:00:00", "2026-12-10T10:00:00"),
        makeEvent("b", "2026-12-10T09:00:00", "2026-12-10T11:00:00"),
      ],
      THURSDAY,
    )
    assert.deepEqual(columnsOf(positioned), { a: [0, 2, 1], b: [1, 2, 1] })
  })

  it("does not treat back-to-back events as overlapping", () => {
    const positioned = layoutDay(
      [
        makeEvent("a", "2026-12-10T08:00:00", "2026-12-10T10:00:00"),
        makeEvent("b", "2026-12-10T10:00:00", "2026-12-10T12:00:00"),
      ],
      THURSDAY,
    )
    assert.deepEqual(columnsOf(positioned), { a: [0, 1, 1], b: [0, 1, 1] })
  })

  it("reuses a freed column and widens blocks into free columns", () => {
    // a: 08–12 spans the whole cluster; b: 08–09 and c: 09–10 share column 1;
    // d: 08:30–09:30 needs a third column. e: 10–11 only overlaps a, so it
    // takes column 1 and widens over column 2.
    const positioned = layoutDay(
      [
        makeEvent("a", "2026-12-10T08:00:00", "2026-12-10T12:00:00"),
        makeEvent("b", "2026-12-10T08:00:00", "2026-12-10T09:00:00"),
        makeEvent("d", "2026-12-10T08:30:00", "2026-12-10T09:30:00"),
        makeEvent("c", "2026-12-10T09:00:00", "2026-12-10T10:00:00"),
        makeEvent("e", "2026-12-10T10:00:00", "2026-12-10T11:00:00"),
      ],
      THURSDAY,
    )
    assert.deepEqual(columnsOf(positioned), {
      a: [0, 3, 1],
      b: [1, 3, 1],
      d: [2, 3, 1],
      c: [1, 3, 1],
      e: [1, 3, 2],
    })
  })

  it("lays out separate clusters independently", () => {
    const positioned = layoutDay(
      [
        makeEvent("a", "2026-12-10T08:00:00", "2026-12-10T09:00:00"),
        makeEvent("b", "2026-12-10T08:30:00", "2026-12-10T09:30:00"),
        makeEvent("c", "2026-12-10T14:00:00", "2026-12-10T15:00:00"),
      ],
      THURSDAY,
    )
    assert.deepEqual(columnsOf(positioned), {
      a: [0, 2, 1],
      b: [1, 2, 1],
      c: [0, 1, 1],
    })
  })

  it("ignores all-day events and events on other days", () => {
    const positioned = layoutDay(
      [
        makeEvent("allday", "2026-12-10T00:00:00", "2026-12-11T00:00:00", {
          allDay: true,
        }),
        makeEvent("friday", "2026-12-11T08:00:00", "2026-12-11T09:00:00"),
      ],
      THURSDAY,
    )
    assert.deepEqual(positioned, [])
  })

  it("clips an event that crosses midnight to each day", () => {
    const event = makeEvent(
      "night",
      "2026-12-10T22:00:00",
      "2026-12-11T02:00:00",
    )
    assert.deepEqual(
      [
        segmentOnDay(event, THURSDAY)?.startMinute,
        segmentOnDay(event, THURSDAY)?.endMinute,
      ],
      [22 * 60, 24 * 60],
    )
    const friday = new Date("2026-12-11T00:00:00")
    assert.deepEqual(
      [
        segmentOnDay(event, friday)?.startMinute,
        segmentOnDay(event, friday)?.endMinute,
      ],
      [0, 2 * 60],
    )
  })

  it("gives a zero-length event a minimum height", () => {
    const [segment] = layoutDay(
      [makeEvent("zero", "2026-12-10T08:00:00", "2026-12-10T08:00:00")],
      THURSDAY,
    )
    assert.equal(segment.endMinute - segment.startMinute, 15)
  })
})

describe("gridBounds", () => {
  it("defaults to 07:30–20:30", () => {
    assert.deepEqual(
      gridBounds(MONDAY, [
        makeEvent("a", "2026-12-10T08:00:00", "2026-12-10T18:00:00"),
      ]),
      {
        startMinute: DEFAULT_GRID_START_MINUTE,
        endMinute: DEFAULT_GRID_END_MINUTE,
      },
    )
  })

  it("expands to the surrounding half hours of earlier/later events", () => {
    assert.deepEqual(
      gridBounds(MONDAY, [
        makeEvent("early", "2026-12-08T06:45:00", "2026-12-08T08:00:00"),
        makeEvent("late", "2026-12-09T19:00:00", "2026-12-09T21:10:00"),
      ]),
      { startMinute: 6 * 60 + 30, endMinute: 21 * 60 + 30 },
    )
  })

  it("ignores all-day events", () => {
    assert.deepEqual(
      gridBounds(MONDAY, [
        makeEvent("allday", "2026-12-08T00:00:00", "2026-12-09T00:00:00", {
          allDay: true,
        }),
      ]),
      {
        startMinute: DEFAULT_GRID_START_MINUTE,
        endMinute: DEFAULT_GRID_END_MINUTE,
      },
    )
  })
})

describe("visibleWeekDays", () => {
  const keys = (days: Date[]) => days.map(toDayKey)

  it("shows Monday–Friday for a weekday-only week", () => {
    const events = [
      makeEvent("a", "2026-12-10T08:00:00", "2026-12-10T09:00:00"),
    ]
    assert.deepEqual(keys(visibleWeekDays(MONDAY, events)), [
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
    ])
  })

  it("adds Saturday when it has events", () => {
    const events = [
      makeEvent("sat", "2026-12-12T08:00:00", "2026-12-12T12:00:00"),
    ]
    assert.equal(visibleWeekDays(MONDAY, events).length, 6)
  })

  it("adds Saturday and Sunday when Sunday has events", () => {
    const events = [
      makeEvent("sun", "2026-12-13T10:00:00", "2026-12-13T12:00:00"),
    ]
    assert.equal(visibleWeekDays(MONDAY, events).length, 7)
  })
})

describe("eventsInRange", () => {
  it("keeps events that intersect the range", () => {
    const events = [
      makeEvent("before", "2026-12-06T08:00:00", "2026-12-06T09:00:00"),
      makeEvent("spanning", "2026-12-06T22:00:00", "2026-12-07T01:00:00"),
      makeEvent("inside", "2026-12-09T08:00:00", "2026-12-09T09:00:00"),
      makeEvent("after", "2026-12-14T00:00:00", "2026-12-14T01:00:00"),
    ]
    assert.deepEqual(
      eventsInRange(events, MONDAY, new Date("2026-12-14T00:00:00")).map(
        (event) => event.uid,
      ),
      ["spanning", "inside"],
    )
  })
})

describe("isAllDayLane", () => {
  it("moves timed events of 24 h or more that cross midnight to the lane", () => {
    const camp = makeEvent("camp", "2026-12-08T09:00:00", "2026-12-10T17:00:00")
    assert.equal(isAllDayLane(camp), true)
    assert.equal(segmentOnDay(camp, THURSDAY), null)
    assert.deepEqual(gridBounds(MONDAY, [camp]), {
      startMinute: DEFAULT_GRID_START_MINUTE,
      endMinute: DEFAULT_GRID_END_MINUTE,
    })
    assert.deepEqual(layoutDay([camp], THURSDAY), [])
  })

  it("keeps shorter overnight events and midnight-to-midnight days in the grid", () => {
    const overnight = makeEvent(
      "night",
      "2026-12-10T23:00:00",
      "2026-12-11T01:00:00",
    )
    assert.equal(isAllDayLane(overnight), false)
    const fullDay = makeEvent(
      "day",
      "2026-12-10T00:00:00",
      "2026-12-11T00:00:00",
    )
    assert.equal(isAllDayLane(fullDay), false)
  })

  it("always puts all-day events in the lane", () => {
    const holiday = makeEvent(
      "h",
      "2026-12-10T00:00:00",
      "2026-12-11T00:00:00",
      {
        allDay: true,
      },
    )
    assert.equal(isAllDayLane(holiday), true)
  })
})
