import { describe, expect, it } from "vitest"
import {
  datesBetween,
  datesOfAnswer,
  givenDates,
  planSeriesEdit,
  questionOfSeriesEdit,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEditInput,
  type SeriesEvent,
  type SeriesScope,
  type ShownDate,
} from "../src/events"
import {
  askedIn,
  clock,
  contentOf,
  createIds,
  editOf,
  EXAMPLES,
  leavingWrites,
  receiveAll,
} from "./seriesEdits"

// What a question says under its answers, next to its numbers.

const NOW = new Date("2026-10-23T12:00:00Z")

type Asked = { input: SeriesEditInput; scope: SeriesScope }

/** Every answer of every question of the examples. */
const ASKED = EXAMPLES.flatMap((example) => {
  const ids = createIds()
  let content = contentOf(example)
  return example.steps.flatMap((step, rank) => {
    const input = { content, open: step.open, edit: editOf(step), clock }
    const plan = planSeriesEdit({
      ...input,
      question: askedIn(step),
      answer: step.answer,
      ids,
    })
    // Two parts of one day: the numbers are those once one of them left.
    if (plan) input.content = receiveAll(content, leavingWrites(plan.writes))
    if (plan) content = receiveAll(content, plan.writes)
    const question = questionOfSeriesEdit(input)
    if (!question) return []
    const scopes: SeriesScope[] =
      question.ask === "choose" ? question.answers : [question]
    return scopes.map(
      (scope) =>
        [
          `${example.name}, step ${rank + 1}: ${scope.answer}`,
          { input, scope },
        ] as const,
    )
  })
})

/** Which date it is. Its event can be about to leave a part of the same day. */
const placeOf = (date: ShownDate<SeriesEvent> | undefined) =>
  date && [date.event.id, date.day, date.startsAt, date.endsAt]

/** The dates of the calendar that the answer is about, found by their names. */
function datesInCalendar(
  { content, open }: { content: SeriesContent; open: SeriesEditInput["open"] },
  answer: SeriesAnswer,
  range: { from: Date; to: Date },
) {
  const given = givenDates(content, clock)
  const series = given.get(open.event)?.event.id ?? open.event
  const day = given.get(open.event)?.day ?? open.day
  return datesBetween(content, range, clock).filter((date) => {
    const its = given.get(date.event.id)?.event.id ?? date.event.id
    if (its !== series) return false
    if (answer === "all" || date.day === null || day === null) return true
    return answer === "this" ? date.day === day : date.day >= day
  })
}

describe("the dates of an answer", () => {
  it.each(ASKED)("%s", (_name, { input, scope }: Asked) => {
    const { answer, dates: count } = scope
    const dates = datesOfAnswer({ ...input, now: NOW }, answer)
    if (!dates) throw new Error("This answer has no date")
    const { first, last, past } = dates
    const inTheDayAfter = (date: Date) => new Date(date.getTime() + 86_400_000)
    const from = first.startsAt
    if (last) {
      const to = inTheDayAfter(last.startsAt)
      const shown = datesInCalendar(input, answer, { from, to })
      expect(shown).toHaveLength(count ?? Number.NaN)
      expect(placeOf(shown[0])).toEqual(placeOf(first))
      expect(placeOf(shown.at(-1))).toEqual(placeOf(last))
      expect(shown.filter(({ endsAt }) => endsAt <= NOW)).toHaveLength(past)
    } else {
      expect(count).toBeNull()
      const to = new Date(Math.max(+NOW, +inTheDayAfter(from)))
      const shown = datesInCalendar(input, answer, { from, to })
      expect(placeOf(shown[0])).toEqual(placeOf(first))
      expect(shown.filter(({ endsAt }) => endsAt <= NOW)).toHaveLength(past)
    }
  })

  const EVERY_DAY = {
    from: "1990-01-01",
    shift: 0,
    every: 1,
    unit: "day",
    weekdays: null,
    until: null,
    zone: "Europe/Paris",
  }
  const event = {
    id: "walk",
    title: "Walk",
    color: "#000000",
    location: null,
    description: null,
    time: {
      startsAt: new Date("1990-01-01T08:00:00Z"),
      endsAt: new Date("1990-01-01T09:00:00Z"),
    },
    repeat: EVERY_DAY,
  }
  const open = { event: "walk", day: "2026-10-22" } as const
  const input: SeriesEditInput = {
    content: { events: [event], marks: [], tasks: [] },
    open,
    edit: { do: "delete" },
    clock,
  }

  it("counts those that are over, and not the one that ends later", () => {
    const pastAt = (now: string) =>
      datesOfAnswer({ ...input, now: new Date(now) }, "following")?.past
    // 09:00 in Paris in winter, 09:00 in summer too: 08:00 UTC, then 07:00.
    expect(pastAt("2026-10-22T07:59:59Z")).toBe(0)
    expect(pastAt("2026-10-22T08:00:00Z")).toBe(1)
    expect(pastAt("2026-10-24T08:00:00Z")).toBe(3)
  })

  it("starts with a later date that the student moved before the others", () => {
    const moved = {
      ...event,
      id: "moved",
      repeat: null,
      partOf: { event: "walk", day: "2026-10-30" },
      time: {
        startsAt: new Date("2026-10-20T08:00:00Z"),
        endsAt: new Date("2026-10-20T09:00:00Z"),
      },
    }
    const content = { ...input.content, events: [event, moved] }
    const dates = datesOfAnswer({ ...input, content, now: NOW }, "following")
    expect(dates?.first.event.id).toBe("moved")
    expect(dates).toMatchObject({ last: null, past: 3 })
  })

  it("has nothing to say of a date that shows no more", () => {
    const gone = { ...input, open: { event: "other", day: null }, now: NOW }
    expect(datesOfAnswer(gone, "all")).toBeNull()
  })

  it("stops soon in a series without an end", () => {
    const start = performance.now()
    for (const answer of ["following", "all"] as const)
      expect(datesOfAnswer({ ...input, now: NOW }, answer)?.last).toBeNull()
    // Thirty-six years of days, for a question that the student waits for.
    expect(performance.now() - start).toBeLessThan(1000)
  })
})
