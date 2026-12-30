import type {
  AnyRecord,
  FieldDifference,
  Fields,
  Json,
  LocalRecord,
  OfferedText,
  QueueRow,
  RecordRef,
  Refusal,
  Snapshot,
  SyncOperation,
} from "../contract"
import { isKnownKind, KINDS } from "../contract"
import { OfferIndex } from "../engine/earlierOffers"
import { sendRefused, splitCreation } from "../engine/rows"
import { dateDifferences, type Sides } from "./dates"
import {
  getEventOf,
  has,
  isIdentical,
  isSaidField,
  isSame,
  keyOf,
  knownFieldsOf,
  textOf,
} from "./values"

/** `kept`: the fields that name the item. */
type Unnamed = Omit<FieldDifference, "name" | "date"> & {
  readonly kept: Fields
}

/**
 * What the device will hold. The rules write here, and `getOperations` compares
 * the result with what the device holds now. So a second comparison, which finds
 * the result already there, has nothing to do.
 */
export class Plan {
  readonly records: Map<string, LocalRecord>
  /** The rows of each item, the oldest first. */
  readonly rows = new Map<string, readonly QueueRow[]>()
  readonly #differences: Unnamed[] = []
  readonly #device: Snapshot
  readonly #newId: () => string
  /** The records once the calendars have moved. */
  readonly #present: Map<string, LocalRecord>
  readonly #moves: { from: string; to: string }[] = []
  readonly #offersBefore: ReadonlyMap<string, OfferedText>
  readonly offerIndex: OfferIndex
  readonly #touchedOffers = new Map<string, RecordRef>()
  readonly #seenByRepairs: number
  #sides: Sides = { onDevice: [], inAccount: [] }

  constructor(
    device: Snapshot,
    queue: readonly QueueRow[],
    seenByRepairs: number,
    newId: () => string,
  ) {
    this.#device = device
    this.#newId = newId
    this.#seenByRepairs = seenByRepairs
    this.records = new Map(device.records.map((item) => [keyOf(item), item]))
    this.#present = new Map(this.records)
    this.#offersBefore = new Map(
      device.offers.map((offer) => [keyOf(offer), offer]),
    )
    this.offerIndex = new OfferIndex(device.offers)
    for (const row of queue) this.addRow(row)
  }

  /** The items of this moment: the rules move and remove them on the way. */
  listRecords(): readonly LocalRecord[] {
    return [...this.records.values()]
  }

  get queue(): readonly QueueRow[] {
    return [...this.rows.values()].flat()
  }

  rowsOf(key: string): readonly QueueRow[] {
    return this.rows.get(key) ?? []
  }

  /** Finished or not: an accepted creation has left the plan already. */
  creationsOf(item: RecordRef): readonly QueueRow[] {
    return this.#device.queue.filter(
      ({ kind, record, action }) =>
        action === "create" && kind === item.kind && record === item.record,
    )
  }

  addRow(row: QueueRow) {
    const key = keyOf(row)
    this.rows.set(key, [...this.rowsOf(key), row])
  }

  /** A row for something nobody typed now: it only fills (D02). */
  makeRepair(
    { kind, record }: RecordRef,
    action: "create" | "set",
    fields: readonly string[],
    refused: readonly Refusal[] = [],
  ): QueueRow {
    return {
      kind,
      record,
      id: this.#newId(),
      action,
      fields,
      at: null,
      seen: this.#seenByRepairs,
      replaces: [],
      accepted: null,
      refused,
    }
  }

  /** The account has this calendar by now: nothing holds its rows back. */
  sendRefused(key: string) {
    const rows = sendRefused(this.rowsOf(key), this.#newId)
    if (rows) this.rows.set(key, rows)
  }

  /** Another creation comes: each value of this one is an edit of its own. */
  splitCreation(rows: readonly QueueRow[], creation: QueueRow) {
    return splitCreation(rows, creation, this.#newId)
  }

  put(record: LocalRecord) {
    this.records.set(keyOf(record), record)
  }

  /** The item and its rows. */
  remove(key: string) {
    this.records.delete(key)
    this.rows.delete(key)
  }

  /** What the app keeps under the old id goes to the new one. */
  moveCalendar(from: LocalRecord, to: string) {
    this.#moves.push({ from: from.record, to })
    this.remove(keyOf(from))
    this.#present.delete(keyOf(from))
    const key = keyOf({ kind: from.kind, record: to })
    if (this.#present.has(key)) return
    this.#present.set(key, { ...from, record: to })
  }

  get offers(): readonly OfferedText[] {
    return this.offerIndex.values()
  }

  findOffer(ref: RecordRef): OfferedText | undefined {
    return this.offerIndex.get(ref)
  }

  offer(offer: OfferedText) {
    this.offerIndex.set(offer)
    this.#touchedOffers.set(keyOf(offer), {
      kind: offer.kind,
      record: offer.record,
    })
  }

  dropOffer(offer: RecordRef) {
    this.offerIndex.delete(offer)
    this.#touchedOffers.set(keyOf(offer), {
      kind: offer.kind,
      record: offer.record,
    })
  }

  /** The value of the account was kept. Not said for what changes nothing here. */
  addDifference(
    item: RecordRef,
    field: string,
    onDevice: Json,
    inAccount: Json,
    kept: Fields,
  ) {
    const { kind, record } = item
    if (!isKnownKind(kind) || !knownFieldsOf(kind).includes(field)) return
    if (!isSaidField(field)) return
    if (isSame(field, onDevice, inAccount)) return
    this.#differences.push({ kind, record, field, onDevice, inAccount, kept })
  }

  /** Before the deletions and the values of the account change what is here. */
  keepSides(account: InAccount) {
    this.#sides = {
      onDevice: this.listRecords(),
      inAccount: [...account.live.values()],
    }
  }

  /** Read at the end: the events that name a date may come after it. */
  getDifferences(): readonly FieldDifference[] {
    let readDate: ReturnType<typeof dateDifferences> | undefined
    return this.#differences.map(({ kept, ...one }) => {
      if (one.kind !== "dateMark")
        return { ...one, name: getName(one.kind, one.field, kept) }
      readDate ??= dateDifferences(this.#sides, this.listRecords())
      return { ...one, ...readDate({ ...one, fields: kept }) }
    })
  }

  getOperations(): SyncOperation[] {
    return [
      ...this.#moves.map((move) => ({ do: "moveCalendar" as const, ...move })),
      ...this.getOfferOperations(),
      ...this.#getRecords(),
      ...this.#getRows(),
    ]
  }

  /** What changes in the lines until now. */
  getOfferOperations(): SyncOperation[] {
    const operations: SyncOperation[] = []
    for (const [key, ref] of this.#touchedOffers) {
      const old = this.#offersBefore.get(key)
      const current = this.offerIndex.get(ref)
      if (current) {
        if (!isIdentical(current, old))
          operations.push({ do: "offer", offer: current })
      } else if (old) {
        const { kind, record } = old
        operations.push({ do: "dropOffer", offer: { kind, record } })
      }
    }
    return operations
  }

  #getRecords(): SyncOperation[] {
    const operations: SyncOperation[] = []
    for (const [key, { kind, record }] of this.#present)
      if (!this.records.has(key))
        operations.push({ do: "remove", kind, record })
    for (const [key, item] of this.records) {
      const change = getChange(this.#present.get(key), item)
      if (change) operations.push({ do: "put", ...change })
    }
    return operations
  }

  /**
   * An edit never leaves before the creation of its item, so an old row that now
   * follows a new one goes to the end with it. The others stay in their place.
   */
  #getRows(): SyncOperation[] {
    const old = new Map(this.#device.queue.map((row) => [row.id, row]))
    const staying = new Set<string>()
    const changed: QueueRow[] = []
    const added: QueueRow[] = []
    for (const rows of this.rows.values()) {
      const firstNew = rows.findIndex(({ id }) => !old.has(id))
      const end = firstNew === -1 ? rows.length : firstNew
      for (const row of rows.slice(0, end)) {
        staying.add(row.id)
        if (!isIdentical(row, old.get(row.id))) changed.push(row)
      }
      added.push(...rows.slice(end))
    }
    const gone = this.#device.queue.flatMap(({ id }) =>
      staying.has(id) ? [] : [id],
    )
    return [
      ...(gone.length > 0 ? [{ do: "unqueue" as const, ids: gone }] : []),
      ...[...changed, ...sortForSending(added)].map((row) => ({
        do: "queue" as const,
        row,
      })),
    ]
  }
}

const KIND_ORDER = Object.keys(KINDS)
/** An unknown kind goes last: it may name the others. */
const getRank = (kind: string) => {
  const rank = KIND_ORDER.indexOf(kind)
  return rank === -1 ? KIND_ORDER.length : rank
}

/** Calendars first and events before their tasks, else in the order found. */
const sortForSending = (rows: readonly QueueRow[]) =>
  [...rows].sort((a, b) => getRank(a.kind) - getRank(b.kind))

/** What `put` must say: the new fields only, null for nothing. */
function getChange(
  old: LocalRecord | undefined,
  item: LocalRecord,
): LocalRecord | null {
  if (!old) return item
  if (old === item) return null
  const { kind, record, calendar } = item
  const fields = Object.entries(item.fields).filter(
    ([name, value]) =>
      !has(old.fields, name) || !isIdentical(value, old.fields[name]),
  )
  const isCalendarNew =
    calendar !== undefined && !isIdentical(calendar, old.calendar)
  if (fields.length === 0 && !isCalendarNew) return null
  return {
    kind,
    record,
    fields: Object.fromEntries(fields),
    ...(isCalendarNew && { calendar }),
  }
}

/** What the student calls the item. */
function getName(kind: string, field: string, fields: Fields): string {
  if (kind === "subject")
    return (
      (field !== "title" && textOf(fields["title"])) ||
      textOf(fields["rawTitle"])
    )
  if (kind === "classMark") {
    const copy = fields["class"] as { readonly title?: Json } | undefined
    return textOf(copy?.title)
  }
  return textOf(fields["name"] ?? fields["title"] ?? fields["text"])
}

/** The items of the account by key, and what is asked of them often. */
export type InAccount = {
  readonly live: ReadonlyMap<string, AnyRecord & { readonly fields: Fields }>
  readonly deleted: ReadonlyMap<string, AnyRecord>
}

const isWithFields = (
  item: AnyRecord,
): item is AnyRecord & { readonly fields: Fields } => item.fields !== undefined

export function readAccount(downloaded: readonly AnyRecord[]): InAccount {
  const live = new Map<string, AnyRecord & { readonly fields: Fields }>()
  const deleted = new Map<string, AnyRecord>()
  for (const item of downloaded) {
    if (item.deleted) deleted.set(keyOf(item), item)
    else
      live.set(keyOf(item), isWithFields(item) ? item : { ...item, fields: {} })
  }
  return { live, deleted }
}

/** The items of `records` that belong to each personal event. */
export function groupTasks<T extends RecordRef>(
  records: Iterable<T>,
  readFields: (item: T) => Fields | undefined,
): Map<string, T[]> {
  const byEvent = new Map<string, T[]>()
  for (const item of records) {
    const event = getEventOf(item.kind, readFields(item))
    if (event === null) continue
    const tasks = byEvent.get(event)
    if (tasks) tasks.push(item)
    else byEvent.set(event, [item])
  }
  return byEvent
}
