import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { normalizeHexColor } from "./colors.ts"
import { fromDayKey, toDayKey } from "./dates.ts"
import { buildIcsCalendar } from "./ics.ts"
import { isPlausibleToken, parseEvent, parseSyncResponse } from "./parse.ts"
import { eventsOnDay } from "./week-layout.ts"

const TOKEN = "V1StGXR8_Z5jdHi6B-myT"

const rawEvent = (overrides: Record<string, unknown> = {}) => ({
  uid: "u1",
  title: "Algèbre",
  startsAt: "2026-12-10T07:00:00.000Z",
  endsAt: "2026-12-10T09:00:00.000Z",
  location: "B204",
  allDay: false,
  description: null,
  teachers: ["M. Dupont", "  "],
  tags: [{ name: "Partiel", color: "#f00", icon: "x" }],
  type: "td",
  fields: null,
  exportedAt: "2026-12-01T00:00:00.000Z",
  color: "#2196F3",
  groupColor: "#e91e63",
  ...overrides,
})

const payload = (events: unknown[]) => [
  {
    calendar: {
      id: "c1",
      token: TOKEN,
      name: "L3 Info",
      schoolName: "Université de Test",
      lastUpdatedAt: "2026-12-11T08:00:00.000Z",
      createdAt: "2026-09-01T08:00:00.000Z",
    },
    events,
  },
]

describe("parseSyncResponse", () => {
  it("maps the calendar and its events", () => {
    const result = parseSyncResponse(payload([rawEvent()]), TOKEN)
    assert.ok(result)
    assert.equal(result.calendar.name, "L3 Info")
    assert.equal(result.calendar.schoolName, "Université de Test")
    assert.equal(result.events.length, 1)
    const [event] = result.events
    assert.equal(event.kind, "td")
    assert.equal(event.color, "#2196f3")
    assert.deepEqual(event.teachers, ["M. Dupont"])
    assert.deepEqual(event.tags, [{ name: "Partiel", color: "#ff0000" }])
    assert.equal(event.start.toISOString(), "2026-12-10T07:00:00.000Z")
  })

  it("returns null when the token is not in the response", () => {
    assert.equal(parseSyncResponse([], TOKEN), null)
    assert.equal(parseSyncResponse(payload([]), "other-token-123"), null)
    assert.equal(parseSyncResponse({ calendar: {} }, TOKEN), null)
  })

  it("drops malformed events and sorts the rest", () => {
    const result = parseSyncResponse(
      payload([
        rawEvent({
          uid: "late",
          startsAt: "2026-12-11T07:00:00.000Z",
          endsAt: "2026-12-11T08:00:00.000Z",
        }),
        rawEvent({ uid: "bad-date", startsAt: "nope" }),
        "garbage",
        rawEvent({
          uid: "early",
          type: "unknown-kind",
          color: "red; background: url(x)",
        }),
      ]),
      TOKEN,
    )
    assert.ok(result)
    assert.deepEqual(
      result.events.map((event) => event.uid),
      ["early", "late"],
    )
    assert.equal(result.events[0].kind, "class")
    assert.equal(result.events[0].color, "#e91e63")
  })
})

describe("normalizeHexColor", () => {
  it("normalizes valid hex colors and rejects anything else", () => {
    assert.equal(normalizeHexColor("#ABC"), "#aabbcc")
    assert.equal(normalizeHexColor("#11223344"), "#112233")
    assert.equal(normalizeHexColor("blue", "#000000"), "#000000")
    assert.equal(normalizeHexColor(undefined, "#000000"), "#000000")
  })
})

describe("isPlausibleToken", () => {
  it("accepts nanoid-style tokens only", () => {
    assert.equal(isPlausibleToken(TOKEN), true)
    assert.equal(isPlausibleToken("short"), false)
    assert.equal(isPlausibleToken("../../etc/passwd"), false)
    assert.equal(isPlausibleToken("a".repeat(200)), false)
  })
})

// The server stores all-day DATE values at UTC midnight. These tests must pass
// in every zone: run them with TZ=Europe/Paris *and* TZ=America/New_York.
describe("all-day events (floating civil days)", () => {
  const christmas = rawEvent({
    uid: "xmas",
    allDay: true,
    startsAt: "2026-12-25T00:00:00.000Z",
    endsAt: "2026-12-26T00:00:00.000Z",
  })

  it("maps UTC-midnight dates to local midnights of the same civil day", () => {
    const event = parseEvent(christmas)
    assert.ok(event)
    assert.equal(toDayKey(event.start), "2026-12-25")
    assert.equal(event.start.getHours(), 0)
    assert.equal(toDayKey(event.end), "2026-12-26")
    assert.equal(event.end.getHours(), 0)
  })

  it("covers exactly its civil day in the week view", () => {
    const event = parseEvent(christmas)
    assert.ok(event)
    const days = ["2026-12-24", "2026-12-25", "2026-12-26"].map(
      (key) => eventsOnDay([event], fromDayKey(key)!).length,
    )
    assert.deepEqual(days, [0, 1, 0])
  })

  it("exports the same civil day to .ics", () => {
    const event = parseEvent(christmas)
    assert.ok(event)
    const ics = buildIcsCalendar([event], {
      calendarName: "Cal",
      generatedAt: new Date("2026-12-11T00:00:00Z"),
    })
    assert.ok(ics.includes("DTSTART;VALUE=DATE:20261225\r\n"))
    assert.ok(ics.includes("DTEND;VALUE=DATE:20261226\r\n"))
  })

  it("keeps multi-day spans and repairs a degenerate end", () => {
    const span = parseEvent(
      rawEvent({
        allDay: true,
        startsAt: "2026-12-21T00:00:00.000Z",
        endsAt: "2027-01-04T00:00:00.000Z",
      }),
    )
    assert.ok(span)
    assert.equal(eventsOnDay([span], fromDayKey("2026-12-20")!).length, 0)
    assert.equal(eventsOnDay([span], fromDayKey("2027-01-03")!).length, 1)
    assert.equal(eventsOnDay([span], fromDayKey("2027-01-04")!).length, 0)

    const degenerate = parseEvent(
      rawEvent({
        allDay: true,
        startsAt: "2026-12-25T00:00:00.000Z",
        endsAt: "2026-12-25T00:00:00.000Z",
      }),
    )
    assert.ok(degenerate)
    assert.equal(toDayKey(degenerate.end), "2026-12-26")
  })
})

describe("cancelled events", () => {
  it("drops them from the view and the .ics export", () => {
    const result = parseSyncResponse(
      payload([
        rawEvent({ uid: "kept", fields: { canceled: false } }),
        rawEvent({ uid: "cancelled", fields: { canceled: true } }),
        rawEvent({ uid: "no-fields", fields: null }),
      ]),
      TOKEN,
    )
    assert.ok(result)
    assert.deepEqual(
      result.events.map((event) => event.uid),
      ["kept", "no-fields"],
    )
    const ics = buildIcsCalendar(result.events, {
      calendarName: "Cal",
      generatedAt: new Date("2026-12-11T00:00:00Z"),
    })
    assert.ok(!ics.includes("UID:cancelled@"))
    assert.ok(ics.includes("UID:kept@"))
  })
})
