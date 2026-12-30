/** @jest-environment ./jest/node-environment.js */
import { setBackendRuntimeReady } from "@/config/backend-runtime"
import { setDataRemoval } from "@/config/data-removal"
import type { CalendarEvent } from "@/features/calendar/data"
import type { SharedTimetableSnapshot } from "@/features/widgets/data"
import { recordUnknownError } from "@/firebase"
import {
  clearBackendBoundStorage,
  getString,
  remove,
  setString,
  STORAGE_KEYS,
} from "@/storage"
import { falseWatch, NO_APP } from "@/test-support/false-watch"
import { usePlatform } from "@/test-support/platform"
import { expectWatchDocument } from "@/test-support/watch-document"

import type { WatchTimetable } from "./build-document"
import { resetWatchFailuresForTests } from "./failures"
import {
  clearWatch,
  followWatch,
  resetWatchForTests,
  updateWatch,
  updateWatchForMessage,
} from "./send"

// The rules of sending, with a false watch and a timetable in memory.

jest.mock("./native-bridge", () => {
  const { nativeBridge } = jest.requireActual<
    typeof import("@/test-support/false-watch")
  >("@/test-support/false-watch")
  return nativeBridge
})
let mockTimetable: Omit<WatchTimetable, "now">
const mockRead = jest.fn(
  (now: Date, _snapshot?: SharedTimetableSnapshot): WatchTimetable => ({
    ...mockTimetable,
    now,
  }),
)
jest.mock("./read-timetable", () => ({
  readWatchTimetable: (now: Date, snapshot?: SharedTimetableSnapshot) =>
    mockRead(now, snapshot),
  readLanguageAndZone: () => ({ locale: "fr", timeZone: "Europe/Paris" }),
}))
let mockSteps: string[] = []
jest.mock("@/features/background-refresh/data/native-bridge", () => ({
  recordBackgroundStep: (name: string) => void mockSteps.push(name),
}))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** A Monday, 7:00 in Paris. */
const NOW = Date.parse("2026-12-14T06:00:00.000Z")

/** A class of an hour, that many hours after `NOW`. */
const lesson = (uid: string, hours: number, rest = {}): CalendarEvent => ({
  version: 1,
  identity: { source: "synced", uid },
  id: uid,
  title: uid,
  color: "#112233",
  location: "B12",
  description: undefined,
  teachers: [],
  tags: [],
  canceled: false,
  userCalendarId: "cal-1",
  kind: "timed",
  allDay: false,
  startsAt: new Date(NOW + hours * HOUR),
  endsAt: new Date(NOW + (hours + 1) * HOUR),
  ...rest,
})

const setEvents = (...events: CalendarEvent[]) => {
  mockTimetable = { ...mockTimetable, events }
}
const setAge = (lastUpdatedAt: number) => {
  const calendar = {
    id: "cal-1",
    visible: true,
    lastUpdatedAt: new Date(lastUpdatedAt),
  }
  mockTimetable = { ...mockTimetable, calendars: [calendar] }
}

const documents = () => falseWatch.sent.map(({ document }) => document)
const revisions = () => documents().map(({ revision }) => revision)
const uids = () =>
  documents()
    .at(-1)
    ?.events.map(({ uid }) => uid)
const wakes = () => falseWatch.sent.map(({ wakesFace }) => wakesFace)
const reported = () =>
  jest
    .mocked(recordUnknownError)
    .mock.calls.map(([error]) => (error as Error).message)

/** The app stops and starts again: only what is on the disk stays. */
const restart = () => resetWatchForTests()
/** What was started without a wait. */
const settle = () => jest.advanceTimersByTimeAsync(0)

beforeEach(() => {
  jest.useFakeTimers({ now: NOW })
  for (const key of Object.values(STORAGE_KEYS)) remove(key)
  falseWatch.reset()
  resetWatchForTests()
  resetWatchFailuresForTests()
  jest.mocked(recordUnknownError).mockClear()
  mockRead.mockReset()
  mockRead.mockImplementation((now: Date): WatchTimetable => ({
    ...mockTimetable,
    now,
  }))
  mockSteps = []
  mockTimetable = {
    locale: "fr",
    timeZone: "Europe/Paris",
    calendars: [],
    events: [],
    checklistProgress: new Map(),
    examUids: new Set(),
  }
  setAge(NOW - HOUR)
  setEvents(lesson("algebra", 2), lesson("physics", 4))
})
afterEach(() => {
  setDataRemoval("none")
  setBackendRuntimeReady(true)
  jest.useRealTimers()
})

describe("without a watch that has the app", () => {
  it.each([
    ["no watch", { ...NO_APP, isPaired: false }],
    ["a watch without the app", NO_APP],
    ["a watch that iOS does not know yet", { isSettled: false, ...NO_APP }],
  ])("%s: nothing is read, computed or sent", async (_, state) => {
    falseWatch.tell(state)
    await updateWatch()
    expect(mockRead).not.toHaveBeenCalled()
    expect(falseWatch.sent).toEqual([])
    expect(getString(STORAGE_KEYS.watchLastRevision)).toBeUndefined()
  })

  it("the last document is not even read", async () => {
    await updateWatch()
    falseWatch.tell(NO_APP)
    const parse = jest.spyOn(JSON, "parse")
    await updateWatch()
    expect(parse).not.toHaveBeenCalled()
    parse.mockRestore()
  })

  describe("on Android", () => {
    usePlatform("android")
    it("nobody even asks for a watch", async () => {
      followWatch()
      await updateWatch()
      clearWatch()
      expect(falseWatch).toMatchObject({ questions: 0, sent: [] })
      expect(falseWatch.listeners()).toBe(0)
    })
  })
})

describe("a change", () => {
  it("leaves as one whole document, and the recorder has its revision", async () => {
    await updateWatch()
    expect(falseWatch.sent).toHaveLength(1)
    expectWatchDocument(documents()[0]!)
    expect(documents()[0]).toMatchObject({ revision: NOW, state: "ready" })
    expect(uids()).toEqual(["algebra", "physics"])
    expect(mockSteps).toEqual([
      `watch document ${NOW} sent context, 1000 bytes`,
    ])

    setEvents(lesson("algebra", 3))
    jest.setSystemTime(NOW + MINUTE)
    await updateWatch()
    expect(revisions()).toEqual([NOW, NOW + MINUTE])
    expect(uids()).toEqual(["algebra"])
  })

  it("of nothing sends nothing, after a restart too", async () => {
    await updateWatch()
    await updateWatch()
    restart()
    await updateWatch()
    expect(falseWatch.sent).toHaveLength(1)
  })

  it("is not a class that ended", async () => {
    await updateWatch()
    jest.setSystemTime(NOW + 3 * HOUR + MINUTE)
    await updateWatch()
    expect(falseWatch.sent).toHaveLength(1)
  })

  it("is a new day, that the document covers", async () => {
    await updateWatch()
    jest.setSystemTime(NOW + DAY)
    setEvents()
    await updateWatch()
    expect(documents().map(({ through }) => through)).toEqual([
      "2026-12-27T23:00:00.000Z",
      "2026-12-28T23:00:00.000Z",
    ])
  })

  it("is an age that moved by an hour, and not by less", async () => {
    await updateWatch()
    setAge(NOW - MINUTE)
    await updateWatch()
    expect(falseWatch.sent).toHaveLength(1)
    setAge(NOW)
    await updateWatch()
    expect(falseWatch.sent).toHaveLength(2)
  })

  it.each([
    ["the language", { locale: "en" as const }],
    ["the time zone", { timeZone: "America/Montreal" }],
  ])("is %s", async (_, change) => {
    await updateWatch()
    mockTimetable = { ...mockTimetable, ...change }
    await updateWatch()
    expect(documents()).toHaveLength(2)
    expect(documents()[1]).toMatchObject(change)
  })

  it("during a sending leaves after it, once, with the last classes", async () => {
    falseWatch.onSend = () => {
      falseWatch.onSend = undefined
      setEvents(lesson("english", 1))
      void updateWatch()
      setEvents(lesson("history", 1))
      void updateWatch()
    }
    await updateWatch()
    expect(falseWatch.sent).toHaveLength(2)
    expect(uids()).toEqual(["history"])
  })
})

describe("the revision", () => {
  it("grows when the clock goes back", async () => {
    await updateWatch()
    jest.setSystemTime(NOW - DAY)
    setEvents(lesson("algebra", 3))
    await updateWatch()
    expect(revisions()).toEqual([NOW, NOW + 1])
  })

  it("is higher than the one of a watch that is ahead, and the document leaves again", async () => {
    await updateWatch()
    const ahead = NOW + 400 * DAY
    falseWatch.tell({ keptRevision: ahead })
    await updateWatch()
    expect(revisions()).toEqual([NOW, ahead + 1])
    // It holds this one now.
    await updateWatch()
    expect(falseWatch.sent).toHaveLength(2)
  })

  it("is saved before the document leaves", async () => {
    let saved: string | undefined
    falseWatch.onSend = () => {
      saved = getString(STORAGE_KEYS.watchLastRevision)
    }
    await updateWatch()
    expect(saved).toBe(String(NOW))
  })

  it("is a new one after a stop of the app between the revision and the document", async () => {
    await updateWatch()
    // The change of a moment ago took it, and the app stopped.
    const taken = NOW + MINUTE
    setString(STORAGE_KEYS.watchLastRevision, String(taken))
    falseWatch.state.keptRevision = null
    restart()
    await updateWatch()
    expect(revisions()).toEqual([NOW, taken + 1])
    await updateWatch()
    expect(falseWatch.sent).toHaveLength(2)
  })

  it("starts from the clock when the saved one cannot be read", async () => {
    setString(STORAGE_KEYS.watchLastRevision, "nonsense")
    setString(STORAGE_KEYS.watchLastSent, "nonsense")
    await updateWatch()
    expect(revisions()).toEqual([NOW])
  })
})

describe("a watch that does not hold the last document", () => {
  it.each([
    ["an older one", NOW - DAY],
    ["none", null],
  ])(
    "gets the same again at the next occasion, for %s",
    async (_, keptRevision) => {
      falseWatch.isStoring = false
      falseWatch.state.keptRevision = keptRevision
      await updateWatch()
      // It has a moment to answer, and nobody waits with a timer.
      await updateWatch()
      expect(falseWatch.sent).toHaveLength(1)
      expect(jest.getTimerCount()).toBe(0)

      jest.setSystemTime(NOW + 2 * MINUTE)
      await updateWatch()
      expect(falseWatch.sent).toHaveLength(2)
      expect(documents()[1]).toEqual(documents()[0])
      expect(wakes()).toEqual([true, false])

      falseWatch.isStoring = true
      jest.setSystemTime(NOW + 4 * MINUTE)
      await updateWatch()
      jest.setSystemTime(NOW + 6 * MINUTE)
      await updateWatch()
      expect(falseWatch.sent).toHaveLength(3)
    },
  )

  it("gets it again when the clock went back, without the hours to wait", async () => {
    falseWatch.isStoring = false
    await updateWatch()
    jest.setSystemTime(NOW - 3 * HOUR)
    await updateWatch()
    expect(falseWatch.sent).toHaveLength(2)
  })

  it("does not make the phone answer by itself", async () => {
    followWatch()
    falseWatch.isStoring = false
    await updateWatch()
    jest.setSystemTime(NOW + 2 * MINUTE)
    falseWatch.tell({ keptRevision: NOW - DAY })
    falseWatch.tell({ isReachable: false })
    await settle()
    expect(falseWatch.sent).toHaveLength(1)
  })
})

describe("iOS tells that the watch changed", () => {
  it("the app is installed: the document leaves at once, and wakes the face", async () => {
    falseWatch.tell(NO_APP)
    followWatch()
    await updateWatch()
    falseWatch.tell({ isAppInstalled: true, isWidgetOnFace: true })
    await settle()
    expect(falseWatch.sent).toHaveLength(1)
    expect(wakes()).toEqual([true])
  })

  it("another watch, which holds nothing, gets the same document at once", async () => {
    followWatch()
    await updateWatch()
    falseWatch.tell({ isSettled: false, ...NO_APP, keptRevision: null })
    await settle()
    expect(falseWatch.sent).toHaveLength(1)
    falseWatch.tell({ isSettled: true, isAppInstalled: true })
    await settle()
    expect(documents()).toHaveLength(2)
    expect(documents()[1]).toEqual(documents()[0])
    expect(wakes()).toEqual([true, true])
  })

  it("another watch, which holds an older one, gets the same document at once", async () => {
    followWatch()
    await updateWatch()
    falseWatch.tell({ isSettled: false, ...NO_APP, keptRevision: null })
    falseWatch.tell({
      isSettled: true,
      isAppInstalled: true,
      keptRevision: NOW - DAY,
    })
    await settle()
    expect(revisions()).toEqual([NOW, NOW])
    expect(wakes()).toEqual([true, true])
    // It is the watch of the student now.
    falseWatch.tell({ isReachable: false })
    await settle()
    expect(falseWatch.sent).toHaveLength(2)
  })

  it("the watch is known, a moment after the start", async () => {
    falseWatch.tell({ isSettled: false, ...NO_APP })
    followWatch()
    await updateWatch()
    expect(falseWatch.sent).toEqual([])
    falseWatch.tell({ isSettled: true, isAppInstalled: true })
    await settle()
    expect(falseWatch.sent).toHaveLength(1)
  })

  it("a watch is ahead: one answer between two occasions, not one each time", async () => {
    followWatch()
    await updateWatch()
    falseWatch.isStoring = false
    for (let turn = 1; turn <= 5; turn += 1) {
      falseWatch.tell({ keptRevision: NOW + turn * DAY })
      await settle()
    }
    expect(revisions()).toEqual([NOW, NOW + DAY + 1])
    // The next occasion repairs the rest.
    await updateWatch()
    expect(revisions().at(-1)).toBe(NOW + 5 * DAY + 1)
  })

  it.each<[string, () => void]>([
    [
      "the first state",
      () => {
        restart()
        followWatch()
        falseWatch.tell({ isReachable: false })
      },
    ],
    [
      "a new watch",
      () => {
        falseWatch.tell(NO_APP)
        falseWatch.tell({ isAppInstalled: true })
      },
    ],
  ])(
    "%s does not use up the answer to a watch that is ahead",
    async (_, change) => {
      followWatch()
      await updateWatch()
      change()
      await settle()
      falseWatch.tell({ keptRevision: NOW + DAY })
      await settle()
      expect(revisions()).toEqual([NOW, NOW + DAY + 1])
    },
  )

  it("to one listener, however many times the phone follows it", () => {
    followWatch()
    const listeners = falseWatch.listeners()
    followWatch()
    expect(falseWatch.listeners()).toBe(listeners)
  })
})

it("leaves a document with a session that is not ready, when this phone has a watch", async () => {
  await updateWatch()
  restart()
  falseWatch.tell({ isSettled: false, ...NO_APP, faceUpdatesLeft: 0 })
  falseWatch.answers = [{ status: "waiting", bytes: 0, sentBy: [] }]
  setEvents(lesson("algebra", 3))
  await updateWatch()
  expect(falseWatch.sent).toHaveLength(2)
  // The native part has it: the same does not leave again.
  await updateWatch()
  expect(falseWatch.sent).toHaveLength(2)
})

it("a message ends its wait with iOS, whatever the watch", async () => {
  await updateWatch()
  restart()
  falseWatch.tell({ isSettled: false, ...NO_APP })
  setEvents(lesson("algebra", 3))
  let endedAt = 0
  void updateWatchForMessage(NOW + 1000).then(() => (endedAt = Date.now()))
  await jest.advanceTimersByTimeAsync(5000)
  expect(endedAt).toBe(NOW + 1000)
  expect(falseWatch.sent).toHaveLength(1)
  expect(jest.getTimerCount()).toBe(0)
})

it("drops a stale pre-wait snapshot when the timetable changes during the connectivity wait", async () => {
  await updateWatch()
  restart()
  falseWatch.tell({ isSettled: false, ...NO_APP })

  let fresh = true
  const preWaitSnapshot = {
    isFresh: () => fresh,
    getTimetable: jest.fn(),
    getMarkBook: jest.fn(),
    getTasks: jest.fn(),
  } as unknown as SharedTimetableSnapshot

  const staleTimetable: Omit<WatchTimetable, "now"> = {
    ...mockTimetable,
    events: [lesson("stale-algebra", 2)],
  }
  const newerTimetable: Omit<WatchTimetable, "now"> = {
    ...mockTimetable,
    events: [lesson("newer-history", 5)],
  }
  mockRead.mockImplementation((now, snapshot) => ({
    ...(snapshot === preWaitSnapshot ? staleTimetable : newerTimetable),
    now,
  }))

  const pending = updateWatchForMessage(NOW + 10_000, preWaitSnapshot)
  // Simulate a timetable write arriving during the 3s Watch connectivity wait.
  await jest.advanceTimersByTimeAsync(1_000)
  fresh = false
  await jest.advanceTimersByTimeAsync(3_000)
  await pending

  expect(mockRead).toHaveBeenLastCalledWith(expect.any(Date), undefined)
  expect(uids()).toEqual(["newer-history"])
})

it("reuses a fresh snapshot when nothing changed during the connectivity wait", async () => {
  await updateWatch()
  restart()
  falseWatch.tell({ isSettled: false, ...NO_APP })

  const freshSnapshot = {
    isFresh: () => true,
    getTimetable: jest.fn(),
    getMarkBook: jest.fn(),
    getTasks: jest.fn(),
  } as unknown as SharedTimetableSnapshot

  setEvents(lesson("algebra", 3))
  const pending = updateWatchForMessage(NOW + 10_000, freshSnapshot)
  await jest.advanceTimersByTimeAsync(3_500)
  await pending

  expect(mockRead).toHaveBeenLastCalledWith(expect.any(Date), freshSnapshot)
  expect(uids()).toEqual(["algebra"])
})

describe("the watch face", () => {
  /** Whether a change after the first document wakes the face. */
  const isWokenBy = async (change: () => void) => {
    await updateWatch()
    change()
    await updateWatch()
    expect(falseWatch.sent).toHaveLength(2)
    return wakes()[1]
  }

  it.each<[string, () => void, boolean]>([
    [
      "another room today",
      () => setEvents(lesson("algebra", 2, { location: "C7" })),
      true,
    ],
    [
      "another hour in two days",
      () =>
        setEvents(
          lesson("algebra", 2),
          lesson("physics", 4),
          lesson("english", 47),
        ),
      true,
    ],
    [
      "a class after the next one, in three days",
      () =>
        setEvents(
          lesson("algebra", 2),
          lesson("physics", 4),
          lesson("english", 72),
          lesson("history", 80),
        ),
      // The first one after 48 hours: the face shows it when the others are over.
      true,
    ],
    [
      "a teacher, which it does not show",
      () =>
        setEvents(
          lesson("algebra", 2, { teachers: ["Mme Exemple"] }),
          lesson("physics", 4),
        ),
      false,
    ],
    ["fresh news from the school", () => setAge(NOW), false],
    [
      "wrong hours",
      () =>
        setEvents(
          lesson("algebra", 2),
          lesson("physics", 4),
          lesson("oral", 6, { endsAt: new Date(NOW) }),
        ),
      true,
    ],
  ])("is woken by %s: %#", async (_, change, isWoken) => {
    await expect(isWokenBy(change)).resolves.toBe(isWoken)
  })

  it("is not woken by a far class behind a next one that is far too", async () => {
    setEvents(lesson("algebra", 2), lesson("english", 72))
    await expect(
      isWokenBy(() =>
        setEvents(
          lesson("algebra", 2),
          lesson("english", 72),
          lesson("history", 80),
        ),
      ),
    ).resolves.toBe(false)
  })

  it("is woken when data that it would call old is new again", async () => {
    setAge(NOW - 30 * HOUR)
    await expect(isWokenBy(() => setAge(NOW))).resolves.toBe(true)
  })

  it("is not woken when the 50 updates of the day are used, and the document leaves", async () => {
    falseWatch.tell({ faceUpdatesLeft: 0 })
    await updateWatch()
    expect(wakes()).toEqual([false])
  })
})

describe("a document that is too large", () => {
  const manyDays = () =>
    Array.from({ length: 14 }, (_, day) => lesson(`day-${day}`, day * 24 + 2))

  it("loses whole last days, and says where it stops", async () => {
    setEvents(...manyDays())
    falseWatch.answers = [
      { status: "tooLarge", bytes: 120 * 1024, sentBy: [] },
      { status: "tooLarge", bytes: 60 * 1024 + 1, sentBy: [] },
    ]
    await updateWatch()
    expect(documents().map(({ events }) => events.length)).toEqual([14, 7, 6])
    expect(documents()[2]!.through).toBe("2026-12-19T23:00:00.000Z")
    for (const document of documents()) expectWatchDocument(document)
    // A far class that did not leave is no change.
    await updateWatch()
    expect(falseWatch.sent).toHaveLength(3)
    expect(reported()).toEqual([])
  })

  it("is reported when one day is too much, and tried again later", async () => {
    setEvents(...manyDays())
    const tooLarge = { status: "tooLarge" as const, sentBy: [] }
    falseWatch.answers = [
      { ...tooLarge, bytes: 10_000 * 1024 },
      { ...tooLarge, bytes: 1000 * 1024 },
    ]
    await updateWatch()
    expect(documents().map(({ events }) => events.length)).toEqual([14, 1])
    expect(reported()).toEqual(["Failed: too large"])
    await updateWatch()
    expect(documents()).toHaveLength(3)
  })
})

describe("a failure", () => {
  const FAILED = {
    status: "failed" as const,
    sentBy: [],
    failures: [{ step: "context" as const, code: "WCErrorDomain 7006" }],
  }

  it("waits for the next occasion, then the document leaves with a new revision", async () => {
    falseWatch.answers = [FAILED, FAILED]
    await updateWatch()
    expect(jest.getTimerCount()).toBe(0)
    await updateWatch()
    await updateWatch()
    await updateWatch()
    expect(revisions()).toEqual([NOW, NOW + 1, NOW + 2])
    // Once per kind and per start, and without a word of the timetable.
    expect(reported()).toEqual(["Failed: context WCErrorDomain 7006"])
  })

  it("without an answer is reported, and so is one that comes later", async () => {
    followWatch()
    falseWatch.answers = [{ status: "failed", sentBy: [] }]
    await updateWatch()
    falseWatch.failLater("WCErrorDomain 7007")
    expect(reported()).toEqual([
      "Failed: no answer",
      "Failed: context WCErrorDomain 7007",
    ])
  })

  it("to read the database sends nothing, and the watch keeps what it has", async () => {
    mockRead.mockImplementationOnce(() => {
      throw new Error("Algebra in B12")
    })
    await updateWatch()
    expect(falseWatch.sent).toEqual([])
    expect(reported()).toEqual(["Failed: read"])
    await updateWatch()
    expect(falseWatch.sent).toHaveLength(1)
  })
})

describe("the erase of the data and the change of server", () => {
  it("send an empty document at once, with a higher revision, that nothing old undoes", async () => {
    await updateWatch()
    setDataRemoval("running")
    clearBackendBoundStorage()
    clearWatch()
    expect(documents()).toHaveLength(2)
    expectWatchDocument(documents()[1]!)
    expect(documents()[1]).toMatchObject({
      revision: NOW + 1,
      state: "empty",
      events: [],
      allDay: [],
      refreshedAt: null,
    })
    expect(wakes()[1]).toBe(true)
    // A refresh that ends after it, and the watch refuses the older one.
    await updateWatch()
    expect(documents()).toHaveLength(2)
    expect(falseWatch.state.keptRevision).toBe(NOW + 1)
  })

  it("stop a document that is being made", async () => {
    falseWatch.answers = [{ status: "tooLarge", bytes: 70 * 1024, sentBy: [] }]
    falseWatch.onSend = () => {
      falseWatch.onSend = undefined
      setBackendRuntimeReady(false)
      clearWatch()
    }
    await updateWatch()
    expect(documents().map(({ state }) => state)).toEqual(["ready", "empty"])
  })

  it("say it again at the next start, also when the empty one was lost", async () => {
    await updateWatch()
    falseWatch.isStoring = false
    setBackendRuntimeReady(false)
    clearBackendBoundStorage()
    clearWatch()
    await settle()

    restart()
    setBackendRuntimeReady(true)
    falseWatch.isStoring = true
    mockTimetable = { ...mockTimetable, calendars: [], events: [] }
    await updateWatch()
    expect(revisions()).toEqual([NOW, NOW + 1, NOW + 2])
    expect(documents()[2]!.state).toBe("empty")
    // The instant of an empty one is no change.
    jest.setSystemTime(NOW + DAY)
    await updateWatch()
    expect(documents()).toHaveLength(3)
  })

  it("do not wait and do not fail when nothing works", async () => {
    await updateWatch()
    falseWatch.onSend = () => new Promise(() => undefined)
    expect(clearWatch()).toBeUndefined()
    const set = jest.spyOn(JSON, "stringify").mockImplementationOnce(() => {
      throw new Error("no memory")
    })
    expect(() => clearWatch()).not.toThrow()
    set.mockRestore()
    expect(reported()).toEqual(["Failed: erase"])
  })

  it("replace a document that waits in iOS, when the session could not start", async () => {
    await updateWatch()
    restart()
    falseWatch.tell({ isSettled: false, ...NO_APP })
    falseWatch.answers = [{ status: "waiting", bytes: 0, sentBy: [] }]
    setEvents(lesson("algebra", 3))
    await updateWatch()
    // The activation failed. iOS knows of no app, and still has the classes.
    falseWatch.tell({ isSettled: true })
    await updateWatch()
    clearWatch()
    expect(documents().map(({ state }) => state)).toEqual([
      "ready",
      "ready",
      "empty",
    ])
  })

  it("report nothing without a watch", async () => {
    falseWatch.tell(NO_APP)
    await updateWatch()
    falseWatch.answers = [{ status: "noWatch", bytes: 0, sentBy: [] }]
    clearWatch()
    await settle()
    expect(reported()).toEqual([])
  })
})
