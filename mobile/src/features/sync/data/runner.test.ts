import type { SyncRun, SyncState } from "@timecalendar/client-core/sync"
import { STATES } from "@timecalendar/client-core/sync/testing"

import { setDataRemoval } from "@/config/data-removal"
import { recordUnknownError } from "@/firebase"

import { createSyncRunner } from "./runner"

jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))

type Answer = Partial<SyncRun> | Error

/** A client whose request takes 100 ms, and its answers in order. */
function setUp({
  state = STATES.upToDate as SyncState,
  isAway = false,
  answers = [] as Answer[],
} = {}) {
  const scene = { state, isUnsent: false, isEditMissed: false }
  const startedAt: number[] = []
  const start = Date.now()
  let running = 0
  let most = 0
  const runner = createSyncRunner({
    client: {
      getState: () => scene.state,
      syncNow: async () => {
        startedAt.push(Date.now() - start)
        running += 1
        most = Math.max(most, running)
        await new Promise((resolve) => setTimeout(resolve, 100))
        running -= 1
        const answer = answers.shift() ?? {}
        if (answer instanceof Error) throw answer
        scene.isUnsent &&= Boolean(answer.retryAfterMs) || scene.isEditMissed
        scene.isEditMissed = false
        if (answer.state) scene.state = answer.state
        return { state: scene.state, retryAfterMs: null, ...answer }
      },
    },
    hasUnsent: () => scene.isUnsent,
    isAway,
  })
  const edit = () => {
    scene.isUnsent = true
    runner.edited()
  }
  return { runner, scene, startedAt, edit, getMost: () => most }
}

const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms)

beforeEach(() => {
  jest.useFakeTimers()
  jest.spyOn(Math, "random").mockReturnValue(0.5)
})
afterEach(() => {
  setDataRemoval("none")
  jest.restoreAllMocks()
  jest.useRealTimers()
})

describe("when it syncs", () => {
  it("asks at the start, then not again by itself", async () => {
    const { runner, startedAt } = setUp()
    runner.check()
    await pass(60 * 60 * 1000)
    expect(startedAt).toEqual([0])
    expect(jest.getTimerCount()).toBe(0)
  })

  it("asks at every return to the front", async () => {
    const { runner, startedAt } = setUp()
    for (let visit = 0; visit < 3; visit += 1) {
      runner.left()
      await pass(10_000)
      runner.returned()
      await pass(10_000)
    }
    expect(startedAt).toEqual([10_000, 30_000, 50_000])
  })

  it("sends an edit two seconds after the last one of a burst", async () => {
    const { startedAt, edit } = setUp()
    edit()
    await pass(1500)
    edit()
    await pass(1999)
    expect(startedAt).toEqual([])
    await pass(1)
    expect(startedAt).toEqual([3500])
    await pass(10_000)
    expect(startedAt).toHaveLength(1)
  })

  it("sends at once what waits when the student leaves, and only once", async () => {
    const { runner, startedAt, edit } = setUp()
    edit()
    await pass(500)
    runner.left()
    await pass(60_000)
    expect(startedAt).toEqual([500])
    expect(jest.getTimerCount()).toBe(0)
  })

  it("asks nothing when the student leaves with everything sent", async () => {
    const { runner, startedAt } = setUp()
    runner.left()
    await pass(60_000)
    expect(startedAt).toEqual([])
  })

  it("sends the edit made during the last request, when the student left", async () => {
    const { runner, scene, startedAt, edit } = setUp()
    runner.check()
    await pass(50)
    // The engine has already read the queue for the last time.
    scene.isEditMissed = true
    edit()
    runner.left()
    await pass(60_000)
    expect(startedAt).toEqual([0, 100])
  })

  it("waits for the first opening of an app started in the background", async () => {
    const { runner, startedAt } = setUp({ isAway: true })
    runner.check()
    await pass(60_000)
    expect(startedAt).toEqual([])
    runner.returned()
    await pass(0)
    expect(startedAt).toEqual([60_000])
  })
})

describe("the two seconds after an answer", () => {
  it("makes a check wait for their end", async () => {
    const { runner, startedAt } = setUp()
    runner.check()
    await pass(100 + 500)
    runner.check()
    runner.check()
    await pass(1499)
    expect(startedAt).toEqual([0])
    await pass(1)
    expect(startedAt).toEqual([0, 2100])
  })

  it("does not make a later check wait, whatever the clock of the phone says", async () => {
    const { runner, startedAt } = setUp()
    runner.check()
    await pass(100 + 2000)
    const past = Date.now() - 24 * 60 * 60 * 1000
    jest.spyOn(Date, "now").mockReturnValue(past)
    runner.check()
    await pass(0)
    expect(startedAt).toHaveLength(2)
  })
})

describe("one at a time", () => {
  it("asks once for each of ten events opened in a minute, and twice for ten at once", async () => {
    const { runner, startedAt } = setUp()
    const open = async (events: number, every: number) => {
      const before = startedAt.length
      for (let event = 0; event < events; event += 1) {
        runner.askForNews()
        await pass(every)
      }
      await pass(10_000)
      return startedAt.length - before
    }
    expect(await open(10, 6000)).toBe(10)
    expect(await open(10, 150)).toBe(2)
  })

  it("makes one request of two moments at once", async () => {
    const { runner, startedAt } = setUp()
    runner.check()
    runner.check()
    await pass(10_000)
    expect(startedAt).toEqual([0])
  })

  it("asks once more, after the two seconds, for what happened meanwhile", async () => {
    const { runner, startedAt, getMost } = setUp()
    runner.check()
    await pass(50)
    runner.check()
    runner.check()
    await pass(60_000)
    expect(startedAt).toEqual([0, 2100])
    expect(getMost()).toBe(1)
  })

  it("does not ask again for an edit that the running sync took with it", async () => {
    const { runner, startedAt, edit } = setUp()
    runner.check()
    await pass(50)
    edit()
    await pass(60_000)
    expect(startedAt).toEqual([0])
  })
})

describe("after a failure", () => {
  const offline = (retryAfterMs: number) => ({
    state: STATES.offline,
    retryAfterMs,
  })

  it("waits the time that the engine gives, each time", async () => {
    const { runner, startedAt } = setUp({
      answers: [offline(5000), offline(10_000), offline(20_000)],
    })
    runner.check()
    await pass(60 * 60 * 1000)
    expect(startedAt).toEqual([0, 5100, 15_200, 35_300])
  })

  it("does not let an edit ask before the end of the wait", async () => {
    const { runner, startedAt, edit } = setUp({ answers: [offline(60_000)] })
    runner.check()
    await pass(1000)
    edit()
    await pass(58_000)
    expect(startedAt).toEqual([0])
    await pass(60_000)
    expect(startedAt).toEqual([0, 60_100])
  })

  it("tries at once when the student returns or the network does", async () => {
    const { runner, startedAt } = setUp({ answers: [offline(60_000)] })
    runner.check()
    await pass(10_000)
    runner.check()
    await pass(120_000)
    expect(startedAt).toEqual([0, 10_000])
  })

  it("sends nothing for ten events opened, and the next try keeps its time", async () => {
    const { runner, startedAt } = setUp({ answers: [offline(60_000)] })
    runner.check()
    // The first one is opened while the request that fails is on its way.
    for (let event = 0; event < 10; event += 1) {
      runner.askForNews()
      await pass(5000)
    }
    expect(startedAt).toEqual([0])
    await pass(20_000)
    expect(startedAt).toEqual([0, 60_100])
    runner.askForNews()
    await pass(1000)
    expect(startedAt).toEqual([0, 60_100, 70_000])
  })

  it("keeps silent for as long as the server asked, whoever returns", async () => {
    const state = { ...STATES.paused, lastError: "TOO_MANY_REQUESTS" } as const
    const { runner, startedAt, edit } = setUp({
      answers: [{ state, retryAfterMs: 30_000 }],
    })
    runner.check()
    await pass(10_000)
    runner.check()
    edit()
    runner.left()
    await pass(1000)
    runner.returned()
    await pass(120_000)
    expect(startedAt).toEqual([0, 30_100])
  })

  it("keeps silent for two days when the server asked for them, whoever returns", async () => {
    const DAY = 24 * 60 * 60 * 1000
    const state = { ...STATES.paused, lastError: "TOO_MANY_REQUESTS" } as const
    const { runner, startedAt } = setUp({
      answers: [{ state, retryAfterMs: 2 * DAY }],
    })
    runner.check()
    await pass(DAY + 1000)
    runner.check()
    await pass(DAY - 1000)
    expect(startedAt).toEqual([0])
    await pass(200)
    expect(startedAt).toEqual([0, 2 * DAY + 100])
  })

  it("runs no timer while the student is away", async () => {
    const { runner, startedAt } = setUp({ answers: [offline(5000)] })
    runner.check()
    await pass(200)
    runner.left()
    expect(jest.getTimerCount()).toBe(0)
    await pass(60_000)
    runner.returned()
    await pass(0)
    expect(startedAt).toEqual([0, 60_200])
  })

  it("reports once a phone that cannot write, and waits longer each time", async () => {
    const full = new Error("disk full")
    const { runner, startedAt } = setUp({
      answers: Array.from({ length: 14 }, () => full),
    })
    runner.check()
    await pass(100 + 5000 + 100 + 10_000 + 100)
    expect(startedAt).toEqual([0, 5100, 15_200])
    await pass(24 * 60 * 60 * 1000)
    const gaps = startedAt.slice(1).map((at, index) => at - startedAt[index]!)
    expect(Math.max(...gaps)).toBe(60 * 60 * 1000 + 100)
    expect(recordUnknownError).toHaveBeenCalledTimes(1)
  })

  it("does not take a very long wait for none", async () => {
    const { runner, startedAt } = setUp({ answers: [offline(1e12)] })
    runner.check()
    await pass(23 * 60 * 60 * 1000)
    expect(startedAt).toEqual([0])
  })
})

describe("when it has nothing to do", () => {
  it.each([
    "signedOut",
    "joining",
    "sessionEnded",
    "otherAccount",
    "accountDeleted",
  ] as const)("starts no timer when %s", async (status) => {
    const { runner, startedAt, edit } = setUp({ state: STATES[status] })
    runner.check()
    edit()
    expect(jest.getTimerCount()).toBe(0)
    runner.left()
    runner.returned()
    expect(jest.getTimerCount()).toBe(0)
    expect(startedAt).toEqual([])
  })

  it.each(["updateRequired", "notStarted"] as const)(
    "only looks at a check whether it is over, when %s",
    async (status) => {
      const { runner, startedAt, edit } = setUp({ state: STATES[status] })
      edit()
      await pass(10_000)
      runner.left()
      await pass(10_000)
      expect(startedAt).toEqual([])
      runner.returned()
      await pass(10_000)
      expect(startedAt).toEqual([20_000])
    },
  )

  it("sends nothing once the data of the phone goes away", async () => {
    const { runner, startedAt, edit } = setUp()
    edit()
    setDataRemoval("running")
    await pass(10_000)
    runner.check()
    runner.left()
    expect(startedAt).toEqual([])
  })

  it("starts nothing after its end, even when a request comes back", async () => {
    const { runner, startedAt } = setUp({
      answers: [{ state: STATES.offline, retryAfterMs: 5000 }],
    })
    runner.check()
    await pass(50)
    runner.stop()
    await pass(60_000)
    expect(startedAt).toEqual([0])
    expect(jest.getTimerCount()).toBe(0)
  })
})
