import { subDays, subHours } from "date-fns"
import {
  findRefreshProblem,
  RefreshEvidence,
} from "modules/calendar/helpers/refresh-problem"

const now = new Date("2026-12-25T10:00:00Z")
const daysAgo = (days: number) => subDays(now, days)

/** One dead link: refused for five days, on a host where others work. */
const deadLink: RefreshEvidence = {
  failingSince: daysAgo(5),
  failedDays: 3,
  lastFailure: "authentication",
  workedAt: daysAgo(6),
  workingLinks: 3,
  hostWorkedAt: subHours(now, 1),
}

const problemOf = (evidence: Partial<RefreshEvidence>) =>
  findRefreshProblem({ ...deadLink, ...evidence }, now)

describe("findRefreshProblem", () => {
  it("says that the link is dead when the others of the host work", () => {
    expect(problemOf({})).toEqual({
      state: "link_dead",
      since: daysAgo(6),
      isEmpty: false,
      needsNewLink: true,
    })
  })

  it("starts from the first failure when no success is known", () => {
    expect(problemOf({ workedAt: null })?.since).toEqual(daysAgo(5))
  })

  it.each([
    ["the series is too young", { failingSince: subHours(daysAgo(5), -1) }],
    ["too few days had a failure", { failedDays: 2 }],
    ["one other link works", { workingLinks: 1 }],
    ["two other links work", { workingLinks: 2 }],
  ])("says nothing when %s", (_case, evidence) => {
    expect(problemOf(evidence)).toBeUndefined()
  })

  it.each([
    "no_events",
    "invalid_ical",
    "ui_link",
    "authentication",
    "http_client",
  ] as const)("takes %s for an answer of the school", (lastFailure) => {
    expect(problemOf({ lastFailure })?.state).toBe("link_dead")
  })

  it.each([
    "timeout",
    "connection_reset",
    "connection_refused",
    "rate_limited",
    "bad_gateway",
    "service_unavailable",
    "gateway_timeout",
    "tls",
    "dns_permanent",
    "unknown",
  ] as const)(
    "never says that a link is dead after %s, only that a school is silent",
    (lastFailure) => {
      expect(problemOf({ lastFailure })).toBeUndefined()
      expect(problemOf({ lastFailure, workingLinks: 0 })?.state).toBe(
        "school_silent",
      )
    },
  )

  it.each(["refused", "invalid_url"] as const)(
    "blames no school for a link that we did not open (%s)",
    (lastFailure) => {
      expect(problemOf({ lastFailure })).toBeUndefined()
      expect(problemOf({ lastFailure, workingLinks: 0 })).toBeUndefined()
    },
  )

  it("tells an empty calendar from a refusal", () => {
    expect(problemOf({ lastFailure: "no_events" })?.isEmpty).toBe(true)
  })

  it("dates the silence of a school from the last calendar that worked", () => {
    expect(problemOf({ workingLinks: 0, hostWorkedAt: daysAgo(5.5) })).toEqual({
      state: "school_silent",
      since: daysAgo(5.5),
      isEmpty: false,
      needsNewLink: false,
    })
  })

  it.each([
    [17, false],
    [29, false],
    [30, true],
  ])(
    "after %s days of silence, a new link can help: %s",
    (days, needsNewLink) => {
      expect(
        problemOf({
          failingSince: daysAgo(days),
          workedAt: daysAgo(days),
          hostWorkedAt: daysAgo(days),
          workingLinks: 0,
        }),
      ).toMatchObject({ state: "school_silent", needsNewLink })
    },
  )
})
