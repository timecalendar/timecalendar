import { describe, expect, it } from "vitest"
import {
  askAbout,
  dateFormValuesOf,
  findAgain,
  findShown,
  hasSeriesOf,
  isMovedBy,
  planAnswer,
  planOwnDate,
  saysSameDates,
  type EventFormValues,
  type SeenDate,
  type SeriesAnswer,
  seenOf,
  type SeriesContent,
  type SeriesEdit,
  type SeriesRequest,
  shownAfter,
  shownAfterUndo,
  stateOfSeen,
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
  RANGE,
  requestOn,
  STUDENT,
  studentIn,
} from "./basketDates"
import {
  calendarOf,
  clock,
  contentOf,
  createIds,
  editOf,
  EXAMPLES,
  receiveAll,
} from "./seriesEdits"
import { WITH_FRIDAYS, WITH_SATURDAYS } from "./tasksOfAnswers"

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
      event: "basket",
      isOnce: true,
      shownAt: basket!.time.startsAt,
      name: null,
      edit: { do: "delete" },
    }
    expect(ask(alone, request).question.ask).toBe("nothing")
    const elsewhere = { ...request, shownAt: new Date("2026-10-16T16:30:00Z") }
    expect(askAbout(alone, elsewhere, STUDENT, NOW)).toBeNull()
    const own: SeriesRequest = { ...elsewhere, edit: { do: "own" } }
    expect(askAbout(alone, own, STUDENT, NOW)).not.toBeNull()
  })

  it("never deletes without a word a task that the student did not see", () => {
    const task = {
      id: "ball",
      owner: { personalEvent: "basket" },
      text: "Ball",
      done: false,
      position: "V",
    }
    const isAsked = (
      content: SeriesContent,
      seen: { seenTasks?: string[] },
    ) => {
      const request = { ...requestOn(content, "2026-10-15"), ...seen }
      const now = { ...content, tasks: [task] }
      return askAbout(now, request, STUDENT, NOW) !== null
    }
    expect(isAsked(ALONE, { seenTasks: [] })).toBe(false)
    expect(isAsked(ALONE, { seenTasks: ["shoes", "ball"] })).toBe(true)
    // An app that tells how many tasks go does not say which ones were on screen.
    expect(isAsked(ALONE, {})).toBe(true)
    // The question tells them.
    expect(isAsked(BASKETS, { seenTasks: [] })).toBe(true)
  })
})

const CUT = editElsewhere(
  BASKETS,
  changeOn(BASKETS, "2026-10-22", 0),
  "following",
)
const [BASKET] = BASKETS.events
const ALONE = { ...BASKETS, events: [{ ...BASKET!, repeat: null }] }
const REMOVED = editElsewhere(BASKETS, requestOn(BASKETS, "2026-10-29"), "this")

describe("what a page says of its date", () => {
  const seen = seenOf(dateOn(BASKETS, "2026-10-29"))
  const once = seenOf(dateOn(ALONE, "2026-10-15"))
  const later = changeOn(BASKETS, "2026-10-29", 2)
  const moved = changeOn(BASKETS, "2026-10-29", 24)
  const nothing: SeriesContent = { events: [], marks: [], tasks: [] }

  it.each<[string, SeriesContent, SeenDate, string]>([
    ["it is there", BASKETS, seen, "found"],
    ["it has new hours", editElsewhere(BASKETS, later, "all"), seen, "found"],
    ["the series was cut before it", CUT, seen, "changed"],
    [
      "it was moved alone",
      editElsewhere(BASKETS, moved, "this"),
      seen,
      "changed",
    ],
    ["it was removed", REMOVED, seen, "gone"],
    ["another date alone is left", ALONE, seen, "gone"],
    ["the series was deleted", nothing, seen, "gone"],
    ["it shows once, and moved", ALONE, { ...once, shownAt: NOW }, "found"],
    [
      "it showed once, and repeats on other days",
      BASKETS,
      { ...once, shownAt: NOW },
      "changed",
    ],
    ["it showed once, and was deleted", nothing, once, "gone"],
  ])("%s", (_, content, on, is) => {
    expect(stateOfSeen(content, on, STUDENT).is).toBe(is)
  })

  /** "Jamais" on another device: this date stays alone. */
  const stop = (content: SeriesContent, day: string) => {
    const request = changeOn(content, day, 0, "Basket")
    if (request.edit.do !== "change") throw new Error("Not a change")
    const edit = { ...request.edit, repeat: null }
    return editElsewhere(content, { ...request, edit }, "following")
  }
  const aDayLater = changeOn(BASKETS, "2026-10-15", 24, "Basket")
  const allMoved = editElsewhere(BASKETS, aDayLater, "all")
  const firstMoved = editElsewhere(BASKETS, aDayLater, "this")

  // Saved as a new event, a date that is still there would show twice.
  it.each<[string, string, SeriesContent, string]>([
    [
      "the open date alone is left",
      "2026-10-15",
      stop(BASKETS, "2026-10-15"),
      "changed",
    ],
    [
      "another date alone is left",
      "2026-10-29",
      stop(BASKETS, "2026-10-15"),
      "gone",
    ],
    ["all moved by a day", "2026-10-15", allMoved, "changed"],
    // Its event is on another day, and nothing says that it was this date.
    [
      "all moved by a day, and that date alone is left",
      "2026-10-15",
      stop(allMoved, "2026-10-16"),
      "gone",
    ],
    ["it moved alone by a day", "2026-10-15", firstMoved, "changed"],
    [
      "it moved alone by a day, and is alone left",
      "2026-10-15",
      stop(firstMoved, "2026-10-16"),
      "changed",
    ],
  ])("once a series is stopped: %s", (_, day, content, is) => {
    const open = seenOf(dateOn(BASKETS, day))
    expect(stateOfSeen(content, open, STUDENT).is).toBe(is)
  })

  // Added again with its rule, a date would bring a second series beside the first.
  it.each<[string, SeriesContent, SeenDate, boolean]>([
    ["with the date", BASKETS, seen, true],
    ["without the date", REMOVED, seen, true],
    ["cut before the date", CUT, seen, true],
    ["deleted", nothing, seen, false],
    ["stopped", stop(BASKETS, "2026-10-15"), seen, false],
    ["started since, on the event of the date", BASKETS, once, true],
    ["not there, for an event that shows once", ALONE, once, false],
  ])("knows a series that is %s", (_, content, on, isThere) => {
    expect(hasSeriesOf(content, on)).toBe(isThere)
  })

  it("knows the part that is left of the series of a date", () => {
    const other = changeOn(BASKETS, "2026-10-22", 0)
    const parts = editElsewhere(BASKETS, other, "following")
    const second = editElsewhere(parts, requestOn(parts, "2026-10-15"), "all")
    expect(second.events.map(({ id }) => id)).not.toContain("basket")
    const first = seenOf(dateOn(BASKETS, "2026-10-15"))
    expect(hasSeriesOf(second, first)).toBe(true)
    const another = { ...first, event: "other", name: null }
    expect(hasSeriesOf(second, another)).toBe(false)
  })
})

// It repeats since, and an account gives another id to what an undo makes again.
describe("an event that showed once, of which its series alone is left", () => {
  const alone = dateOn(ALONE, "2026-10-15")
  const once = seenOf(alone)
  const repeating = (
    saved: Partial<EventFormValues> = {},
    every = 1,
    zone = "Europe/Paris",
  ) => {
    const opened = dateFormValuesOf(alone)
    const repeat = { every, unit: "week" as const, zone }
    const form = { opened, saved: { ...opened, ...saved }, zone }
    const edit: SeriesEdit = { do: "change", form, repeat }
    return editElsewhere(ALONE, { ...once, edit }, "this")
  }
  /** Deleted, then made again by the undo. */
  const madeAgain = (content: SeriesContent, day: string) => {
    const request = requestOn(content, day)
    const asked = ask(content, request)
    const given = { asked, answer: "all" as const, ids: createIds() }
    const { plan } = planAnswer(content, request, given, STUDENT)!
    return receiveAll(receiveAll(content, plan.writes), plan.undo)
  }
  /** Cut on this day, and its first part deleted. */
  const secondPart = (content: SeriesContent, cut: string, first: string) => {
    const other = changeOn(content, cut, 0)
    const parts = editElsewhere(content, other, "following")
    return editElsewhere(parts, requestOn(parts, first), "all")
  }
  const from = (day: string) => ({
    startsAt: new Date(`${day}T16:30:00Z`),
    endsAt: new Date(`${day}T18:00:00Z`),
  })
  const EARLIER = repeating(from("2026-10-08"))
  const moved = (content: SeriesContent, hours: number) =>
    editElsewhere(content, changeOn(content, "2026-10-15", hours), "this")

  it.each<[string, SeriesContent, string]>([
    ["the undo", madeAgain(repeating(), "2026-10-15"), "changed"],
    [
      "the undo, from a week earlier",
      madeAgain(EARLIER, "2026-10-08"),
      "changed",
    ],
    ["a part", secondPart(EARLIER, "2026-10-15", "2026-10-08"), "changed"],
    [
      "a part, with other hours on that day",
      moved(secondPart(EARLIER, "2026-10-15", "2026-10-08"), 2),
      "changed",
    ],
    [
      "a part that left that day",
      moved(secondPart(EARLIER, "2026-10-15", "2026-10-08"), 24),
      "gone",
    ],
    [
      "a part of later days",
      secondPart(EARLIER, "2026-10-22", "2026-10-08"),
      "gone",
    ],
    [
      "the undo, on other days only",
      madeAgain(repeating(from("2026-10-08"), 2), "2026-10-08"),
      "gone",
    ],
  ])("%s", (_, content, is) => {
    expect(content.events.some(({ id }) => id === once.event)).toBe(false)
    expect(stateOfSeen(content, once, STUDENT).is).toBe(is)
  })

  it("is looked for on the day of the student, and not on the one of the series", () => {
    // 23:00 in Paris is the morning after in Tokyo.
    const tokyo = studentIn("Asia/Tokyo")
    const late = {
      startsAt: new Date("2026-10-08T21:00:00Z"),
      endsAt: new Date("2026-10-08T21:30:00Z"),
    }
    const content = madeAgain(repeating(late), "2026-10-08")
    const at = (day: string) => ({ ...once, shownAt: new Date(day) })
    const isOn = (day: string) => stateOfSeen(content, at(day), tokyo).is
    expect(isOn("2026-10-16T09:00:00Z")).toBe("changed")
    expect(isOn("2026-10-15T09:00:00Z")).toBe("gone")
  })

  // The clocks go back on November 1 in St. John's: a day of 25 hours, of which the first
  // and the last minutes are two days apart in the zone of the series.
  const EARLY = "2026-11-01T02:35:00Z"
  const LATE = "2026-11-02T03:15:00Z"
  it.each([
    ["last", EARLY, LATE, "2026-11-02T03:40:00Z"],
    ["first", LATE, EARLY, "2026-11-01T02:25:00Z"],
  ])(
    "is found at the %s minutes of the longest day",
    (_, shownAt, startsAt, onOtherDay) => {
      const student = studentIn("America/St_Johns")
      const stateFrom = (start: string) => {
        const time = {
          startsAt: new Date(start),
          endsAt: new Date(Date.parse(start) + 5 * 60_000),
        }
        const zone = "America/Argentina/Buenos_Aires"
        const content = madeAgain(
          repeating(time, 1, zone),
          STUDENT.dayOf(time.startsAt),
        )
        const seen = { ...once, shownAt: new Date(shownAt) }
        return stateOfSeen(content, seen, student).is
      }
      expect(stateFrom(startsAt)).toBe("changed")
      expect(stateFrom(onOtherDay)).toBe("gone")
    },
  )
})

describe("a date that comes back", () => {
  const seen = seenOf(dateOn(BASKETS, "2026-10-29"))

  it("is at the same moment", () => {
    expect(findAgain(BASKETS, seen, STUDENT)?.startsAt).toEqual(seen.shownAt)
    const later = changeOn(BASKETS, "2026-10-29", 1)
    const now = editElsewhere(BASKETS, later, "all")
    expect(findShown(now, seen, STUDENT)).not.toBeNull()
    expect(findAgain(now, seen, STUDENT)).toBeNull()
  })

  it("is not the one of before Jamais, which its rows can still give", () => {
    const once = seenOf(dateOn(ALONE, "2026-10-15"))
    expect(findAgain(BASKETS, once, STUDENT)).toBeNull()
    expect(findAgain(ALONE, once, STUDENT)).not.toBeNull()
  })
})

it("moves what is on the very date that an edit moved, and nothing of the same day", () => {
  const from = seenOf(dateOn(BASKETS, "2026-10-29"))
  const move = { from, to: null }
  const later = new Date(from.shownAt.getTime() + 3_600_000)
  expect(isMovedBy({ ...from }, move)).toBe(true)
  expect(isMovedBy({ ...from, name: null }, move)).toBe(true)
  expect(isMovedBy({ ...from, shownAt: later }, move)).toBe(false)
  expect(isMovedBy({ ...from, event: "other" }, move)).toBe(false)
})

describe("shownAfterUndo", () => {
  const before = seenOf(dateOn(BASKETS, "2026-10-29"))
  /** The student renames, and takes it back. */
  const undone = (answer: SeriesAnswer, title = "Match") => {
    const request = changeOn(BASKETS, "2026-10-29", 0, title)
    const given = { asked: ask(BASKETS, request), answer, ids: createIds() }
    const { plan } = planAnswer(BASKETS, request, given, STUDENT)!
    const writes = [...plan.writes, ...plan.undo]
    const now = receiveAll(BASKETS, writes)
    return { now, seen: shownAfterUndo(now, before, plan.event!, STUDENT) }
  }

  it.each(["following", "all"] as const)(
    "is the date from before after %s",
    (answer) => expect(undone(answer).seen).toEqual(before),
  )

  it("is the event of its own that the date keeps after Only this one", () => {
    const { now, seen } = undone("this")
    expect(seen).toEqual(seenOf(dateOn(now, "2026-10-29")))
    expect(seen).toMatchObject({ isOnce: true, shownAt: before.shownAt })
    expect(dateOn(now, "2026-10-29").event.title).toBe("Basket")
  })

  it("is nothing when that event is at another moment since", () => {
    const { now, seen } = undone("this")
    const events = now.events.map((event) =>
      event.id === seen!.event
        ? { ...event, time: BASKETS.events[0]!.time }
        : event,
    )
    expect(
      shownAfterUndo({ ...now, events }, before, seen!.event, STUDENT),
    ).toBeNull()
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

  it("writes nothing when as many tasks would go, and not the same ones", () => {
    const withTask = (id: string): SeriesContent => ({
      ...BASKETS,
      tasks: [
        {
          id,
          owner: { personalEvent: "basket" },
          text: id,
          done: false,
          position: "V",
        },
      ],
    })
    const asked = ask(withTask("ball"), request)
    const all = { ...given, asked, answer: "all" as const }
    const isWritten = (task: string) =>
      planAnswer(withTask(task), request, all, STUDENT) !== null
    expect(["ball", "shoes"].map(isWritten)).toEqual([true, false])
  })

  it("writes nothing when another day of the series has the task to delete", () => {
    const open = requestOn(WITH_FRIDAYS, "2026-10-15")
    const asked = ask(WITH_FRIDAYS, open)
    const now = ask(WITH_SATURDAYS, open)
    expect(now.question).toEqual(asked.question)
    expect(now.dates.all?.past).toBe(asked.dates.all?.past)
    const isWritten = (answer: SeriesAnswer) =>
      planAnswer(WITH_SATURDAYS, open, { ...given, asked, answer }, STUDENT)
    expect(isWritten("all")).toBeNull()
    expect(asked.tasks).toEqual({ this: [], all: ["Ball"] })
  })

  it("writes all the same when another part of the series got a task", () => {
    const cut = editElsewhere(
      BASKETS,
      changeOn(BASKETS, "2026-10-29", 0),
      "following",
    )
    const later = dateOn(cut, "2026-10-29").event.id
    const open = requestOn(cut, "2026-10-15")
    const asked = ask(cut, open)
    const task = {
      id: "ball",
      owner: { personalEvent: later },
      text: "Ball",
      done: false,
      position: "V",
    }
    const now = { ...cut, tasks: [task] }
    const { plan } = planAnswer(
      now,
      open,
      { ...given, asked, answer: "all" },
      STUDENT,
    )!
    expect(linesOf(receiveAll(now, plan.writes))).toEqual(linesOf(now).slice(2))
  })
})

describe("the dates that Jamais deletes", () => {
  const stopOn = (content: SeriesContent, day: string) => {
    const opened = dateFormValuesOf(dateOn(content, day))
    const form = { opened, saved: opened, zone: "Europe/Paris" }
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

  it.each(["2026-10-15", "2026-10-22"])(
    "never take a task, also one that came while the question was open: %s",
    (day) => {
      const changed = ["2026-10-15", "2026-10-29", "2026-11-05"].reduce(
        (content, on) =>
          editElsewhere(content, changeOn(content, on, 1, on), "this"),
        BASKETS,
      )
      const withTasks = (name: string): SeriesContent => ({
        ...changed,
        tasks: changed.events.map(({ id }) => ({
          id: `${name} of ${id}`,
          owner: { personalEvent: id },
          text: `${name} of ${id}`,
          done: false,
          position: "V",
        })),
      })
      const now = withTasks("shoes")
      const open = stopOn(now, day)
      const asked = ask(withTasks("ball"), open)
      const given = { asked, answer: "following" as const, ids: createIds() }
      const { plan } = planAnswer(now, open, given, STUDENT)!
      const after = calendarOf(receiveAll(now, plan.writes), RANGE)
      const shown = after.flatMap(({ tasks }) => tasks.map(({ text }) => text))
      expect(shown).toHaveLength(4)
      expect(shown.sort()).toEqual(now.tasks.map(({ text }) => text).sort())
    },
  )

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
    // The next one is for that event, which the first one named.
    const seen = seenOf(dateOn(own, "2026-10-22"))
    expect(seen.event).toBe(event)
    const next = planOwnDate(own, seen, STUDENT, createIds())
    expect(next).toMatchObject({ event, writes: [] })
    expect(plan(own, "2026-10-22")).toBeNull()
  })

  it("is null for an event that left the day on screen, as nothing is asked", () => {
    const once = seenOf(dateOn(ALONE, "2026-10-15"))
    const planOn = (seen: SeenDate) =>
      planOwnDate(ALONE, seen, STUDENT, createIds())
    expect(planOn(once)).toMatchObject({ event: "basket", writes: [] })
    expect(planOn({ ...once, shownAt: NOW })).toBeNull()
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
    const seen = shownAfter(after, plan, clock)!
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
    const edit = editOf(step!)
    const request = {
      event: "notes15",
      isOnce: true,
      shownAt: new Date("2026-10-15T16:30:00Z"),
      name: null,
      edit,
    }
    const given = { asked: ask(before, request), answer, ids: createIds() }
    const { plan } = planAnswer(before, request, given, STUDENT)!
    const after = receiveAll(before, plan.writes)
    expect(shownAfter(after, plan, clock)).toMatchObject({
      event: "notes15",
      shownAt: new Date("2026-10-19T16:30:00Z"),
      name: { day: "2026-10-19" },
    })
  })

  it("shows once when it repeats no more, also when its hours changed elsewhere", () => {
    const opened = changeOn(BASKETS, "2026-10-15", 0)
    const edit = { ...opened.edit, repeat: null } as SeriesEdit
    const request = { ...opened, edit }
    const elsewhere = changeOn(BASKETS, "2026-10-15", 1)
    const before = editElsewhere(BASKETS, elsewhere, "all")
    const asked = ask(before, request)
    const given = { asked, answer: "following", ids: createIds() } as const
    const { plan } = planAnswer(before, request, given, STUDENT)!
    const after = receiveAll(before, plan.writes)
    expect(shownAfter(after, plan, clock)).toMatchObject({
      event: "basket",
      isOnce: true,
      shownAt: new Date("2026-10-15T17:30:00Z"),
      name: null,
    })
  })

  it("keeps the day of a date that gets a task", () => {
    const request = requestOn(BASKETS, "2026-10-22", { do: "own" })
    const plan = planOwnDate(BASKETS, request, STUDENT, createIds())!
    const after = receiveAll(BASKETS, plan.writes)
    expect(shownAfter(after, plan, clock)).toEqual({
      event: plan.event,
      isOnce: true,
      shownAt: request.shownAt,
      name: { event: "basket", day: "2026-10-22" },
    })
    expect(shownAfter(BASKETS, plan, clock)).toBeNull()
  })
})
