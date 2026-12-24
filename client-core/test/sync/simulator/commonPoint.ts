import type { QueueRow, Restore } from "../../../src/sync/contract"
import { isOnlyHere } from "../../../src/sync/engine/rows"

/** One side: the epochs that ended, and where it is in the present one. */
export type Course = {
  readonly epoch: string
  readonly position: number
  readonly restores: readonly Restore[]
}

/**
 * The last version that both sides went through (D11). Zero when they share no
 * epoch. Each list is completed with the present epoch and position, because a
 * restore may have ended the epoch in which the other side still is.
 */
export function getCommonPoint(device: Course, server: Course): number {
  const reached = new Map(
    [...server.restores, server].map(({ epoch, position }) => [
      epoch,
      position,
    ]),
  )
  for (const { epoch, position } of [...device.restores, device].toReversed()) {
    const there = reached.get(epoch)
    if (there !== undefined) return Math.min(position, there)
  }
  return 0
}

/**
 * The rows of a device that meets the account at `commonPoint`. Above it, a
 * version no longer means the same thing: an edit accepted there is sent again
 * with its own id and time, and nothing counts as seen beyond it.
 */
export function lowerRows(
  queue: readonly QueueRow[],
  commonPoint: number,
): readonly QueueRow[] {
  return queue
    .filter((row) => isOnlyHere(row) || (row.accepted ?? 0) > commonPoint)
    .map((row) => ({
      ...row,
      accepted: null,
      seen: Math.min(row.seen, commonPoint),
    }))
}
