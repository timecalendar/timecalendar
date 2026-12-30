import type {
  AnyRecord,
  Fields,
  LocalRecord,
  OfferedText,
  QueueRow,
  RecordRef,
  Snapshot,
  SyncOperation,
} from "../contract"
import { OfferIndex } from "./earlierOffers"
import { getOwnerEvent } from "./items"
import { isDeleting, isSame, keyOf } from "./rows"

type Records = Map<string, LocalRecord>

const EMPTY_ROWS: readonly QueueRow[] = []

const byKey = (records: readonly LocalRecord[]): Records =>
  new Map(records.map((record) => [keyOf(record), record]))

const refOf = ({ kind, record }: RecordRef): RecordRef => ({ kind, record })

/** What must be written for `before` to become `after`. Null when equal. */
function getPut(
  before: LocalRecord | undefined,
  after: LocalRecord,
): SyncOperation | null {
  if (!before) return { do: "put", ...after }
  if (before === after) return null
  const fields = Object.fromEntries(
    Object.entries(after.fields).filter(
      ([name, value]) => !isSame(value, before.fields[name]),
    ),
  )
  const isCalendarSame = isSame(before.calendar, after.calendar)
  if (Object.keys(fields).length === 0 && isCalendarSame) return null
  return {
    do: "put",
    ...refOf(after),
    fields,
    ...(!isCalendarSame &&
      after.calendar !== undefined && { calendar: after.calendar }),
  }
}

/**
 * A copy of what was read, on which the engine works. It gives the shortest list
 * of operations that brings the storage to the same state.
 */
export class Draft {
  readonly #before: Records
  readonly #records: Records
  readonly #queueBefore: readonly QueueRow[]
  readonly #queueById = new Map<string, QueueRow>()
  readonly #rowsByRecord = new Map<string, Map<string, QueueRow>>()
  readonly #deletedEvents = new Map<string, number>()
  #queueCache: readonly QueueRow[] | null = null
  readonly #offersBefore: ReadonlyMap<string, OfferedText>
  readonly offerIndex: OfferIndex
  readonly #moves: SyncOperation[] = []

  constructor({
    records,
    queue,
    offers,
  }: Pick<Snapshot, "records" | "queue" | "offers">) {
    this.#before = byKey(records)
    this.#records = byKey(records)
    this.#queueBefore = queue
    for (const row of queue) this.#setQueueRow(row)
    this.#offersBefore = new Map(offers.map((offer) => [keyOf(offer), offer]))
    this.offerIndex = new OfferIndex(offers)
  }

  get records(): readonly LocalRecord[] {
    return [...this.#records.values()]
  }

  get queue(): readonly QueueRow[] {
    this.#queueCache ??= [...this.#queueById.values()]
    return this.#queueCache
  }

  get offers(): readonly OfferedText[] {
    return this.offerIndex.values()
  }

  findOffer(ref: RecordRef): OfferedText | undefined {
    return this.offerIndex.get(ref)
  }

  record(ref: RecordRef): LocalRecord | undefined {
    return this.#records.get(keyOf(ref))
  }

  put(record: LocalRecord): void {
    const present = this.record(record)
    this.#records.set(keyOf(record), {
      ...present,
      ...record,
      fields: { ...present?.fields, ...record.fields },
    })
  }

  putFields(ref: RecordRef, fields: Fields): void {
    this.put({ ...refOf(ref), fields })
  }

  remove(ref: RecordRef): void {
    this.#records.delete(keyOf(ref))
  }

  /** What the app keeps under the old id follows, so the storage does it. */
  moveCalendar(from: string, to: string): void {
    const old = this.record({ kind: "calendar", record: from })
    if (!old) return
    this.#moves.push({ do: "moveCalendar", from, to })
    for (const records of [this.#before, this.#records]) {
      records.delete(keyOf(old))
      const moved = { ...old, record: to }
      if (!records.has(keyOf(moved))) records.set(keyOf(moved), moved)
    }
  }

  row(id: string): QueueRow | undefined {
    return this.#queueById.get(id)
  }

  rowsOf(ref: RecordRef): readonly QueueRow[] {
    const bucket = this.#rowsByRecord.get(keyOf(ref))
    return bucket ? [...bucket.values()] : EMPTY_ROWS
  }

  /** Its event is deleted here, which deletes it too, and the account will know. */
  isEventDeletedHere({ fields = {} }: Pick<AnyRecord, "fields">): boolean {
    if (this.#deletedEvents.size === 0) return false
    const event = getOwnerEvent(fields)
    return event !== null && this.#deletedEvents.has(event)
  }

  /** At the end, or in the place of the row with the same id. */
  enqueue(row: QueueRow): void {
    this.#setQueueRow(row)
    this.#queueCache = null
  }

  unqueue(rows: readonly QueueRow[]): void {
    if (rows.length === 0) return
    let changed = false
    for (const row of rows) {
      const prev = this.#queueById.get(row.id)
      if (!prev) continue
      this.#queueById.delete(row.id)
      this.#removeFromSecondary(prev)
      changed = true
    }
    if (changed) this.#queueCache = null
  }

  offer(offer: OfferedText): void {
    this.offerIndex.set(offer)
  }

  dropOffer(ref: RecordRef): void {
    this.offerIndex.delete(ref)
  }

  #setQueueRow(row: QueueRow): void {
    const prev = this.#queueById.get(row.id)
    this.#queueById.set(row.id, row)
    if (prev) {
      this.#adjustDeletedEvent(prev, -1)
      this.#adjustDeletedEvent(row, 1)
      const prevKey = keyOf(prev)
      const nextKey = keyOf(row)
      if (prevKey === nextKey) {
        const bucket = this.#rowsByRecord.get(nextKey)
        if (bucket) {
          bucket.set(row.id, row)
          return
        }
      } else {
        const prevBucket = this.#rowsByRecord.get(prevKey)
        if (prevBucket) {
          prevBucket.delete(prev.id)
          if (prevBucket.size === 0) this.#rowsByRecord.delete(prevKey)
        }
        const existing = this.#rowsByRecord.get(nextKey)
        if (existing) {
          const rebuilt = new Map<string, QueueRow>()
          for (const one of this.#queueById.values()) {
            if (keyOf(one) === nextKey) rebuilt.set(one.id, one)
          }
          this.#rowsByRecord.set(nextKey, rebuilt)
          return
        }
      }
    } else {
      this.#adjustDeletedEvent(row, 1)
    }
    const recordKey = keyOf(row)
    let bucket = this.#rowsByRecord.get(recordKey)
    if (!bucket) {
      bucket = new Map()
      this.#rowsByRecord.set(recordKey, bucket)
    }
    bucket.set(row.id, row)
  }

  #adjustDeletedEvent(row: QueueRow, delta: 1 | -1): void {
    if (row.kind !== "personalEvent" || !isDeleting(row)) return
    const next = (this.#deletedEvents.get(row.record) ?? 0) + delta
    if (next <= 0) this.#deletedEvents.delete(row.record)
    else this.#deletedEvents.set(row.record, next)
  }

  #removeFromSecondary(row: QueueRow): void {
    const recordKey = keyOf(row)
    const bucket = this.#rowsByRecord.get(recordKey)
    if (bucket) {
      bucket.delete(row.id)
      if (bucket.size === 0) this.#rowsByRecord.delete(recordKey)
    }
    this.#adjustDeletedEvent(row, -1)
  }

  getOperations(): readonly SyncOperation[] {
    const operations = [...this.#moves]
    for (const [key, record] of this.#before)
      if (!this.#records.has(key))
        operations.push({ do: "remove", ...refOf(record) })
    for (const [key, record] of this.#records) {
      const put = getPut(this.#before.get(key), record)
      if (put) operations.push(put)
    }

    const before = new Map(this.#queueBefore.map((row) => [row.id, row]))
    const gone: string[] = []
    for (const id of before.keys()) if (!this.#queueById.has(id)) gone.push(id)
    if (gone.length > 0) operations.push({ do: "unqueue", ids: gone })
    for (const row of this.#queueById.values())
      if (before.get(row.id) !== row) operations.push({ do: "queue", row })

    for (const offer of this.#offersBefore.values())
      if (!this.offerIndex.has(offer))
        operations.push({ do: "dropOffer", offer: refOf(offer) })
    for (const [key, offer] of this.offerIndex.entries())
      if (this.#offersBefore.get(key) !== offer)
        operations.push({ do: "offer", offer })
    return operations
  }
}
