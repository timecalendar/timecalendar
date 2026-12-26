import { describe, expect, it } from "vitest"
import { findAgain, findShown, planOwnDate, seenOf } from "../src/events"
import { studentIn } from "./basketDates"
import { playRounds } from "./seenDateRounds"
import { createIds, receiveAll } from "./seriesEdits"

const ROUNDS = Number(process.env["ROUNDS"] ?? 600)
const FIRST = Number(process.env["FIRST"] ?? 1)

describe(
  "the date that was open, after random edits",
  { timeout: 60_000 },
  () => {
    // The series have a clock of their own, and the student often another one.
    it.each(["Europe/Paris", "UTC", "Pacific/Auckland", "Pacific/Honolulu"])(
      "is what a student in %s saw, or nothing",
      async (zone) => {
        const student = studentIn(zone)
        const { faults, count } = await playRounds(
          { first: FIRST, rounds: ROUNDS, zone },
          (content, seen, isAway) => {
            const date = (isAway ? findAgain : findShown)(
              content,
              seen,
              student,
            )
            if (!date) return null
            const { event, startsAt } = date
            const plan = planOwnDate(content, seen, student, createIds())
            const holder =
              plan &&
              receiveAll(content, plan.writes).events.find(
                ({ id }) => id === plan.event,
              )!
            const saved = holder && {
              event: holder.id,
              title: holder.title,
              startsAt: holder.time.startsAt,
            }
            return { event: event.id, startsAt, seen: seenOf(date), saved }
          },
        )
        if (process.env["SAY"]) console.info(JSON.stringify(count))
        expect(faults.slice(0, 3)).toEqual([])
        // The run says nothing when all are gone, or when no other date can be taken.
        const { found, gone, decoys, own, undone, later, apart, kept } = count
        expect(Math.min(found, gone, decoys)).toBeGreaterThan(ROUNDS / 2)
        expect(own).toBeGreaterThan(ROUNDS / 5)
        expect(count.edits).toBeGreaterThan(ROUNDS)
        expect(count.shared).toBeGreaterThan(ROUNDS / 10)
        expect(Math.min(undone, later, apart, kept)).toBeGreaterThan(
          ROUNDS / 40,
        )
        // The price of the rule: a few close although what was seen is still there.
        expect(count.closed).toBeLessThan(gone / 20)
      },
    )
  },
)
