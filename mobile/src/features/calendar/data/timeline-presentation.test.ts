import { resolveEventAppearance } from "@/theme"

import {
  bucketTimedTiles,
  timelineColumnTiles,
  type TimelineTileOptions,
} from "./timeline-presentation"
import type { CalendarEvent, TimedCalendarEventV1 } from "./types"

function event(
  uid: string,
  startsAt: string,
  endsAt: string,
  overrides: Partial<TimedCalendarEventV1> = {},
): TimedCalendarEventV1 {
  return {
    version: 1,
    kind: "timed",
    allDay: false,
    identity: { source: "synced", uid },
    id: uid,
    title: uid,
    color: "#112233",
    startsAt: new Date(startsAt),
    endsAt: new Date(endsAt),
    location: undefined,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: "cal-1",
    ...overrides,
  }
}

const ZONE = "Europe/Paris"
const MONDAY = "2026-09-14"

function dayTiles(
  events: readonly CalendarEvent[],
  options: Omit<TimelineTileOptions, "displayZone"> = {},
  day = MONDAY,
) {
  return timelineColumnTiles(
    bucketTimedTiles(events, { displayZone: ZONE, ...options }),
    day,
  )
}

function allTiles(events: readonly CalendarEvent[]) {
  const tilesByDay = bucketTimedTiles(events, { displayZone: ZONE })
  return [...tilesByDay.keys()]
    .sort()
    .flatMap((day) => timelineColumnTiles(tilesByDay, day))
}

describe("timed tiles", () => {
  it("assigns complete tiles to their display-zone day without sharing the source dates", () => {
    const source = event(
      "maths",
      "2026-09-14T08:00:00.000Z",
      "2026-09-14T09:00:00.000Z",
      { title: "Maths", location: "B12" },
    )
    const tilesByDay = bucketTimedTiles([source], {
      displayZone: ZONE,
      checklistProgress: new Map([
        ["maths", { completed: 1, total: 2, isComplete: false }],
      ]),
    })

    expect([...tilesByDay.keys()]).toEqual([MONDAY])
    const tiles = timelineColumnTiles(tilesByDay, MONDAY)
    expect(tiles).toEqual([
      expect.objectContaining({
        version: 1,
        identity: { source: "synced", uid: "maths" },
        key: "synced:maths",
        title: "Maths",
        location: "B12",
        shape: "interval",
        appearance: resolveEventAppearance({
          color: "#112233",
          scheme: "light",
          increasedContrast: false,
        }),
        startMinute: 600,
        endMinute: 660,
        checklist: { completed: 1, total: 2, isComplete: false },
      }),
    ])
    expect(tiles[0]?.startsAt).not.toBe(source.startsAt)
    expect(tiles[0]?.identity).not.toBe(source.identity)
    expect(source.startsAt.toISOString()).toBe("2026-09-14T08:00:00.000Z")
    expect(timelineColumnTiles(tilesByDay, "2026-09-15")).toEqual([])
  })

  it("sorts with start/end/source/UID tie-breaks independent of input order", () => {
    const events = [
      event("z", "2026-09-14T08:00:00Z", "2026-09-14T09:00:00Z"),
      event("b", "2026-09-14T08:00:00Z", "2026-09-14T08:30:00Z"),
      event("a", "2026-09-14T08:00:00Z", "2026-09-14T08:30:00Z"),
      event("p", "2026-09-14T08:00:00Z", "2026-09-14T08:30:00Z", {
        identity: { source: "personal", uid: "p" },
        userCalendarId: undefined,
      }),
      event("early", "2026-09-14T07:00:00Z", "2026-09-14T07:30:00Z"),
    ]
    const build = (input: CalendarEvent[]) =>
      dayTiles(input).map(
        ({ identity }) => `${identity.source}:${identity.uid}`,
      )
    expect(build(events)).toEqual([
      "synced:early",
      "personal:p",
      "synced:a",
      "synced:b",
      "synced:z",
    ])
    expect(build([...events].reverse())).toEqual(build(events))
  })

  it("packs a complete transitive day cluster before any viewport projection", () => {
    const events = [
      event("offscreen", "2026-09-14T04:00:00Z", "2026-09-14T09:00:00Z"),
      event("bridge", "2026-09-14T08:00:00Z", "2026-09-14T10:00:00Z"),
      event("visible", "2026-09-14T09:00:00Z", "2026-09-14T11:00:00Z"),
    ]
    const build = (ordered: CalendarEvent[]) =>
      dayTiles(ordered).map(({ identity, column, columns, startX, endX }) => ({
        uid: identity.uid,
        column,
        columns,
        startX,
        endX,
      }))

    expect(build(events)).toEqual([
      { uid: "offscreen", column: 0, columns: 2, startX: 0, endX: 0.5 },
      { uid: "bridge", column: 1, columns: 2, startX: 0.5, endX: 1 },
      { uid: "visible", column: 0, columns: 2, startX: 0, endX: 0.5 },
    ])
    expect(build([...events].reverse())).toEqual(build(events))
  })

  it("leaves point events on the full-width point path", () => {
    const tiles = dayTiles([
      event("point", "2026-09-14T08:00:00Z", "2026-09-14T08:00:00Z"),
      event("interval", "2026-09-14T08:00:00Z", "2026-09-14T09:00:00Z"),
    ])
    expect(tiles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          identity: { source: "synced", uid: "point" },
          shape: "point",
          column: 0,
          columns: 1,
          startX: 0,
          endX: 1,
        }),
      ]),
    )
  })

  it("rejects duplicate stable identities within one civil day", () => {
    expect(() =>
      dayTiles([
        event("same", "2026-09-14T08:00:00Z", "2026-09-14T09:00:00Z"),
        event("same", "2026-09-14T10:00:00Z", "2026-09-14T11:00:00Z"),
      ]),
    ).toThrow("identities must be unique")
  })

  it("excludes date-only and all-day-lane events and supports an exclusive midnight end", () => {
    const dateOnly: CalendarEvent = {
      ...event("day", "2026-09-14T00:00:00Z", "2026-09-15T00:00:00Z"),
      kind: "date-only",
      allDay: true,
      startDay: "2026-09-14",
      endDay: "2026-09-15",
    }
    const tiles = allTiles([
      dateOnly,
      event("long", "2026-09-13T10:00:00Z", "2026-09-14T12:00:00Z"),
      event("midnight", "2026-09-13T22:00:00Z", "2026-09-14T22:00:00Z"),
    ])
    expect(tiles.map(({ identity }) => identity.uid)).toEqual(["midnight"])
    expect(tiles[0]).toMatchObject({
      key: "synced:midnight",
      startMinute: 0,
      endMinute: 1440,
      continuesBefore: false,
      continuesAfter: false,
    })
  })

  it("keeps one identity on several days and omits absent progress", () => {
    const tiles = allTiles([
      event("b", "2026-09-14T08:00:00Z", "2026-09-14T09:00:00Z"),
      event("a", "2026-09-14T10:00:00Z", "2026-09-14T11:00:00Z"),
      event("a", "2026-09-15T12:00:00Z", "2026-09-15T13:00:00Z"),
    ])
    expect(tiles.map(({ identity }) => identity.uid)).toEqual(["b", "a", "a"])
    expect(tiles.map(({ checklist }) => checklist)).toEqual([
      undefined,
      undefined,
      undefined,
    ])
  })

  it("projects a localized point without changing its endpoints", () => {
    const point = event(
      "noon-point",
      "2026-09-14T10:00:00Z",
      "2026-09-14T10:00:00Z",
      { title: undefined },
    )
    const [tile] = dayTiles([point], {
      localizedNoTitle: "(Sans titre)",
      scheme: "dark",
      increasedContrast: true,
    })
    expect(tile).toMatchObject({
      shape: "point",
      title: "(Sans titre)",
      startMinute: 720,
      endMinute: 720,
      appearance: { increasedContrast: true },
    })
    expect(tile!.startsAt.getTime()).toBe(tile!.endsAt.getTime())
    expect(Object.isFrozen(tile!.appearance)).toBe(true)
  })

  it("falls back to the default untitled label", () => {
    const [tile] = dayTiles([
      event("untitled", "2026-09-14T08:00:00Z", "2026-09-14T09:00:00Z", {
        title: undefined,
      }),
    ])
    expect(tile?.title).toBe("(No title)")
  })
})

// Paris falls back on 2026-10-25 at 01:00Z: 03:00 CEST → 02:00 CET, so the
// 02:00–03:00 wall hour happens twice. A tile is drawn on the wall clock.
describe("autumn DST day (Europe/Paris, 2026-10-25)", () => {
  const AUTUMN = "2026-10-25"

  it("never yields a negative tile when the end lands on the transition", () => {
    // 02:30 CEST → 02:00 CET: a real 30 minutes.
    const [tile] = dayTiles(
      [event("late", "2026-10-25T00:30:00.000Z", "2026-10-25T01:00:00.000Z")],
      {},
      AUTUMN,
    )
    expect(tile).toMatchObject({ startMinute: 150, endMinute: 180 })
  })

  it("never yields an empty tile for a full hour ending on the transition", () => {
    // 02:00 CEST → 02:00 CET: a real hour.
    const [tile] = dayTiles(
      [event("hour", "2026-10-25T00:00:00.000Z", "2026-10-25T01:00:00.000Z")],
      {},
      AUTUMN,
    )
    expect(tile).toMatchObject({ startMinute: 120, endMinute: 180 })
  })

  it("lays out 02:15 CEST and 02:15 CET side by side (same pixels)", () => {
    const tiles = dayTiles(
      [
        event("cest", "2026-10-25T00:15:00.000Z", "2026-10-25T00:45:00.000Z"),
        event("cet", "2026-10-25T01:15:00.000Z", "2026-10-25T01:45:00.000Z"),
      ],
      {},
      AUTUMN,
    )
    expect(
      tiles.map((t) => [t.identity.uid, t.startMinute, t.endMinute]),
    ).toEqual([
      ["cest", 135, 165],
      ["cet", 135, 165],
    ])
    expect(tiles.map((t) => [t.column, t.columns])).toEqual([
      [0, 2],
      [1, 2],
    ])
    expect(tiles[0]!.endX).toBe(0.5)
    expect(tiles[1]!.startX).toBe(0.5)
  })

  it("clamps an evening tile ending at the next midnight to the day end", () => {
    const [tile] = dayTiles(
      [event("eve", "2026-10-25T21:00:00.000Z", "2026-10-25T23:00:00.000Z")],
      {},
      AUTUMN,
    )
    expect(tile).toMatchObject({ startMinute: 22 * 60, endMinute: 24 * 60 })
  })

  it("does not inflate a clamped sub-minute tile's overlap end by its seconds", () => {
    // 10:00:10–10:00:40 Paris is drawn 10:00–10:01; it must not share a row
    // with a tile starting exactly at 10:01:00 (projected end 10:01, not 10:01:40).
    const tiles = dayTiles([
      event("blip", "2026-09-14T08:00:10.000Z", "2026-09-14T08:00:40.000Z"),
      event("next", "2026-09-14T08:01:00.000Z", "2026-09-14T08:30:00.000Z"),
    ])
    expect(
      tiles.map((t) => [t.identity.uid, t.startMinute, t.endMinute]),
    ).toEqual([
      ["blip", 600, 601],
      ["next", 601, 630],
    ])
    for (const tile of tiles) {
      expect(tile).toMatchObject({ column: 0, columns: 1 })
    }
  })

  it("still keeps the end's seconds when the end minute is not clamped", () => {
    // 10:00:10–10:01:40 really ends at 10:01:40, overlapping a 10:01:20 start.
    const tiles = dayTiles([
      event("a", "2026-09-14T08:00:10.000Z", "2026-09-14T08:01:40.000Z"),
      event("b", "2026-09-14T08:01:20.000Z", "2026-09-14T08:30:00.000Z"),
    ])
    expect(tiles.map((t) => t.columns)).toEqual([2, 2])
  })

  it("keeps sub-minute ends exact", () => {
    const [tile] = dayTiles([
      event("odd", "2026-09-14T08:00:30.000Z", "2026-09-14T09:00:00.000Z"),
    ])
    expect(tile).toMatchObject({ startMinute: 600, endMinute: 660 })
  })
})

describe("overnight timed events", () => {
  function segments(
    events: readonly CalendarEvent[],
    displayZone: string = ZONE,
  ) {
    const tilesByDay = bucketTimedTiles(events, { displayZone })
    return [...tilesByDay.keys()].sort().flatMap((day) =>
      timelineColumnTiles(tilesByDay, day).map((tile) => ({
        day,
        key: tile.key,
        startMinute: tile.startMinute,
        endMinute: tile.endMinute,
        continuesBefore: tile.continuesBefore,
        continuesAfter: tile.continuesAfter,
      })),
    )
  }

  it("splits 23:00–01:00 into two segments keyed per day", () => {
    const late = event("late", "2026-09-14T21:00:00Z", "2026-09-14T23:00:00Z")
    expect(segments([late])).toEqual([
      {
        day: "2026-09-14",
        key: "synced:late:2026-09-14",
        startMinute: 1380,
        endMinute: 1440,
        continuesBefore: false,
        continuesAfter: true,
      },
      {
        day: "2026-09-15",
        key: "synced:late:2026-09-15",
        startMinute: 0,
        endMinute: 60,
        continuesBefore: true,
        continuesAfter: false,
      },
    ])
    const [first] = dayTiles([late])
    // Both segments keep the event's own instants for labels and details.
    expect(first!.startsAt.toISOString()).toBe("2026-09-14T21:00:00.000Z")
    expect(first!.endsAt.toISOString()).toBe("2026-09-14T23:00:00.000Z")
  })

  it("splits a Paris afternoon seen from Tokyo across Tokyo's midnight", () => {
    // 16:00–18:00 CEST is 23:00–01:00 JST.
    expect(
      segments(
        [event("class", "2026-09-14T14:00:00Z", "2026-09-14T16:00:00Z")],
        "Asia/Tokyo",
      ).map(({ day, startMinute, endMinute }) => [day, startMinute, endMinute]),
    ).toEqual([
      ["2026-09-14", 1380, 1440],
      ["2026-09-15", 0, 60],
    ])
  })

  it("lays a continuation out against the next day's events", () => {
    const tiles = dayTiles(
      [
        event("late", "2026-09-14T21:00:00Z", "2026-09-14T23:00:00Z"),
        event("early", "2026-09-14T22:30:00Z", "2026-09-14T23:30:00Z"),
      ],
      {},
      "2026-09-15",
    )
    expect(tiles.map((tile) => [tile.key, tile.column, tile.columns])).toEqual([
      ["synced:late:2026-09-15", 0, 2],
      ["synced:early", 1, 2],
    ])
  })

  it("keeps an event ending exactly at midnight on one day", () => {
    expect(
      segments([event("eve", "2026-09-14T20:00:00Z", "2026-09-14T22:00:00Z")]),
    ).toEqual([
      expect.objectContaining({
        key: "synced:eve",
        startMinute: 1320,
        endMinute: 1440,
        continuesAfter: false,
      }),
    ])
  })

  it("draws a spring-forward overnight continuation on the wall clock", () => {
    // Paris 2026-03-28 23:30 CET → 2026-03-29 03:30 CEST (3 real hours).
    expect(
      segments([
        event("spring", "2026-03-28T22:30:00Z", "2026-03-29T01:30:00Z"),
      ]).map(({ day, startMinute, endMinute }) => [
        day,
        startMinute,
        endMinute,
      ]),
    ).toEqual([
      ["2026-03-28", 1410, 1440],
      ["2026-03-29", 0, 210],
    ])
  })

  it("draws a fall-back overnight continuation on the wall clock", () => {
    // Paris 2026-10-24 23:30 CEST → 2026-10-25 02:15 CET.
    expect(
      segments([
        event("autumn", "2026-10-24T21:30:00Z", "2026-10-25T01:15:00Z"),
      ]).map(({ day, startMinute, endMinute }) => [
        day,
        startMinute,
        endMinute,
      ]),
    ).toEqual([
      ["2026-10-24", 1410, 1440],
      ["2026-10-25", 0, 135],
    ])
  })

  it("splits at the day start of a zone whose spring gap is at midnight", () => {
    // America/Santiago 2026-09-06 begins at 01:00 (-03): 23:00 → 02:00.
    expect(
      segments(
        [event("gap", "2026-09-06T03:00:00Z", "2026-09-06T05:00:00Z")],
        "America/Santiago",
      ).map(({ day, startMinute, endMinute }) => [day, startMinute, endMinute]),
    ).toEqual([
      ["2026-09-05", 1380, 1440],
      ["2026-09-06", 60, 120],
    ])
  })

  it("never draws a backwards tile inside the autumn fold", () => {
    // 02:45 CEST → 02:15 CET: the wall end precedes the start, so the real
    // 30 minutes are drawn from the start.
    expect(
      segments([
        event("fold", "2026-10-25T00:45:00Z", "2026-10-25T01:15:00Z"),
      ]).map(({ startMinute, endMinute }) => [startMinute, endMinute]),
    ).toEqual([[165, 195]])
  })

  it("draws an interval across the spring gap on the wall clock", () => {
    // 01:30 CET → 04:30 CEST (2 real hours).
    expect(
      segments([
        event("gap", "2026-03-29T00:30:00Z", "2026-03-29T02:30:00Z"),
      ]).map(({ startMinute, endMinute }) => [startMinute, endMinute]),
    ).toEqual([[90, 270]])
  })

  it.each([
    "Europe/Paris",
    "America/New_York",
    "America/Santiago",
    "Australia/Lord_Howe",
    "Asia/Tokyo",
  ])(
    "never yields an empty or negative interval tile around DST days in %s",
    (zone) => {
      const events: CalendarEvent[] = []
      // Every 15 minutes over the year's DST weekends, events of 1 min to 23 h.
      const days = [
        "2026-03-07",
        "2026-03-28",
        "2026-04-04",
        "2026-09-05",
        "2026-10-03",
        "2026-10-24",
        "2026-10-31",
      ]
      for (const day of days) {
        const base = new Date(`${day}T00:00:00Z`).getTime()
        for (let offset = 0; offset < 72 * 60; offset += 15) {
          for (const minutes of [1, 30, 61, 180, 23 * 60]) {
            const start = base + offset * 60_000
            events.push(
              event(
                `${day}:${offset}:${minutes}`,
                new Date(start).toISOString(),
                new Date(start + minutes * 60_000).toISOString(),
              ),
            )
          }
        }
      }
      const tilesByDay = bucketTimedTiles(events, { displayZone: zone })
      for (const tiles of tilesByDay.values()) {
        for (const tile of tiles) {
          expect(tile.startMinute).toBeGreaterThanOrEqual(0)
          expect(tile.endMinute).toBeLessThanOrEqual(1440)
          expect(tile.endMinute).toBeGreaterThan(tile.startMinute)
        }
      }
    },
  )
})
