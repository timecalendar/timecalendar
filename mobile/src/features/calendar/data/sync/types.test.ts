import type { CalendarEventForPublic } from "@/api/generated/timeCalendar.schemas"
import type { CalendarClassRow } from "@/db"
import { decodeSyncedEventRows } from "@/features/calendar/data/event-decoder"

import {
  decodeFields,
  dtoToRow,
  rowToCalendarEvent,
  tryDtoToRow,
} from "./types"

type CalendarEventRow = CalendarClassRow

// Coerce a dtoToRow INSERT row (optional fields) into a SELECT row (string | null)
// so the row reader's input matches the $inferSelect shape rowToCalendarEvent reads.
function toRow(
  dto: CalendarEventForPublic,
  userCalendarId = "cal-1",
  overrides: Partial<CalendarEventRow> = {},
): CalendarEventRow {
  const row = dtoToRow(dto, userCalendarId)
  return {
    uid: row.uid,
    title: row.title,
    color: row.color,
    groupColor: row.groupColor,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    exportedAt: row.exportedAt,
    location: row.location ?? null,
    description: row.description ?? null,
    allDay: row.allDay,
    teachers: row.teachers,
    tags: row.tags,
    fields: row.fields ?? null,
    type: row.type,
    userCalendarId: row.userCalendarId,
    ...overrides,
  }
}

// The mappers are pure (no `db`), so they unit-test without any SQLite mock. They
// own the TEXT-ISO + JSON-as-TEXT storage format (ADR 021): the VERBATIM DTO→row
// write (no data loss), canonical-UTC normalization, JSON encode/decode (incl. the
// DEFENSIVE decode that degrades a corrupt value to a safe default rather than
// throwing), null↔undefined, and the lossy row→domain rendering projection.

function dtoEvent(
  overrides: Partial<CalendarEventForPublic> = {},
): CalendarEventForPublic {
  return {
    type: "cm",
    color: "#1E88E5",
    groupColor: "#0D47A1",
    uid: "srv-ev-1",
    title: "Algorithms",
    startsAt: "2026-06-16T09:00:00.000Z",
    endsAt: "2026-06-16T10:30:00.000Z",
    location: "Room A1",
    allDay: false,
    description: "Lecture",
    teachers: ["Dr. Ada", "Mr. Turing"],
    tags: [{ name: "CM", color: "#FF0000", icon: "book" }],
    fields: { canceled: false, subject: "CS", shortDescription: "Algo" },
    exportedAt: "2026-06-15T08:00:00.000Z",
    ...overrides,
  }
}

describe("dtoToRow", () => {
  it("writes the DTO to a row VERBATIM — no data loss", () => {
    const row = dtoToRow(dtoEvent(), "cal-parent")
    expect(row.uid).toBe("srv-ev-1")
    expect(row.title).toBe("Algorithms")
    expect(row.color).toBe("#1E88E5")
    // groupColor is the DTO's own value, NOT a mirror of color.
    expect(row.groupColor).toBe("#0D47A1")
    // type is the real enum value, NOT a fabricated "class".
    expect(row.type).toBe("cm")
    expect(row.location).toBe("Room A1")
    expect(row.description).toBe("Lecture")
    expect(row.allDay).toBe(false)
    expect(row.userCalendarId).toBe("cal-parent")
  })

  it("preserves the FULL rich tag objects (name + color + icon)", () => {
    const tags = JSON.parse(dtoToRow(dtoEvent(), "cal-1").tags)
    expect(tags).toEqual([{ name: "CM", color: "#FF0000", icon: "book" }])
  })

  it("preserves the FULL fields object (subject, shortDescription, canceled)", () => {
    const fields = JSON.parse(dtoToRow(dtoEvent(), "cal-1").fields ?? "null")
    expect(fields).toEqual({
      canceled: false,
      subject: "CS",
      shortDescription: "Algo",
    })
  })

  it("encodes the teachers array as JSON", () => {
    expect(JSON.parse(dtoToRow(dtoEvent(), "cal-1").teachers)).toEqual([
      "Dr. Ada",
      "Mr. Turing",
    ])
  })

  it("normalizes every written date to canonical UTC ISO-8601", () => {
    const row = dtoToRow(
      dtoEvent({ startsAt: "2026-06-16T09:00:00+02:00" }),
      "cal-1",
    )
    expect(row.startsAt).toBe("2026-06-16T07:00:00.000Z")
    expect(row.startsAt.endsWith("Z")).toBe(true)
  })

  it("stores a DTO date verbatim when it is already canonical UTC", () => {
    // Importer-fidelity: a canonical-UTC DTO date is a no-op normalization.
    expect(dtoToRow(dtoEvent(), "cal-1").startsAt).toBe(
      "2026-06-16T09:00:00.000Z",
    )
  })

  it("maps a null DTO location/description/fields to null in the row", () => {
    const row = dtoToRow(
      dtoEvent({ location: null, description: null, fields: null }),
      "cal-1",
    )
    expect(row.location).toBeNull()
    expect(row.description).toBeNull()
    expect(row.fields).toBeNull()
  })
})

describe("uid trimming at ingest", () => {
  it("stores the trimmed uid so the PK matches the decoder's identity", () => {
    const row = dtoToRow(dtoEvent({ uid: "  srv-ev-1\t" }), "cal-1")
    expect(row.uid).toBe("srv-ev-1")
    expect(tryDtoToRow(dtoEvent({ uid: " srv-ev-1 " }), "cal-1")?.uid).toBe(
      "srv-ev-1",
    )
  })

  it.each([
    ["null", null],
    ["boolean", false],
    ["number", 0],
    ["blank", "   "],
    ["empty", ""],
  ])("rejects a %s runtime date instead of syncing the epoch", (_, value) => {
    for (const field of ["startsAt", "endsAt", "exportedAt"] as const) {
      const dto = dtoEvent({
        [field]: value as unknown as string,
      } as Partial<CalendarEventForPublic>)
      expect(tryDtoToRow(dto, "cal-1")).toBeNull()
    }
  })

  it("rejects a whitespace-only uid", () => {
    expect(tryDtoToRow(dtoEvent({ uid: "   " }), "cal-1")).toBeNull()
    expect(() => dtoToRow(dtoEvent({ uid: " " }), "cal-1")).toThrow(TypeError)
  })
})

describe("rowToCalendarEvent", () => {
  it("totally decodes stored custom fields", () => {
    expect(decodeFields(null)).toBeNull()
    expect(decodeFields('{"canceled":true}')).toEqual({ canceled: true })
    expect(decodeFields("42")).toBeNull()
    expect(decodeFields("{")).toBeNull()
  })

  it("maps a stored row to the (lossy) rendering domain event", () => {
    const back = rowToCalendarEvent(toRow(dtoEvent()))
    expect(back.id).toBe("srv-ev-1")
    expect(back.title).toBe("Algorithms")
    expect(back.color).toBe("#1E88E5")
    expect(back.startsAt.getTime()).toBe(
      new Date("2026-06-16T09:00:00.000Z").getTime(),
    )
    expect(back.endsAt.getTime()).toBe(
      new Date("2026-06-16T10:30:00.000Z").getTime(),
    )
    expect(back.location).toBe("Room A1")
    expect(back.description).toBe("Lecture")
    expect(back.allDay).toBe(false)
    expect(back.teachers).toEqual(["Dr. Ada", "Mr. Turing"])
    // The domain projects the rich tags to names for rendering.
    expect(back.tags).toEqual(["CM"])
    expect(back.canceled).toBe(false)
    expect(back.userCalendarId).toBe("cal-1")
  })

  it("maps null location/description to undefined", () => {
    const back = rowToCalendarEvent(
      toRow(dtoEvent({ location: null, description: null })),
    )
    expect(back.location).toBeUndefined()
    expect(back.description).toBeUndefined()
  })

  it("derives canceled from the fields blob", () => {
    expect(
      rowToCalendarEvent(toRow(dtoEvent({ fields: { canceled: true } })))
        .canceled,
    ).toBe(true)
  })

  it("decodes corrupt JSON columns to safe defaults without throwing", () => {
    const corrupt = toRow(dtoEvent(), "cal-1", {
      teachers: "{not json",
      tags: "also broken]",
      fields: "}}}",
    })
    expect(() => rowToCalendarEvent(corrupt)).not.toThrow()
    const back = rowToCalendarEvent(corrupt)
    expect(back.teachers).toEqual([])
    expect(back.tags).toEqual([])
    expect(back.canceled).toBe(false)
  })

  it("decodes a non-array JSON value to an empty array", () => {
    const back = rowToCalendarEvent(
      toRow(dtoEvent(), "cal-1", {
        teachers: JSON.stringify({ not: "an array" }),
      }),
    )
    expect(back.teachers).toEqual([])
  })

  it("decodes a null fields column to canceled=false", () => {
    expect(
      rowToCalendarEvent(toRow(dtoEvent(), "cal-1", { fields: null })).canceled,
    ).toBe(false)
  })

  it("decodes a non-object (valid JSON) fields value to canceled=false", () => {
    // Valid JSON but not an object (a bare number) → safe default, not a throw.
    expect(
      rowToCalendarEvent(toRow(dtoEvent(), "cal-1", { fields: "42" })).canceled,
    ).toBe(false)
  })

  it("degrades a non-boolean canceled to false (field-level defensive decode)", () => {
    // A corrupt/legacy { canceled: "yes" } must NOT reach the domain as a truthy
    // non-boolean — `=== true` coerces it to false.
    expect(
      rowToCalendarEvent(
        toRow(dtoEvent(), "cal-1", {
          fields: JSON.stringify({ canceled: "yes" }),
        }),
      ).canceled,
    ).toBe(false)
  })

  it("rejects an invalid legacy direct-read row", () => {
    expect(() =>
      rowToCalendarEvent(
        toRow(dtoEvent(), "cal-1", { startsAt: "not-a-date" }),
      ),
    ).toThrow("Invalid calendar event row")
  })
})

describe("tryDtoToRow runtime validation", () => {
  const asDto = (value: unknown) => value as CalendarEventForPublic

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["a number", 42],
    ["a string", "event"],
    ["a boolean", true],
    ["an array", []],
  ])("skips %s DTO without throwing", (_, value) => {
    expect(() => tryDtoToRow(asDto(value), "cal-1")).not.toThrow()
    expect(tryDtoToRow(asDto(value), "cal-1")).toBeNull()
  })

  it.each(["title", "color", "groupColor", "type", "uid"] as const)(
    "skips a DTO whose NOT NULL %s is missing or non-string",
    (field) => {
      for (const bad of [undefined, null, 7, {}]) {
        const dto = { ...dtoEvent(), [field]: bad }
        expect(tryDtoToRow(asDto(dto), "cal-1")).toBeNull()
      }
      const { [field]: _omitted, ...missing } = dtoEvent()
      expect(tryDtoToRow(asDto(missing), "cal-1")).toBeNull()
    },
  )

  it.each([undefined, null, "true", 1])(
    "skips a DTO whose allDay is %p (not a boolean)",
    (allDay) => {
      expect(tryDtoToRow(asDto({ ...dtoEvent(), allDay }), "cal-1")).toBeNull()
    },
  )

  it.each([undefined, null, "Dr. Ada", { 0: "x" }, [1, 2]])(
    "skips a DTO whose teachers is %p (not a string array)",
    (teachers) => {
      expect(
        tryDtoToRow(asDto({ ...dtoEvent(), teachers }), "cal-1"),
      ).toBeNull()
    },
  )

  it.each([undefined, null, "CM", { name: "CM" }])(
    "skips a DTO whose tags is %p (not an array)",
    (tags) => {
      expect(tryDtoToRow(asDto({ ...dtoEvent(), tags }), "cal-1")).toBeNull()
    },
  )

  it("skips a DTO when the parent userCalendarId is missing or non-string", () => {
    expect(tryDtoToRow(dtoEvent(), "")).toBeNull()
    expect(tryDtoToRow(dtoEvent(), undefined as unknown as string)).toBeNull()
    expect(tryDtoToRow(dtoEvent(), 12 as unknown as string)).toBeNull()
  })

  it("normalizes wrong-typed nullable columns to null instead of skipping", () => {
    const row = tryDtoToRow(
      asDto({
        ...dtoEvent(),
        location: 12,
        description: undefined,
        fields: "canceled",
      }),
      "cal-1",
    )
    expect(row).not.toBeNull()
    expect(row?.location).toBeNull()
    expect(row?.description).toBeNull()
    expect(row?.fields).toBeNull()
  })

  it("returns null instead of throwing on an unserializable tag", () => {
    const cyclic: Record<string, unknown> = { name: "CM" }
    cyclic.self = cyclic
    expect(
      tryDtoToRow(asDto({ ...dtoEvent(), tags: [cyclic] }), "cal-1"),
    ).toBeNull()
  })

  it("produces a row with every NOT NULL column populated for a valid DTO", () => {
    const row = tryDtoToRow(dtoEvent(), "cal-1")
    expect(row).not.toBeNull()
    for (const key of [
      "uid",
      "title",
      "color",
      "groupColor",
      "startsAt",
      "endsAt",
      "exportedAt",
      "allDay",
      "teachers",
      "tags",
      "type",
      "userCalendarId",
    ] as const) {
      expect(row?.[key]).not.toBeNull()
      expect(row?.[key]).not.toBeUndefined()
    }
    expect(row).toEqual(dtoToRow(dtoEvent(), "cal-1"))
  })

  it("matches decodeSyncedEventRows validation on date ranges, all-day boundaries, and calendar ids", () => {
    const cases: [string, Partial<CalendarEventForPublic>, string, boolean][] =
      [
        [
          "timed reversed range",
          {
            allDay: false,
            startsAt: "2026-06-16T10:30:00.000Z",
            endsAt: "2026-06-16T09:00:00.000Z",
          },
          "cal-1",
          false,
        ],
        [
          "timed zero-duration point event",
          {
            allDay: false,
            startsAt: "2026-06-16T09:00:00.000Z",
            endsAt: "2026-06-16T09:00:00.000Z",
          },
          "cal-1",
          true,
        ],
        [
          "all-day valid UTC midnight span",
          {
            allDay: true,
            startsAt: "2026-06-16T00:00:00.000Z",
            endsAt: "2026-06-17T00:00:00.000Z",
          },
          "cal-1",
          true,
        ],
        [
          "all-day pre-1970 valid UTC midnight span",
          {
            allDay: true,
            startsAt: "1969-12-30T00:00:00.000Z",
            endsAt: "1969-12-31T00:00:00.000Z",
          },
          "cal-1",
          true,
        ],
        [
          "all-day zero-duration rejected",
          {
            allDay: true,
            startsAt: "2026-06-16T00:00:00.000Z",
            endsAt: "2026-06-16T00:00:00.000Z",
          },
          "cal-1",
          false,
        ],
        [
          "all-day reversed range rejected",
          {
            allDay: true,
            startsAt: "2026-06-17T00:00:00.000Z",
            endsAt: "2026-06-16T00:00:00.000Z",
          },
          "cal-1",
          false,
        ],
        [
          "all-day non-midnight start rejected",
          {
            allDay: true,
            startsAt: "2026-06-16T01:00:00.000Z",
            endsAt: "2026-06-17T00:00:00.000Z",
          },
          "cal-1",
          false,
        ],
        [
          "all-day non-midnight end rejected",
          {
            allDay: true,
            startsAt: "2026-06-16T00:00:00.000Z",
            endsAt: "2026-06-17T00:00:01.000Z",
          },
          "cal-1",
          false,
        ],
        [
          "all-day offset midnight normalized to UTC non-midnight rejected",
          {
            allDay: true,
            startsAt: "2026-06-16T00:00:00+02:00",
            endsAt: "2026-06-17T00:00:00+02:00",
          },
          "cal-1",
          false,
        ],
        ["whitespace-only userCalendarId rejected", {}, "   ", false],
        [
          "non-hex color still accepted (decoder falls back on read)",
          { color: "not-a-hex" },
          "cal-1",
          true,
        ],
      ]

    for (const [, overrides, calendarId, expectedAccepted] of cases) {
      const dto = dtoEvent(overrides)
      const row = tryDtoToRow(dto, calendarId)
      const decoded =
        decodeSyncedEventRows([dtoToRow(dto, calendarId)]).accepted.length > 0
      expect(decoded).toBe(expectedAccepted)
      expect(row !== null).toBe(expectedAccepted)
    }
  })
})
