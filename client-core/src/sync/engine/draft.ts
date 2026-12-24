import type {
  Fields,
  LocalRecord,
  OfferedText,
  QueueRow,
  RecordRef,
  Snapshot,
  SyncOperation,
} from "../contract"
import { isSame, keyOf } from "./rows"

type Records = Map<string, LocalRecord>

const byKey = (records: readonly LocalRecord[]): Records =>
  new Map(records.map((record) => [keyOf(record), record]))

const refOf = ({ kind, record }: RecordRef): RecordRef => ({ kind, record })

/** What must be written for `before` to become `after`. Null when equal. */
function getPut(
  before: LocalRecord | undefined,
  after: LocalRecord,
): SyncOperation | null {
  if (!before) return { do: "put", ...after }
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
  #queue: QueueRow[]
  readonly #offersBefore: ReadonlyMap<string, OfferedText>
  readonly #offers: Map<string, OfferedText>
  readonly #moves: SyncOperation[] = []

  constructor({
    records,
    queue,
    offers,
  }: Pick<Snapshot, "records" | "queue" | "offers">) {
    this.#before = byKey(records)
    this.#records = byKey(records)
    this.#queueBefore = queue
    this.#queue = [...queue]
    this.#offersBefore = new Map(offers.map((offer) => [keyOf(offer), offer]))
    this.#offers = new Map(this.#offersBefore)
  }

  get records(): readonly LocalRecord[] {
    return [...this.#records.values()]
  }

  get queue(): readonly QueueRow[] {
    return this.#queue
  }

  get offers(): readonly OfferedText[] {
    return [...this.#offers.values()]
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
    return this.#queue.find((row) => row.id === id)
  }

  rowsOf(ref: RecordRef): readonly QueueRow[] {
    return this.#queue.filter(
      ({ kind, record }) => kind === ref.kind && record === ref.record,
    )
  }

  /** At the end, or in the place of the row with the same id. */
  enqueue(row: QueueRow): void {
    const index = this.#queue.findIndex(({ id }) => id === row.id)
    if (index === -1) this.#queue.push(row)
    else this.#queue[index] = row
  }

  unqueue(rows: readonly QueueRow[]): void {
    const ids = new Set(rows.map(({ id }) => id))
    this.#queue = this.#queue.filter(({ id }) => !ids.has(id))
  }

  offer(offer: OfferedText): void {
    this.#offers.set(keyOf(offer), offer)
  }

  dropOffer(ref: RecordRef): void {
    this.#offers.delete(keyOf(ref))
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
    const kept = new Set(this.#queue.map(({ id }) => id))
    const gone = [...before.keys()].filter((id) => !kept.has(id))
    if (gone.length > 0) operations.push({ do: "unqueue", ids: gone })
    for (const row of this.#queue)
      if (before.get(row.id) !== row) operations.push({ do: "queue", row })

    for (const [key, offer] of this.#offersBefore)
      if (!this.#offers.has(key))
        operations.push({ do: "dropOffer", offer: refOf(offer) })
    for (const [key, offer] of this.#offers)
      if (this.#offersBefore.get(key) !== offer)
        operations.push({ do: "offer", offer })
    return operations
  }
}
