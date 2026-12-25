/** @jest-environment ./jest/node-environment.js */
import { renderHook } from "@testing-library/react-native"
import type { SyncOperation } from "@timecalendar/client-core/sync"

import { calendarEvents, db, writeSyncOperations } from "@/db"
import { useCalendarEventsSnapshot } from "@/features/calendar/data"
import { useTasks } from "@/features/event-checklists/data"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { classRow, insertCalendars } from "@/test-support/task-database"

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
  insertCalendars("cal-1")
  db.insert(calendarEvents)
    .values(classRow({ uid: "class-1" }))
    .run()
})

const later = () => new Promise((resolve) => setTimeout(resolve, 100))

const FROM = new Date("2026-10-05T00:00:00Z")
const TO = new Date("2026-10-19T00:00:00Z")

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

it("draws the events, the tasks and the subjects of an arrival at once", async () => {
  const drawn: string[] = []
  const view = await renderHook(() => {
    const { events, ready } = useCalendarEventsSnapshot({ from: FROM, to: TO })
    const { tasks } = useTasks()
    drawn.push(`${ready} ${events.length} ${tasks.length}`)
  })
  await later()
  drawn.length = 0

  // `act` would gather by itself what React draws one after the other in the app.
  const scope = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  scope.IS_REACT_ACT_ENVIRONMENT = false
  try {
    writeSyncOperations(ARRIVAL)
    await later()
  } finally {
    scope.IS_REACT_ACT_ENVIRONMENT = true
  }
  expect(drawn).toEqual(["true 2 1"])
  await view.unmount()
})
