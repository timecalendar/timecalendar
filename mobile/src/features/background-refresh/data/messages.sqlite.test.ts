/** @jest-environment ./jest/node-environment.js */
import { setBackgroundMessageHandler } from "@react-native-firebase/messaging"

import { setBackendRuntimeReady } from "@/config/backend-runtime"
import { setDataRemoval } from "@/config/data-removal"
import {
  calendarEvents,
  db,
  legacyMigrationRepository,
  personalEvents,
  userCalendars,
  writeSyncOperations,
} from "@/db"
import {
  remove as removeUserCalendar,
  upsert as upsertUserCalendar,
} from "@/features/calendar-sources/data/user-calendars"
import {
  isPassiveRefreshDue,
  resetCalendarSyncCoordinatorForTests,
  syncCalendars,
} from "@/features/calendar/data/sync/sync"
import { hideClass } from "@/features/class-marks/data"
import { addTask } from "@/features/event-checklists/data"
import { resetWatchForTests } from "@/features/watch/data/send"
import {
  setWidgetSnapshot,
  type WidgetSnapshotV1,
} from "@/features/widgets/data"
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
import { falseWatch, NO_APP } from "@/test-support/false-watch"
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

/** The messages that iOS waits for, each with the number of its delivery. */
const mockDeliveries = new Map<string, { number: number; receivedAt: number }>()
let deliveries = 0
let mockSteps: [step: string, second: number][] = []
/** What iOS learns of each message. */
let mockResults: Record<string, string> = {}
const mockRecord = (step: string) =>
  mockSteps.push([step, Math.round((Date.now() - NOW) / 1000)])
jest.mock("../../../../modules/background-start", () => ({
  recordBackgroundStep: (name: string) => void mockRecord(name),
  getDelivery: (id: string) => mockDeliveries.get(id) ?? null,
  finishDelivery: (number: number, result: string) => {
    for (const [id, delivery] of mockDeliveries) {
      if (delivery.number !== number) continue
      mockDeliveries.delete(id)
      mockRecord(`${id} finished`)
      mockResults[id] = result
    }
  },
}))
const mockSetSnapshot = jest.fn((_json: string) => Promise.resolve())
jest.mock("../../../../modules/schedule-widget", () => ({
  setSnapshot: (json: string) => mockSetSnapshot(json),
}))

jest.mock("@/features/watch/data/native-bridge", () => {
  const { nativeBridge } = jest.requireActual<
    typeof import("@/test-support/false-watch")
  >("@/test-support/false-watch")
  return nativeBridge
})

/** A Monday morning. */
const NOW = Date.parse("2026-10-26T05:00:00.000Z")

const isCalendarEventWrite = (source: string) =>
  /^(?:insert into|update) "calendar_events"/iu.test(source)
const SECOND = 1000

/** The answer of a server that never comes, or a request that does not hear its end. */
const never = () => new Promise<never>(() => undefined)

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
  mockDeliveries.set(messageId, {
    number: ++deliveries,
    receivedAt: Date.now() - late * SECOND,
  })
  const handler = jest.mocked(setBackgroundMessageHandler).mock.lastCall![1]
  await handler({ messageId, data: { action } } as never)
}

/** The clock goes on while the timers of JavaScript stand still: iOS stopped the app. */
const clockAt = (second: number) => jest.setSystemTime(NOW + second * SECOND)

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
/** What the refresh writes beside the classes. */
const nameInDatabase = () => db.select().from(userCalendars).get()?.name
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
  mockDeliveries.clear()
  resetCalendarSyncCoordinatorForTests()
  remove(STORAGE_KEYS.widgetLastPublishedKey)
  listenToBackgroundMessages()
  asked = []
  mockSteps = []
  mockResults = {}
  falseWatch.reset()
  falseWatch.tell(NO_APP)
  resetWatchForTests()
})
afterEach(() => {
  clientOf(db).onExecute = undefined
  setDataRemoval("none")
  setBackendRuntimeReady(true)
  clearBackendResetJournal()
  remove(STORAGE_KEYS.accountLeaving)
  mockApplicationId = "org.example.test"
  mockCapability = "production"
  jest.useRealTimers()
})

const cutRemoval = () => setString(STORAGE_KEYS.accountLeaving, "erasing")
const cutSignOut = () =>
  setString(STORAGE_KEYS.accountLeaving, 'signingOut "sign-in-1"')
const cutServerChange = () => {
  mockCapability = "preview"
  writeBackendResetJournal({
    version: 1,
    current: "preprod",
    target: "production",
  })
}

// The first two: nothing has used the database in this file yet.
it.each<[string, () => void]>([
  ["the removal of the data", cutRemoval],
  ["a sign-out", cutSignOut],
  ["a change of server", cutServerChange],
])("does not touch the database when %s was cut", async (_, cut) => {
  const statements: string[] = []
  const client = clientOf(db)
  client.onExecute = (source) => void statements.push(source)
  cut()
  await settle(receive("m-1"))
  client.onExecute = undefined

  expect(statements).toEqual([])
  expect(steps()).toEqual([
    "handler called",
    "no refresh for now",
    "m-1 finished",
  ])
})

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
        "watch done",
        "m-1 finished",
      ])
      expect(mockResults).toEqual({ "m-1": "newData" })
    },
  )

  describe("with a watch", () => {
    beforeEach(() => falseWatch.tell({ isAppInstalled: true }))
    const roomsOnWatch = () =>
      falseWatch.sent.map(({ document }) => document.events[0]?.location)

    it("gives it the new room too, and the recorder has the revision", async () => {
      await receive("m-1")
      expect(roomsOnWatch()).toEqual(["B12"])
      const { revision } = falseWatch.sent[0]!.document
      expect(revision).toBe(NOW)
      expect(steps()).toContain(
        `watch document ${revision} sent context, 1000 bytes`,
      )
      expect(steps().at(-1)).toBe("m-1 finished")
      expect(steps().join()).not.toMatch(/algebra|B12/)
    })

    it("does not make the widgets wait, and ends in time without an answer", async () => {
      falseWatch.onSend = never
      await settle(receive("m-1"))
      expect(secondOf("widgets done")).toBe(0)
      expect(secondOf("m-1 finished")).toBe(23)
      expect(mockResults).toEqual({ "m-1": "newData" })
    })

    it("gets its document when the widgets never answer", async () => {
      mockSetSnapshot.mockReturnValueOnce(never())
      await settle(receive("m-1"))
      expect(roomsOnWatch()).toEqual(["B12"])
      expect(secondOf("watch done")).toBe(0)
    })

    describe("that iOS does not know yet, in an app without a screen", () => {
      beforeEach(() => falseWatch.tell({ isSettled: false, ...NO_APP }))

      it("gets its first document as soon as iOS knows it", async () => {
        const message = receive("m-1")
        await pass(2)
        expect(secondOf("widgets done")).toBe(0)
        expect(falseWatch.sent).toEqual([])
        falseWatch.tell({ isSettled: true, isAppInstalled: true })
        await settle(message)
        expect(roomsOnWatch()).toEqual(["B12"])
        expect(secondOf("m-1 finished")).toBe(2)
      })

      it("is waited for 3 seconds, then its first state or failure is still heard", async () => {
        await settle(receive("m-1"))
        expect(secondOf("widgets done")).toBe(0)
        expect(secondOf("m-1 finished")).toBe(3)
        expect(falseWatch.sent).toEqual([])
        falseWatch.failLater("WCErrorDomain 7007")
        expect(steps()).toContain("failed: watch context WCErrorDomain 7007")
        falseWatch.tell({ isSettled: true, isAppInstalled: true })
        await pass(0)
        expect(roomsOnWatch()).toEqual(["B12"])
      })

      it("is no watch in the end: the message ends then, and nothing left", async () => {
        const message = receive("m-1")
        await pass(1)
        falseWatch.tell({ isSettled: true })
        await settle(message)
        expect(secondOf("m-1 finished")).toBe(1)
        expect(falseWatch.sent).toEqual([])
      })
    })
  })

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

  it.each<[string, () => unknown]>([
    [
      "says nothing of the classes",
      () => refreshAnswer([], { unsaved: ["token-cal-1"] }),
    ],
    [
      "has only classes that cannot be read",
      () => {
        const answer = algebraIn("B12")
        for (const event of answer.calendars[0]!.events) event.startsAt = "?"
        return answer
      },
    ],
  ])("tells iOS that nothing came when the answer %s", async (_, answer) => {
    server.mockImplementation(async () => answer())
    await receive("m-1")
    expect(roomsInDatabase()).toEqual(["A01"])
    expect(mockSetSnapshot).not.toHaveBeenCalled()
    expect(mockResults).toEqual({ "m-1": "noData" })
  })

  it("reports a name that cannot be written, and gives the classes to the widgets", async () => {
    server.mockImplementation(async () => {
      const answer = algebraIn("B12")
      answer.calendars[0]!.calendar.name = "A new name"
      return answer
    })
    database.onExecute = (source) => {
      if (source.startsWith('update "user_calendars"'))
        throw new Error("disk full")
    }
    await receive("m-1")
    expect(steps()).toContain("failed: name-write")
    expect(nameInDatabase()).toBe("cal-1")
    expect(roomsInDatabase()).toEqual(["B12"])
    expect(roomsInWidgets()).toEqual(["B12"])
    expect(mockResults).toEqual({ "m-1": "newData" })
  })

  it("ends only its own delivery when the same message comes twice", async () => {
    server.mockImplementation(after(4, () => algebraIn("B12")))
    const first = receive("m-1")
    await pass(2)
    const second = receive("m-1")
    await settle(Promise.all([first, second]))
    expect(secondOf("m-1 finished")).toBe(8)
  })

  it("does nothing for another message", async () => {
    await receive("m-1", { action: "something_else" })
    expect(asked).toEqual([])
    expect(steps()).toEqual(["handler called", "m-1 finished"])
    expect(mockResults).toEqual({ "m-1": "noData" })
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
    expect(mockResults).toEqual({ "m-1": "failed" })
  })

  it("gives up a request after 10 seconds", async () => {
    server.mockImplementation(after(15, () => algebraIn("B12")))
    await settle(receive("m-1"))
    expect(secondOf("m-1 finished")).toBe(10)
    expect(roomsInDatabase()).toEqual(["A01"])
  })

  it("gives up a request that does not hear its end, and writes nothing of it", async () => {
    server.mockImplementationOnce(
      () =>
        new Promise((resolve) =>
          setTimeout(() => resolve(algebraIn("B12")), 11 * SECOND),
        ),
    )
    await settle(receive("m-1"))
    expect(secondOf("m-1 finished")).toBe(10)
    expect(roomsInDatabase()).toEqual(["A01"])
    expect(mockSetSnapshot).not.toHaveBeenCalled()
  })

  it.each<[string, () => Promise<unknown>]>([
    ["the next message", () => receive("m-2")],
    ["a student who opens the app", () => syncCalendars()],
  ])("refreshes for %s after a request that never ends", async (_, next) => {
    server.mockImplementationOnce(never)
    await settle(receive("m-1"))
    await settle(next())
    expect(roomsInDatabase()).toEqual(["B12"])
  })

  it("asks for nothing when the time passed while it read the calendars", async () => {
    database.onExecute = (source) => {
      if (
        steps().includes("refresh asked") &&
        source.includes("user_calendars")
      )
        clockAt(26)
    }
    await settle(receive("m-1"))
    expect(asked).toEqual([])
    expect(mockResults).toEqual({ "m-1": "failed" })
  })

  it("writes nothing of an answer that came after the end of its request, before the timer ran", async () => {
    server.mockImplementation(async () => {
      clockAt(12)
      return algebraIn("B12")
    })
    await settle(receive("m-1"))
    expect(roomsInDatabase()).toEqual(["A01"])
    expect(mockResults).toEqual({ "m-1": "failed" })
  })

  describe("when the check of the journals is slow", () => {
    /** Moves the clock during one of the checks that follow the answer. */
    const slowCheck = (which: number, second: number) => {
      mockApplicationId = "fr.samuelprak.timecalendar"
      let hasAnswered = false
      let checks = 0
      jest.spyOn(legacyMigrationRepository, "getRun").mockImplementation(() => {
        if (hasAnswered && ++checks === which) clockAt(second)
        return { state: "SETTLED_SUCCESS" } as never
      })
      server.mockImplementation(async () => {
        hasAnswered = true
        const answer = algebraIn("B12")
        answer.calendars[0]!.calendar.name = "A new name"
        return answer
      })
    }
    afterEach(() => jest.restoreAllMocks())

    it("does not begin to write the classes after the time", async () => {
      slowCheck(1, 21)
      await settle(receive("m-1"))
      expect(roomsInDatabase()).toEqual(["A01"])
      expect(mockResults).toEqual({ "m-1": "failed" })
    })

    it.each([2, 3])(
      "does not begin to write the names after the time, at check %d",
      async (which) => {
        slowCheck(which, 21)
        await settle(receive("m-1"))
        expect(roomsInDatabase()).toEqual(["B12"])
        expect(nameInDatabase()).toBe("cal-1")
        expect(roomsInWidgets()).toEqual(["B12"])
        expect(mockResults).toEqual({ "m-1": "newData" })
      },
    )

    it("fails a message whose time passed before the write, and not a later one", async () => {
      server.mockImplementationOnce(after(1, () => algebraIn("A01")))
      const ofScreen = syncCalendars()
      const messages = [receive("m-1", { late: 2 }), receive("m-2")]
      slowCheck(1, 19)
      await settle(Promise.all([ofScreen, ...messages]))
      expect(roomsInDatabase()).toEqual(["B12"])
      expect(roomsInWidgets()).toEqual(["B12"])
      expect(mockResults).toEqual({ "m-1": "failed", "m-2": "newData" })
    })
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
    expect(mockResults).toEqual({ "m-1": "failed" })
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

  it("gives nothing to the widgets for a message that is over, when the refresh is not its own", async () => {
    // Two refreshes of a screen: the message shares the second one.
    server.mockImplementation(after(8, () => algebraIn("B12")))
    const first = syncCalendars()
    const message = receive("m-1", { late: 10 })
    const second = syncCalendars({ freshAfterCurrent: true })
    await settle(Promise.all([first, message, second]))

    expect(secondOf("m-1 finished")).toBe(10)
    expect(mockResults).toEqual({ "m-1": "failed" })
    expect(roomsInDatabase()).toEqual(["B12"])
    expect(mockSetSnapshot).not.toHaveBeenCalled()
  })

  it("lets classes that came in time reach the widgets until iOS ends the message", async () => {
    server.mockImplementation(after(8, () => algebraIn("B12")))
    mockSetSnapshot.mockImplementationOnce(
      () => new Promise((resolve) => setTimeout(resolve, 3 * SECOND)),
    )
    await settle(receive("m-1", { late: 11 }))
    expect(secondOf("widgets done")).toBe(11)
    expect(secondOf("m-1 finished")).toBe(11)
    expect(mockResults).toEqual({ "m-1": "newData" })
  })

  it("gives them to the widgets when writing them took the last seconds", async () => {
    database.onExecute = (source) => {
      if (isCalendarEventWrite(source)) clockAt(22)
    }
    await settle(receive("m-1"))
    expect(roomsInWidgets()).toEqual(["B12"])
    expect(mockResults).toEqual({ "m-1": "newData" })
  })

  it("does not read the summary after iOS ended the message", async () => {
    database.onExecute = (source) => {
      if (isCalendarEventWrite(source)) clockAt(24)
    }
    await settle(receive("m-1"))
    expect(roomsInDatabase()).toEqual(["B12"])
    expect(steps()).not.toContain("summary read")
    expect(steps()).toContain("failed: deadline")
    expect(mockSetSnapshot).not.toHaveBeenCalled()
  })

  it("does not give a summary that took until iOS ended the message", async () => {
    database.onExecute = (source) => {
      if (steps().includes("refresh events-ready") && /^select/iu.test(source))
        clockAt(24)
    }
    await settle(receive("m-1"))
    expect(mockSetSnapshot).not.toHaveBeenCalled()
    expect(steps()).toContain("failed: deadline")
  })

  it("gives the summary for a later message when iOS ended the first one", async () => {
    server.mockImplementationOnce(after(1, () => algebraIn("A01")))
    const ofScreen = syncCalendars()
    const messages = [receive("m-1", { late: 3 }), receive("m-2")]
    await pass(0)
    database.onExecute = (source) => {
      if (asked.length > 1 && isCalendarEventWrite(source)) clockAt(21)
    }
    await settle(Promise.all([ofScreen, ...messages]))
    expect(roomsInWidgets()).toEqual(["B12"])
    expect(secondOf("widgets done")).toBe(21)
  })

  it("gives nothing to the widgets when iOS stopped the app until a screen refreshed", async () => {
    server.mockImplementation(after(4, () => algebraIn("B12")))
    const first = syncCalendars()
    const message = receive("m-1")
    const second = syncCalendars({ freshAfterCurrent: true })
    await pass(6)
    // The clocks of JavaScript stand still meanwhile.
    clockAt(60)
    await pass(2)
    await settle(Promise.all([first, message, second]))
    expect(mockSetSnapshot).not.toHaveBeenCalled()
    expect(mockResults).toEqual({ "m-1": "failed" })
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
    ["the removal of the data was cut", cutRemoval],
    ["a sign-out was cut", cutSignOut],
    [
      "the removal was cut after the account was erased",
      () => setString(STORAGE_KEYS.accountLeaving, "removing"),
    ],
    ["the server is being changed", () => setBackendRuntimeReady(false)],
    ["the change of server was cut", cutServerChange],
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
    expect(mockResults).toEqual({ "m-1": "noData" })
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

  describe.each<[string, () => void]>([
    ["a removal of the data", () => setDataRemoval("running")],
    ["a sign-out", cutSignOut],
    ["a change of server", () => setBackendRuntimeReady(false)],
  ])("when %s begins", (_, begin) => {
    const beginAtTheFirstClass = () => {
      database.onExecute = (source) => {
        if (isCalendarEventWrite(source)) begin()
      }
    }

    it("during the request: writes nothing", async () => {
      server.mockImplementation(after(2, () => algebraIn("B12")))
      const message = receive("m-1")
      await pass(1)
      begin()
      await settle(message)
      expect(asked).toEqual([IN_BACKGROUND])
      expect(roomsInDatabase()).toEqual(["A01"])
      expect(mockSetSnapshot).not.toHaveBeenCalled()
    })

    it("behind another refresh: asks for nothing", async () => {
      server.mockImplementation(after(2, () => algebraIn("B12")))
      const first = receive("m-1")
      await pass(1)
      const second = receive("m-2")
      beginAtTheFirstClass()
      await settle(Promise.all([first, second]))
      expect(asked).toEqual([IN_BACKGROUND])
    })

    it("while the classes are written: ends them, and writes nothing after", async () => {
      server.mockImplementation(async () => {
        const answer = algebraIn("B12")
        answer.calendars[0]!.calendar.name = "A new name"
        return answer
      })
      beginAtTheFirstClass()
      await receive("m-1")
      expect(roomsInDatabase()).toEqual(["B12"])
      expect(nameInDatabase()).toBe("cal-1")
      expect(mockSetSnapshot).not.toHaveBeenCalled()
    })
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
    expect(steps()).toContain("failed: widgets")
    expect(steps().at(-1)).toBe("m-1 finished")

    mockSetSnapshot.mockReturnValueOnce(new Promise(() => undefined))
    await settle(receive("m-2"))
    expect(secondOf("m-2 finished")).toBe(23)
  })

  it("ends the message when the timetable cannot be written, and keeps the old one", async () => {
    database.onExecute = (source) => {
      if (isCalendarEventWrite(source)) throw new Error("disk full")
    }
    await receive("m-1")
    expect(steps().slice(-2)).toEqual(["failed: event-write", "m-1 finished"])
    database.onExecute = undefined
    expect(roomsInDatabase()).toEqual(["A01"])
  })

  describe("conditional ETag 304 safety and rolling background snapshots", () => {
    it("invalidates ETag when calendar B is removed and re-added while calendar A still has rows", async () => {
      const etag = '"etag-ab"'
      const seenIfNoneMatch: (string | null)[] = []
      const twoCalAnswer = refreshAnswer([
        {
          calendar: { id: "cal-1", token: "token-cal-1", name: "cal-1" },
          events: [
            {
              type: "cm",
              color: "#1E88E5",
              groupColor: "#0D47A1",
              uid: "a-class",
              title: "Algebra",
              startsAt: "2026-10-26T10:00:00.000Z",
              endsAt: "2026-10-26T11:00:00.000Z",
              location: "A01",
              allDay: false,
              description: null,
              teachers: [],
              tags: [],
              fields: { canceled: false },
              exportedAt: "2026-10-26T04:00:00.000Z",
            },
          ],
        },
        {
          calendar: { id: "cal-2", token: "token-cal-2", name: "cal-2" },
          events: [
            {
              type: "cm",
              color: "#1E88E5",
              groupColor: "#0D47A1",
              uid: "b-class",
              title: "Physics",
              startsAt: "2026-10-26T12:00:00.000Z",
              endsAt: "2026-10-26T13:00:00.000Z",
              location: "B02",
              allDay: false,
              description: null,
              teachers: [],
              tags: [],
              fields: { canceled: false },
              exportedAt: "2026-10-26T04:00:00.000Z",
            },
          ],
        },
      ])

      global.fetch = (async (url: string, init: RequestInit) => {
        if (new URL(url).pathname !== REFRESH) {
          return {
            status: 200,
            headers: new Headers(),
            text: () => Promise.resolve(JSON.stringify({ items: [] })),
          }
        }
        const headers = new Headers(init.headers)
        const inm = headers.get("if-none-match")
        seenIfNoneMatch.push(inm)
        if (inm === etag) {
          return {
            status: 304,
            headers: new Headers({ etag }),
            text: () => Promise.resolve(""),
          }
        }
        return {
          status: 200,
          headers: new Headers({ etag }),
          text: () => Promise.resolve(JSON.stringify(twoCalAnswer)),
        }
      }) as never

      insertCalendars("cal-2")
      await syncCalendars()
      expect(
        db
          .select({ id: calendarEvents.userCalendarId })
          .from(calendarEvents)
          .all()
          .map((row) => row.id)
          .sort(),
      ).toEqual(["cal-1", "cal-2"])

      // Remove calendar B (deletes B's rows while A keeps its rows) and re-add B with the same id+token.
      await removeUserCalendar("cal-2")
      await upsertUserCalendar({
        id: "cal-2",
        token: "token-cal-2",
        name: "cal-2",
        schoolName: undefined,
        schoolId: undefined,
        lastUpdatedAt: new Date(NOW),
        createdAt: new Date(NOW),
        visible: true,
      })

      // Next sync MUST NOT send If-None-Match (which would get 304 and leave B permanently empty).
      await syncCalendars()
      expect(seenIfNoneMatch).toEqual([null, null])
      expect(
        db
          .select({ id: calendarEvents.userCalendarId })
          .from(calendarEvents)
          .all()
          .map((row) => row.id)
          .sort(),
      ).toEqual(["cal-1", "cal-2"])
    })

    it("invalidates ETag on putBack() so restored calendars re-sync unconditionally", async () => {
      const etag = '"etag-putback"'
      const seenIfNoneMatch: (string | null)[] = []

      global.fetch = (async (url: string, init: RequestInit) => {
        if (new URL(url).pathname !== REFRESH) {
          return {
            status: 200,
            headers: new Headers(),
            text: () => Promise.resolve(JSON.stringify({ items: [] })),
          }
        }
        const headers = new Headers(init.headers)
        const inm = headers.get("if-none-match")
        seenIfNoneMatch.push(inm)
        if (inm === etag) {
          return {
            status: 304,
            headers: new Headers({ etag }),
            text: () => Promise.resolve(""),
          }
        }
        return {
          status: 200,
          headers: new Headers({ etag }),
          text: () => Promise.resolve(JSON.stringify(algebraIn("B12"))),
        }
      }) as never

      // Set aside snapshot with room A01, then sync to B12 (saving ETag).
      writeSyncOperations([
        { do: "setAside", savedAt: new Date(NOW).toISOString() },
      ])
      await syncCalendars()
      expect(roomsInDatabase()).toEqual(["B12"])

      // Restore the older set-aside copy (room A01).
      writeSyncOperations([{ do: "putBack" }])
      expect(roomsInDatabase()).toEqual(["A01"])

      // Next sync MUST omit If-None-Match and fetch B12 instead of keeping A01 via 304.
      await syncCalendars()
      expect(seenIfNoneMatch).toEqual([null, null])
      expect(roomsInDatabase()).toEqual(["B12"])
    })

    it("rebuilds 7-day widget and watch snapshots on background 304 when the date rolls forward, and suppresses identical ones", async () => {
      const etag = '"etag-rolling"'
      const rollingAnswer = refreshAnswer([
        {
          calendar: { id: "cal-1", token: "token-cal-1", name: "cal-1" },
          events: [
            {
              type: "cm",
              color: "#1E88E5",
              groupColor: "#0D47A1",
              uid: "day-1-class",
              title: "Day 1",
              startsAt: "2026-10-26T10:00:00.000Z",
              endsAt: "2026-10-26T11:00:00.000Z",
              location: "R1",
              allDay: false,
              description: null,
              teachers: [],
              tags: [],
              fields: { canceled: false },
              exportedAt: "2026-10-26T04:00:00.000Z",
            },
            {
              type: "cm",
              color: "#1E88E5",
              groupColor: "#0D47A1",
              uid: "day-8-class",
              title: "Day 8",
              // 7 days + 5 hours after NOW (outside Day 1's 7-day widget horizon, inside Day 2's).
              startsAt: "2026-11-02T10:00:00.000Z",
              endsAt: "2026-11-02T11:00:00.000Z",
              location: "R8",
              allDay: false,
              description: null,
              teachers: [],
              tags: [],
              fields: { canceled: false },
              exportedAt: "2026-10-26T04:00:00.000Z",
            },
          ],
        },
      ])

      const seenStatuses: number[] = []
      global.fetch = (async (url: string, init: RequestInit) => {
        if (new URL(url).pathname !== REFRESH) {
          return {
            status: 200,
            headers: new Headers(),
            text: () => Promise.resolve(JSON.stringify({ items: [] })),
          }
        }
        const headers = new Headers(init.headers)
        if (headers.get("if-none-match") === etag) {
          seenStatuses.push(304)
          return {
            status: 304,
            headers: new Headers({ etag }),
            text: () => Promise.resolve(""),
          }
        }
        seenStatuses.push(200)
        return {
          status: 200,
          headers: new Headers({ etag }),
          text: () => Promise.resolve(JSON.stringify(rollingAnswer)),
        }
      }) as never

      falseWatch.tell({ isAppInstalled: true })
      // Seed SQLite + ETag with Day 1 and Day 8 classes.
      await syncCalendars()

      // 1. Background push on Day 1 gets 304 -> builds initial Day 1 widget & watch snapshot.
      await receive("m-day1-a")
      expect(seenStatuses).toEqual([200, 304])
      expect(mockSetSnapshot).toHaveBeenCalledTimes(1)
      expect(
        (
          JSON.parse(mockSetSnapshot.mock.calls[0]![0]) as WidgetSnapshotV1
        ).events.map((e) => e.uid),
      ).toEqual(["day-1-class"])
      expect(falseWatch.sent).toHaveLength(1)
      expect(mockResults["m-day1-a"]).toBe("newData")

      // 2. Second background push 1 hour later on Day 1 gets 304 -> identical widget & watch content -> suppressed!
      jest.setSystemTime(NOW + 60 * 60 * 1000)
      await receive("m-day1-b")
      expect(seenStatuses).toEqual([200, 304, 304])
      expect(mockSetSnapshot).toHaveBeenCalledTimes(1)
      expect(falseWatch.sent).toHaveLength(1)
      expect(mockResults["m-day1-b"]).toBe("noData")

      // 3. Next day (Day 2, +24h): server STILL returns 304, but rolling 7-day window now includes Day 8!
      jest.setSystemTime(NOW + 24 * 60 * 60 * 1000)
      await receive("m-day2")
      expect(seenStatuses).toEqual([200, 304, 304, 304])
      expect(mockSetSnapshot).toHaveBeenCalledTimes(2)
      expect(
        (
          JSON.parse(mockSetSnapshot.mock.calls[1]![0]) as WidgetSnapshotV1
        ).events.map((e) => e.uid),
      ).toEqual(["day-8-class"])
      expect(falseWatch.sent).toHaveLength(2)
      expect(mockResults["m-day2"]).toBe("newData")
    })

    it("updates shared widget dedup key on foreground writes so background refresh does not skip returning to an earlier room", async () => {
      // 1. Background refresh publishes room A01.
      server.mockImplementation(async () => algebraIn("A01"))
      await receive("m-bg-a")
      expect(roomsInWidgets()).toEqual(["A01"])

      // 2. Foreground publishes room B99 through native-bridge setWidgetSnapshot.
      const fgSnapshot: WidgetSnapshotV1 = {
        ...(JSON.parse(mockSetSnapshot.mock.calls[0]![0]) as WidgetSnapshotV1),
        generatedAt: NOW + 1_000,
        events: [
          {
            ...(
              JSON.parse(mockSetSnapshot.mock.calls[0]![0]) as WidgetSnapshotV1
            ).events[0]!,
            location: "B99",
          },
        ],
      }
      await setWidgetSnapshot(JSON.stringify(fgSnapshot))
      expect(roomsInWidgets()).toEqual(["A01", "B99"])

      // 3. Background refresh sees room A01 again -> must NOT think A01 is still displayed!
      server.mockImplementation(async () => algebraIn("A01"))
      await receive("m-bg-a-again")
      expect(roomsInWidgets()).toEqual(["A01", "B99", "A01"])
    })

    it("rebuilds rolling widget snapshot on background 304 even when cached response has empty received (unsaved calendars) and SQLite has personal events", async () => {
      const etag = '"etag-unsaved"'
      const unsavedAnswer = refreshAnswer([], { unsaved: ["token-cal-1"] })
      const seenStatuses: number[] = []
      global.fetch = (async (url: string, init: RequestInit) => {
        if (new URL(url).pathname !== REFRESH) {
          return {
            status: 200,
            headers: new Headers(),
            text: () => Promise.resolve(JSON.stringify({ items: [] })),
          }
        }
        const headers = new Headers(init.headers)
        if (headers.get("if-none-match") === etag) {
          seenStatuses.push(304)
          return {
            status: 304,
            headers: new Headers({ etag }),
            text: () => Promise.resolve(""),
          }
        }
        seenStatuses.push(200)
        return {
          status: 200,
          headers: new Headers({ etag }),
          text: () => Promise.resolve(JSON.stringify(unsavedAnswer)),
        }
      }) as never

      // Remove synced classes and add a personal event on Day 8 (outside Day 1's 7-day window, inside Day 2's).
      db.delete(calendarEvents).run()
      db.insert(personalEvents)
        .values({
          uid: "personal-day-8",
          title: "Doctor",
          color: "#1E88E5",
          startsAt: "2026-11-02T10:00:00.000Z",
          endsAt: "2026-11-02T11:00:00.000Z",
          exportedAt: "2026-10-26T04:00:00.000Z",
        })
        .run()

      // Seed ETag with an unsaved-only response (received.size === 0).
      await syncCalendars()

      // Day 1 background 304: publishes empty Day 1..7 window.
      await receive("m-personal-day1")
      expect(seenStatuses).toEqual([200, 304])
      expect(mockSetSnapshot).toHaveBeenCalledTimes(1)
      expect(
        (JSON.parse(mockSetSnapshot.mock.calls[0]![0]) as WidgetSnapshotV1)
          .events,
      ).toEqual([])

      // Day 2 background 304 (still received.size === 0!): rolling window advances and includes personal-day-8!
      jest.setSystemTime(NOW + 24 * 60 * 60 * 1000)
      await receive("m-personal-day2")
      expect(seenStatuses).toEqual([200, 304, 304])
      expect(mockSetSnapshot).toHaveBeenCalledTimes(2)
      expect(
        (
          JSON.parse(mockSetSnapshot.mock.calls[1]![0]) as WidgetSnapshotV1
        ).events.map((e) => e.uid),
      ).toEqual(["personal-day-8"])
      expect(mockResults["m-personal-day2"]).toBe("newData")
    })
  })
})
