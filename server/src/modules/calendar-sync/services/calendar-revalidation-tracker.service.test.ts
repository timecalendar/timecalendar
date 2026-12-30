import { randomUUID } from "node:crypto"
import * as constants from "config/constants"
import Redis from "ioredis"
import { CalendarRevalidationTracker } from "./calendar-revalidation-tracker.service"

describe("CalendarRevalidationTracker", () => {
  it("wakes local waiters immediately when an in-process revalidation finishes", async () => {
    const tracker = new CalendarRevalidationTracker()
    let release!: () => void
    const running = tracker.track(
      "cal-local",
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )

    expect(await tracker.hasAnyRevalidating(["cal-local"])).toBe(true)
    expect(await tracker.hasAnyRevalidating(["cal-other"])).toBe(false)

    let waiterResolved = false
    const waitPromise = tracker.waitForRevalidating(["cal-local"]).then((w) => {
      waiterResolved = true
      return w
    })

    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(waiterResolved).toBe(false)

    release()
    await running
    await expect(waitPromise).resolves.toBe(true)
    expect(await tracker.hasAnyRevalidating(["cal-local"])).toBe(false)
  })

  it("coordinates cross-instance wait and status via Redis key and stops early on AbortSignal", async () => {
    const redis = new Redis(constants.REDIS_URL)
    const prefix = `test-reval-${randomUUID()}:`
    const workerTracker = new CalendarRevalidationTracker()
    const apiTracker = new CalendarRevalidationTracker()
    workerTracker.setRedisClientForTesting(redis, prefix, 15)
    apiTracker.setRedisClientForTesting(redis, prefix, 15)

    try {
      let release!: () => void
      const started = new Promise<void>((resolve) => {
        // Track starts and sets the Redis key before calling work().
        void workerTracker.track("cal-remote", async () => {
          resolve()
          await new Promise<void>((done) => {
            release = done
          })
        })
      })
      await started

      // Different instance sees the Redis key even though inFlightLocal is empty.
      expect(await apiTracker.hasAnyRevalidating(["cal-remote"])).toBe(true)

      // Bounded abort stops waiting without hanging.
      const abort = new AbortController()
      const abortedWait = apiTracker.waitForRevalidating(
        ["cal-remote"],
        abort.signal,
      )
      setTimeout(() => abort.abort(), 30)
      await expect(abortedWait).resolves.toBe(true)

      // Normal waiter resolves as soon as the worker releases the Redis key.
      let finished = false
      const waiter = apiTracker
        .waitForRevalidating(["cal-remote"])
        .then((waited) => {
          finished = true
          return waited
        })
      await new Promise((resolve) => setTimeout(resolve, 25))
      expect(finished).toBe(false)

      release()
      await expect(waiter).resolves.toBe(true)
      expect(await apiTracker.hasAnyRevalidating(["cal-remote"])).toBe(false)
    } finally {
      await redis.quit()
    }
  })
})
