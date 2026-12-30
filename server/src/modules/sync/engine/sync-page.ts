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
  json: string
  /** With the comma that follows it. */
  size: number
}

/** The longest text of a number of the answer. */
const LARGEST = Number.MAX_SAFE_INTEGER

const SYNC_ANSWER_JSON = Symbol("syncAnswerJson")

type PreSerializedSyncAnswer = SyncAnswer & {
  [SYNC_ANSWER_JSON]?: string
}

/** Returns the pre-serialized JSON string of an answer built by `SyncPage`. */
export const preSerializedJsonOf = (answer: SyncAnswer): string | undefined =>
  (answer as PreSerializedSyncAnswer)[SYNC_ANSWER_JSON]

/** One answer, never above 1 MB. It counts the bytes as they are sent. */
export class SyncPage {
  private readonly records = new Map<string, Shown>()
  private readonly results: SyncResult[] = []
  private size: number

  constructor(
    private readonly epoch: string,
    private readonly restores: SyncRestore[] | null,
    private readonly describe: (item: SyncItem) => object | undefined,
  ) {
    const emptyJson = this.serializeAnswer([], LARGEST, LARGEST)
    this.size = Buffer.byteLength(emptyJson)
  }

  get isEmpty() {
    return this.records.size === 0 && this.results.length === 0
  }

  /** Adds the item, unless there is no room for it. */
  tryAdd(item: SyncItem): boolean {
    const key = keyOf(item)
    const shown = this.toShown(item)
    const size = this.size + shown.size - (this.records.get(key)?.size ?? 0)
    if (size > SYNC_LIMITS.messageBytes) return false
    this.size = size
    this.records.set(key, shown)
    return true
  }

  /** Adds a result with everything that must come with it, or nothing. */
  tryAddAll(items: readonly SyncItem[], result?: SyncResult): boolean {
    const resultBytes = result ? sizeOf(result) + 1 : 0
    if (items.length === 0) {
      const size = this.size + resultBytes
      if (size > SYNC_LIMITS.messageBytes) return false
      this.size = size
      if (result) this.results.push(result)
      return true
    }
    if (items.length === 1) {
      const item = items[0]
      const key = keyOf(item)
      const shown = this.toShown(item)
      const size =
        this.size +
        resultBytes +
        shown.size -
        (this.records.get(key)?.size ?? 0)
      if (size > SYNC_LIMITS.messageBytes) return false
      this.size = size
      this.records.set(key, shown)
      if (result) this.results.push(result)
      return true
    }

    const added = new Map<string, Shown>()
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      added.set(keyOf(item), this.toShown(item))
    }
    let size = this.size + resultBytes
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
    const entries = [...this.records.values()]
    let sorted = true
    for (let i = 1; i < entries.length; i++) {
      if (entries[i - 1].record.version > entries[i].record.version) {
        sorted = false
        break
      }
    }
    if (!sorted) {
      entries.sort((a, b) => a.record.version - b.record.version)
    }

    const records = new Array<SyncLiveRecord | SyncDeletedRecord>(
      entries.length,
    )
    const recordJsons = new Array<string>(entries.length)
    for (let i = 0; i < entries.length; i++) {
      records[i] = entries[i].record
      recordJsons[i] = entries[i].json
    }

    const answer: PreSerializedSyncAnswer = {
      epoch: this.epoch,
      restart: false,
      restores: this.restores,
      results: this.results,
      records,
      position,
      more: count === null,
      count,
    }
    Object.defineProperty(answer, SYNC_ANSWER_JSON, {
      value: this.serializeAnswer(recordJsons, position, count),
      enumerable: false,
    })
    return answer
  }

  private serializeAnswer(
    recordJsons: readonly string[],
    position: number,
    count: number | null,
  ): string {
    return `{"epoch":${JSON.stringify(this.epoch)},"restart":false,"restores":${JSON.stringify(this.restores)},"results":${JSON.stringify(this.results)},"records":[${recordJsons.join(",")}],"position":${position},"more":${count === null},"count":${count}}`
  }

  private toShown(item: SyncItem): Shown {
    const { kind, recordId: record, version } = item
    let shown: SyncLiveRecord | SyncDeletedRecord
    if (item.deletedAt) {
      shown = {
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
    } else {
      const extra = this.describe(item)
      shown = extra
        ? { kind, record, version, fields: item.fields, ...extra }
        : { kind, record, version, fields: item.fields }
    }
    const json = JSON.stringify(shown)
    return { record: shown, json, size: Buffer.byteLength(json) + 1 }
  }
}

/** Finds what a kind shows beside the fields of a live item. */
export const describeWith =
  (kinds: ReadonlyMap<string, { actions: KindActions }>) =>
  (item: SyncItem): object | undefined =>
    kinds.get(item.kind)?.actions.describe?.(item)
