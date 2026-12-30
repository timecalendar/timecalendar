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
  it("configures NOTIFICATIONS_QUEUE with concurrency > 1", () => {
    const notifications = QUEUE_DEFINITIONS.find(
      ({ name }) => name === NOTIFICATIONS_QUEUE,
    )

    expect(notifications).toBeDefined()
    expect(notifications?.concurrency).toBe(NOTIFICATIONS_QUEUE_CONCURRENCY)
    expect(notifications?.concurrency).toBeGreaterThan(1)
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
