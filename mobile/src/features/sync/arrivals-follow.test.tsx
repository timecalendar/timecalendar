/** @jest-environment ./jest/node-environment.js */
import { act, renderHook } from "@testing-library/react-native"
import type { SyncOperation } from "@timecalendar/client-core/sync"
import { AppState } from "react-native"

import { calendarEvents, db, writeSyncOperations } from "@/db"
import { useCalendarEventsSnapshot } from "@/features/calendar/data"
import { useClassRemindersSync } from "@/features/class-reminders/data"
import {
  listScheduledClassReminderIds,
  scheduleClassReminder,
} from "@/features/class-reminders/data/native"
import { updateClassReminderPrefs } from "@/features/class-reminders/data/prefs"
import {
  resetClassReminderRuntimeState,
  settleClassReminderRuntime,
} from "@/features/class-reminders/data/runtime"
import { CLASS_REMINDER_DEFAULTS } from "@/features/class-reminders/data/types"
import {
  resetNotificationRuntimeState,
  useNotificationSyncRuntime,
} from "@/features/notifications/data"
import { resetNotificationPermissionState } from "@/features/notifications/data/permission"
import { setIsActive } from "@/features/notifications/data/prefs"
import { putNotificationSubscription } from "@/features/notifications/data/transport"
import { useWidgetSnapshotSync } from "@/features/widgets"
import { setSnapshot } from "@/features/widgets/data/native-bridge"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { classRow, insertCalendars } from "@/test-support/task-database"

// The real widgets, reminders and registration over a real database. Only what
// leaves the app is false.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("@/features/widgets/data/native-bridge", () => ({
  setSnapshot: jest.fn(() => Promise.resolve()),
}))
jest.mock("@/features/class-reminders/data/native", () => ({
  ...jest.requireActual<object>("@/features/class-reminders/data/native"),
  cancelClassReminder: jest.fn(() => Promise.resolve()),
  ensureClassReminderChannel: jest.fn(() => Promise.resolve()),
  installClassReminderPresentation: jest.fn(),
  listScheduledClassReminderIds: jest.fn(() => Promise.resolve([])),
  scheduleClassReminder: jest.fn(() => Promise.resolve()),
}))
jest.mock("@/features/notifications/data/transport", () => ({
  putNotificationSubscription: jest.fn(() => Promise.resolve()),
  unsubscribeNotificationSubscription: jest.fn(() => Promise.resolve()),
}))

const NOW = new Date("2026-10-05T05:00:00.000Z")
const RANGE = { from: NOW, to: new Date("2026-10-19T00:00:00.000Z") }
const mockWidgets = jest.mocked(setSnapshot)
const mockReminders = jest.mocked(scheduleClassReminder)
/** Read once each time the plan is applied. */
const mockPlans = jest.mocked(listScheduledClassReminderIds)
const mockRegister = jest.mocked(putNotificationSubscription)

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  jest.useFakeTimers({ now: NOW })
  jest.clearAllMocks()
  AppState.currentState = "active"
  // As the system does: it keeps what was scheduled.
  const scheduled = new Set<string>()
  mockReminders.mockImplementation(({ id }) => {
    scheduled.add(id)
    return Promise.resolve()
  })
  mockPlans.mockImplementation(() => Promise.resolve([...scheduled]))
  resetClassReminderRuntimeState()
  resetNotificationPermissionState()
  resetNotificationRuntimeState()
  setIsActive(true)
  updateClassReminderPrefs({ ...CLASS_REMINDER_DEFAULTS, enabled: true })
  insertCalendars("cal-1")
  db.insert(calendarEvents)
    .values(classRow({ uid: "class-1" }))
    .run()
})
afterEach(() => {
  resetNotificationRuntimeState()
  jest.useRealTimers()
})

/** Longer than any wait. React renders at the end of each `act`: hence the steps. */
async function settle(): Promise<void> {
  for (let step = 0; step < 6; step += 1)
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000)
      await settleClassReminderRuntime()
    })
}

async function openApp() {
  const frames: string[][] = []
  const view = await renderHook(() => {
    useWidgetSnapshotSync()
    useClassRemindersSync()
    useNotificationSyncRuntime()
    const { ready, events } = useCalendarEventsSnapshot(RANGE)
    if (ready) frames.push(events.map(({ id }) => id))
  })
  await settle()
  return { frames, view }
}

const event = (index: number): SyncOperation => ({
  do: "put",
  kind: "personalEvent",
  record: `event-${index}`,
  fields: {
    title: `Event ${index}`,
    color: "#445566",
    time: {
      startsAt: new Date(NOW.getTime() + (index + 1) * 3_600_000).toISOString(),
      endsAt: new Date(NOW.getTime() + (index + 2) * 3_600_000).toISOString(),
    },
  },
})
const calendar = (id: string): SyncOperation => ({
  do: "put",
  kind: "calendar",
  record: `sub-${id}`,
  fields: { name: id, visible: true },
  calendar: {
    id,
    token: `token-${id}`,
    name: id,
    schoolName: null,
    schoolId: null,
    lastUpdatedAt: "2026-10-01T00:00:00Z",
    createdAt: "2026-09-01T00:00:00Z",
  },
})
const page = (length: number, make: (index: number) => SyncOperation) =>
  Array.from({ length }, (_, index) => make(index))
const receive = async (operations: readonly SyncOperation[]) => {
  await act(() => writeSyncOperations(operations, { now: NOW }))
  await settle()
}

it("follows a page with calendars once, and not once for each record", async () => {
  const { frames } = await openApp()
  expect(mockWidgets).toHaveBeenCalledTimes(1)
  expect(mockRegister).toHaveBeenCalledTimes(1)
  jest.clearAllMocks()
  frames.length = 0

  await receive([
    calendar("cal-2"),
    calendar("cal-3"),
    ...page(198, (index) => event(index)),
  ])

  expect(mockWidgets).toHaveBeenCalledTimes(1)
  expect(mockWidgets.mock.calls[0]![0]).toContain("event-0")
  expect(mockPlans).toHaveBeenCalledTimes(1)
  expect(mockReminders).toHaveBeenCalled()
  expect(mockRegister).toHaveBeenCalledTimes(1)
  expect(mockRegister.mock.calls[0]![0].calendarIds.toSorted()).toEqual([
    "cal-1",
    "cal-2",
    "cal-3",
  ])
  // The whole page at once: no frame has half of it, or what was there before.
  expect(new Set(frames.map(({ length }) => length))).toEqual(new Set([199]))
  expect(frames.length).toBeLessThanOrEqual(2)
})

it("draws and plans nothing when the same page arrives again", async () => {
  await openApp()
  const operations = [calendar("cal-2"), ...page(50, (index) => event(index))]
  await receive(operations)
  jest.clearAllMocks()
  await receive(operations)
  expect(mockWidgets).not.toHaveBeenCalled()
  expect(mockReminders).not.toHaveBeenCalled()
  // The storage writes the row of a calendar again, even the same, but the
  // notification subscription tracks the calendar IDs, not the row revision.
  expect(mockRegister).not.toHaveBeenCalled()
  jest.clearAllMocks()
  await receive(operations.slice(1))
  expect(mockRegister).not.toHaveBeenCalled()
})

it("reads only what changed again", async () => {
  await openApp()
  const read: string[] = []
  database.onExecute = (source) => {
    const table = /^select .* from "(\w+)"/is.exec(source)?.[1]
    // The exam marks read two columns of the events after any change of a mark.
    if (table && (table !== "personal_events" || source.includes('"title"')))
      read.push(table)
  }
  await act(() =>
    writeSyncOperations([
      {
        do: "put",
        kind: "subject",
        record: "algo",
        fields: { rawTitle: "Algo", note: "Salle 4" },
      },
    ]),
  )
  // Those of the write itself come before the screens read again.
  read.length = 0
  await settle()
  expect(read).toContain("subject_overrides")
  expect(read).not.toContain("calendar_events")
  expect(read).not.toContain("personal_events")
  expect(read).not.toContain("user_calendars")
})

it("shows the rest of a page that has a malformed record", async () => {
  const { frames } = await openApp()
  const time = 12 as never
  const broken = { ...event(2), fields: { title: "Broken", time } }
  await receive([event(1), broken as SyncOperation, event(3)])
  expect(frames.at(-1)!.toSorted()).toEqual(["class-1", "event-1", "event-3"])
})

describe("the traps of the storage", () => {
  // useLiveQuery gives an empty list before its first read.
  it("never shows the empty first frame to what follows", async () => {
    await openApp()
    expect(mockWidgets).toHaveBeenCalled()
    expect(mockRegister).toHaveBeenCalled()
    for (const [json] of mockWidgets.mock.calls)
      expect(json).toContain("class-1")
    for (const [{ calendarIds }] of mockRegister.mock.calls)
      expect(calendarIds).toEqual(["cal-1"])
  })

  // SQLite tells nobody about these three. The database of the tests does.
  it("never writes in a way that leaves the screens asleep", async () => {
    const written: string[] = []
    database.onExecute = (source) => written.push(source)
    await receive([calendar("cal-2"), ...page(3, (index) => event(index))])
    await receive([
      { do: "setAside", savedAt: NOW.toISOString() },
      { do: "remove", kind: "calendar", record: "sub-cal-2" },
      { do: "remove", kind: "personalEvent", record: "event-1" },
    ])
    await receive([{ do: "putBack" }])
    await receive([
      {
        do: "erase",
        parts: ["records", "queue", "memory", "download", "offers", "setAside"],
      },
    ])
    const deletions = written.filter((source) => /^\s*delete/i.test(source))
    expect(deletions.length).toBeGreaterThan(5)
    for (const source of deletions) expect(source).toMatch(/ where /i)
    for (const source of written)
      expect(source).not.toMatch(/^\s*(replace|insert or replace)/i)
    const tables = database.sqlite
      .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'")
      .all() as { name: string; sql: string }[]
    expect(tables.filter(({ sql }) => /without\s+rowid/i.test(sql))).toEqual([])
  })
})
