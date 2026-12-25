import { act, renderHook } from "@testing-library/react"
import type { Day } from "@timecalendar/client-core/events"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { collectUpcomingExams } from "../components/UpcomingExamsPanel/upcomingExams"
import {
  BASKET,
  DENTIST,
  hideDate,
  ON_FRIDAY,
  readTimetableOf,
  WEEKLY_SERIES,
} from "../testing/weeklySeries"
import { makeEventData } from "../testing/workspace"
import type { WorkspaceEvent } from "../types"
import { busyDayKeys, weekRange } from "./dateHelpers"
import {
  datesInRange,
  eventAtDate,
  findOtherWeek,
  hasOtherTexts,
  isExamApart,
  nextDates,
  type StoredEvents,
  type TimetableEvents,
} from "./eventDates"
import { findNextCourse } from "./nextCourse"
import { createEventSearch } from "./searchEvents"
import { buildTaskList } from "./taskList"
import { useEventSelection } from "./useEventSelection"
import { useTimetableNavigation } from "./useTimetableNavigation"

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
      const find = createEventSearch(nextDates(timetable, now, hasOtherTexts))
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
      const dates = nextDates(timetable, now, isExamApart)
      return keysOf(collectUpcomingExams(dates, now).upcoming)
    }
    const exam = "forced" as const
    const friday = keyOn("2026-10-22", "friday-23")
    expect(exams({ ...BASKET, exam }, { ...ON_FRIDAY, exam })).toEqual([friday])
    expect(exams({ ...BASKET, exam }, ON_FRIDAY)).toEqual([keyOn("2026-10-29")])
    expect(exams(BASKET, { ...ON_FRIDAY, exam })).toEqual([friday])
    expect(exams(BASKET, ON_FRIDAY)).toEqual([])
  })

  it("is on the card of the next class, which leaves out the one going on", () => {
    const next = (now: string, timetable = events) =>
      findNextCourse(timetable, new Date(now))?.key
    expect(next("2026-10-15T16:00:00Z")).toBe(keyOn("2026-10-15"))
    expect(next("2026-10-15T17:00:00Z")).toBe(keyOn("2026-10-22", "friday-23"))
    expect(next("2026-10-23T17:00:00Z")).toBe("personal:dentist")
    expect(next("2026-10-29T18:00:00Z")).toBe(keyOn("2026-11-12"))
    expect(next("2026-12-17T18:00:00Z")).toBeUndefined()
    const withClass = read(WEEKLY_SERIES, { classes: [course] })
    expect(next("2026-10-28T00:00:00Z", withClass)).toBe("algo")
  })

  it("is the list itself without a series", () => {
    const simple = read({ rows: [DENTIST], marks: [] }, { classes: [course] })
    const now = new Date("2026-10-28T00:00:00Z")
    expect(nextDates(simple, now, hasOtherTexts)).toBe(simple.once)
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
    expect(result.current.open).toBe(false)
    // The sheet does not empty while it closes.
    expect(result.current.selectedEvent?.start).toBe("2026-11-12T17:30:00.000Z")
    rerender(events)
    expect(result.current.open).toBe(false)
  })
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
