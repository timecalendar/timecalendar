import {
  decideFirstLaunchOnboarding,
  mayOfferFirstLaunchOnboarding,
} from "./first-launch"

const base = {
  calendarsReady: true,
  calendarCount: 0,
  pathname: "/",
  handled: false,
  migrationSuppressed: false,
  migrationPending: false,
}

describe("decideFirstLaunchOnboarding (G3-C1)", () => {
  it("presents on a fresh install at the default cold start", () => {
    expect(decideFirstLaunchOnboarding(base)).toBe("present")
  })

  it("waits for the first user_calendars read", () => {
    expect(
      decideFirstLaunchOnboarding({ ...base, calendarsReady: false }),
    ).toBe("wait")
  })

  it("records a student who already holds calendars", () => {
    expect(decideFirstLaunchOnboarding({ ...base, calendarCount: 1 })).toBe(
      "holds-calendars",
    )
  })

  it.each([
    ["a handled flag", { handled: true }],
    ["a migrated student", { migrationSuppressed: true }],
    ["a v3 migration still retrying", { migrationPending: true }],
    ["a deep link", { pathname: "/calendar" }],
  ])("skips for %s", (_, overrides) => {
    expect(decideFirstLaunchOnboarding({ ...base, ...overrides })).toBe("skip")
  })
})

describe("mayOfferFirstLaunchOnboarding (G7-#2)", () => {
  it("is true only while no persisted flag rules the journey out", () => {
    const flags = {
      handled: false,
      migrationSuppressed: false,
      migrationPending: false,
    }
    expect(mayOfferFirstLaunchOnboarding(flags)).toBe(true)
    expect(mayOfferFirstLaunchOnboarding({ ...flags, handled: true })).toBe(
      false,
    )
    expect(
      mayOfferFirstLaunchOnboarding({ ...flags, migrationSuppressed: true }),
    ).toBe(false)
    expect(
      mayOfferFirstLaunchOnboarding({ ...flags, migrationPending: true }),
    ).toBe(false)
  })
})
