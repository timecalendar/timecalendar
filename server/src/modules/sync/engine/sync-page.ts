import {
  discardedVersionsOf,
  keyOf,
  sizeOf,
  type SyncItem,
} from "modules/sync/engine/sync-item"
import type { KindActions } from "modules/sync/kinds/kind-rules"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"
import type {
  SyncAnswer,
  SyncDeletedRecord,
  SyncLiveRecord,
  SyncRestore,
  SyncResult,
} from "modules/sync/models/sync-message.model"

type Shown = {
  record: SyncLiveRecord | SyncDeletedRecord
  /** With the comma that follows it. */
  size: number
}

/** The longest text of a number of the answer. */
const LARGEST = Number.MAX_SAFE_INTEGER

/** One answer, never above 1 MB. It counts the bytes as they are sent. */
export class SyncPage {
  private readonly records = new Map<string, Shown>()
  private readonly results: SyncResult[] = []
  private size: number

  constructor(
    private readonly epoch: string,
    private readonly restores: SyncRestore[] | null,
    private readonly describe: (item: SyncItem) => object,
  ) {
    this.size = sizeOf(this.answer({ position: LARGEST, count: LARGEST }))
  }

  get isEmpty() {
    return this.records.size === 0 && this.results.length === 0
  }

  /** Adds the item, unless there is no room for it. */
  tryAdd(item: SyncItem): boolean {
    return this.tryAddAll([item])
  }

  /** Adds a result with everything that must come with it, or nothing. */
  tryAddAll(items: readonly SyncItem[], result?: SyncResult): boolean {
    const added = new Map(
      items.map((item) => [keyOf(item), this.toShown(item)]),
    )
    let size = this.size + (result ? sizeOf(result) + 1 : 0)
    for (const [key, shown] of added)
      size += shown.size - (this.records.get(key)?.size ?? 0)
    if (size > SYNC_LIMITS.messageBytes) return false
    this.size = size
    for (const [key, shown] of added) this.records.set(key, shown)
    if (result) this.results.push(result)
    return true
  }

  /**
   * A change that fills more than one page: its result, and the first items
   * that fit. Returns the version of the last one.
   */
  addWhatFits(items: readonly SyncItem[], result: SyncResult): number {
    this.tryAddAll([], result)
    let last = 0
    for (const item of [...items].sort((a, b) => a.version - b.version)) {
      if (!this.tryAdd(item)) break
      last = item.version
    }
    return last
  }

  /** `count` is null when another page waits. */
  answer({
    position,
    count,
  }: {
    position: number
    count: number | null
  }): SyncAnswer {
    return {
      epoch: this.epoch,
      restart: false,
      restores: this.restores,
      results: this.results,
      records: [...this.records.values()]
        .map(({ record }) => record)
        .sort((a, b) => a.version - b.version),
      position,
      more: count === null,
      count,
    }
  }

  private toShown(item: SyncItem): Shown {
    const { kind, recordId: record, version } = item
    const shown = item.deletedAt
      ? {
          kind,
          record,
          version,
          deleted: true as const,
          ...(item.discarded && {
            discarded: item.discarded,
            discardedVersions: discardedVersionsOf(item),
          }),
          ...(item.mergedInto !== null && { mergedInto: item.mergedInto }),
        }
      : { kind, record, version, fields: item.fields, ...this.describe(item) }
    return { record: shown, size: sizeOf(shown) + 1 }
  }
}

/** Finds what a kind shows beside the fields of a live item. */
export const describeWith =
  (kinds: ReadonlyMap<string, { actions: KindActions }>) =>
  (item: SyncItem): object =>
    kinds.get(item.kind)?.actions.describe?.(item) ?? {}
