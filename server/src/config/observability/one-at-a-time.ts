import type { Logger } from "@nestjs/common"
import type { ObservableResult } from "@opentelemetry/api"

/**
 * For a gauge that asks the database or Redis. The export gives up on a slow
 * answer and asks again a minute later, but the first question still holds its
 * connection. So a new question waits until the last one is answered, and an
 * error breaks no other metric.
 */
export const oneAtATime = (
  logger: Logger,
  read: (result: ObservableResult) => Promise<void>,
) => {
  let isReading = false

  return async (result: ObservableResult) => {
    if (isReading) return
    isReading = true
    try {
      await read(result)
    } catch (error) {
      logger.warn(`A metric was not read: ${String(error)}`)
    } finally {
      isReading = false
    }
  }
}
