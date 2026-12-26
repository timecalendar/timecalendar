import { describe, expect, it } from "vitest"
import { findShown, seenOf } from "../src/events"
import { STUDENT } from "./basketDates"
import { playRounds } from "./seenDateRounds"

const ROUNDS = Number(process.env["ROUNDS"] ?? 600)

describe(
  "the date that was open, after random edits",
  { timeout: 60_000 },
  () => {
    it("is the one with its name, or nothing", async () => {
      const { faults, count } = await playRounds(ROUNDS, (content, seen) => {
        const date = findShown(content, seen, STUDENT)
        if (!date) return null
        const { event, startsAt } = date
        return { event: event.id, startsAt, seen: seenOf(date) }
      })
      expect(faults.slice(0, 3)).toEqual([])
      // The run says nothing when all are gone, or when no other date can be taken.
      const { found, gone, decoys, own, undone, stopped, closed } = count
      expect(Math.min(found, gone, decoys)).toBeGreaterThan(ROUNDS / 2)
      expect(Math.min(own, stopped)).toBeGreaterThan(ROUNDS / 5)
      expect(undone).toBeGreaterThan(ROUNDS / 20)
      expect(closed).toBeLessThan(found / 6)
    })
  },
)
