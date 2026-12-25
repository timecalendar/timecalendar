/** @jest-environment ./jest/node-environment.js */

import { renderHook } from "@testing-library/react-native"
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
import { CLASS_REMINDER_DEFAULTS } from "@/features/class-reminders/data/types"
import { readTasks } from "@/features/event-checklists/data"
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
} from "@/test-support/task-database"
import {
  BASKET,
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

describe("the calendar", () => {
  const WEEK: PageSpace = { mode: "week", firstWeekday: 1 }

  it("draws each date on the page of its week, under a key of its own", async () => {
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
        present(page).columns.flatMap((column) =>
          column.tiles.map((tile) => [column.key, eventKey(tile.identity)]),
        ),
      )
    })
    expect(result.current).toEqual([
      [["2026-10-15", "basket:2026-10-15"]],
      [["2026-10-23", "friday-23:2026-10-22"]],
      [
        ["2026-10-27", "dentist"],
        ["2026-10-29", "basket:2026-10-29"],
      ],
      [],
    ])
  })

  it("lists each date on its day in the agenda", async () => {
    const days = groupEventsByDay(await eventsOf(FIRST_FIVE_WEEKS.range), ZONE)
    expect(days.map((day) => [day.key, day.events.map(key)])).toEqual([
      ["2026-10-15", ["basket:2026-10-15"]],
      ["2026-10-23", ["friday-23:2026-10-22"]],
      ["2026-10-27", ["dentist"]],
      ["2026-10-29", ["basket:2026-10-29"]],
      ["2026-11-12", ["basket:2026-11-12"]],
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
      "friday-23:2026-10-22",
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
      ["friday-23:2026-10-22", "event-details/friday-23?day=2026-10-22"],
      ["dentist", "event-details/dentist"],
      ["basket:2026-10-29", "event-details/basket?day=2026-10-29"],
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
    expect(await search()).toEqual(["dentist", "friday-23:2026-10-22"])
    expect(await list()).toEqual(["dentist", "friday-23:2026-10-22"])
  })

  it("shows a changed date apart when its texts differ", async () => {
    mockStored = {
      ...WEEKLY_SERIES,
      rows: [BASKET, { ...ON_FRIDAY, title: "Tournament" }],
    }
    const both = ["basket:2026-10-29", "friday-23:2026-10-22"]
    expect((await search()).sort()).toEqual(both)
    expect((await list()).sort()).toEqual(both)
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
      "friday-23:2026-10-22",
      "dentist",
    ])
  })

  it("lists a changed date apart when only one of the two is an exam", async () => {
    expect(await exams(["basket"])).toEqual([
      "friday-23:2026-10-22",
      "dentist",
      "basket:2026-10-29",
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
      "basket:2026-10-15",
      "friday-23:2026-10-22",
    ])
    const { result } = await renderHook(() => useTasksHub())
    const tasks = result.current.groups.open.flatMap(({ tasks }) => tasks)
    expect(
      tasks.map(({ item, owner }) => [item.uuid, key(owner)]).sort(),
    ).toEqual([
      ["shoes", "basket:2026-10-15"],
      ["train", "friday-23:2026-10-22"],
    ])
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

it("never gives two dates of a series the same key", async () => {
  const keys = (await eventsOf(FIRST_FIVE_WEEKS.range)).map(key)
  expect(keys).toEqual(KEYS)
  expect(new Set(keys).size).toBe(keys.length)
})
