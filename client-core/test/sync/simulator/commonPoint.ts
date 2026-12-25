import type { Restore } from "../../../src/sync/contract"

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
