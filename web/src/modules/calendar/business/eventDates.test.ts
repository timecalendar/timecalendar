import { act, renderHook } from "@testing-library/react"
import type { DateMove, Day } from "@timecalendar/client-core/events"
import { startOfDay } from "date-fns"
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"
import { collectDayItems } from "../components/MobileDayView/dayItems"
import { collectUpcomingExams } from "../components/UpcomingExamsPanel/upcomingExams"
import { useWorkspaceStore } from "../store/calendarStore"
import {
  BASKET,
  DENTIST,
  hideDate,
  ON_FRIDAY,
  readTimetableOf,
  WEEKLY_SERIES,
} from "../testing/weeklySeries"
import { makeEventData, openTestWorkspace } from "../testing/workspace"
import type { WorkspaceEvent } from "../types"
import {
  busyDayKeys,
  type DateRange,
  eventsByDay,
  weekRange,
} from "./dateHelpers"
import {
  datesInRange,
  eventAtDate,
  findOtherWeek,
  isExamApart,
  nextDates,
  type StoredEvents,
  type TimetableEvents,
} from "./eventDates"
import { findNextCourse, lastCourseDay } from "./nextCourse"
import { hasOtherTexts } from "./repeats"
import { createEventSearch } from "./searchEvents"
import { buildTaskList } from "./taskList"
import { useEventSelection } from "./useEventSelection"
import { useTimetableNavigation } from "./useTimetableNavigation"
import { useWorkspaceEvents } from "./useWorkspaceEvents"

beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())

const read = (...args: Parameters<typeof readTimetableOf>) =>
  readTimetableOf(...args).events
const events = read(WEEKLY_SERIES)
const keyOn = (day: Day, id = "basket") => `personal ${day}:${id}`
const keysOf = (shown: readonly WorkspaceEvent[]) => shown.map(({ key }) => key)
const midnight = (day: Day) => new Date(`${day}T00:00:00`)
const weekOf = (day: Day) => weekRange(midnight(day))
const FIRST_FIVE_WEEKS = {
  start: midnight("2026-10-12"),
  end: midnight("2026-11-16"),
}

const course: WorkspaceEvent = {
  ...makeEventData({
    uid: "algo",
    start: "2026-10-29T08:00:00.000Z",
    end: "2026-10-29T10:00:00.000Z",
  }),
  key: "algo",
  calendarId: "l3",
  calendarName: "L3",
  calendarColor: "#3B82F6",
}

describe("the dates of a range", () => {
  it("are those of the series, without the removed one and with the moved one", () => {
    const shown = datesInRange(events, FIRST_FIVE_WEEKS)
    expect(shown.map(({ key, start }) => [key, start])).toEqual([
      [keyOn("2026-10-15"), "2026-10-15T16:30:00.000Z"],
      [keyOn("2026-10-22", "friday-23"), "2026-10-23T16:30:00.000Z"],
      ["personal:dentist", "2026-10-27T09:00:00.000Z"],
      // The clocks changed on 25 October: still 18:30 in Paris.
      [keyOn("2026-10-29"), "2026-10-29T17:30:00.000Z"],
      [keyOn("2026-11-12"), "2026-11-12T17:30:00.000Z"],
    ])
    expect(shown[0]).toMatchObject({
      personalId: "basket",
      day: "2026-10-15",
      end: "2026-10-15T18:00:00.000Z",
    })
  })

  it("take their place among the classes", () => {
    const withClass = read(WEEKLY_SERIES, { classes: [course] })
    expect(keysOf(datesInRange(withClass, weekOf("2026-10-29")))).toEqual([
      "personal:dentist",
      "algo",
      keyOn("2026-10-29"),
    ])
  })

  it("have no key in common, whatever the text of an id", () => {
    const ids = ["2026-10-15:basket", " 2026-10-15:basket", "personal:basket"]
    const rows = [
      BASKET,
      { ...BASKET, id: "2026-10-15:basket " },
      ...ids.map((id) => ({ ...DENTIST, id, time: BASKET.time })),
    ]
    const shown = datesInRange(read({ rows, marks: [] }), weekOf("2026-10-15"))
    expect(shown).toHaveLength(rows.length)
    expect(new Set(keysOf(shown)).size).toBe(rows.length)
  })

  describe("with an event without a length", () => {
    const at = (time: string) => {
      const start = new Date(time).toISOString()
      return read({
        rows: [{ ...DENTIST, time: { start, end: start } }],
        marks: [],
      })
    }
    const isIn = (range: DateRange, time: string) =>
      datesInRange(at(time), range).length === 1

    it("belong to the range of its start, the first minute included", () => {
      const [week, next] = [weekOf("2026-10-26"), weekOf("2026-11-02")]
      const monday = "2026-10-26T00:00:00"
      expect(isIn(week, monday)).toBe(true)
      expect(isIn(weekOf("2026-10-19"), monday)).toBe(false)
      expect(isIn(week, "2026-10-28T00:00:00")).toBe(true)
      expect(isIn(week, "2026-11-01T23:59:00")).toBe(true)
      expect(isIn(next, "2026-11-01T23:59:00")).toBe(false)
      expect(isIn(week, "2026-11-02T00:00:00")).toBe(false)
      expect(isIn(next, "2026-11-02T00:00:00")).toBe(true)
    })

    // Only the grid draws one that is at midnight: the lists and the dots never did.
    it.each<[string, number]>([
      ["2026-10-26T00:00:00", 0],
      ["2026-10-28T00:00:00", 0],
      ["2026-10-28T00:01:00", 1],
    ])("at %s are in the grid, and %i time in the lists", (time, times) => {
      const week = weekOf("2026-10-26")
      const day = startOfDay(new Date(time))
      const shown = datesInRange(at(time), week)
      expect(shown).toHaveLength(1)
      expect(
        eventsByDay(shown, week).flatMap(({ items }) => items),
      ).toHaveLength(times)
      expect(collectDayItems(shown, day.getTime())).toHaveLength(times)
      expect(busyDayKeys(shown, week.start, 7).size).toBe(times)
    })
  })

  it("put a dot under their days in the small month", () => {
    const start = midnight("2026-10-26")
    const shown = datesInRange(events, { start, end: midnight("2026-12-07") })
    expect([...busyDayKeys(shown, start, 42)]).toEqual([
      "2026-10-27",
      "2026-10-29",
      "2026-11-12",
      "2026-11-19",
      "2026-11-26",
      "2026-12-03",
    ])
  })
})

describe("what the browser holds of a series", () => {
  it("is on the timetable, and a mark that comes alone hides its day", async () => {
    await openTestWorkspace()
    const { rows, marks } = WEEKLY_SERIES
    useWorkspaceStore.setState({ personalEvents: [...rows] })
    const { result } = renderHook(() => useWorkspaceEvents())
    const read = () =>
      keysOf(datesInRange(result.current.events, FIRST_FIVE_WEEKS))
    const all = keysOf(
      datesInRange(
        readTimetableOf({ rows, marks: [] }).events,
        FIRST_FIVE_WEEKS,
      ),
    )
    expect(all).toContain(keyOn("2026-11-05"))
    expect(read()).toEqual(all)
    const dateMarks = marks.map((mark) => ({ ...mark, id: "mark-1" }))
    act(() => useWorkspaceStore.setState({ dateMarks }))
    expect(read()).toEqual(all.filter((key) => key !== keyOn("2026-11-05")))
  })
})

describe("the rule of a date", () => {
  /** What the details say of each date of the first weeks. */
  const repeatsIn = (...rows: StoredEvents["rows"]) =>
    datesInRange(read({ rows, marks: [] }), FIRST_FIVE_WEEKS).map(
      ({ start, repeat }) => [start.slice(0, 10), repeat],
    )
  const series = { rule: BASKET.repeat, isOwn: false, isChanged: false }

  it("is the one of the series, also on a changed date", () => {
    expect(repeatsIn(BASKET, DENTIST, ON_FRIDAY)).toEqual([
      ["2026-10-15", series],
      ["2026-10-23", { ...series, isOwn: true, isChanged: true }],
      ["2026-10-27", undefined],
      ["2026-10-29", series],
      ["2026-11-05", series],
      ["2026-11-12", series],
    ])
  })

  it.each<[string, boolean, Partial<typeof BASKET>]>([
    ["has a task", false, {}],
    ["has another colour", false, { color: "#4CAF50" }],
    ["has an empty note", false, { description: "" }],
    ["has another title", true, { title: "Match" }],
    ["has another place", true, { location: null }],
    ["has notes", true, { description: "Maillots" }],
    [
      "ends later",
      true,
      {
        time: {
          start: "2026-10-22T16:30:00.000Z",
          end: "2026-10-22T18:15:00.000Z",
        },
      },
    ],
  ])(
    "says of a date that %s whether it was changed: %s",
    (_name, isChanged, parts) => {
      const own: StoredEvents["rows"][number] = {
        ...ON_FRIDAY,
        time: {
          start: "2026-10-22T16:30:00.000Z",
          end: "2026-10-22T18:00:00.000Z",
        },
        ...parts,
      }
      expect(repeatsIn(BASKET, own)[1]).toEqual([
        "2026-10-22",
        { ...series, isOwn: true, isChanged },
      ])
    },
  )

  it("is not there once no series gives that day", () => {
    const until = "2026-10-21"
    const cut = { ...BASKET, repeat: { ...BASKET.repeat, until } }
    expect(repeatsIn(cut, ON_FRIDAY)[1]).toEqual(["2026-10-23", undefined])
    expect(repeatsIn(ON_FRIDAY)).toEqual([["2026-10-23", undefined]])
  })

  it("is null when this version does not know it, and the event shows once", () => {
    const newer = { ...BASKET, repeat: { ...BASKET.repeat, but: ["holidays"] } }
    expect(repeatsIn(newer)).toEqual([
      ["2026-10-15", { ...series, rule: null }],
    ])
  })
})

describe("the week on screen", () => {
  const open = (timetable: TimetableEvents, day: Day) =>
    renderHook(() =>
      useTimetableNavigation({
        events: timetable,
        view: "workWeek",
        mobile: false,
        initialAnchor: () => midnight(day),
      }),
    ).result

  it("follows the student from one date to the next", () => {
    const navigation = open(events, "2026-10-12")
    const keys = () => keysOf(navigation.current.weekEvents)
    expect(keys()).toEqual([keyOn("2026-10-15")])
    act(() => navigation.current.next())
    expect(keys()).toEqual([keyOn("2026-10-22", "friday-23")])
    act(() => navigation.current.goTo(midnight("2026-11-04")))
    expect(keys()).toEqual([])
  })

  it("is not read again for another day of the same week", () => {
    const navigation = open(events, "2026-10-12")
    const { weekEvents } = navigation.current
    act(() => navigation.current.goTo(midnight("2026-10-16")))
    expect(navigation.current.weekEvents).toBe(weekEvents)
  })

  it("has a weekend only when a date is on it", () => {
    const [start, end] = ["2026-10-24T16:30:00Z", "2026-10-24T18:00:00Z"]
    const onSaturday = { ...ON_FRIDAY, time: { start, end } }
    const moved = read({ ...WEEKLY_SERIES, rows: [BASKET, onSaturday] })
    expect(open(events, "2026-10-19").current.title).toBe("19 – 23 oct. 2026")
    expect(open(moved, "2026-10-19").current.title).toBe("19 – 24 oct. 2026")
    expect(open(moved, "2026-10-12").current.title).toBe("12 – 16 oct. 2026")
  })

  it.each<[string, Day, Day | null]>([
    ["the next date", "2026-11-04", "2026-11-09"],
    ["the first date", "2026-08-05", "2026-10-12"],
    ["the last date, once it is over", "2027-03-03", "2026-12-14"],
    ["no other week, when it has a date", "2026-10-28", null],
  ])("is left for %s", (_name, from, monday) => {
    expect(findOtherWeek(events, midnight(from))).toEqual(
      monday && midnight(monday),
    )
  })

  it("is not left when there is nothing else", () => {
    const empty = read({ rows: [], marks: [] })
    expect(findOtherWeek(empty, midnight("2026-11-04"))).toBeNull()
  })
})

describe("the next date of each event", () => {
  const keysAt = (now: string, timetable = events) =>
    keysOf(nextDates(timetable, new Date(now)))

  it("is the one going on, then the one after, and at last the last one", () => {
    expect(keysAt("2026-10-01T00:00:00Z")).toEqual([
      keyOn("2026-10-15"),
      "personal:dentist",
    ])
    expect(keysAt("2026-10-15T17:00:00Z")).toContain(keyOn("2026-10-15"))
    expect(keysAt("2026-10-15T18:00:00Z")).toContain(
      keyOn("2026-10-22", "friday-23"),
    )
    expect(keysAt("2026-11-01T00:00:00Z")).toContain(keyOn("2026-11-12"))
    expect(keysAt("2027-03-01T00:00:00Z")).toContain(keyOn("2026-12-17"))
  })

  it("is nothing when every date is removed", () => {
    const rows = [
      { ...BASKET, repeat: { ...BASKET.repeat, until: "2026-10-22" } },
    ]
    const marks = [hideDate("2026-10-15"), hideDate("2026-10-22")]
    expect(keysAt("2026-10-01T00:00:00Z", read({ rows, marks }))).toEqual([])
  })

  it("is one line in the search, and two when the texts differ", () => {
    const now = new Date("2026-10-20T00:00:00Z")
    const search = (...rows: StoredEvents["rows"]) => {
      const timetable = read({ ...WEEKLY_SERIES, rows })
      const find = createEventSearch(
        nextDates(timetable, now, { hasOwnLine: hasOtherTexts }),
      )
      return keysOf(find("basket", now).first)
    }
    const friday = keyOn("2026-10-22", "friday-23")
    expect(search(BASKET, ON_FRIDAY)).toEqual([friday])
    expect(search(BASKET, { ...ON_FRIDAY, location: "Stade" })).toEqual([
      friday,
      keyOn("2026-10-29"),
    ])
  })

  it("is one exam, and a changed date has its own mark", () => {
    const now = new Date("2026-10-20T00:00:00Z")
    const exams = (...rows: StoredEvents["rows"]) => {
      const timetable = read({ ...WEEKLY_SERIES, rows })
      const dates = nextDates(timetable, now, { hasOwnLine: isExamApart })
      return keysOf(collectUpcomingExams(dates, now).upcoming)
    }
    const exam = "forced" as const
    const friday = keyOn("2026-10-22", "friday-23")
    expect(exams({ ...BASKET, exam }, { ...ON_FRIDAY, exam })).toEqual([friday])
    expect(exams({ ...BASKET, exam }, ON_FRIDAY)).toEqual([keyOn("2026-10-29")])
    expect(exams(BASKET, { ...ON_FRIDAY, exam })).toEqual([friday])
    expect(exams(BASKET, ON_FRIDAY)).toEqual([])
  })

  it("is one line for a series without an end, and the paper has its week", () => {
    const now = new Date("2030-01-09T00:00:00Z")
    const repeat = { ...BASKET.repeat, until: null }
    const rows = [{ ...BASKET, repeat, exam: "forced" as const }]
    const endless = read({ rows, marks: [] })
    const next = [keyOn("2030-01-10")]
    const dates = nextDates(endless, now)
    expect(keysOf(dates)).toEqual(next)
    expect(keysOf(collectUpcomingExams(dates, now).upcoming)).toEqual(next)
    expect(keysOf(datesInRange(endless, weekOf("2030-01-07")))).toEqual(next)
  })

  it("is there when every date left has an event of its own", () => {
    const repeat = { ...BASKET.repeat, until: "2026-10-22" }
    const rows = [{ ...BASKET, repeat }, ON_FRIDAY]
    const only = read({ rows, marks: [hideDate("2026-10-15")] })
    for (const now of ["2026-10-01T00:00:00Z", "2027-03-01T00:00:00Z"])
      expect(keysAt(now, only)).toEqual([keyOn("2026-10-22", "friday-23")])
  })

  it("is not the last class, which only the school gives", () => {
    expect(lastCourseDay(events)).toBeNull()
    const on = (key: string, start: string, parts: object = {}) => ({
      ...course,
      key,
      start,
      ...parts,
    })
    const classes = [
      // Just after midnight in Paris.
      on("night", "2026-11-19T23:30:00.000Z"),
      on("algo", "2026-10-29T08:00:00.000Z"),
      on("canceled", "2026-12-01T08:00:00.000Z", { canceled: true }),
      on("holidays", "2026-12-19T00:00:00.000Z", { allDay: true }),
    ]
    expect(lastCourseDay(read(WEEKLY_SERIES, { classes }))).toBe("2026-11-20")
  })

  it("is on the card of the next class, which leaves out the one going on", () => {
    const next = (now: string, timetable = events) =>
      findNextCourse(timetable, new Date(now))?.key
    expect(next("2026-10-15T16:00:00Z")).toBe(keyOn("2026-10-15"))
    expect(next("2026-10-15T17:00:00Z")).toBe(keyOn("2026-10-22", "friday-23"))
    expect(next("2026-10-23T17:00:00Z")).toBe("personal:dentist")
    expect(next("2026-10-29T18:00:00Z")).toBe(keyOn("2026-11-12"))
    expect(next("2026-12-17T18:00:00Z")).toBeUndefined()
    // The practice of 22 October is moved into the one of the 15th.
    const time = {
      start: "2026-10-15T17:00:00Z",
      end: "2026-10-15T17:15:00Z",
    }
    const during = read({
      ...WEEKLY_SERIES,
      rows: [BASKET, { ...ON_FRIDAY, time }],
    })
    expect(next("2026-10-15T16:45:00Z", during)).toBe(
      keyOn("2026-10-22", "friday-23"),
    )
    expect(next("2026-10-15T17:00:00Z", during)).toBe(keyOn("2026-10-29"))
    const withClass = read(WEEKLY_SERIES, { classes: [course] })
    expect(next("2026-10-28T00:00:00Z", withClass)).toBe("algo")
  })

  it("is the list itself without a series", () => {
    const simple = read({ rows: [DENTIST], marks: [] }, { classes: [course] })
    const now = new Date("2026-10-28T00:00:00Z")
    expect(nextDates(simple, now, { hasOwnLine: hasOtherTexts })).toBe(
      simple.once,
    )
    expect(keysOf(simple.once)).toEqual(["personal:dentist", "algo"])
  })
})

describe("an event and its day", () => {
  it.each<[string, Day | undefined, string | undefined]>([
    ["basket", "2026-10-29", "2026-10-29T17:30:00.000Z"],
    // Changed since, by the name of its series and by its own.
    ["basket", "2026-10-22", "2026-10-23T16:30:00.000Z"],
    ["friday-23", "2026-10-22", "2026-10-23T16:30:00.000Z"],
    // It had no day before it repeated.
    ["basket", undefined, "2026-10-15T16:30:00.000Z"],
    ["dentist", undefined, "2026-10-27T09:00:00.000Z"],
    ["dentist", "2026-10-15", "2026-10-27T09:00:00.000Z"],
    // Removed, never a date, or no event.
    ["basket", "2026-11-05", undefined],
    ["basket", "2026-10-30", undefined],
    ["other", "2026-10-29", undefined],
  ])("%s on %s starts at %s", (id, day, start) => {
    expect(eventAtDate(events, { id, day })?.start).toBe(start)
  })

  /** Opens the practice of 12 November. */
  const openDetails = () => {
    const [date] = datesInRange(events, weekOf("2026-11-12"))
    const hook = renderHook(
      (shown: TimetableEvents) => useEventSelection(shown, () => {}),
      { initialProps: events },
    )
    act(() => hook.result.current.openEvent(date!))
    expect(hook.result.current.selectedEvent?.key).toBe(keyOn("2026-11-12"))
    return hook
  }

  /** The time after which a date that is missing is gone. */
  const pass = () => act(() => void vi.advanceTimersByTime(1000))
  beforeEach(() => {
    vi.useFakeTimers()
    return () => vi.useRealTimers()
  })

  // 25 October has 25 hours in Paris, and two dates of a series that is in UTC.
  it.each([
    ["from there", "2026-10-24T22:30:00.000Z", "2026-10-24"],
    ["from the day before", "2026-10-25T22:30:00.000Z", "2026-10-25"],
  ] as const)("stay on its date once it repeats %s", (_, start, day) => {
    const once = { ...DENTIST, time: { start, end: start } }
    const { once: shown } = read({ rows: [once], marks: [] })
    const hook = renderHook(
      (now: TimetableEvents) => useEventSelection(now, () => {}),
      { initialProps: read({ rows: [once], marks: [] }) },
    )
    act(() => hook.result.current.openEvent(shown[0]!))
    const first = "2026-10-24T22:30:00.000Z"
    const daily = {
      ...once,
      time: { start: first, end: first },
      repeat: {
        ...BASKET.repeat,
        from: "2026-10-24",
        unit: "day",
        zone: "UTC",
      },
    }
    hook.rerender(read({ rows: [daily], marks: [] }))
    pass()
    expect(hook.result.current.isGone).toBe(false)
    expect(hook.result.current.selectedEvent).toMatchObject({ day, start })
  })

  // The timetable hears of the marks and of the events one after the other.
  it("stays open while a date gets its own event, and while an undo takes it back", () => {
    const { result, rerender } = openDetails()
    const day = "2026-11-12"
    const partOf = { event: BASKET.id, day }
    const time = {
      start: "2026-11-12T17:30:00.000Z",
      end: "2026-11-12T19:00:00.000Z",
    }
    const own = {
      ...BASKET,
      id: "own",
      title: "Match",
      time,
      repeat: null,
      partOf,
    }
    const { rows, marks } = WEEKLY_SERIES
    const hidden = [...marks, hideDate(day)]
    const before = {
      event: BASKET.id,
      isOnce: false,
      shownAt: new Date(time.start),
      name: partOf,
    }
    const next = { ...before, event: "own", isOnce: true }
    /** What the store says with an edit, or with its undo. */
    const say = (move: DateMove) =>
      act(() =>
        useWorkspaceStore.setState(({ moves }) => ({
          moves: [...moves, move],
        })),
      )
    say({ from: before, to: next })
    rerender(read({ rows, marks: hidden }))
    expect(result.current.open).toBe(true)
    rerender(read({ rows: [...rows, own], marks: hidden }))
    pass()
    expect(result.current.open).toBe(true)
    expect(result.current.selectedEvent?.title).toBe("Match")

    say({ from: next, to: before })
    rerender(read({ rows, marks: hidden }))
    expect(result.current.open).toBe(true)
    rerender(events)
    pass()
    expect(result.current.open).toBe(true)
    expect(result.current.selectedEvent?.title).toBe("Basket")
  })

  it("stays open on its own date when the series changes", () => {
    const { result, rerender } = openDetails()
    const rows = [{ ...BASKET, title: "Volley" }, ON_FRIDAY]
    rerender(read({ ...WEEKLY_SERIES, rows }))
    expect(result.current.open).toBe(true)
    expect(result.current.selectedEvent).toMatchObject({
      title: "Volley",
      start: "2026-11-12T17:30:00.000Z",
    })
  })

  it.each<[string, StoredEvents]>([
    [
      "its day is removed",
      { ...WEEKLY_SERIES, marks: [hideDate("2026-11-12")] },
    ],
    ["the event is deleted", { rows: [DENTIST], marks: [] }],
  ])("closes when %s, and stays closed after an undo", (_name, stored) => {
    const { result, rerender } = openDetails()
    rerender(read(stored))
    pass()
    expect(result.current.open).toBe(false)
    // The sheet does not empty while it closes.
    expect(result.current.selectedEvent?.start).toBe("2026-11-12T17:30:00.000Z")
    rerender(events)
    expect(result.current.open).toBe(false)
  })

  // The timers of a tab in the background stop, or run late.
  it.each([
    [300, true],
    [900, false],
  ])(
    "counts the %i ms without its date while the tab sleeps",
    (time, isOpen) => {
      const { result, rerender } = openDetails()
      const marks = [hideDate("2026-11-12")]
      rerender(read({ ...WEEKLY_SERIES, marks }))
      vi.setSystemTime(Date.now() + time)
      rerender(events)
      expect(result.current.open).toBe(isOpen)
      expect(result.current.hasChanged).toBe(!isOpen)
      pass()
      expect(result.current.open).toBe(isOpen)

      // A date opened after is another one, with a wait of its own.
      act(() => result.current.openEvent(result.current.selectedEvent!))
      expect(result.current.open).toBe(true)
      expect(result.current.hasChanged).toBe(false)
    },
  )
})

describe("the tasks of a series", () => {
  const tasks = [
    ["basket", "Chaussures"],
    ["friday-23", "Certificat"],
    ["dentist", "Carte"],
  ] as const
  /** The tasks of each date of the first weeks, by the key of the date. */
  const textsByDate = (stored: StoredEvents) => {
    const shown = read(stored, { tasks })
    return datesInRange(shown, FIRST_FIVE_WEEKS).flatMap((event) => {
      const texts = shown.tasksOf(event).map(({ text }) => text)
      expect(event.taskCount?.total ?? 0).toBe(texts.length)
      return texts.length > 0 ? [[event.key, texts]] : []
    })
  }

  it("are on its first date, with their count, and on no other", () => {
    expect(textsByDate(WEEKLY_SERIES)).toEqual([
      [keyOn("2026-10-15"), ["Chaussures"]],
      [keyOn("2026-10-22", "friday-23"), ["Certificat"]],
      ["personal:dentist", ["Carte"]],
    ])
  })

  it("come after those of the changed date when it is the first", () => {
    const marks = [hideDate("2026-10-15")]
    expect(textsByDate({ ...WEEKLY_SERIES, marks })).toEqual([
      [keyOn("2026-10-22", "friday-23"), ["Certificat", "Chaussures"]],
      ["personal:dentist", ["Carte"]],
    ])
  })

  it("stay on the page of the tasks when no date is left, without details", () => {
    const rows = [
      { ...BASKET, repeat: { ...BASKET.repeat, until: "2026-10-15" } },
    ]
    const marks = [hideDate("2026-10-15")]
    const all = readTimetableOf(
      { rows, marks },
      { tasks: [["basket", "Chaussures"]] },
    )
    const now = new Date("2026-10-01T00:00:00Z")
    expect(
      buildTaskList([...all.firstDates.values()], all.tasks, now).upcoming,
    ).toMatchObject([
      { title: "Basket", event: null, tasks: [{ text: "Chaussures" }] },
    ])
  })
})
