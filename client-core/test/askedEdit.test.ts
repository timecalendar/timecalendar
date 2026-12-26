import { describe, expect, it } from "vitest"
import {
  askAbout,
  dateFormValuesOf,
  familyOf,
  findShown,
  followDate,
  planAnswer,
  planOwnDate,
  saysSameDates,
  type SeriesContent,
  type SeriesEdit,
  type SeriesRequest,
  shownAfter,
} from "../src/events"
import {
  ask,
  BASKETS,
  changeOn,
  dateOn,
  days,
  editElsewhere,
  linesOf,
  NOW,
  requestOn,
  STUDENT,
} from "./basketDates"
import {
  clock,
  contentOf,
  createIds,
  editOf,
  EXAMPLES,
  receiveAll,
} from "./seriesEdits"

// From the date on screen to an edit, while the content changes behind it.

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
      family: "basket",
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
    const seen = requestOn(BASKETS, "2026-10-29")
    expect(findShown(BASKETS, seen, STUDENT)?.startsAt).toEqual(seen.shownAt)
    const [basket] = BASKETS.events
    const alone = { ...BASKETS, events: [{ ...basket!, repeat: null }] }
    expect(findShown(alone, seen, STUDENT)).toBeNull()
  })

  it("is the day that was open once the event started to repeat, and no other date", () => {
    const { family, shownAt } = requestOn(BASKETS, "2026-10-15")
    const lone = { open: { event: "basket", day: null }, family, shownAt }
    expect(findShown(BASKETS, lone, STUDENT)?.startsAt).toEqual(shownAt)
    const later = new Date("2026-10-29T17:30:00Z")
    expect(findShown(BASKETS, { ...lone, shownAt: later }, STUDENT)).toBeNull()
    const hidden = editElsewhere(
      BASKETS,
      requestOn(BASKETS, "2026-10-15"),
      "this",
    )
    expect(findShown(hidden, lone, STUDENT)).toBeNull()
  })

  it("is an event that shows once wherever it is now", () => {
    const [basket] = BASKETS.events
    const alone = { ...BASKETS, events: [{ ...basket!, repeat: null }] }
    const seen = {
      open: { event: "basket", day: null },
      family: "basket",
      shownAt: new Date("2026-10-29T17:30:00Z"),
    }
    expect(findShown(alone, seen, STUDENT)?.startsAt).toEqual(
      basket!.time.startsAt,
    )
  })

  it("is followed into the series that a cut gave it to", () => {
    const seen = requestOn(BASKETS, "2026-11-05")
    const cut = editElsewhere(
      BASKETS,
      changeOn(BASKETS, "2026-10-29", 0),
      "following",
    )
    const shown = findShown(cut, seen, STUDENT)!
    const followed = followDate(seen.open, shown)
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

describe("the dates that Jamais deletes", () => {
  const stopOn = (content: SeriesContent, day: string) => {
    const opened = dateFormValuesOf(dateOn(content, day))
    const form = { opened, saved: opened }
    return requestOn(content, day, { do: "change", form, repeat: null })
  }
  const request = stopOn(BASKETS, "2026-10-22")
  const daysOf = ({ deleted }: ReturnType<typeof ask>) =>
    deleted && [
      days.format(deleted.first.startsAt),
      deleted.last && days.format(deleted.last.startsAt),
      deleted.past,
    ]
  const [basket] = BASKETS.events
  const endless: SeriesContent = {
    ...BASKETS,
    events: [{ ...basket!, repeat: { ...basket!.repeat, until: null } }],
  }

  it("are those after the open one", () => {
    const asked = ask(BASKETS, request)
    expect(asked.question).toMatchObject({
      sentence: "deleteFollowing",
      dates: 4,
      deleted: 3,
    })
    expect(daysOf(asked)).toEqual(["2026-10-29", "2026-11-12", 0])
    const later = ask(BASKETS, request, new Date("2026-11-06T12:00:00Z"))
    expect(daysOf(later)).toEqual(["2026-10-29", "2026-11-12", 2])
  })

  it("have no last one without an end", () => {
    const asked = ask(endless, request)
    expect(asked.question).toMatchObject({ dates: null, deleted: null })
    expect(daysOf(asked)).toEqual(["2026-10-29", null, 0])
  })

  it("are none when the student changed each of them", () => {
    const moved = editElsewhere(
      BASKETS,
      changeOn(BASKETS, "2026-11-12", 1),
      "this",
    )
    const asked = ask(moved, stopOn(moved, "2026-11-05"))
    expect(asked.question).toMatchObject({ deleted: 0, hasDatesThatStay: true })
    expect(asked.deleted).toBeNull()
  })

  it("are not told under another question", () =>
    expect(ask(BASKETS, requestOn(BASKETS, "2026-10-29")).deleted).toBeNull())

  it.each([
    ["one was changed", changeOn(BASKETS, "2026-10-29", 0), "this"],
    ["one was deleted", requestOn(BASKETS, "2026-11-05"), "this"],
    ["the series was cut", requestOn(BASKETS, "2026-11-05"), "following"],
  ] as const)(
    "are not deleted once %s elsewhere",
    (_name, elsewhere, answer) => {
      const asked = ask(BASKETS, request)
      const given = { asked, answer: "following" as const, ids: createIds() }
      expect(planAnswer(BASKETS, request, given, STUDENT)).not.toBeNull()
      const now = editElsewhere(BASKETS, elsewhere, answer)
      expect(planAnswer(now, request, given, STUDENT)).toBeNull()
    },
  )

  it("are not deleted when they are as many, on other days", () => {
    const [first, second] = ["2026-10-29", "2026-11-05"].map((day) =>
      editElsewhere(BASKETS, changeOn(BASKETS, day, 0), "this"),
    ) as [SeriesContent, SeriesContent]
    const asked = ask(first, request)
    expect(ask(second, request).question).toEqual(asked.question)
    const given = { asked, answer: "following" as const, ids: createIds() }
    expect(planAnswer(first, request, given, STUDENT)).not.toBeNull()
    expect(planAnswer(second, request, given, STUDENT)).toBeNull()
  })

  it("are not deleted once the series has no end", () => {
    const given = {
      asked: ask(BASKETS, request),
      answer: "following" as const,
      ids: createIds(),
    }
    expect(planAnswer(endless, request, given, STUDENT)).toBeNull()
  })
})

describe("planOwnDate", () => {
  const plan = (content: SeriesContent, day: string) =>
    planOwnDate(content, requestOn(BASKETS, day), STUDENT, createIds())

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
    const seen = shownAfter(after, plan.event!, request, clock)!
    const shownAt = new Date(request.shownAt.getTime() + hours * 3_600_000)
    expect(seen.shownAt).toEqual(shownAt)
    const shown = findShown(after, seen, STUDENT)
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
      family: familyOf(before.events.find(({ id }) => id === "notes15")!),
      shownAt: new Date("2026-10-15T16:30:00Z"),
      edit: editOf(step!),
    }
    const given = { asked: ask(before, request), answer, ids: createIds() }
    const { plan } = planAnswer(before, request, given, STUDENT)!
    const after = receiveAll(before, plan.writes)
    expect(shownAfter(after, plan.event!, request, clock)).toMatchObject({
      open: { event: "notes15", day: "2026-10-19" },
    })
  })

  it("gives no day once it repeats no more, also when its hours changed elsewhere", () => {
    const { edit, ...opened } = changeOn(BASKETS, "2026-10-15", 0)
    const request = { ...opened, edit: { ...edit, repeat: null } as SeriesEdit }
    const elsewhere = changeOn(BASKETS, "2026-10-15", 1)
    const before = editElsewhere(BASKETS, elsewhere, "all")
    const asked = ask(before, request)
    const given = { asked, answer: "following", ids: createIds() } as const
    const { plan } = planAnswer(before, request, given, STUDENT)!
    const after = receiveAll(before, plan.writes)
    expect(shownAfter(after, plan.event!, request, clock)).toMatchObject({
      open: { event: "basket", day: null },
      family: "basket",
    })
  })

  it("keeps the day of a date that gets a task", () => {
    const request = requestOn(BASKETS, "2026-10-22", { do: "own" })
    const { event, writes } = planOwnDate(
      BASKETS,
      request,
      STUDENT,
      createIds(),
    )!
    const after = receiveAll(BASKETS, writes)
    expect(shownAfter(after, event!, request, clock)).toEqual({
      open: { event, day: "2026-10-22" },
      family: "basket",
      shownAt: request.shownAt,
    })
    expect(shownAfter(BASKETS, event!, request, clock)).toBeNull()
  })
})
