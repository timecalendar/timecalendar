// The passive refreshes, over the REAL sync and the real generated mutation: the
// only fakes are the clock, AppState, the stored calendars and the request
// itself, so every count below is a count of `POST /v1/calendars/sync`.
import { onlineManager } from "@tanstack/react-query"
import { act, renderHook } from "@testing-library/react-native"
import { StrictMode } from "react"
import { AppState, type AppStateStatus } from "react-native"

import { customFetch, readResponseRevalidating } from "@/api/mutator"
import {
  findAll as findAllUserCalendars,
  updateNames as updateUserCalendarNames,
} from "@/features/calendar-sources/data/user-calendars"
import { createTestQueryClient } from "@/test-support/query-client"
import { refreshAnswer } from "@/test-support/refresh-answer"

import { FOREGROUND_RETRY_COOLDOWN_MS, REFRESH_AFTER_MS } from "./freshness"
import * as repository from "./repository"
import { useStartupSync } from "./startup"
import { resetCalendarSyncCoordinatorForTests, useSyncCalendars } from "./sync"

jest.mock("@/api/mutator")
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
jest.mock("@/features/calendar-sources/data/user-calendars", () => ({
  ...jest.requireActual<object>(
    "@/features/calendar-sources/data/user-calendars/refresh-problems",
  ),
  findAll: jest.fn(),
  updateNames: jest.fn(),
}))
jest.mock("@/features/activity", () => ({ refreshNewestPage: jest.fn() }))

const mockFetch = customFetch as jest.Mock
const mockReadResponseRevalidating = readResponseRevalidating as jest.Mock
const mockFindAll = findAllUserCalendars as jest.Mock
const mockUpdateNames = updateUserCalendarNames as jest.Mock
const mockCommit = jest.spyOn(repository, "commitSync")

const MINUTE = 60_000
const START = Date.parse("2026-12-14T07:00:00.000Z")

const queryHarness = createTestQueryClient()
const wrapper = queryHarness.wrapper

let now = START
let held: string[] = []
/** The calendars the server still knows; all the held ones by default. */
let known: (id: string) => boolean = () => true
let appStateListener: ((state: AppStateStatus) => void) | undefined
const removeSubscription = jest.fn()

const requests = () => mockFetch.mock.calls.length
const requestedTokens = (index: number): string[] =>
  (
    JSON.parse(mockFetch.mock.calls[index]![1].body as string) as {
      tokens: string[]
    }
  ).tokens

const answer = (_url: string, init: { body: string }) => {
  const { tokens } = JSON.parse(init.body) as { tokens: string[] }
  return Promise.resolve(
    refreshAnswer(
      tokens
        .filter(known)
        .map((id) => ({ calendar: { id, token: id, name: id }, events: [] })),
      { missing: tokens.filter((token) => !known(token)) },
    ),
  )
}
const offline = () => Promise.reject(new Error("offline"))

/** The phone moves the app to `state`, as React Native reports it. */
const moveTo = (state: AppStateStatus): void => {
  AppState.currentState = state
  appStateListener?.(state)
}

const flush = () =>
  act(async () => {
    await new Promise((resolve) => setImmediate(resolve))
  })

const atMinute = (minute: number): void => {
  now = START + minute * MINUTE
}

async function comeBack(from: AppStateStatus = "background"): Promise<void> {
  await act(async () => {
    moveTo(from)
    moveTo("active")
    await new Promise((resolve) => setImmediate(resolve))
  })
}

/** The app opened at minute 0, its launch refresh settled. */
async function launch() {
  const view = await renderHook(() => useStartupSync(), { wrapper })
  await flush()
  return view
}

/** Another screen that refreshes on request: Calendar, Home or the import. */
async function screen() {
  const { result } = await renderHook(() => useSyncCalendars(), { wrapper })
  return result
}

beforeEach(() => {
  resetCalendarSyncCoordinatorForTests()
  now = START
  held = ["calendar-1"]
  known = () => true
  jest.spyOn(Date, "now").mockImplementation(() => now)
  mockFetch.mockReset().mockImplementation(answer)
  mockReadResponseRevalidating.mockReset().mockReturnValue(false)
  mockFindAll
    .mockReset()
    .mockImplementation(() =>
      Promise.resolve(held.map((id) => ({ id, token: id, name: id }))),
    )
  mockUpdateNames.mockReset().mockResolvedValue(undefined)
  mockCommit.mockReset().mockResolvedValue({ written: 0, received: new Set() })
  appStateListener = undefined
  AppState.currentState = "active"
  removeSubscription.mockClear()
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((_type, listener) => {
      appStateListener = listener as (state: AppStateStatus) => void
      return { remove: removeSubscription } as never
    })
})

afterEach(() => {
  queryHarness.clear()
  jest.mocked(Date.now).mockRestore()
})

describe("the launch", () => {
  it("retries a failed first download on reconnect, then leaves normal refreshes alone", async () => {
    mockFindAll.mockResolvedValue([
      { id: "a", token: "a", visible: true, awaitingClasses: true },
    ])
    mockFetch.mockImplementationOnce(offline)
    await launch()
    expect(requests()).toBe(1)
    const reconnect = async () => {
      onlineManager.setOnline(false)
      onlineManager.setOnline(true)
      await flush()
    }
    await reconnect()
    expect(requests()).toBe(2)
    mockFindAll.mockResolvedValue([
      { id: "a", token: "a", visible: true },
      {
        id: "b",
        token: "b",
        visible: true,
        awaitingClasses: true,
        unavailableSince: new Date(),
      },
      { id: "c", token: "c", visible: false, awaitingClasses: true },
    ])
    await reconnect()
    expect(requests()).toBe(2)
  })

  it("clears a screen's failed retry when reconnect downloads an empty timetable", async () => {
    mockFindAll.mockResolvedValue([
      { id: "a", token: "a", visible: true, awaitingClasses: true },
    ])
    mockCommit.mockResolvedValue({ written: 0, received: new Set(["a"]) })
    mockFetch.mockImplementationOnce(offline).mockImplementationOnce(offline)
    await launch()
    const home = await screen()
    await act(async () => {
      await home.current.sync()
    })
    expect(home.current.isError).toBe(true)
    expect(requests()).toBe(2)

    onlineManager.setOnline(false)
    onlineManager.setOnline(true)
    await flush()
    expect(requests()).toBe(3)
    expect(mockCommit).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ received: new Set(["a"]) }),
    )
    expect(home.current.isError).toBe(false)
  })

  it("refreshes exactly once", async () => {
    const { rerender } = await launch()
    await rerender({})
    await flush()
    expect(requests()).toBe(1)
  })

  it("refreshes once under StrictMode's mount → unmount → mount replay", async () => {
    const Providers = wrapper
    await renderHook(() => useStartupSync(), {
      wrapper: ({ children }) => (
        <StrictMode>
          <Providers>{children}</Providers>
        </StrictMode>
      ),
    })
    await flush()
    expect(requests()).toBe(1)
  })

  it("always refreshes, however recent the last success", async () => {
    const first = await launch()
    await first.unmount()
    atMinute(1)
    await launch()
    expect(requests()).toBe(2)
  })

  it("sends one request when Android reports background until the first frame", async () => {
    AppState.currentState = "background"
    await renderHook(() => useStartupSync(), { wrapper })
    await act(async () => moveTo("active"))
    await flush()
    expect(requests()).toBe(1)
  })

  it("in the background for a notification, then opened hours later, refreshes", async () => {
    AppState.currentState = "background"
    await launch()
    expect(requests()).toBe(1)

    // iOS goes through inactive, and never reports background again.
    atMinute(180)
    await act(async () => {
      moveTo("inactive")
      moveTo("active")
    })
    await flush()
    expect(requests()).toBe(2)
  })

  it("removes the AppState subscription on unmount", async () => {
    const { unmount } = await launch()
    await unmount()
    expect(removeSubscription).toHaveBeenCalledTimes(1)
  })

  it("sends X-Sync-Mode: swr header on launch and foreground return, not on manual refresh, keeping body backward-compatible", async () => {
    await launch()
    const calendarScreen = await screen()
    atMinute(10)
    await act(async () => {
      await calendarScreen.current.sync()
    })
    atMinute(25)
    await comeBack()

    const bodies = mockFetch.mock.calls.map(
      ([, { body }]) => JSON.parse(body as string) as unknown,
    )
    const modes = mockFetch.mock.calls.map(
      ([, { headers }]) =>
        (headers as Record<string, string> | undefined)?.["X-Sync-Mode"],
    )
    expect(bodies).toEqual([
      { tokens: ["calendar-1"] },
      { tokens: ["calendar-1"] },
      { tokens: ["calendar-1"] },
    ])
    expect(modes).toEqual(["swr", undefined, "swr"])
  })

  it("does not lock out foreground return for 15 minutes while an SWR response is still revalidating", async () => {
    mockReadResponseRevalidating.mockReturnValueOnce(true)
    await launch()
    expect(requests()).toBe(1)

    // Returning 1 minute later (before the follow-up completes) still refreshes.
    atMinute(1)
    await comeBack()
    expect(requests()).toBe(2)

    // Once a non-revalidating response arrives, normal 15-minute freshness applies.
    atMinute(10)
    await comeBack()
    expect(requests()).toBe(2)
  })
})

describe("a return to the app", () => {
  it("sends nothing after 14 minutes and one request after 15", async () => {
    await launch()

    atMinute(14)
    await comeBack()
    now = START + REFRESH_AFTER_MS - 1
    await comeBack()
    expect(requests()).toBe(1)

    atMinute(15)
    await comeBack()
    expect(requests()).toBe(2)

    // That refresh starts a new period.
    atMinute(29)
    await comeBack()
    expect(requests()).toBe(2)
    atMinute(30)
    await comeBack()
    expect(requests()).toBe(3)
  })

  it("ignores inactive → active (the iPhone control centre)", async () => {
    await launch()
    atMinute(60)
    await comeBack("inactive")
    expect(requests()).toBe(1)
  })

  it("counts background → inactive → active as one return", async () => {
    await launch()
    atMinute(60)
    await act(async () => {
      for (const state of ["inactive", "background", "inactive", "active"]) {
        moveTo(state as AppStateStatus)
      }
      await new Promise((resolve) => setImmediate(resolve))
    })
    expect(requests()).toBe(2)
  })

  it("retries 5 minutes after a failure, then waits 15 again", async () => {
    mockFetch.mockImplementation(offline)
    await launch()

    now = START + FOREGROUND_RETRY_COOLDOWN_MS - 1
    await comeBack()
    expect(requests()).toBe(1)

    // Still offline: one request, then 5 more minutes of silence.
    atMinute(5)
    await comeBack()
    atMinute(9)
    await comeBack()
    expect(requests()).toBe(2)

    mockFetch.mockImplementation(answer)
    atMinute(10)
    await comeBack()
    expect(requests()).toBe(3)

    atMinute(24)
    await comeBack()
    expect(requests()).toBe(3)
    atMinute(25)
    await comeBack()
    expect(requests()).toBe(4)
  })

  it("keeps the saved timetable and shows nothing when offline", async () => {
    await launch()
    const calendarScreen = await screen()
    mockCommit.mockClear()
    mockFetch.mockImplementation(offline)

    atMinute(15)
    await comeBack()

    expect(requests()).toBe(2)
    expect(mockCommit).not.toHaveBeenCalled()
    expect(calendarScreen.current.isError).toBe(false)
    expect(calendarScreen.current.isSyncing).toBe(false)
  })

  it("retries after 5 minutes when the events were stored but not the names", async () => {
    mockFetch.mockImplementation(async () =>
      refreshAnswer([
        {
          calendar: { id: "calendar-1", token: "calendar-1", name: "New" },
          events: [],
        },
      ]),
    )
    mockUpdateNames.mockRejectedValue(new Error("disk full"))
    await launch()
    atMinute(4)
    await comeBack()
    expect(requests()).toBe(1)
    atMinute(5)
    await comeBack()
    expect(requests()).toBe(2)
  })

  it("starts nothing while a refresh is running", async () => {
    await launch()
    let finish!: () => void
    mockFetch.mockImplementationOnce(
      (url: string, init: { body: string }) =>
        new Promise((resolve) => {
          finish = () => resolve(answer(url, init))
        }),
    )
    atMinute(15)
    await comeBack()
    expect(requests()).toBe(2)

    atMinute(40)
    await comeBack()
    expect(requests()).toBe(2)

    await act(async () => finish())
    await flush()
    // Its success counts from the moment it ended.
    atMinute(54)
    await comeBack()
    expect(requests()).toBe(2)
  })

  describe("that ends during the check", () => {
    const startReturn = async (): Promise<() => void> => {
      let finishRead!: () => void
      mockFindAll.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishRead = () =>
              resolve(held.map((id) => ({ id, token: id, name: id })))
          }),
      )
      await comeBack()
      return finishRead
    }

    it.each(["background", "inactive"] as const)(
      "sends nothing when the app is %s, and the next return checks again",
      async (state) => {
        await launch()
        atMinute(15)
        const finishRead = await startReturn()
        await act(async () => {
          moveTo(state)
          finishRead()
        })
        await flush()
        expect(requests()).toBe(1)

        await act(async () => moveTo("active"))
        await flush()
        expect(requests()).toBe(2)
      },
    )

    it("sends nothing once unmounted", async () => {
      const { unmount } = await launch()
      atMinute(15)
      const finishRead = await startReturn()
      await unmount()
      await act(async () => finishRead())
      await flush()
      expect(requests()).toBe(1)
    })
  })

  it("sends nothing after the last calendar is removed, then a new one works", async () => {
    await launch()
    held = []
    atMinute(60)
    await comeBack()
    expect(requests()).toBe(1)

    held = ["calendar-2"]
    atMinute(61)
    await comeBack()
    expect(requests()).toBe(2)
    expect(requestedTokens(1)).toEqual(["calendar-2"])
    atMinute(75)
    await comeBack()
    expect(requests()).toBe(2)
    atMinute(76)
    await comeBack()
    expect(requests()).toBe(3)
  })

  it("sends nothing without a calendar", async () => {
    held = []
    await launch()
    atMinute(60)
    await comeBack()
    expect(requests()).toBe(0)
  })

  it("survives a calendar read that fails", async () => {
    await launch()
    mockFindAll.mockRejectedValueOnce(new Error("database closed"))
    atMinute(15)
    await comeBack()
    expect(requests()).toBe(1)
    await comeBack()
    expect(requests()).toBe(2)
  })

  it("ignores a failure dated in the future", async () => {
    await launch()
    const calendarScreen = await screen()
    // The clock is two hours ahead when a refresh fails, then it is put right.
    mockFetch.mockImplementationOnce(offline)
    atMinute(120)
    await act(async () => {
      await calendarScreen.current.sync()
    })
    atMinute(14)
    await comeBack()
    expect(requests()).toBe(2)
    atMinute(15)
    await comeBack()
    expect(requests()).toBe(3)
  })

  it("forgets a failure once a refresh works, even with an earlier date", async () => {
    await launch()
    const calendarScreen = await screen()
    // Fails at 08:00 by a clock that is ahead, works at 07:59 by the right one.
    mockFetch.mockImplementationOnce(offline)
    atMinute(60)
    await act(async () => {
      await calendarScreen.current.sync()
    })
    atMinute(59)
    await act(async () => {
      await calendarScreen.current.sync()
    })
    atMinute(66)
    await comeBack()
    expect(requests()).toBe(3)
    atMinute(74)
    await comeBack()
    expect(requests()).toBe(4)
  })

  it("ignores a success dated in the future", async () => {
    await launch()
    atMinute(-120)
    await comeBack()
    expect(requests()).toBe(2)
    await comeBack()
    expect(requests()).toBe(2)
  })
})

describe("every success counts", () => {
  it("a pull to refresh on a screen", async () => {
    await launch()
    const calendarScreen = await screen()
    atMinute(10)
    await act(async () => {
      await calendarScreen.current.sync()
    })
    expect(requests()).toBe(2)

    atMinute(24)
    await comeBack()
    expect(requests()).toBe(2)
    atMinute(25)
    await comeBack()
    expect(requests()).toBe(3)
  })

  it("a failed pull to refresh also starts the 5 minutes", async () => {
    await launch()
    const calendarScreen = await screen()
    mockFetch.mockImplementationOnce(offline)
    atMinute(14)
    await act(async () => {
      await calendarScreen.current.sync()
    })
    atMinute(18)
    await comeBack()
    expect(requests()).toBe(2)
    atMinute(19)
    await comeBack()
    expect(requests()).toBe(3)
  })

  it("an import, which asks for the older calendars too", async () => {
    await launch()
    const importScreen = await screen()
    atMinute(10)
    held = ["calendar-1", "calendar-2"]
    await act(async () => {
      await importScreen.current.sync({ freshAfterCurrent: true })
    })
    // The older calendar is fresh because this request holds it as well.
    expect(requestedTokens(1)).toEqual(["calendar-1", "calendar-2"])

    atMinute(24)
    await comeBack()
    expect(requests()).toBe(2)
    atMinute(25)
    await comeBack()
    expect(requests()).toBe(3)
  })
})

describe("one calendar never speaks for the others", () => {
  it("refreshes for a calendar no request has asked for yet", async () => {
    await launch()
    held = ["calendar-1", "calendar-2"]
    atMinute(1)
    await comeBack()
    expect(requests()).toBe(2)
    expect(requestedTokens(1)).toEqual(["calendar-1", "calendar-2"])
  })

  it("does not ask at each return for a calendar the server no longer has", async () => {
    held = ["calendar-1", "gone"]
    known = (id) => id !== "gone"
    await launch()
    atMinute(1)
    await comeBack()
    atMinute(14)
    await comeBack()
    expect(requests()).toBe(1)
  })

  it("does not ask at each return when the only calendar is gone", async () => {
    known = () => false
    await launch()
    atMinute(14)
    await comeBack()
    expect(requests()).toBe(1)
    atMinute(15)
    await comeBack()
    expect(requests()).toBe(2)
  })
})

it("sends 13 requests during a day of 20 visits", async () => {
  // The app stays in memory all day; the same visits as the website's test.
  const visits = [
    ["07:00", 1],
    ["07:08", 0],
    ["07:15", 1],
    ["07:50", 1],
    ["08:00", 0],
    ["09:55", 1],
    ["10:03", 0],
    ["10:12", 1],
    ["12:00", 1],
    ["12:40", 1],
    ["13:25", 1],
    ["13:32", 0],
    ["13:39", 0],
    ["15:30", 1],
    ["15:42", 0],
    ["17:45", 1],
    ["18:00", 1],
    ["20:30", 1],
    ["20:38", 0],
    ["22:00", 1],
  ] as const
  const perVisit: [string, number][] = []
  for (const [clock] of visits) {
    now = Date.parse(`2026-12-14T${clock}:00.000Z`)
    const before = requests()
    await (perVisit.length === 0 ? launch() : comeBack())
    perVisit.push([clock, requests() - before])
  }
  expect(perVisit).toEqual(visits)
  expect(requests()).toBe(13)
})
