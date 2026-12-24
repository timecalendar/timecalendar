import type { Download, QueueRow, Restore, SyncMemory } from "../contract"

/**
 * How far the device and the account went through the same history (D11).
 * Versions of two epochs are never compared.
 */
export type History = {
  /** The server was restored since the last sync of this device. */
  readonly isRestored: boolean
  /**
   * The last version that both went through, 0 when they have no epoch in
   * common. Without a restore, the position of the download.
   */
  readonly commonPoint: number
  /** The device went further: a value that differs may be one the server lost. */
  readonly isAhead: boolean
  /**
   * Restored, without an epoch in common: nobody can say which value is the
   * newer one. Only what is missing is filled.
   */
  readonly isUnknown: boolean
}

/** The epochs of one side, its present one last. */
const epochsOf = (side: {
  readonly epoch: string
  readonly position: number
  readonly restores: readonly Restore[]
}): readonly Restore[] => [
  ...side.restores,
  { epoch: side.epoch, position: side.position },
]

export function readHistory(memory: SyncMemory, download: Download): History {
  if (memory.epoch === download.epoch)
    return {
      isRestored: false,
      commonPoint: download.position,
      isAhead: false,
      isUnknown: false,
    }
  const reached = new Map(
    epochsOf(download).map(({ epoch, position }) => [epoch, position]),
  )
  // The latest epoch of the device that the account went through too.
  const shared = epochsOf(memory).findLast(({ epoch }) => reached.has(epoch))
  const commonPoint = shared
    ? Math.min(shared.position, reached.get(shared.epoch) ?? 0)
    : 0
  return {
    isRestored: true,
    commonPoint,
    isAhead: shared !== undefined && memory.position > commonPoint,
    isUnknown: shared === undefined,
  }
}

/**
 * The rows of the queue against this download. A row the account accepted is
 * dropped when the download holds it. When the server lost it, it waits again
 * with its own id and time: a repair would say that nobody typed it.
 */
export function settleRow(
  row: QueueRow,
  { isRestored, commonPoint }: History,
): QueueRow | null {
  const isInDownload = row.accepted !== null && row.accepted <= commonPoint
  if (isInDownload) return null
  if (!isRestored) return row
  return { ...row, accepted: null, seen: Math.min(row.seen, commonPoint) }
}
