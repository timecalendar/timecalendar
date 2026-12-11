import { fromZonedTime } from "date-fns-tz"

import type { PersonalEvent } from "@/features/personal-events/data"

import {
  DEFAULT_DURATION_MS,
  initialEventFormValues,
  isEventFormDirty,
  roundUpToHalfHour,
  withStart,
} from "./defaults"

const PARIS = "Europe/Paris"
const KATHMANDU = "Asia/Kathmandu" // UTC+05:45
const at = (wall: string, zone = PARIS) => fromZonedTime(wall, zone)

describe("roundUpToHalfHour", () => {
  it.each([
    ["2030-03-04T14:37:00", "2030-03-04T15:00:00"],
    ["2030-03-04T14:01:00", "2030-03-04T14:30:00"],
    ["2030-03-04T14:29:59", "2030-03-04T14:30:00"],
    ["2030-03-04T14:30:00.001", "2030-03-04T15:00:00"],
    ["2030-03-04T23:45:00", "2030-03-05T00:00:00"],
  ])("rounds %s up to %s", (now, expected) => {
    expect(roundUpToHalfHour(at(now), PARIS)).toEqual(at(expected))
  })

  it.each(["2030-03-04T14:30:00", "2030-03-04T15:00:00"])(
    "keeps %s, already on a boundary",
    (now) => {
      expect(roundUpToHalfHour(at(now), PARIS)).toEqual(at(now))
    },
  )

  it("rounds on the display zone's wall clock in a 45-minute-offset zone", () => {
    expect(
      roundUpToHalfHour(at("2030-03-04T14:37:00", KATHMANDU), KATHMANDU),
    ).toEqual(at("2030-03-04T15:00:00", KATHMANDU))
  })

  it("rounds on the wall clock in a 45-minute-offset zone with DST", () => {
    // Chatham is UTC+13:45 in December: 14:37 local is 00:52Z.
    expect(
      roundUpToHalfHour(new Date("2030-12-04T00:52:00Z"), "Pacific/Chatham"),
    ).toEqual(new Date("2030-12-04T01:15:00Z")) // 15:00 local
  })

  it("steps forward across the display zone's spring-forward gap", () => {
    // 01:45 CET → 03:00 CEST, 15 minutes later (never back to 01:00).
    expect(roundUpToHalfHour(new Date("2026-03-29T00:45:00Z"), PARIS)).toEqual(
      new Date("2026-03-29T01:00:00Z"),
    )
  })

  it("steps 15 minutes inside the display zone's fall-back fold", () => {
    // 02:15 CEST → 02:30 CEST, not 02:30 CET 75 minutes later.
    expect(roundUpToHalfHour(new Date("2026-10-25T00:15:00Z"), PARIS)).toEqual(
      new Date("2026-10-25T00:30:00Z"),
    )
  })

  it("ignores the device zone's DST transition", () => {
    // March 8 2026 is New York's spring-forward; Paris is still CET:
    // 01:45 CET → 02:00 CET.
    expect(roundUpToHalfHour(new Date("2026-03-08T06:45:00Z"), PARIS)).toEqual(
      new Date("2026-03-08T07:00:00Z"),
    )
    expect(roundUpToHalfHour(new Date("2026-03-08T00:45:00Z"), PARIS)).toEqual(
      new Date("2026-03-08T01:00:00Z"),
    )
  })

  it("never moves backwards", () => {
    for (const iso of [
      "2026-03-29T00:59:59.999Z",
      "2026-10-25T00:59:00Z",
      "2026-10-25T01:15:00Z",
    ]) {
      const now = new Date(iso)
      const rounded = roundUpToHalfHour(now, PARIS)
      expect(rounded.getTime()).toBeGreaterThan(now.getTime())
      expect(rounded.getTime() - now.getTime()).toBeLessThanOrEqual(
        30 * 60 * 1000,
      )
    }
  })
})

describe("initialEventFormValues", () => {
  const options = {
    now: at("2030-03-04T14:37:00"),
    zone: PARIS,
    color: "#E91E63",
  }

  it("seeds a create on the next half hour for one hour", () => {
    expect(initialEventFormValues(undefined, options)).toEqual({
      title: "",
      startsAt: at("2030-03-04T15:00:00"),
      endsAt: at("2030-03-04T16:00:00"),
      color: "#E91E63",
      location: "",
      description: "",
    })
  })

  it("copies an existing event, blanking its missing optional fields", () => {
    const existing: PersonalEvent = {
      uid: "u1",
      title: "Old",
      color: "#3F51B5",
      startsAt: at("2030-01-01T10:10:00"),
      endsAt: at("2030-01-01T11:20:00"),
      exportedAt: at("2030-01-01T09:00:00"),
      location: undefined,
      description: undefined,
    }
    expect(initialEventFormValues(existing, options)).toEqual({
      title: "Old",
      startsAt: existing.startsAt,
      endsAt: existing.endsAt,
      color: "#3F51B5",
      location: "",
      description: "",
    })
  })
})

describe("withStart", () => {
  const base = initialEventFormValues(undefined, {
    now: at("2030-03-04T14:37:00"),
    zone: PARIS,
    color: "#E91E63",
  })

  it("carries the end along by the current duration", () => {
    const longer = { ...base, endsAt: at("2030-03-04T17:30:00") }
    const moved = withStart(longer, at("2030-03-05T09:00:00"))
    expect(moved.startsAt).toEqual(at("2030-03-05T09:00:00"))
    expect(moved.endsAt).toEqual(at("2030-03-05T11:30:00"))
  })

  it("keeps the default hour when moving a fresh event", () => {
    const moved = withStart(base, at("2030-03-04T08:00:00"))
    expect(moved.endsAt.getTime() - moved.startsAt.getTime()).toBe(
      DEFAULT_DURATION_MS,
    )
  })

  it("leaves an already inverted end in place for validation", () => {
    const inverted = { ...base, endsAt: at("2030-03-04T14:00:00") }
    expect(withStart(inverted, at("2030-03-04T18:00:00")).endsAt).toEqual(
      at("2030-03-04T14:00:00"),
    )
  })
})

describe("isEventFormDirty", () => {
  const initial = initialEventFormValues(undefined, {
    now: at("2030-03-04T14:37:00"),
    zone: PARIS,
    color: "#E91E63",
  })

  it("is clean for equal values, even through fresh Date instances", () => {
    expect(
      isEventFormDirty(
        {
          ...initial,
          startsAt: new Date(initial.startsAt),
          endsAt: new Date(initial.endsAt),
        },
        initial,
      ),
    ).toBe(false)
  })

  it.each([
    ["title", { title: "Gym" }],
    ["location", { location: "Lab" }],
    ["description", { description: "Notes" }],
    ["color", { color: "#3F51B5" }],
    ["start", { startsAt: at("2030-03-04T15:30:00") }],
    ["end", { endsAt: at("2030-03-04T16:30:00") }],
  ])("is dirty after a %s change", (_field, change) => {
    expect(isEventFormDirty({ ...initial, ...change }, initial)).toBe(true)
  })
})
