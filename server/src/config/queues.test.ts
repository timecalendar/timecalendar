import {
  NOTIFICATIONS_QUEUE_CONCURRENCY,
  SYNC_QUEUE_CONCURRENCY,
} from "config/constants"
import {
  NOTIFICATIONS_QUEUE,
  QUEUE_DEFINITIONS,
  SYNC_QUEUE,
} from "config/queues"

describe("QUEUE_DEFINITIONS", () => {
  it("configures NOTIFICATIONS_QUEUE with NOTIFICATIONS_QUEUE_CONCURRENCY", () => {
    const notifications = QUEUE_DEFINITIONS.find(
      ({ name }) => name === NOTIFICATIONS_QUEUE,
    )

    expect(notifications).toBeDefined()
    expect(notifications?.concurrency).toBe(NOTIFICATIONS_QUEUE_CONCURRENCY)
    expect(Number.isInteger(notifications?.concurrency)).toBe(true)
    expect(notifications?.concurrency).toBeGreaterThanOrEqual(1)
    if (!process.env.NOTIFICATIONS_QUEUE_CONCURRENCY) {
      expect(notifications?.concurrency).toBeGreaterThan(1)
    }
  })

  it("accepts NOTIFICATIONS_QUEUE_CONCURRENCY=1 as a valid rollback config value", () => {
    const previous = process.env.NOTIFICATIONS_QUEUE_CONCURRENCY
    process.env.NOTIFICATIONS_QUEUE_CONCURRENCY = "1"
    try {
      jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const queues =
          require("config/queues") as typeof import("config/queues")
        const notifications = queues.QUEUE_DEFINITIONS.find(
          ({ name }) => name === queues.NOTIFICATIONS_QUEUE,
        )
        expect(notifications?.concurrency).toBe(1)
      })
    } finally {
      if (previous === undefined) {
        delete process.env.NOTIFICATIONS_QUEUE_CONCURRENCY
      } else {
        process.env.NOTIFICATIONS_QUEUE_CONCURRENCY = previous
      }
    }
  })

  it("configures explicit positive integer concurrency for every named queue", () => {
    const sync = QUEUE_DEFINITIONS.find(({ name }) => name === SYNC_QUEUE)
    expect(sync?.concurrency).toBe(SYNC_QUEUE_CONCURRENCY)

    for (const definition of QUEUE_DEFINITIONS) {
      expect(Number.isInteger(definition.concurrency)).toBe(true)
      expect(definition.concurrency).toBeGreaterThan(0)
    }
  })
})
