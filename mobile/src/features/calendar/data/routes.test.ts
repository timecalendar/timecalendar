import {
  decodeRouteUid,
  encodeRouteUid,
  eventDayFromParam,
  eventRoute,
  eventUidFromParam,
  personalEventFormRoute,
} from "./routes"

// RFC 5545 UIDs as university ICS feeds actually emit them (G3-C4), plus the
// adversarial path shapes a raw interpolation would turn into another route.
const HOSTILE_UIDS = [
  "event/12345@example.fr",
  "a?b=c",
  "frag#1",
  "100%",
  "a%2Fb",
  "a%20b",
  "x+y z",
  "..",
  ".",
  "../settings",
  "tilde~2F",
  "Événement-é",
]

// Pure routing logic (90% data gate): BOTH kinds now open the unified event-details
// screen keyed only on the uid (ADR 024 / decision 4) — the destination no longer
// discriminates on origin. The personal-event edit form is reached via the details
// screen's Edit header action, not the tap.
describe("eventRoute", () => {
  it("routes an event to the unified event-details screen by uid", () => {
    expect(eventRoute({ uid: "ev-1" })).toBe("/event-details/ev-1")
  })

  it("keeps plain uids (and `@`) byte-identical — existing deep links still resolve", () => {
    expect(eventRoute({ uid: "abc-123_x.y@example.fr" })).toBe(
      "/event-details/abc-123_x.y@example.fr",
    )
  })

  it.each(HOSTILE_UIDS)(
    "encodes %p into a single `%`-free, non-dot path segment",
    (uid) => {
      const segment = String(eventRoute({ uid })).replace("/event-details/", "")
      expect(segment).not.toMatch(/[/?#%+ ]/)
      expect(segment).not.toMatch(/^\.+$/)
    },
  )
})

describe("the day of a date", () => {
  const date = { uid: "a/b", day: "2026-10-29" }

  it("travels beside the uid, and never inside it", () => {
    expect(eventRoute(date)).toBe("/event-details/a~2Fb?day=2026-10-29")
    expect(personalEventFormRoute(date, { origin: "event-details" })).toBe(
      "/personal-event-form?uid=a~2Fb&day=2026-10-29&origin=event-details",
    )
  })

  it("is read as it is, and is undefined in a link that has none", () => {
    expect(eventDayFromParam("2026-10-29")).toBe("2026-10-29")
    expect(eventDayFromParam(["2026-10-29", "2026-11-05"])).toBe("2026-10-29")
    expect(eventDayFromParam(undefined)).toBeUndefined()
    expect(eventDayFromParam("")).toBeUndefined()
  })
})

describe("encodeRouteUid / decodeRouteUid", () => {
  it.each(HOSTILE_UIDS)("round-trips %p", (uid) => {
    expect(decodeRouteUid(encodeRouteUid(uid))).toBe(uid)
  })

  it("takes a malformed escape (a hand-typed dev link) as-is", () => {
    expect(decodeRouteUid("bad~ZZ")).toBe("bad~ZZ")
  })
})

describe("eventUidFromParam", () => {
  it("normalizes the array param shape to its first value", () => {
    expect(eventUidFromParam(["event~2F1", "other"])).toBe("event/1")
  })

  it("reads an absent or empty param as undefined", () => {
    expect(eventUidFromParam(undefined)).toBeUndefined()
    expect(eventUidFromParam("")).toBeUndefined()
    expect(eventUidFromParam([])).toBeUndefined()
  })
})

describe("personalEventFormRoute", () => {
  it("opens the create form without a uid", () => {
    expect(personalEventFormRoute()).toBe("/personal-event-form")
  })

  it("opens the edit form with an encoded uid", () => {
    expect(personalEventFormRoute({ uid: "u1" })).toBe(
      "/personal-event-form?uid=u1",
    )
    expect(personalEventFormRoute({ uid: "a/b?c#d&e" })).toBe(
      "/personal-event-form?uid=a~2Fb~3Fc~23d~26e",
    )
  })

  it("marks an edit opened from event details", () => {
    expect(
      personalEventFormRoute({ uid: "u1" }, { origin: "event-details" }),
    ).toBe("/personal-event-form?uid=u1&origin=event-details")
  })
})
