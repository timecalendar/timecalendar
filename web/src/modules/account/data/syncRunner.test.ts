import type { SyncRun, SyncState } from "@timecalendar/client-core/sync"
import { STATES } from "@timecalendar/client-core/sync/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createSyncRunner } from "./syncRunner"

type Answer = Partial<SyncRun> | Error

/** A client whose request takes 100 ms, and its answers in order. */
function setUp({
  state = STATES.upToDate,
  isAway = false,
  answers = [],
}: { state?: SyncState; isAway?: boolean; answers?: Answer[] } = {}) {
  const scene = { state, isUnsent: false, isEditMissed: false }
  const startedAt: number[] = []
  const start = Date.now()
  const onError = vi.fn()
  const runner = createSyncRunner({
    client: {
      getState: () =>
        "waiting" in scene.state
          ? { ...scene.state, waiting: scene.isUnsent ? 1 : 0 }
          : scene.state,
      syncNow: async () => {
        startedAt.push(Date.now() - start)
        await new Promise((resolve) => setTimeout(resolve, 100))
        const answer = answers.shift() ?? {}
        if (answer instanceof Error) throw answer
        scene.isUnsent &&= Boolean(answer.retryAfterMs) || scene.isEditMissed
        scene.isEditMissed = false
        if (answer.state) scene.state = answer.state
        return { state: scene.state, retryAfterMs: null, ...answer }
      },
    },
    onError,
    isAway,
  })
  const edit = () => {
    scene.isUnsent = true
    runner.edited()
  }
  return { runner, scene, startedAt, edit, onError }
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const offline = (retryAfterMs: number) => ({
  state: STATES.offline,
  retryAfterMs,
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(Math, "random").mockReturnValue(0.5)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe("when it syncs", () => {
  it("asks at the start, then not again by itself", async () => {
    const { runner, startedAt } = setUp()
    runner.check()
    await pass(60 * 60 * 1000)
    expect(startedAt).toEqual([0])
    expect(vi.getTimerCount()).toBe(0)
  })

  it("asks once for each of ten events opened in a minute, and twice for ten at once", async () => {
    const { runner, startedAt } = setUp()
    const open = async (events: number, every: number) => {
      const before = startedAt.length
      for (let event = 0; event < events; event += 1) {
        runner.check()
        await pass(every)
      }
      await pass(10_000)
      return startedAt.length - before
    }
    expect(await open(10, 6000)).toBe(10)
    expect(await open(10, 150)).toBe(2)
  })

  it("sends an edit two seconds after the last one of a burst", async () => {
    const { startedAt, edit } = setUp()
    edit()
    await pass(1500)
    edit()
    await pass(10_000)
    expect(startedAt).toEqual([3500])
  })

  it("sends at once what waits when the page is hidden, and only once", async () => {
    const { runner, startedAt, edit } = setUp()
    edit()
    await pass(500)
    runner.left()
    await pass(60_000)
    expect(startedAt).toEqual([500])
    expect(vi.getTimerCount()).toBe(0)
  })

  it("sends the edit made during the last request of a hidden page", async () => {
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

  it("asks when the page is shown again, not sooner", async () => {
    const { runner, startedAt } = setUp({ isAway: true })
    runner.check()
    await pass(60_000)
    expect(startedAt).toEqual([])
    runner.returned()
    await pass(0)
    expect(startedAt).toEqual([60_000])
  })

  it("sends at once what a hidden page brought to the account", async () => {
    const { runner, scene, startedAt } = setUp({ isAway: true })
    scene.isUnsent = true
    runner.check()
    await pass(60_000)
    expect(startedAt).toEqual([0])
    expect(vi.getTimerCount()).toBe(0)
  })

  it("asks once more, after two seconds, for what happened meanwhile", async () => {
    const { runner, startedAt } = setUp()
    runner.check()
    await pass(50)
    runner.check()
    runner.check()
    await pass(60_000)
    expect(startedAt).toEqual([0, 2100])
  })
})

describe("after a failure", () => {
  it("waits the time that the engine gives, each time", async () => {
    const { runner, startedAt } = setUp({
      answers: [offline(5000), offline(10_000), offline(20_000)],
    })
    runner.check()
    await pass(60 * 60 * 1000)
    expect(startedAt).toEqual([0, 5100, 15_200, 35_300])
  })

  it("lets no edit and no return ask before the end of the wait", async () => {
    const state = { ...STATES.paused, lastError: "TOO_MANY_REQUESTS" } as const
    const { runner, startedAt, edit } = setUp({
      answers: [{ state, retryAfterMs: 30_000 }],
    })
    runner.check()
    await pass(10_000)
    edit()
    runner.check()
    runner.online()
    runner.left()
    await pass(1000)
    runner.returned()
    await pass(120_000)
    expect(startedAt).toEqual([0, 30_100])
  })

  it("tries at once when the network is back", async () => {
    const { runner, startedAt } = setUp({ answers: [offline(60_000)] })
    runner.check()
    await pass(10_000)
    runner.online()
    await pass(120_000)
    expect(startedAt).toEqual([0, 10_000])
  })

  it("reports once a browser that cannot write, and waits longer", async () => {
    const full = new Error("full")
    const { runner, startedAt, onError } = setUp({
      answers: Array.from({ length: 14 }, () => full),
    })
    runner.check()
    await pass(100 + 5000 + 100 + 10_000 + 100)
    expect(startedAt).toEqual([0, 5100, 15_200])
    await pass(24 * 60 * 60 * 1000)
    const gaps = startedAt.slice(1).map((at, index) => at - startedAt[index]!)
    expect(Math.max(...gaps)).toBe(60 * 60 * 1000 + 100)
    expect(onError).toHaveBeenCalledTimes(1)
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
  ] as const)("starts no timer when %s", (status) => {
    const { runner, startedAt, edit } = setUp({ state: STATES[status] })
    runner.check()
    edit()
    runner.left()
    runner.returned()
    expect(vi.getTimerCount()).toBe(0)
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

  it("stops for good with its account", async () => {
    const { runner, startedAt, edit } = setUp()
    edit()
    runner.stop()
    await pass(10_000)
    runner.check()
    runner.left()
    runner.returned()
    await pass(10_000)
    expect(startedAt).toEqual([])
  })
})
