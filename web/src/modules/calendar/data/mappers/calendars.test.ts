import { describe, expect, it } from "vitest"
import {
  DEFAULT_EVENT_COLOR,
  parseCalendarEvent,
  parseSyncedCalendars,
  sanitizeHexColor,
} from "./calendars"

const rawEvent = (overrides: Record<string, unknown> = {}) => ({
  type: "td",
  color: "#3b82f6",
  groupColor: "#000000",
  uid: "evt-1",
  title: "  Bases de données  ",
  startsAt: "2026-12-14T08:30:00.000Z",
  endsAt: "2026-12-14T10:30:00.000Z",
  location: "Salle B204",
  allDay: false,
  description: null,
  teachers: ["Hugo Bernard", 42, ""],
  tags: [{ name: "Groupe A", color: "red", icon: "x" }, { color: "#fff" }],
  fields: { canceled: true },
  exportedAt: "2026-12-01T00:00:00.000Z",
  ...overrides,
})

const rawCalendar = (events: unknown[] = [rawEvent()]) => ({
  calendar: {
    id: "cal-1",
    token: "tok_123456",
    name: "L3 Info",
    schoolName: null,
    schoolId: "school-1",
    lastUpdatedAt: "2026-12-10T12:00:00.000Z",
    createdAt: "2026-09-01T00:00:00.000Z",
  },
  events,
})

describe("sanitizeHexColor", () => {
  it("normalises opaque hex colours to uppercase #RRGGBB", () => {
    expect(sanitizeHexColor("#3b82f6")).toBe("#3B82F6")
    expect(sanitizeHexColor(" #abc ")).toBe("#AABBCC")
  })

  it("rejects anything that could smuggle CSS", () => {
    for (const value of [
      "red",
      "#12345",
      "#3B82F680",
      "url(javascript:alert(1))",
      "#fff; background: url(x)",
      "var(--x)",
      42,
      null,
      undefined,
    ]) {
      expect(sanitizeHexColor(value)).toBe(DEFAULT_EVENT_COLOR)
    }
    expect(sanitizeHexColor("nope", "#111111")).toBe("#111111")
  })
})

describe("parseCalendarEvent", () => {
  it("keeps a valid event, sanitized, with its title as received", () => {
    expect(parseCalendarEvent(rawEvent())).toEqual({
      uid: "evt-1",
      title: "  Bases de données  ",
      start: "2026-12-14T08:30:00.000Z",
      end: "2026-12-14T10:30:00.000Z",
      allDay: false,
      type: "td",
      color: "#3B82F6",
      location: "Salle B204",
      description: null,
      teachers: ["Hugo Bernard"],
      tags: [{ name: "Groupe A", color: DEFAULT_EVENT_COLOR }],
      canceled: true,
    })
  })

  it("drops events with malformed or inverted dates", () => {
    expect(parseCalendarEvent(rawEvent({ startsAt: "not a date" }))).toBeNull()
    expect(parseCalendarEvent(rawEvent({ endsAt: 12 }))).toBeNull()
    expect(
      parseCalendarEvent(
        rawEvent({
          startsAt: "2026-12-14T10:30:00Z",
          endsAt: "2026-12-14T08:30:00Z",
        }),
      ),
    ).toBeNull()
  })

  it("drops events without a uid or a title", () => {
    expect(parseCalendarEvent(rawEvent({ uid: "" }))).toBeNull()
    expect(parseCalendarEvent(rawEvent({ title: "   " }))).toBeNull()
    expect(parseCalendarEvent("event")).toBeNull()
    expect(parseCalendarEvent(null)).toBeNull()
  })

  it("gives zero-length events a visible duration and unknown types a fallback", () => {
    const event = parseCalendarEvent(
      rawEvent({
        type: "<script>",
        startsAt: "2026-12-14T08:30:00Z",
        endsAt: "2026-12-14T08:30:00Z",
      }),
    )
    expect(event?.type).toBe("class")
    expect(event?.end).toBe("2026-12-14T09:00:00.000Z")
  })

  it("reads an exam type whatever its case and spaces", () => {
    expect(parseCalendarEvent(rawEvent({ type: " Exam " }))?.type).toBe("exam")
  })

  it("keeps an id and a title as received", () => {
    const received = { uid: " C-1 ", title: ` ${"x".repeat(1000)} ` }
    expect(parseCalendarEvent(rawEvent(received))).toMatchObject(received)
  })

  it("bounds very long strings", () => {
    const event = parseCalendarEvent(
      rawEvent({ title: "x".repeat(5000), location: "x".repeat(5000) }),
    )
    expect(event?.title).toHaveLength(2000)
    expect(event?.location).toHaveLength(300)
  })

  // A cut id must stay above the limit: under it, it would name another class.
  it("keeps an id of 512 bytes whole, and a longer one unusable", () => {
    const bytes = (uid: string) =>
      new TextEncoder().encode(parseCalendarEvent(rawEvent({ uid }))?.uid)
        .length
    expect(bytes("é".repeat(256))).toBe(512)
    expect(bytes("x".repeat(512))).toBe(512)
    expect(bytes("x".repeat(513))).toBeGreaterThan(512)
    expect(bytes("x".repeat(9000))).toBeLessThan(600)
  })
})

describe("parseSyncedCalendars", () => {
  it("returns an empty list for non-array payloads", () => {
    expect(parseSyncedCalendars(null)).toEqual([])
    expect(parseSyncedCalendars({ calendars: [] })).toEqual([])
    expect(parseSyncedCalendars("[]")).toEqual([])
  })

  it("skips calendars without id or token and keeps their valid events only", () => {
    const result = parseSyncedCalendars([
      rawCalendar([rawEvent(), rawEvent({ uid: null }), "garbage"]),
      { calendar: { id: "x" }, events: [] },
      42,
    ])
    expect(result).toHaveLength(1)
    expect(result[0]?.calendar).toEqual({
      id: "cal-1",
      token: "tok_123456",
      name: "L3 Info",
      schoolId: "school-1",
      schoolName: null,
      lastUpdatedAt: "2026-12-10T12:00:00.000Z",
    })
    expect(result[0]?.events.map((event) => event.uid)).toEqual(["evt-1"])
  })

  it("tolerates a calendar whose events field is missing", () => {
    const [calendar] = parseSyncedCalendars([
      { calendar: rawCalendar().calendar },
    ])
    expect(calendar?.events).toEqual([])
  })
})
