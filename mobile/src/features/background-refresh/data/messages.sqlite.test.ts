/** @jest-environment ./jest/node-environment.js */
import { setBackgroundMessageHandler } from "@react-native-firebase/messaging"

import { setBackendRuntimeReady } from "@/config/backend-runtime"
import { setDataRemoval } from "@/config/data-removal"
import { calendarEvents, db } from "@/db"
import {
  isPassiveRefreshDue,
  resetCalendarSyncCoordinatorForTests,
  syncCalendars,
} from "@/features/calendar/data/sync/sync"
import { hideClass } from "@/features/class-marks/data"
import { addTask } from "@/features/event-checklists/data"
import type { WidgetSnapshotV1 } from "@/features/widgets/data"
import {
  clearBackendResetJournal,
  remove,
  setString,
  STORAGE_KEYS,
  writeBackendResetJournal,
} from "@/storage"
import {
  clearAppDatabase,
  clientOf,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { refreshAnswer } from "@/test-support/refresh-answer"
import { readQueue, signIn } from "@/test-support/sync-memory"
import { insertCalendars } from "@/test-support/task-database"

import { listenToBackgroundMessages } from "./messages"

// From a message to what the widgets get, on a real database. The server, iOS and the
// clock are stand-ins.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    jest
      .requireActual<typeof import("node:crypto")>("node:crypto")
      .randomUUID(),
}))
let mockApplicationId = "org.example.test"
jest.mock("expo-application", () => ({
  get applicationId() {
    return mockApplicationId
  },
}))
let mockCapability = "production"
jest.mock("@/features/environment/data/runtime", () => ({
  getBackendEnvironmentCapability: () => mockCapability,
  getCompiledLocalApiUrl: () => undefined,
}))

const mockReceivedAt = new Map<string, number>()
let mockSteps: [step: string, second: number][] = []
const mockRecord = (step: string) =>
  mockSteps.push([step, Math.round((Date.now() - NOW) / 1000)])
jest.mock("../../../../modules/background-start", () => ({
  recordBackgroundStep: (name: string) => void mockRecord(name),
  getReceivedAt: (id: string) => mockReceivedAt.get(id) ?? null,
  finishMessage: (id: string) => {
    if (mockReceivedAt.delete(id)) mockRecord(`${id} finished`)
  },
}))
const mockSetSnapshot = jest.fn((_json: string) => Promise.resolve())
jest.mock("../../../../modules/schedule-widget", () => ({
  setSnapshot: (json: string) => mockSetSnapshot(json),
}))

/** A Monday morning. */
const NOW = Date.parse("2026-10-26T05:00:00.000Z")
const SECOND = 1000

/** The answer to a refresh. */
type Server = (signal: AbortSignal) => Promise<unknown>
const server = jest.fn<Promise<unknown>, [AbortSignal]>()
/** What left the phone, to whichever address. */
let asked: { path: string; body: unknown }[] = []
const REFRESH = "/v1/calendars/sync"
const IN_BACKGROUND = {
  path: REFRESH,
  body: { tokens: ["token-cal-1"], background: true },
}

const algebraIn = (location: string) =>
  refreshAnswer([
    {
      calendar: { id: "cal-1", token: "token-cal-1", name: "cal-1" },
      events: ["algebra", "physics"].map((uid, index) => ({
        type: "cm",
        color: "#1E88E5",
        groupColor: "#0D47A1",
        uid,
        title: uid,
        startsAt: `2026-10-26T1${index}:00:00.000Z`,
        endsAt: `2026-10-26T1${index}:30:00.000Z`,
        location,
        allDay: false,
        description: null,
        teachers: [],
        tags: [],
        fields: { canceled: false },
        exportedAt: "2026-10-26T04:00:00.000Z",
      })),
    },
  ])

/** Answers after some seconds, or fails at once when the request is given up. */
const after =
  (seconds: number, answer: () => unknown): Server =>
  (signal) =>
    new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("aborted")))
      setTimeout(() => resolve(answer()), seconds * SECOND)
    })

/** iOS gives a message. JavaScript gets it `late` seconds after. */
async function receive(
  messageId: string,
  { action = "calendar_changed", late = 0 } = {},
): Promise<void> {
  mockReceivedAt.set(messageId, Date.now() - late * SECOND)
  const handler = jest.mocked(setBackgroundMessageHandler).mock.lastCall![1]
  await handler({ messageId, data: { action } } as never)
}

const pass = (seconds: number) =>
  jest.advanceTimersByTimeAsync(seconds * SECOND)

/** Lets `work` end, however long it takes. */
async function settle<T>(work: Promise<T>): Promise<T> {
  await pass(40)
  return work
}

const roomsInWidgets = () =>
  mockSetSnapshot.mock.calls.map(
    ([json]) => (JSON.parse(json) as WidgetSnapshotV1).events[0]?.location,
  )
const roomsInDatabase = () => [
  ...new Set(
    db
      .select()
      .from(calendarEvents)
      .all()
      .map(({ location }) => location),
  ),
]
const steps = () => mockSteps.map(([step]) => step)
const secondOf = (name: string) =>
  mockSteps.find(([step]) => step === name)?.[1]

let database: NodeExpoDatabase

beforeEach(() => {
  jest.useFakeTimers({ now: NOW })
  jest.spyOn(console, "log").mockImplementation(() => undefined)
  global.fetch = (async (url: string, { body, signal }: RequestInit) => {
    const path = new URL(url).pathname
    asked.push({ path, body: JSON.parse(String(body)) as unknown })
    if (path !== REFRESH) throw new Error("Not the server of this test")
    const answer = await server(signal!)
    return {
      status: 200,
      headers: new Headers(),
      text: () => Promise.resolve(JSON.stringify(answer)),
    }
  }) as never
  server.mockReset().mockImplementation(async () => algebraIn("B12"))
  mockSetSnapshot.mockReset().mockResolvedValue(undefined)
  mockReceivedAt.clear()
  resetCalendarSyncCoordinatorForTests()
  listenToBackgroundMessages()
  asked = []
  mockSteps = []
})
afterEach(() => {
  setDataRemoval("none")
  setBackendRuntimeReady(true)
  clearBackendResetJournal()
  remove(STORAGE_KEYS.accountLeaving)
  mockApplicationId = "org.example.test"
  mockCapability = "production"
  jest.useRealTimers()
})

// First: nothing has opened the database in this file yet.
it("does nothing while the database cannot be read, and refreshes at the next message", async () => {
  const client = clientOf(db)
  client.onExecute = () => {
    throw new Error("unable to open database file")
  }
  client.execSync = () => {
    throw new Error("unable to open database file")
  }
  await settle(receive("m-1"))

  expect(asked).toEqual([])
  expect(mockSetSnapshot).not.toHaveBeenCalled()
  expect(steps()).toEqual([
    "handler called",
    "failed: database",
    "m-1 finished",
  ])

  client.onExecute = undefined
  delete (client as Partial<NodeExpoDatabase>).execSync
  // The app opens after the unlock, and this message comes later.
  await receive("m-2", { action: "calendar_refresh" })
  expect(steps()).toContain("refresh no-calendars")
  expect(mockSetSnapshot).not.toHaveBeenCalled()
})

describe("with a timetable", () => {
  beforeAll(async () => {
    database = await migrateAppDatabase()
  })
  beforeEach(async () => {
    clearAppDatabase(database)
    insertCalendars("cal-1")
    server.mockImplementationOnce(async () => algebraIn("A01"))
    // The refresh of an earlier opening.
    await syncCalendars()
    await pass(0)
    resetCalendarSyncCoordinatorForTests()
    asked = []
  })

  it.each(["calendar_changed", "calendar_digest", "calendar_refresh"])(
    "gives the new room to the widgets after %s, and asks for nothing else",
    async (action) => {
      await receive("m-1", { action })

      expect(asked).toEqual([IN_BACKGROUND])
      expect(roomsInDatabase()).toEqual(["B12"])
      expect(roomsInWidgets()).toEqual(["B12"])
      expect(steps()).toEqual([
        "handler called",
        "refresh asked",
        "refresh events-ready",
        "summary read",
        "widgets done",
        "m-1 finished",
      ])
    },
  )

  it("gives the widgets their next classes when nothing changed", async () => {
    server.mockImplementation(async () => algebraIn("A01"))
    await receive("m-1", { action: "calendar_refresh" })
    expect(roomsInWidgets()).toEqual(["A01"])
  })

  it("keeps the choices of the student", async () => {
    hideClass("algebra")
    await receive("m-1")
    const [json] = mockSetSnapshot.mock.lastCall!
    expect((JSON.parse(json) as WidgetSnapshotV1).events).toMatchObject([
      { uid: "physics" },
    ])
  })

  it("does nothing for another message", async () => {
    await receive("m-1", { action: "something_else" })
    expect(asked).toEqual([])
    expect(steps()).toEqual(["handler called", "m-1 finished"])
  })

  it("does nothing without the native part, as on Android", async () => {
    const handler = jest.mocked(setBackgroundMessageHandler).mock.lastCall![1]
    await handler({
      messageId: "m-1",
      data: { action: "calendar_changed" },
    } as never)
    expect(asked).toEqual([])
  })

  it("keeps the last classes without a network", async () => {
    server.mockRejectedValue(new Error("Network request failed"))
    await receive("m-1")
    expect(roomsInDatabase()).toEqual(["A01"])
    expect(mockSetSnapshot).not.toHaveBeenCalled()
    expect(steps().slice(-2)).toEqual(["failed: remote-read", "m-1 finished"])
  })

  it("gives up a request after 10 seconds", async () => {
    server.mockImplementation(after(15, () => algebraIn("B12")))
    await settle(receive("m-1"))
    expect(secondOf("m-1 finished")).toBe(10)
    expect(roomsInDatabase()).toEqual(["A01"])
  })

  it("writes nothing after 20 seconds, when an answer comes in spite of the end", async () => {
    server.mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(() => resolve(algebraIn("B12")), 21 * SECOND),
        ),
    )
    const done = receive("m-1")
    await pass(20)
    await done
    expect(steps().at(-1)).toBe("m-1 finished")
    expect(secondOf("m-1 finished")).toBe(20)

    await pass(20)
    expect(roomsInDatabase()).toEqual(["A01"])
    expect(mockSetSnapshot).not.toHaveBeenCalled()
  })

  it("counts from the moment iOS gave the message", async () => {
    server.mockImplementation(after(9, () => algebraIn("B12")))
    await settle(receive("m-1", { late: 13 }))
    // 7 seconds were left.
    expect(secondOf("m-1 finished")).toBe(7)
    expect(roomsInDatabase()).toEqual(["A01"])

    server.mockImplementation(after(6, () => algebraIn("B12")))
    await settle(receive("m-2", { late: 13 }))
    expect(roomsInWidgets()).toEqual(["B12"])
  })

  it("asks for nothing when JavaScript comes 22 seconds late", async () => {
    await receive("m-1", { late: 22 })
    expect(asked).toEqual([])
    expect(steps().at(-1)).toBe("m-1 finished")
  })

  it("refreshes again for a message that comes during a refresh, once for all of them", async () => {
    let room = 0
    server.mockImplementation(after(4, () => algebraIn(`B${++room}`)))
    const all = [receive("m-1")]
    await pass(2)
    all.push(receive("m-2"))
    await pass(1)
    all.push(receive("m-3"))
    await settle(Promise.all(all))

    expect(asked).toEqual([IN_BACKGROUND, IN_BACKGROUND])
    expect(roomsInWidgets()).toEqual(["B1", "B2"])
    // Each message ends with its own refresh.
    expect(secondOf("m-1 finished")).toBe(4)
    expect(secondOf("m-2 finished")).toBe(8)
    expect(secondOf("m-3 finished")).toBe(8)
  })

  it("leaves the time of a later message to a refresh that it shares", async () => {
    // The refresh of a screen takes 14 seconds.
    server.mockImplementationOnce(
      () =>
        new Promise((resolve) =>
          setTimeout(() => resolve(algebraIn("A01")), 14 * SECOND),
        ),
    )
    const ofScreen = syncCalendars()
    const first = receive("m-1", { late: 7 })
    await pass(10)
    server.mockImplementation(after(2, () => algebraIn("B12")))
    const second = receive("m-2")
    await settle(Promise.all([ofScreen, first, second]))

    expect(secondOf("m-1 finished")).toBe(13)
    expect(secondOf("m-2 finished")).toBe(16)
    expect(roomsInWidgets()).toEqual(["B12"])
  })

  it("gives a student who opens the app during the work a whole refresh after it", async () => {
    server.mockImplementation(after(3, () => algebraIn("B12")))
    const message = receive("m-1")
    await pass(1)
    const opened = syncCalendars()
    await settle(Promise.all([message, opened]))

    expect(asked).toEqual([
      IN_BACKGROUND,
      { path: REFRESH, body: { tokens: ["token-cal-1"] } },
      // Only the refresh of a screen brings the activity page up to date.
      expect.objectContaining({ path: "/v1/calendar-logs/search" }),
    ])
    expect(await isPassiveRefreshDue()).toBe(false)
  })

  it("leaves the next opening its refresh", async () => {
    await receive("m-1")
    expect(await isPassiveRefreshDue()).toBe(true)

    server.mockImplementation(after(3, () => algebraIn("B12")))
    const message = receive("m-2")
    await pass(1)
    expect(await isPassiveRefreshDue()).toBe(true)
    await settle(message)
  })

  it("does not wait for the refresh of a screen after its own end, and does nothing then", async () => {
    let answer!: (value: unknown) => void
    server.mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve)),
    )
    const ofScreen = syncCalendars()
    const message = receive("m-1")
    // The one of the screen does not hear the end of its own request here.
    await pass(20)
    await message
    expect(secondOf("m-1 finished")).toBe(20)

    answer(algebraIn("B12"))
    await ofScreen
    await pass(5)
    expect(asked).not.toContainEqual(IN_BACKGROUND)
    expect(mockSetSnapshot).not.toHaveBeenCalled()
  })

  it.each<[string, () => void | Promise<void>]>([
    ["the data is being removed", () => setDataRemoval("running")],
    [
      "the removal of the data was cut",
      () => setString(STORAGE_KEYS.accountLeaving, "erasing"),
    ],
    [
      "the removal was cut after the account was erased",
      () => setString(STORAGE_KEYS.accountLeaving, "removing"),
    ],
    ["the server is being changed", () => setBackendRuntimeReady(false)],
    [
      "the change of server was cut",
      () => {
        mockCapability = "preview"
        writeBackendResetJournal({
          version: 1,
          current: "preprod",
          target: "production",
        })
      },
    ],
    [
      "the timetable of the old app has not come yet",
      () => {
        mockApplicationId = "fr.samuelprak.timecalendar"
      },
    ],
  ])("does nothing while %s", async (_, prepare) => {
    await prepare()
    await receive("m-1")
    expect(asked).toEqual([])
    expect(mockSetSnapshot).not.toHaveBeenCalled()
    expect(steps()).toEqual([
      "handler called",
      "no refresh for now",
      "m-1 finished",
    ])
  })

  it("refreshes on a production build with the rest of a change of server", async () => {
    writeBackendResetJournal({
      version: 1,
      current: "preprod",
      target: "production",
    })
    await receive("m-1")
    expect(roomsInWidgets()).toEqual(["B12"])
  })

  it("gives nothing to the widgets when the student removes the data meanwhile", async () => {
    server.mockImplementation(after(2, () => algebraIn("B12")))
    const message = receive("m-1")
    await pass(1)
    setDataRemoval("running")
    await settle(message)
    expect(mockSetSnapshot).not.toHaveBeenCalled()
  })

  it("leaves the edits of the student waiting", async () => {
    await signIn()
    addTask("algebra", "Read")
    const queue = await readQueue()
    expect(queue).not.toEqual([])

    await receive("m-1")

    expect(await readQueue()).toEqual(queue)
    expect(asked).toEqual([IN_BACKGROUND])
    expect(roomsInWidgets()).toEqual(["B12"])
  })

  it("ends the message when the widgets fail, and when they never answer", async () => {
    mockSetSnapshot.mockRejectedValueOnce(new Error("no widget"))
    await receive("m-1")
    expect(steps().slice(-2)).toEqual(["failed: widgets", "m-1 finished"])

    mockSetSnapshot.mockReturnValueOnce(new Promise(() => undefined))
    await settle(receive("m-2"))
    expect(secondOf("m-2 finished")).toBe(20)
  })

  it("ends the message when the timetable cannot be written, and keeps the old one", async () => {
    database.onExecute = (source) => {
      if (source.startsWith('insert into "calendar_events"'))
        throw new Error("disk full")
    }
    await receive("m-1")
    expect(steps().slice(-2)).toEqual(["failed: event-write", "m-1 finished"])
    database.onExecute = undefined
    expect(roomsInDatabase()).toEqual(["A01"])
  })
})
