import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { normalizeHexColor } from "./colors.ts"
import { isPlausibleToken, parseSyncResponse } from "./parse.ts"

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
