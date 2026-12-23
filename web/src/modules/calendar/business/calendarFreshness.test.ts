import { describe, expect, it } from "vitest"
import {
  isRefreshDue,
  isRefreshDueOnReconnect,
  type RefreshHistory,
} from "./calendarFreshness"

const NOW = Date.parse("2026-12-14T10:00:00.000Z")
const MINUTE = 60_000
const ago = (minutes: number) => new Date(NOW - minutes * MINUTE).toISOString()

const history = (
  syncedMinutesAgo: (number | null)[],
  rest: { allSynced?: number; failed?: number } = {},
): RefreshHistory => ({
  calendars: syncedMinutesAgo.map((minutes) =>
    minutes === null ? {} : { lastSyncedAt: ago(minutes) },
  ),
  allSyncedAt: rest.allSynced === undefined ? undefined : ago(rest.allSynced),
  failedAt: rest.failed === undefined ? 0 : NOW - rest.failed * MINUTE,
})

describe("isRefreshDue", () => {
  it.each([
    ["a success 14 minutes ago", history([14]), false],
    ["a success 15 minutes ago", history([15]), true],
    ["no calendar", history([]), false],
    ["a calendar never fetched", history([null]), true],
    ["one fresh calendar beside an old one", history([1, 20]), true],
    [
      "a calendar the server no longer returns",
      history([1, 5000], { allSynced: 1 }),
      false,
    ],
    ["a failure 4 minutes ago", history([60], { failed: 4 }), false],
    ["a failure 5 minutes ago", history([60], { failed: 5 }), true],
    ["a recent success, then a failure", history([8], { failed: 5 }), true],
    ["a failure, then a success", history([6], { failed: 9 }), false],
    [
      "a failure, then a success of another calendar only",
      history([1, 60], { failed: 5 }),
      true,
    ],
    ["a date in the future", history([-60]), true],
  ])("%s", (_name, given, expected) => {
    expect(isRefreshDue(given, NOW)).toBe(expected)
  })
})

describe("isRefreshDueOnReconnect", () => {
  it.each([
    ["a success 14 minutes ago", history([14]), false],
    ["a success 15 minutes ago", history([15]), true],
    ["a failure just now", history([60], { failed: 0 }), true],
    ["no calendar", history([]), false],
  ])("%s", (_name, given, expected) => {
    expect(isRefreshDueOnReconnect(given, NOW)).toBe(expected)
  })
})
