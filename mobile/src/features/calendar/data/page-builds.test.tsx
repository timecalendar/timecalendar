/** @jest-environment ./jest/node-environment.js */
import { renderHook } from "@testing-library/react-native"
import type { SyncOperation } from "@timecalendar/client-core/sync"
import { useEffect } from "react"

import { calendarEvents, db, writeSyncOperations } from "@/db"
import { useTasks } from "@/features/event-checklists/data"
import { saveSubjectOverride } from "@/features/subject-customization/data"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { classRow, insertCalendars } from "@/test-support/task-database"

import { epochDayOfKey } from "./epoch-day"
import { pageIndexOfDay, type PageSpace } from "./page-index"
import { buildPagePresentation } from "./page-presentation"
import { usePagePresenter } from "./page-presenter"
import { useCalendarWindow } from "./use-calendar-window"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("./page-presentation", () => {
  const real = jest.requireActual<typeof import("./page-presentation")>(
    "./page-presentation",
  )
  return {
    ...real,
    buildPagePresentation: jest.fn(real.buildPagePresentation),
  }
})

const WEEK: PageSpace = { mode: "week", firstWeekday: 1 }
const PAGE = pageIndexOfDay(WEEK, epochDayOfKey("2026-10-05"))

const builds = jest.mocked(buildPagePresentation)

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  insertCalendars("cal-1")
  db.insert(calendarEvents)
    .values(classRow({ uid: "class-1", title: "Algo" }))
    .run()
})

const later = () => new Promise((resolve) => setTimeout(resolve, 100))

const ARRIVAL: SyncOperation[] = [
  {
    do: "put",
    kind: "personalEvent",
    record: "event-1",
    fields: {
      title: "Dentiste",
      color: "#445566",
      time: {
        startsAt: "2026-10-05T12:00:00Z",
        endsAt: "2026-10-05T13:00:00Z",
      },
    },
  },
  {
    do: "put",
    kind: "task",
    record: "task-1",
    fields: { owner: { personalEvent: "event-1" }, text: "Carte vitale" },
  },
  {
    do: "put",
    kind: "subject",
    record: "algo",
    fields: { rawTitle: "Algo", title: "Algorithmique" },
  },
]

/** What each build of the page is made from while `write` runs and is shown. */
async function buildsOf(write: () => unknown): Promise<string[]> {
  const view = await renderHook(() => {
    // Home follows the tasks and is always there. React draws a change of theirs, and
    // the subjects with it, before any promise that was asked for in the same task.
    useTasks()
    const { store, snapshot } = useCalendarWindow({
      displayZone: "Europe/Paris",
      firstWeekday: 1,
    })
    const present = usePagePresenter({
      snapshot,
      space: WEEK,
      locale: "fr",
      displayZone: "Europe/Paris",
      showWeekends: true,
    })
    useEffect(() => store.ensure(WEEK, PAGE), [store])
    present(PAGE)
  })
  await later()
  builds.mockClear()

  // `act` would gather by itself what React draws one after the other in the app.
  const scope = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  scope.IS_REACT_ACT_ENVIRONMENT = false
  try {
    await write()
    await later()
  } finally {
    scope.IS_REACT_ACT_ENVIRONMENT = true
  }
  const seen = builds.mock.calls.map(
    ([{ events, checklist }]) =>
      `${events.map(({ title }) => title).join(", ")} | ${checklist.size}`,
  )
  await view.unmount()
  return seen
}

it("builds a page once when an event, a task and a subject arrive together", async () => {
  expect(await buildsOf(() => writeSyncOperations(ARRIVAL))).toEqual([
    "Algorithmique, Dentiste | 1",
  ])
})

it("builds a page once when the student changes a subject", async () => {
  const rename = () =>
    saveSubjectOverride({
      key: "algo",
      rawTitle: "Algo",
      customTitle: "Algorithmique",
    })
  expect(await buildsOf(rename)).toEqual(["Algorithmique | 0"])
})
