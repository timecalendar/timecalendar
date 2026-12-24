import type { QueueEdit } from "@timecalendar/client-core/sync"

/**
 * What the write function asks of the engine. The engine (T19) gives its own
 * when it starts; no screen can open an account before that.
 */
export const engine: { queueEdit: QueueEdit } = {
  queueEdit: () => {
    throw new Error("The sync engine is not there")
  },
}
