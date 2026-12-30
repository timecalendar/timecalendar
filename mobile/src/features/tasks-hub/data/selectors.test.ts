import { emptyExamOverrides } from "@timecalendar/client-core/exams"

import { isVisibleCalendarEvent } from "@/features/calendar/data"
import { withSubjectOverride } from "@/features/subject-customization/data"
import { subjectOverrides } from "@/test-support/search-fixtures"
import {
  checklistItem,
  dateOnlyEvent,
  timedEvent,
} from "@/test-support/tasks-hub-fixtures"
import { inSeries } from "@/test-support/weekly-series"

import {
  bucketOf,
  countdownFor,
  groupTasks,
  isNotFinished,
  isVisibleOwner,
  joinTasks,
  MAX_EXAMS,
  MAX_PICKER_EVENTS,
  selectDismissedUpcomingExams,
  selectPickerEvents,
  selectUpcomingExams,
  summarizeTasks,
} from "./selectors"

// Monday 14 December 2026, 10:00 in Paris (09:00Z). Every day computation runs
// on the explicit Paris display zone, so the suite holds under any device TZ.
const ZONE = "Europe/Paris"
const NOW = new Date("2026-12-14T09:00:00Z")

describe("isVisibleOwner", () => {
  const filter = {
    hiddenUids: new Set(["hidden-uid"]),
    hiddenNames: new Set(["Hidden title"]),
    visibleCalendarIds: new Set(["cal-1"]),
  }

  it("keeps a synced event on a visible calendar", () => {
    expect(
      isVisibleOwner(
        timedEvent("a", "2026-12-14T08:00:00Z", "2026-12-14T09:00:00Z"),
        filter,
      ),
    ).toBe(true)
  })

  it("drops an event hidden by uid", () => {
    expect(
      isVisibleOwner(
        timedEvent(
          "hidden-uid",
          "2026-12-14T08:00:00Z",
          "2026-12-14T09:00:00Z",
        ),
        filter,
      ),
    ).toBe(false)
  })

  it("drops an event hidden by title", () => {
    expect(
      isVisibleOwner(
        timedEvent("b", "2026-12-14T08:00:00Z", "2026-12-14T09:00:00Z", {
          title: "Hidden title",
        }),
        filter,
      ),
    ).toBe(false)
  })

  it("drops an event whose calendar is switched off or unknown", () => {
    const off = timedEvent(
      "c",
      "2026-12-14T08:00:00Z",
      "2026-12-14T09:00:00Z",
      {
        userCalendarId: "cal-2",
      },
    )
    const none = timedEvent(
      "d",
      "2026-12-14T08:00:00Z",
      "2026-12-14T09:00:00Z",
      {
        userCalendarId: undefined,
      },
    )
    expect(isVisibleOwner(off, filter)).toBe(false)
    expect(isVisibleOwner(none, filter)).toBe(false)
  })

  it("never hides a personal event, even one sharing a hidden title", () => {
    const personal = timedEvent(
      "hidden-uid",
      "2026-12-14T08:00:00Z",
      "2026-12-14T09:00:00Z",
      {
        identity: { source: "personal", uid: "hidden-uid" },
        title: "Hidden title",
        userCalendarId: undefined,
      },
    )
    expect(isVisibleOwner(personal, filter)).toBe(true)
  })

  it("keeps hiding an owner by its feed title after the subject is renamed", () => {
    const feed = timedEvent(
      "e",
      "2026-12-14T08:00:00Z",
      "2026-12-14T09:00:00Z",
      {
        title: "Hidden title",
      },
    )
    const renamed = withSubjectOverride(
      feed,
      subjectOverrides({ rawTitle: "Hidden title", customTitle: "Physique" }),
    )
    expect(renamed.title).toBe("Physique")
    // The hub (like Search and the calendar) filters the FEED event, and the
    // custom name is never what the user hid.
    expect(isVisibleOwner(feed, filter)).toBe(false)
    expect(
      isVisibleOwner(feed, { ...filter, hiddenNames: new Set(["Physique"]) }),
    ).toBe(true)
  })

  it("keeps the tasks of a cancelled class the calendar no longer shows", () => {
    const cancelled = timedEvent(
      "f",
      "2026-12-14T08:00:00Z",
      "2026-12-14T09:00:00Z",
      { canceled: true },
    )
    expect(isVisibleCalendarEvent(cancelled, filter)).toBe(false)
    expect(isVisibleOwner(cancelled, filter)).toBe(true)
  })
})

describe("joinTasks", () => {
  it("joins items to their owner and drops orphans and blank items", () => {
    const owner = timedEvent(
      "ev",
      "2026-12-14T08:00:00Z",
      "2026-12-14T09:00:00Z",
    )
    const owners = new Map([["ev", owner]])
    const tasks = joinTasks(
      [
        checklistItem("1", "ev"),
        checklistItem("2", "missing"),
        checklistItem("3", "ev", { content: "   " }),
      ],
      owners,
    )
    expect(tasks.map((task) => task.item.uuid)).toEqual(["1"])
    expect(tasks[0]?.owner).toBe(owner)
  })
})

describe("bucketOf", () => {
  it.each([
    [
      "yesterday's class",
      "2026-12-13T08:00:00Z",
      "2026-12-13T10:00:00Z",
      "overdue",
    ],
    [
      "this morning's finished class",
      "2026-12-14T07:00:00Z",
      "2026-12-14T08:00:00Z",
      "today",
    ],
    [
      "a class later today",
      "2026-12-14T15:00:00Z",
      "2026-12-14T16:00:00Z",
      "today",
    ],
    [
      "tomorrow's class",
      "2026-12-15T08:00:00Z",
      "2026-12-15T09:00:00Z",
      "thisWeek",
    ],
    [
      "a class six days out",
      "2026-12-20T08:00:00Z",
      "2026-12-20T09:00:00Z",
      "thisWeek",
    ],
    [
      "a class seven days out",
      "2026-12-21T08:00:00Z",
      "2026-12-21T09:00:00Z",
      "later",
    ],
  ] as const)("puts %s in %s", (_label, start, end, bucket) => {
    expect(bucketOf(timedEvent("x", start, end), NOW, ZONE)).toBe(bucket)
  })

  it("keeps a class that started yesterday and runs into today in Today", () => {
    const overnight = timedEvent(
      "x",
      "2026-12-13T22:00:00Z",
      "2026-12-14T02:00:00Z",
    )
    expect(bucketOf(overnight, NOW, ZONE)).toBe("today")
  })

  it("buckets the Paris day, not the UTC day", () => {
    // 23:30Z on the 14th is 00:30 on the 15th in Paris.
    const lateNight = timedEvent(
      "x",
      "2026-12-14T23:30:00Z",
      "2026-12-15T00:30:00Z",
    )
    expect(bucketOf(lateNight, NOW, ZONE)).toBe("thisWeek")
  })

  it("uses the floating day of an all-day event", () => {
    expect(
      bucketOf(dateOnlyEvent("x", "2026-12-13", "2026-12-14"), NOW, ZONE),
    ).toBe("overdue")
    expect(
      bucketOf(dateOnlyEvent("x", "2026-12-14", "2026-12-15"), NOW, ZONE),
    ).toBe("today")
    expect(
      bucketOf(dateOnlyEvent("x", "2026-12-12", "2026-12-16"), NOW, ZONE),
    ).toBe("today")
    expect(
      bucketOf(dateOnlyEvent("x", "2026-12-16", "2026-12-17"), NOW, ZONE),
    ).toBe("thisWeek")
    expect(
      bucketOf(dateOnlyEvent("x", "2027-01-04", "2027-01-05"), NOW, ZONE),
    ).toBe("later")
  })
})

describe("groupTasks", () => {
  const past = timedEvent(
    "past",
    "2026-12-10T08:00:00Z",
    "2026-12-10T09:00:00Z",
  )
  const todayLate = timedEvent(
    "today-late",
    "2026-12-14T15:00:00Z",
    "2026-12-14T16:00:00Z",
  )
  const todayEarly = timedEvent(
    "today-early",
    "2026-12-14T07:00:00Z",
    "2026-12-14T08:00:00Z",
  )
  const later = timedEvent(
    "later",
    "2027-01-10T08:00:00Z",
    "2027-01-10T09:00:00Z",
  )

  it("groups open tasks in display order, sorted by class start then item order, and omits empty buckets", () => {
    const groups = groupTasks(
      [
        { item: checklistItem("l", "later"), owner: later },
        {
          item: checklistItem("t2", "today-late", { order: 2 }),
          owner: todayLate,
        },
        {
          item: checklistItem("t1", "today-late", { order: 1 }),
          owner: todayLate,
        },
        { item: checklistItem("e", "today-early"), owner: todayEarly },
        { item: checklistItem("p", "past"), owner: past },
      ],
      NOW,
      ZONE,
    )
    expect(groups.open.map((bucket) => bucket.key)).toEqual([
      "overdue",
      "today",
      "later",
    ])
    expect(groups.open[1]?.tasks.map((task) => task.item.uuid)).toEqual([
      "e",
      "t1",
      "t2",
    ])
    expect(groups.openCount).toBe(5)
    expect(groups.completed).toEqual([])
  })

  it("moves ticked tasks to Completed, most recent class first", () => {
    const groups = groupTasks(
      [
        { item: checklistItem("p", "past", { isChecked: true }), owner: past },
        {
          item: checklistItem("l", "later", { isChecked: true }),
          owner: later,
        },
        { item: checklistItem("o", "today-late"), owner: todayLate },
      ],
      NOW,
      ZONE,
    )
    expect(groups.completed.map((task) => task.item.uuid)).toEqual(["l", "p"])
    expect(groups.openCount).toBe(1)
  })

  it("breaks a start-time tie by owner uid", () => {
    const a = timedEvent("a", "2026-12-14T15:00:00Z", "2026-12-14T16:00:00Z")
    const b = timedEvent("b", "2026-12-14T15:00:00Z", "2026-12-14T16:00:00Z")
    const groups = groupTasks(
      [
        { item: checklistItem("2", "b"), owner: b },
        { item: checklistItem("1", "a"), owner: a },
      ],
      NOW,
      ZONE,
    )
    expect(groups.open[0]?.tasks.map((task) => task.owner.id)).toEqual([
      "a",
      "b",
    ])
  })

  it("matches bucketOf across timed, all-day, and DST-transition zones", () => {
    const scenarios = [
      { zone: "Europe/Paris", now: new Date("2027-03-28T09:00:00Z") },
      { zone: "America/Los_Angeles", now: new Date("2026-12-15T04:00:00Z") },
      { zone: "America/Santiago", now: new Date("2026-09-06T12:00:00Z") },
      { zone: "Atlantic/Azores", now: new Date("2026-10-25T12:00:00Z") },
    ]
    for (const { zone, now } of scenarios) {
      const owners = [
        timedEvent(
          "overdue",
          new Date(now.getTime() - 48 * 3_600_000).toISOString(),
          new Date(now.getTime() - 47 * 3_600_000).toISOString(),
        ),
        timedEvent(
          "today-early",
          new Date(now.getTime() - 3_600_000).toISOString(),
          new Date(now.getTime() + 3_600_000).toISOString(),
        ),
        timedEvent(
          "tomorrow",
          new Date(now.getTime() + 26 * 3_600_000).toISOString(),
          new Date(now.getTime() + 27 * 3_600_000).toISOString(),
        ),
        timedEvent(
          "week-edge",
          new Date(now.getTime() + 7 * 86_400_000).toISOString(),
          new Date(now.getTime() + 7 * 86_400_000 + 3_600_000).toISOString(),
        ),
        timedEvent(
          "later",
          new Date(now.getTime() + 14 * 86_400_000).toISOString(),
          new Date(now.getTime() + 14 * 86_400_000 + 3_600_000).toISOString(),
        ),
        dateOnlyEvent("allday-past", "2026-01-01", "2026-01-02"),
        dateOnlyEvent("allday-future", "2028-01-01", "2028-01-02"),
      ]
      const tasks = owners.map((owner, idx) => ({
        item: checklistItem(`t-${idx}`, owner.id),
        owner,
      }))
      const grouped = groupTasks(tasks, now, zone)
      const byId = new Map<string, string>()
      for (const bucket of grouped.open) {
        for (const task of bucket.tasks) byId.set(task.owner.id, bucket.key)
      }
      for (const owner of owners) {
        expect(byId.get(owner.id)).toBe(bucketOf(owner, now, zone))
      }
    }
  })
})

describe("countdownFor", () => {
  it.each([
    ["2026-12-14T15:00:00Z", { kind: "today" }],
    ["2026-12-15T07:30:00Z", { kind: "tomorrow" }],
    ["2026-12-17T07:30:00Z", { kind: "days", days: 3 }],
    ["2026-12-20T07:30:00Z", { kind: "days", days: 6 }],
  ] as const)("counts whole Paris days to %s", (start, expected) => {
    const exam = timedEvent("x", start, start)
    expect(countdownFor(exam, NOW, ZONE)).toEqual(expected)
  })

  it("counts across a month and year boundary", () => {
    const exam = timedEvent("x", "2027-01-04T08:00:00Z", "2027-01-04T10:00:00Z")
    expect(countdownFor(exam, NOW, ZONE)).toEqual({ kind: "days", days: 21 })
  })

  it("reads an exam already under way as today", () => {
    const exam = timedEvent("x", "2026-12-13T08:00:00Z", "2026-12-15T10:00:00Z")
    expect(countdownFor(exam, NOW, ZONE)).toEqual({ kind: "today" })
  })

  it("uses the floating day of an all-day exam", () => {
    expect(
      countdownFor(dateOnlyEvent("x", "2026-12-16", "2026-12-17"), NOW, ZONE),
    ).toEqual({ kind: "days", days: 2 })
  })
})

describe("selectUpcomingExams", () => {
  it("keeps upcoming, non-canceled exams soonest first with their countdown", () => {
    const exams = selectUpcomingExams(
      [
        timedEvent("later", "2026-12-17T07:30:00Z", "2026-12-17T09:30:00Z", {
          title: "Partiel BDD",
        }),
        timedEvent("typed", "2026-12-15T07:30:00Z", "2026-12-15T09:30:00Z", {
          title: "Bases de données",
        }),
        timedEvent("class", "2026-12-14T12:00:00Z", "2026-12-14T13:00:00Z", {
          title: "TD Réseaux",
        }),
        timedEvent("over", "2026-12-14T06:00:00Z", "2026-12-14T08:00:00Z", {
          title: "Examen de maths",
        }),
        timedEvent("canceled", "2026-12-16T07:30:00Z", "2026-12-16T09:30:00Z", {
          title: "DS Physique",
          canceled: true,
        }),
      ],
      new Set(["typed"]),
      NOW,
      ZONE,
    )
    expect(exams.map((exam) => exam.event.id)).toEqual(["typed", "later"])
    expect(exams.map((exam) => exam.countdown)).toEqual([
      { kind: "tomorrow" },
      { kind: "days", days: 3 },
    ])
  })

  it("caps the strip", () => {
    const many = Array.from({ length: MAX_EXAMS + 5 }, (_, index) =>
      timedEvent(
        `exam-${String(index).padStart(2, "0")}`,
        `2026-12-${String(15 + (index % 10)).padStart(2, "0")}T08:00:00Z`,
        `2026-12-${String(15 + (index % 10)).padStart(2, "0")}T10:00:00Z`,
        { title: "Exam" },
      ),
    )
    expect(selectUpcomingExams(many, new Set(), NOW, ZONE)).toHaveLength(
      MAX_EXAMS,
    )
  })
})

describe("selectDismissedUpcomingExams", () => {
  it("holds a date of a series, not one whose rule is unknown", () => {
    const at = ["2026-12-15T08:00:00Z", "2026-12-15T09:00:00Z"] as const
    const title = "Partiel blanc"
    const events = [
      timedEvent("once", ...at, { title }),
      timedEvent("series", ...at, { title, series: inSeries() }),
      timedEvent("unknown", ...at, { title, series: inSeries({ rule: null }) }),
    ]
    const overrides = {
      ...emptyExamOverrides(),
      dismissedUids: ["once", "series", "unknown"],
    }
    const exams = selectDismissedUpcomingExams(
      events,
      new Set(),
      NOW,
      ZONE,
      overrides,
    )
    expect(exams.map(({ event }) => event.id)).toEqual(["once", "series"])
  })
})

describe("selectPickerEvents", () => {
  it("keeps not-yet-finished, non-canceled events soonest first, then by uid", () => {
    const picked = selectPickerEvents(
      [
        timedEvent("b", "2026-12-15T08:00:00Z", "2026-12-15T09:00:00Z"),
        timedEvent("a", "2026-12-15T08:00:00Z", "2026-12-15T09:00:00Z"),
        timedEvent("now", "2026-12-14T08:30:00Z", "2026-12-14T10:00:00Z"),
        timedEvent("done", "2026-12-14T07:00:00Z", "2026-12-14T08:00:00Z"),
        timedEvent("off", "2026-12-16T08:00:00Z", "2026-12-16T09:00:00Z", {
          canceled: true,
        }),
      ],
      NOW,
      ZONE,
    )
    expect(picked.map((event) => event.id)).toEqual(["now", "a", "b"])
  })

  it("offers a date of a series, not one whose rule is unknown", () => {
    const at = ["2026-12-15T08:00:00Z", "2026-12-15T09:00:00Z"] as const
    const picked = selectPickerEvents(
      [
        timedEvent("series", ...at, { series: inSeries() }),
        timedEvent("own", ...at, {
          series: inSeries({ rule: null, isOwn: true }),
        }),
        timedEvent("unknown", ...at, { series: inSeries({ rule: null }) }),
      ],
      NOW,
      ZONE,
    )
    expect(picked.map((event) => event.id)).toEqual(["own", "series"])
  })

  it("caps the list", () => {
    const many = Array.from({ length: MAX_PICKER_EVENTS + 3 }, (_, index) =>
      timedEvent(`e${index}`, "2026-12-15T08:00:00Z", "2026-12-15T09:00:00Z"),
    )
    expect(selectPickerEvents(many, NOW, ZONE)).toHaveLength(MAX_PICKER_EVENTS)
  })

  it("keeps a pinned event past the cap, once", () => {
    const many = Array.from({ length: MAX_PICKER_EVENTS + 3 }, (_, index) =>
      timedEvent(
        `e${String(index).padStart(2, "0")}`,
        "2026-12-15T08:00:00Z",
        "2026-12-15T09:00:00Z",
      ),
    )
    const pastCap = `e${MAX_PICKER_EVENTS + 2}`
    const pinnedLast = selectPickerEvents(many, NOW, ZONE, pastCap)
    expect(pinnedLast).toHaveLength(MAX_PICKER_EVENTS + 1)
    expect(pinnedLast.at(-1)?.id).toBe(pastCap)
    expect(selectPickerEvents(many, NOW, ZONE, "e00")).toHaveLength(
      MAX_PICKER_EVENTS,
    )
    expect(selectPickerEvents(many, NOW, ZONE, "unknown")).toHaveLength(
      MAX_PICKER_EVENTS,
    )
  })
})

describe("isNotFinished (all-day events in the display zone)", () => {
  const allDay = dateOnlyEvent("x", "2026-12-14", "2026-12-15")

  it("keeps an all-day event through its whole local day west of UTC", () => {
    // 20:00 on the 14th in Los Angeles is already 04:00Z on the 15th, past the
    // event's UTC-midnight end, yet the local day is still the 14th.
    const evening = new Date("2026-12-15T04:00:00Z")
    expect(isNotFinished(allDay, evening, "America/Los_Angeles")).toBe(true)
    expect(
      selectPickerEvents([allDay], evening, "America/Los_Angeles"),
    ).toHaveLength(1)
  })

  it("ends an all-day event at local midnight east of UTC", () => {
    // 00:30 on the 15th in Paris is still 23:30Z on the 14th.
    const afterMidnight = new Date("2026-12-14T23:30:00Z")
    expect(isNotFinished(allDay, afterMidnight, ZONE)).toBe(false)
    expect(
      selectUpcomingExams(
        [dateOnlyEvent("x", "2026-12-14", "2026-12-15", { title: "Partiel" })],
        new Set(),
        afterMidnight,
        ZONE,
      ),
    ).toEqual([])
  })

  it("holds across the spring-forward DST night in Paris", () => {
    // Sunday 28 March 2027: clocks jump 02:00 → 03:00 (UTC+1 → UTC+2).
    const exam = dateOnlyEvent("x", "2027-03-28", "2027-03-29", {
      title: "Partiel",
    })
    const lateSunday = new Date("2027-03-28T21:30:00Z") // 23:30 CEST
    const earlyMonday = new Date("2027-03-28T22:30:00Z") // 00:30 CEST on the 29th
    expect(isNotFinished(exam, lateSunday, ZONE)).toBe(true)
    expect(isNotFinished(exam, earlyMonday, ZONE)).toBe(false)
    expect(
      selectUpcomingExams([exam], new Set(), lateSunday, ZONE)[0]?.countdown,
    ).toEqual({ kind: "today" })
  })

  it("counts days across the DST change", () => {
    const saturdayNoon = new Date("2027-03-27T11:00:00Z")
    const mondayExam = timedEvent(
      "x",
      "2027-03-29T06:00:00Z",
      "2027-03-29T08:00:00Z",
    )
    expect(countdownFor(mondayExam, saturdayNoon, ZONE)).toEqual({
      kind: "days",
      days: 2,
    })
  })

  it("uses the instant end for a timed event", () => {
    const timed = timedEvent(
      "x",
      "2026-12-14T08:00:00Z",
      "2026-12-14T09:30:00Z",
    )
    expect(isNotFinished(timed, NOW, ZONE)).toBe(true)
    expect(isNotFinished(timed, new Date("2026-12-14T09:30:00Z"), ZONE)).toBe(
      false,
    )
  })
})

describe("summarizeTasks", () => {
  it("counts overdue, today and open tasks and picks the next exam", () => {
    const past = timedEvent(
      "past",
      "2026-12-10T08:00:00Z",
      "2026-12-10T09:00:00Z",
    )
    const today = timedEvent(
      "today",
      "2026-12-14T15:00:00Z",
      "2026-12-14T16:00:00Z",
    )
    const groups = groupTasks(
      [
        { item: checklistItem("1", "past"), owner: past },
        { item: checklistItem("2", "past"), owner: past },
        { item: checklistItem("3", "today"), owner: today },
      ],
      NOW,
      ZONE,
    )
    const exam = { event: today, countdown: { kind: "today" as const } }
    expect(summarizeTasks(groups, [exam])).toEqual({
      overdue: 2,
      today: 1,
      open: 3,
      nextExam: exam,
    })
    expect(summarizeTasks(groupTasks([], NOW, ZONE), [])).toEqual({
      overdue: 0,
      today: 0,
      open: 0,
      nextExam: undefined,
    })
  })
})
