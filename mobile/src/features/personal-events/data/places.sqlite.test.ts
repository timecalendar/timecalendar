/** @jest-environment ./jest/node-environment.js */

import { act, renderHook } from "@testing-library/react-native"
import { emptyExamOverrides } from "@timecalendar/client-core/exams"
import type { TFunction } from "i18next"
import { useEffect } from "react"

import {
  type CalendarEvent,
  eventKey,
  groupEventsByDay,
  useCalendarEventsSnapshot,
  useCalendarWindow,
  useEventDetails,
  usePagePresenter,
} from "@/features/calendar/data"
import { epochDayOfKey } from "@/features/calendar/data/epoch-day"
import {
  pageIndexOfDay,
  type PageSpace,
} from "@/features/calendar/data/page-index"
import { planClassReminders } from "@/features/class-reminders/data/planner"
import { useUncheckedChecklistItems } from "@/features/class-reminders/data/sources"
import { CLASS_REMINDER_DEFAULTS } from "@/features/class-reminders/data/types"
import {
  readTasks,
  useChecklist,
  useChecklistActions,
  useChecklistProgress,
} from "@/features/event-checklists/data"
import { nextActiveDay } from "@/features/home/data"
import { useSearchIndex } from "@/features/search/data"
import { useTasksHub } from "@/features/tasks-hub/data"
import { onceForExams } from "@/features/tasks-hub/data/selectors"
import { buildWidgetSnapshot } from "@/features/widgets/data/snapshot"
import { widgetEventPath } from "@/features/widgets/data/use-widget-snapshot-sync"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  insertOldTask,
  insertPersonalEvent,
  screensToFollow,
} from "@/test-support/task-database"
import {
  BASKET,
  countReads,
  dateKey,
  DENTIST,
  FIRST_FIVE_WEEKS,
  ON_FRIDAY,
  WEEKLY_SERIES,
} from "@/test-support/weekly-series"

import type { StoredEvents } from "./dates"
import { usePersonalEvents } from "./hooks"
import { getById } from "./repository"

// Every place that shows the student's own events, with one that repeats each week. The
// queries and the screens' own code run for real; only what the database holds is
// replaced, because no column can hold a series yet.

let mockStored: StoredEvents
jest.mock("./dates", () => ({
  ...jest.requireActual<object>("./dates"),
  storedEvents: () => mockStored,
}))

const mockZone = "Europe/Paris"
const ZONE = mockZone
/** The Friday morning after the first practice. */
const mockNow = new Date("2026-10-16T08:00:00.000Z")
const NOW = mockNow
jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual<object>("@/features/settings/prefs"),
  useDisplayZone: () => mockZone,
}))
jest.mock("@/features/calendar/data/clock", () => ({
  useCalendarClock: () => mockNow,
}))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  mockStored = WEEKLY_SERIES
})

const key = ({ identity }: Pick<CalendarEvent, "identity">) =>
  eventKey(identity)

const byTime = (a: CalendarEvent, b: CalendarEvent) =>
  a.startsAt.getTime() - b.startsAt.getTime()

async function eventsOf(range: { from: Date; to: Date }) {
  const { result } = await renderHook(() => useCalendarEventsSnapshot(range))
  return result.current.events.toSorted(byTime)
}

const KEYS = FIRST_FIVE_WEEKS.dates.map(([name]) => name)

/** The tiles of the first four weeks, as the pages of the calendar draw them. */
async function drawnWeeks() {
  const WEEK: PageSpace = { mode: "week", firstWeekday: 1 }
  const weeks = ["2026-10-15", "2026-10-22", "2026-10-29", "2026-11-05"]
  const pages = weeks.map((day) => pageIndexOfDay(WEEK, epochDayOfKey(day)))
  const { result } = await renderHook(() => {
    const { store, snapshot } = useCalendarWindow({
      displayZone: ZONE,
      firstWeekday: 1,
    })
    const present = usePagePresenter({
      snapshot,
      space: WEEK,
      locale: "fr",
      displayZone: ZONE,
      showWeekends: true,
    })
    useEffect(() => {
      for (const page of pages) store.ensure(WEEK, page)
    }, [store])
    return pages.map((page) =>
      present(page).columns.flatMap(({ key: day, tiles }) =>
        tiles.map((tile) => ({ day, tile })),
      ),
    )
  })
  return result.current
}

describe("the calendar", () => {
  it("draws each date on the page of its week, under a key of its own", async () => {
    const weeks = await drawnWeeks()
    expect(
      weeks.map((tiles) =>
        tiles.map(({ day, tile }) => [day, eventKey(tile.identity)]),
      ),
    ).toEqual([
      [["2026-10-15", dateKey("basket", "2026-10-15")]],
      [["2026-10-23", dateKey("friday-23", "2026-10-22")]],
      [
        ["2026-10-27", "dentist"],
        ["2026-10-29", dateKey("basket", "2026-10-29")],
      ],
      [],
    ])
  })

  it("lists each date on its day in the agenda", async () => {
    const days = groupEventsByDay(await eventsOf(FIRST_FIVE_WEEKS.range), ZONE)
    expect(days.map((day) => [day.key, day.events.map(key)])).toEqual([
      ["2026-10-15", [dateKey("basket", "2026-10-15")]],
      ["2026-10-23", [dateKey("friday-23", "2026-10-22")]],
      ["2026-10-27", ["dentist"]],
      ["2026-10-29", [dateKey("basket", "2026-10-29")]],
      ["2026-11-12", [dateKey("basket", "2026-11-12")]],
    ])
  })
})

describe("Home, the widget and the reminders", () => {
  it("gives Home and the widget each date, with its own day", async () => {
    const events = await eventsOf(FIRST_FIVE_WEEKS.range)
    expect(
      events.map((event) => [key(event), event.startsAt.toISOString()]),
    ).toEqual(FIRST_FIVE_WEEKS.dates)
    expect(nextActiveDay(events, NOW, ZONE)?.events.map(key)).toEqual([
      dateKey("friday-23", "2026-10-22"),
    ])
  })

  it("opens each line of the widget at its date", async () => {
    const { events } = buildWidgetSnapshot({
      now: new Date("2026-10-23T08:00:00.000Z"),
      events: await eventsOf(FIRST_FIVE_WEEKS.range),
      checklistProgress: new Map(),
      examUids: new Set(),
      locale: "fr",
      timeZone: ZONE,
      eventPath: widgetEventPath,
    })
    expect(events.map(({ uid, path }) => [uid, path])).toEqual([
      [
        dateKey("friday-23", "2026-10-22"),
        "event-details/friday-23?day=2026-10-22",
      ],
      ["dentist", "event-details/dentist"],
      [dateKey("basket", "2026-10-29"), "event-details/basket?day=2026-10-29"],
    ])
  })

  it("plans a reminder for each date, that opens this date", async () => {
    const plan = planClassReminders({
      now: new Date("2026-10-22T08:00:00.000Z"),
      events: await eventsOf(FIRST_FIVE_WEEKS.range),
      hiddenUids: new Set(),
      checklistsByEventUid: new Map(),
      prefs: {
        ...CLASS_REMINDER_DEFAULTS,
        enabled: true,
        eveningBriefingEnabled: false,
      },
      locale: "fr",
      zone: ZONE,
      t: ((name: string) => name) as unknown as TFunction,
    })
    expect(plan.map(({ target }) => target)).toEqual([
      { kind: "event", uid: "friday-23", day: "2026-10-22" },
      { kind: "event", uid: "dentist" },
      { kind: "event", uid: "basket", day: "2026-10-29" },
    ])
    expect(new Set(plan.map(({ id }) => id)).size).toBe(3)
    // The name of a reminder that is already planned on the phone does not change.
    expect(plan[1]?.id).toMatch(/^tc-class-reminder:[a-z-]+:dentist:\d+:/)
  })
})

describe("the lists that show a series once", () => {
  const search = async () => {
    const { result } = await renderHook(() => useSearchIndex(NOW))
    return result.current.documents.map(eventKey)
  }
  const list = async () => {
    const { result } = await renderHook(() => usePersonalEvents(NOW))
    return result.current.map(eventKey)
  }

  it("shows the next date in the search and in the list of the student", async () => {
    expect(await search()).toEqual([
      "dentist",
      dateKey("friday-23", "2026-10-22"),
    ])
    // The list keeps the series itself, at the hours of its changed date.
    expect(await list()).toEqual(["dentist", dateKey("basket", "2026-10-22")])
  })

  it("shows a changed date apart when its texts differ", async () => {
    mockStored = {
      ...WEEKLY_SERIES,
      rows: [BASKET, { ...ON_FRIDAY, title: "Tournament" }],
    }
    const friday = dateKey("friday-23", "2026-10-22")
    expect((await search()).sort()).toEqual(
      [dateKey("basket", "2026-10-29"), friday].sort(),
    )
    // In the list the changed date also counts for its series.
    expect(await list()).toEqual([dateKey("basket", "2026-10-22"), friday])
  })
})

describe("the exams", () => {
  const exams = async (forcedUids: string[]) => {
    const { result } = await renderHook(() =>
      useCalendarEventsSnapshot(FIRST_FIVE_WEEKS.range),
    )
    const { events, stored } = result.current
    return onceForExams(
      events,
      stored,
      { now: NOW, to: FIRST_FIVE_WEEKS.range.to },
      { ...emptyExamOverrides(), forcedUids },
    )
      .toSorted(byTime)
      .map(key)
  }

  it("lists a series once, at its next date", async () => {
    expect(await exams(["basket", "friday-23"])).toEqual([
      dateKey("friday-23", "2026-10-22"),
      "dentist",
    ])
  })

  it("lists a series once when both are exams, whatever made them so", async () => {
    mockStored = {
      ...WEEKLY_SERIES,
      rows: [BASKET, { ...ON_FRIDAY, title: "Exam" }],
    }
    // The word "exam" would also find the changed date, and nothing the series.
    expect(await exams(["basket", "friday-23"])).toEqual([
      dateKey("friday-23", "2026-10-22"),
    ])
  })

  it("lists a changed date apart when only one of the two is an exam", async () => {
    expect(await exams(["basket"])).toEqual([
      dateKey("friday-23", "2026-10-22"),
      "dentist",
      dateKey("basket", "2026-10-29"),
    ])
  })
})

describe("the tasks", () => {
  it("are on the first date of their series, and on the event of a changed date", async () => {
    insertPersonalEvent("basket")
    insertPersonalEvent("friday-23")
    insertOldTask("shoes", "basket")
    insertOldTask("train", "friday-23")
    expect(readTasks().eventRows.map(eventKey)).toEqual([
      dateKey("basket", "2026-10-15"),
      dateKey("friday-23", "2026-10-22"),
    ])
    const { result } = await renderHook(() => useTasksHub())
    const tasks = result.current.groups.open.flatMap(({ tasks }) => tasks)
    expect(
      tasks.map(({ item, owner }) => [item.uuid, key(owner)]).sort(),
    ).toEqual([
      ["shoes", dateKey("basket", "2026-10-15")],
      ["train", dateKey("friday-23", "2026-10-22")],
    ])
  })
})

it("keeps a task on its series when a changed date is the first that shows", async () => {
  const day = "2026-10-15"
  mockStored = {
    ...WEEKLY_SERIES,
    marks: [{ date: { event: "basket", day }, hidden: true }],
  }
  insertPersonalEvent("basket")
  insertOldTask("shoes", "basket")
  const { result } = await renderHook(() => useTasksHub())
  expect(result.current.groups.withoutClass).toEqual([])
  const [group] = result.current.groups.open
  expect(group?.tasks.map(({ item }) => item.uuid)).toEqual(["shoes"])
  expect(group?.tasks[0]?.owner).toMatchObject({
    identity: { uid: "basket", day: "2026-10-22" },
    startsAt: new Date(ON_FRIDAY.startsAt),
  })
})

it("reads a series once for the tasks of all its dates", () => {
  const { rows: changed, reads } = countReads(
    Array.from({ length: 120 }, (_, index) => {
      const day = new Date(Date.UTC(2026, 9, 15 + 7 * index))
      const partOf = { event: "basket", day: day.toISOString().slice(0, 10) }
      return { ...ON_FRIDAY, uid: `changed-${index}`, partOf }
    }),
    "startsAt",
  )
  const repeat = { ...BASKET.repeat, until: null }
  mockStored = { rows: [{ ...BASKET, repeat }, ...changed], marks: [] }
  for (const { uid } of changed) {
    insertPersonalEvent(uid)
    insertOldTask(`task-${uid}`, uid)
  }
  expect(readTasks().eventRows).toHaveLength(changed.length)
  // Once for its date, and once for the copy at the hours of that date.
  expect(reads.count).toBeLessThanOrEqual(2 * changed.length)
})

describe("the tasks that name the series", () => {
  const FRIDAY = dateKey("friday-23", "2026-10-22")
  const THURSDAY = dateKey("basket", "2026-10-15")
  const HIDDEN = { event: "basket", day: "2026-10-15" }

  beforeEach(() => {
    insertPersonalEvent("basket")
    insertPersonalEvent("friday-23")
    insertOldTask("shoes", "basket")
  })
  const hideTheFirst = () => {
    const marks = [...WEEKLY_SERIES.marks, { date: HIDDEN, hidden: true }]
    mockStored = { ...WEEKLY_SERIES, marks }
  }

  /** The dates that show a task, in each place that shows the ones of a date. */
  async function datesWithTasks(now: Date) {
    const events = await eventsOf(FIRST_FIVE_WEEKS.range)
    const { result } = await renderHook(() => ({
      checklistProgress: useChecklistProgress(events.map(key)),
      checklistsByEventUid: useUncheckedChecklistItems().byEventUid,
    }))
    const { checklistProgress, checklistsByEventUid } = result.current
    const widget = buildWidgetSnapshot({
      now,
      events,
      checklistProgress,
      examUids: new Set(),
      locale: "fr",
      timeZone: ZONE,
      eventPath: widgetEventPath,
    }).events
    const reminders = planClassReminders({
      now,
      events,
      hiddenUids: new Set(),
      checklistsByEventUid,
      prefs: { ...CLASS_REMINDER_DEFAULTS, enabled: true },
      locale: "fr",
      zone: ZONE,
      t: ((name: string) => name) as unknown as TFunction,
    })
    const details: string[] = []
    for (const { identity } of events) {
      const { result } = await renderHook(() =>
        useChecklist(identity.uid, identity.day),
      )
      if (result.current.length > 0) details.push(eventKey(identity))
    }
    const tiles = (await drawnWeeks()).flat().map(({ tile }) => tile)
    return {
      details,
      calendar: tiles
        .filter(({ checklist }) => checklist)
        .map(({ identity }) => eventKey(identity)),
      home: [...checklistProgress.keys()],
      widget: widget
        .filter(({ pendingTasksCount }) => pendingTasksCount > 0)
        .map(({ uid }) => uid),
      reminders: reminders.flatMap(({ kind, target }) =>
        kind === "checklist" && target.kind === "event"
          ? [eventKey(target)]
          : [],
      ),
    }
  }
  const everywhere = (date: string) => ({
    details: [date],
    calendar: [date],
    home: [date],
    widget: [date],
    reminders: [date],
  })

  it("are on its first date only", async () => {
    const now = new Date("2026-10-14T08:00:00.000Z")
    expect(await datesWithTasks(now)).toEqual(everywhere(THURSDAY))
  })

  it("are on a changed date when that one is the first that shows", async () => {
    hideTheFirst()
    // The widget shows the next days only.
    const now = new Date("2026-10-20T08:00:00.000Z")
    expect(await datesWithTasks(now)).toEqual(everywhere(FRIDAY))
    // Its owner stays the series.
    expect([...readTasks().byEvent.keys()]).toEqual(["basket"])
  })

  it("come after those of the changed date, and each list keeps its order", async () => {
    hideTheFirst()
    insertOldTask("ball", "basket", 2)
    insertOldTask("train", "friday-23")
    insertOldTask("water", "friday-23", 2)
    const drawn: string[] = []
    const { result } = await renderHook(() => {
      const items = useChecklist("friday-23", "2026-10-22")
      const order = items.map(({ uuid }) => uuid).join(" ")
      useEffect(() => void drawn.push(order), [order])
      return useChecklistActions("friday-23", items)
    })
    expect(drawn.at(-1)).toBe("train water shoes ball")
    drawn.length = 0
    await act(async () => {
      await result.current.reorder(["water", "train", "ball", "shoes"])
      await screensToFollow()
    })
    // Two lists are saved, and the screen changes once.
    expect(drawn).toEqual(["water train ball shoes"])
  })
})

describe("the details and the form", () => {
  const details = async (uid: string, day?: string) => {
    const { result } = await renderHook(() => useEventDetails(uid, day))
    return result.current.event
  }

  it("shows the hours of the date that was opened", async () => {
    const thursday = {
      day: "2026-10-29",
      startsAt: new Date("2026-10-29T17:30:00.000Z"),
      endsAt: new Date("2026-10-29T19:00:00.000Z"),
    }
    expect(await details("basket", "2026-10-29")).toMatchObject(thursday)
    expect(await getById("basket", "2026-10-29")).toMatchObject(thursday)
  })

  it("opens the first date that still shows from a link without a day", async () => {
    expect((await details("basket"))?.day).toBe("2026-10-15")
    expect((await getById("basket"))?.day).toBe("2026-10-15")
  })

  it("opens nothing for a day that was removed", async () => {
    expect(await details("basket", "2026-11-05")).toBeNull()
    expect(await getById("basket", "2026-11-05")).toBeUndefined()
  })

  it("opens an event that does not repeat, with or without a day", async () => {
    expect((await details("dentist", "2026-10-27"))?.id).toBe("dentist")
    expect((await details("dentist"))?.id).toBe("dentist")
  })
})

it("shows an ordinary event whose id looks like a date of the series", async () => {
  const uid = "basket:2026-10-29"
  mockStored = {
    ...WEEKLY_SERIES,
    rows: [{ ...DENTIST, uid }, ...WEEKLY_SERIES.rows],
  }
  const keys = (await eventsOf(FIRST_FIVE_WEEKS.range)).map(key)
  expect(keys.toSorted()).toEqual([uid, ...KEYS].toSorted())
})

it("never gives two dates of a series the same key", async () => {
  const keys = (await eventsOf(FIRST_FIVE_WEEKS.range)).map(key)
  expect(keys).toEqual(KEYS)
  expect(new Set(keys).size).toBe(keys.length)
})
