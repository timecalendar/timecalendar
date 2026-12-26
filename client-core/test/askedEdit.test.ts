import { describe, expect, it } from "vitest"
import {
  askAbout,
  dateFormValuesOf,
  datesBetween,
  findShown,
  followDate,
  planAnswer,
  planOwnDate,
  saysSameDates,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEdit,
  type SeriesRequest,
  shownAfter,
  type StudentClock,
} from "../src/events"
import {
  calendarOf,
  clock,
  contentOf,
  createIds,
  editOf,
  EXAMPLES,
  receiveAll,
  textOf,
} from "./seriesEdits"

// From the date on screen to an edit, while the content changes behind it.

const days = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" })
const STUDENT: StudentClock = {
  clock,
  isSameDay: (a, b) => days.format(a) === days.format(b),
}
const NOW = new Date("2026-10-23T12:00:00Z")
const RANGE = { from: new Date("2026-09-01"), to: new Date("2027-01-31") }

/** Every Thursday at 18:30 in Paris, from 15 October to 12 November 2026. */
const BASKETS: SeriesContent = {
  events: [
    {
      id: "basket",
      title: "Basket",
      location: null,
      description: null,
      exam: null,
      color: "#1e88e5",
      time: {
        startsAt: new Date("2026-10-15T16:30:00Z"),
        endsAt: new Date("2026-10-15T18:00:00Z"),
      },
      repeat: {
        from: "2026-10-15",
        shift: 0,
        every: 1,
        unit: "week",
        weekdays: null,
        until: "2026-11-12",
        zone: "Europe/Paris",
      },
      partOf: null,
    },
  ],
  marks: [],
  tasks: [],
}

function dateOn(content: SeriesContent, day: string) {
  const date = datesBetween(content, RANGE, clock).find(
    ({ startsAt }) => days.format(startsAt) === day,
  )
  if (!date) throw new Error(`No date on ${day}`)
  return date
}

function requestOn(
  content: SeriesContent,
  day: string,
  edit: SeriesEdit = { do: "delete" },
): SeriesRequest {
  const date = dateOn(content, day)
  return {
    open: { event: date.event.id, day: date.day },
    shownAt: date.startsAt,
    edit,
  }
}

function changeOn(content: SeriesContent, day: string, hours: number) {
  const opened = dateFormValuesOf(dateOn(content, day))
  const moved = (time: Date) => new Date(time.getTime() + hours * 3_600_000)
  const saved = {
    ...opened,
    title: "Match",
    startsAt: moved(opened.startsAt),
    endsAt: moved(opened.endsAt),
  }
  return requestOn(content, day, { do: "change", form: { opened, saved } })
}

const ask = (content: SeriesContent, request: SeriesRequest, at = NOW) => {
  const asked = askAbout(content, request, STUDENT, at)
  if (!asked) throw new Error("Nothing to ask")
  return asked
}

/** The content once another device made its own edit. */
function editElsewhere(
  content: SeriesContent,
  request: SeriesRequest,
  answer: SeriesAnswer,
) {
  const ids = createIds()
  const given = {
    asked: ask(content, request),
    answer,
    ids: { ...ids, newId: () => `elsewhere ${ids.newId()}` },
  }
  const planned = planAnswer(content, request, given, STUDENT)
  if (!planned) throw new Error("Not written")
  return receiveAll(content, planned.plan.writes)
}

const linesOf = (content: SeriesContent) =>
  calendarOf(content, RANGE).map(textOf)

describe("askAbout", () => {
  it("says the days of each answer, and what is over", () => {
    const asked = ask(BASKETS, requestOn(BASKETS, "2026-10-29"))
    expect(asked).toMatchObject({
      at: NOW,
      date: dateOn(BASKETS, "2026-10-29").startsAt,
    })
    const said = Object.entries(asked.dates).map(([answer, dates]) => [
      answer,
      days.format(dates.first.startsAt),
      dates.last && days.format(dates.last.startsAt),
      dates.past,
    ])
    expect(said).toEqual([
      ["this", "2026-10-29", "2026-10-29", 0],
      ["following", "2026-10-29", "2026-11-12", 0],
      ["all", "2026-10-15", "2026-11-12", 2],
    ])
  })

  it("asks nothing about a date that shows no more", () => {
    const request = requestOn(BASKETS, "2026-10-29")
    const gone = editElsewhere(BASKETS, request, "this")
    expect(askAbout(gone, request, STUDENT, NOW)).toBeNull()
  })

  it("never deletes without a word an event that left the day on screen", () => {
    const [basket] = BASKETS.events
    const alone = { ...BASKETS, events: [{ ...basket!, repeat: null }] }
    const request: SeriesRequest = {
      open: { event: "basket", day: null },
      shownAt: basket!.time.startsAt,
      edit: { do: "delete" },
    }
    expect(ask(alone, request).question.ask).toBe("nothing")
    const elsewhere = { ...request, shownAt: new Date("2026-10-16T16:30:00Z") }
    expect(askAbout(alone, elsewhere, STUDENT, NOW)).toBeNull()
    const own: SeriesRequest = { ...elsewhere, edit: { do: "own" } }
    expect(askAbout(alone, own, STUDENT, NOW)).not.toBeNull()
  })
})

describe("the date on screen", () => {
  it("is not the only event of a series that repeats no more, on another day", () => {
    const { open, shownAt } = requestOn(BASKETS, "2026-10-29")
    expect(findShown(BASKETS, { open, shownAt }, STUDENT)?.startsAt).toEqual(
      shownAt,
    )
    const [basket] = BASKETS.events
    const alone = { ...BASKETS, events: [{ ...basket!, repeat: null }] }
    expect(findShown(alone, { open, shownAt }, STUDENT)).toBeNull()
  })

  it("is the day that was open once the event started to repeat, and no other date", () => {
    const { open, shownAt } = requestOn(BASKETS, "2026-10-29")
    const lone = { open: { ...open, day: null }, shownAt }
    expect(findShown(BASKETS, lone, STUDENT)?.startsAt).toEqual(shownAt)
    const hidden = editElsewhere(
      BASKETS,
      requestOn(BASKETS, "2026-10-29"),
      "this",
    )
    expect(findShown(hidden, lone, STUDENT)).toBeNull()
  })

  describe("once the event started to repeat", () => {
    /** The event that showed once, at this moment. */
    const lone = (shownAt: string) => ({
      open: { event: "basket", day: null },
      shownAt: new Date(shownAt),
    })
    const THURSDAY = lone("2026-10-22T16:30:00Z")

    it.each([
      ["was changed", "Match", changeOn(BASKETS, "2026-10-22", 0)],
      ["got a task", "Basket", requestOn(BASKETS, "2026-10-22", { do: "own" })],
    ])("is the event that took its place when it %s", (_, title, request) => {
      const own = editElsewhere(BASKETS, request, "this")
      const shown = findShown(own, THURSDAY, STUDENT)
      expect(shown?.event.id).not.toBe("basket")
      expect(shown?.event.title).toBe(title)
      expect(shown?.startsAt).toEqual(THURSDAY.shownAt)
      expect(shown?.day).toBe("2026-10-22")
    })

    it("is never another date of the series that was moved to its day", () => {
      const moved = editElsewhere(
        BASKETS,
        changeOn(BASKETS, "2026-10-29", -7 * 24 - 1),
        "this",
      )
      const onThatDay = linesOf(moved).filter((line) =>
        line.includes("2026-10-22"),
      )
      expect(onThatDay).toHaveLength(2)
      expect(findShown(moved, THURSDAY, STUDENT)?.event.id).toBe("basket")
      const removed = editElsewhere(
        moved,
        requestOn(BASKETS, "2026-10-22"),
        "this",
      )
      expect(findShown(removed, THURSDAY, STUDENT)).toBeNull()
    })

    // The clocks go back that day in Paris: it has 25 hours.
    it.each(["2026-10-24T22:00:00Z", "2026-10-24T22:01:00Z"])(
      "is found on the whole day, from %s",
      (from) => {
        const [basket] = BASKETS.events
        const late = {
          ...basket!,
          time: {
            startsAt: new Date("2026-10-18T21:30:00Z"),
            endsAt: new Date("2026-10-18T21:45:00Z"),
          },
          repeat: { ...basket!.repeat, from: "2026-10-18" },
        }
        const content = { ...BASKETS, events: [late] }
        const shown = findShown(content, lone(from), STUDENT)
        expect(shown?.startsAt).toEqual(new Date("2026-10-25T22:30:00Z"))
      },
    )

    it("is followed into the series that a cut gave its day to", () => {
      const cut = editElsewhere(
        BASKETS,
        changeOn(BASKETS, "2026-10-22", 0),
        "following",
      )
      const shown = findShown(cut, THURSDAY, STUDENT)
      expect(shown?.event.title).toBe("Match")
      expect(shown?.startsAt).toEqual(THURSDAY.shownAt)
    })
  })

  it("is an event that shows once wherever it is now", () => {
    const [basket] = BASKETS.events
    const alone = { ...BASKETS, events: [{ ...basket!, repeat: null }] }
    const open = { event: "basket", day: null }
    const shownAt = new Date("2026-10-29T17:30:00Z")
    expect(findShown(alone, { open, shownAt }, STUDENT)?.startsAt).toEqual(
      basket!.time.startsAt,
    )
  })

  it("is followed into the series that a cut gave it to", () => {
    const { open, shownAt } = requestOn(BASKETS, "2026-11-05")
    const cut = editElsewhere(
      BASKETS,
      changeOn(BASKETS, "2026-10-29", 0),
      "following",
    )
    const shown = findShown(cut, { open, shownAt }, STUDENT)!
    const followed = followDate(open, shown)
    expect(followed.event).not.toBe("basket")
    expect(followed.day).toBe(shown.day)
    expect(followDate({ event: "basket", day: null }, shown)).toEqual({
      event: "basket",
      day: null,
    })
  })
})

describe("saysSameDates", () => {
  const request = requestOn(BASKETS, "2026-10-29")
  const asked = ask(BASKETS, request)
  const isSame = (content: SeriesContent, at = NOW) =>
    saysSameDates(asked, ask(content, request, at), STUDENT)

  it("is true for the same content", () => expect(isSame(BASKETS)).toBe(true))

  it("is false once a date is over, for who does not ask at the same moment", () =>
    expect(isSame(BASKETS, new Date("2026-10-30T12:00:00Z"))).toBe(false))

  it("is false once the open date is on another day", () => {
    const date = new Date("2026-10-30T17:30:00Z")
    expect(saysSameDates(asked, { ...asked, date }, STUDENT)).toBe(false)
  })

  it("is false once the first date of an answer moved, with the same number of dates", () => {
    const moved = changeOn(BASKETS, "2026-10-15", 24)
    const now = ask(editElsewhere(BASKETS, moved, "this"), request)
    expect(now.dates.all).toMatchObject({
      last: asked.dates.all!.last,
      past: asked.dates.all!.past,
    })
    expect(saysSameDates(asked, now, STUDENT)).toBe(false)
  })

  it("is false once an end moved, with the same number of dates", () => {
    const moved = changeOn(BASKETS, "2026-11-12", 24)
    expect(isSame(editElsewhere(BASKETS, moved, "this"))).toBe(false)
  })

  it("is false once a series has no end", () => {
    const [basket] = BASKETS.events
    const repeat = { ...basket!.repeat, until: null }
    const endless = { ...BASKETS, events: [{ ...basket!, repeat }] }
    expect(isSame(endless)).toBe(false)
  })

  it("is false once an answer is offered no more", () => {
    const { this: dates } = asked.dates
    const less = { ...asked, dates: { this: dates! } }
    expect(saysSameDates(asked, less, STUDENT)).toBe(false)
  })
})

describe("planAnswer", () => {
  const request = requestOn(BASKETS, "2026-10-29")
  const given = {
    asked: ask(BASKETS, request),
    answer: "following" as const,
    ids: createIds(),
  }

  it("writes what the question told", () => {
    const planned = planAnswer(BASKETS, request, given, STUDENT)!
    expect(planned.date).toEqual(dateOn(BASKETS, "2026-10-29"))
    expect(linesOf(receiveAll(BASKETS, planned.plan.writes))).toEqual(
      linesOf(BASKETS).slice(0, 2),
    )
  })

  it.each([
    ["the date is gone", requestOn(BASKETS, "2026-10-29"), "this"],
    ["another date is gone", requestOn(BASKETS, "2026-11-05"), "this"],
    ["the last date moved", changeOn(BASKETS, "2026-11-12", 24), "this"],
    ["the series was cut", requestOn(BASKETS, "2026-11-05"), "following"],
  ] as const)("writes nothing when %s", (_, elsewhere, answer) => {
    const now = editElsewhere(BASKETS, elsewhere, answer)
    expect(planAnswer(now, request, given, STUDENT)).toBeNull()
  })
})

describe("planOwnDate", () => {
  const plan = (content: SeriesContent, day: string) =>
    planOwnDate(content, requestOn(BASKETS, day).open, {
      clock,
      ids: createIds(),
    })

  it("gives the date an event that holds a task, and shows the same", () => {
    const { event, writes } = plan(BASKETS, "2026-10-22")!
    expect(event).not.toBe("basket")
    const own = receiveAll(BASKETS, writes)
    expect(linesOf(own)).toEqual(linesOf(BASKETS))
    expect(plan(own, "2026-10-22")).toMatchObject({ event, writes: [] })
  })

  it("is null for a date that is gone", () => {
    const request = requestOn(BASKETS, "2026-10-22")
    expect(
      plan(editElsewhere(BASKETS, request, "this"), "2026-10-22"),
    ).toBeNull()
  })
})

describe("shownAfter", () => {
  it.each([
    ["this", 0],
    ["following", 24],
    ["all", 24],
  ] as const)("finds the date after %s, %i hours later", (answer, hours) => {
    const request = changeOn(BASKETS, "2026-10-29", hours)
    const given = { asked: ask(BASKETS, request), answer, ids: createIds() }
    const { plan } = planAnswer(BASKETS, request, given, STUDENT)!
    const after = receiveAll(BASKETS, plan.writes)
    const open = shownAfter(after, plan.event!, request, clock)
    const shownAt = new Date(request.shownAt.getTime() + hours * 3_600_000)
    const shown = findShown(after, { open, shownAt }, STUDENT)
    expect(shown?.startsAt).toEqual(shownAt)
    expect(shown?.event.title).toBe("Match")
  })

  it("gives the new day of a changed date that takes the place of another one", () => {
    const example = EXAMPLES.find(({ name }) =>
      name.startsWith("Mondays and Tuesdays: a date with its own notes moves"),
    )!
    const [step] = example.steps
    const { open, answer } = step!
    expect(open).toEqual({ event: "notes15", day: "2026-10-15" })
    const before = contentOf(example)
    const request = {
      open,
      shownAt: new Date("2026-10-15T16:30:00Z"),
      edit: editOf(step!),
    }
    const given = { asked: ask(before, request), answer, ids: createIds() }
    const { plan } = planAnswer(before, request, given, STUDENT)!
    const after = receiveAll(before, plan.writes)
    expect(shownAfter(after, plan.event!, request, clock)).toEqual({
      event: "notes15",
      day: "2026-10-19",
    })
  })

  it("keeps the day of a date that gets a task", () => {
    const request = requestOn(BASKETS, "2026-10-22", { do: "own" })
    expect(shownAfter(BASKETS, "own", request, clock)).toEqual({
      event: "own",
      day: "2026-10-22",
    })
  })
})
