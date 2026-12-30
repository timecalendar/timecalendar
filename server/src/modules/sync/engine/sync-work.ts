import type { Account } from "modules/account/models/account.entity"
import {
  type ItemName,
  keyOf,
  sizeOf,
  storedSizeOf,
  type SyncItem,
} from "modules/sync/engine/sync-item"
import type {
  AcceptedChange,
  SyncRepository,
} from "modules/sync/repositories/sync.repository"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"
import type { EntityManager } from "typeorm"

/** The four numbers of an account that a sync changes. */
export type Counters = Pick<
  Account,
  "version" | "storedBytes" | "liveRecords" | "totalRecords"
>

const countersOf = ({
  version,
  storedBytes,
  liveRecords,
  totalRecords,
}: Counters): Counters => ({
  version,
  storedBytes,
  liveRecords,
  totalRecords,
})

/**
 * A full account still takes the edits, so that nobody loses a text. This stops
 * the ones that no student writes.
 */
export const EDITED_ACCOUNT_BYTES = 2 * SYNC_LIMITS.accountBytes

const numberOf = (one: unknown) => (one ? 1 : 0)

/**
 * One account while its row is locked: what was loaded, and what the changes of
 * this request make of it, in memory.
 *
 * A change is applied, then `keep()` accepts it. The last one may be left out,
 * when its records do not fit in the answer: only what was kept is saved.
 */
export class SyncWork {
  readonly accountId: string
  private readonly current: Counters
  private keptCounters: Counters

  /** Null: loaded, and the account does not have it. */
  private readonly items = new Map<string, SyncItem | null>()
  private readonly observers = new Map<string, ((item: SyncItem) => void)[]>()
  private readonly accepted = new Map<string, AcceptedChange>()
  /** The version of each field written in this request, by item and field. */
  private readonly writtenHere = new Map<string, number>()

  /** Of the change being applied. */
  private changedNow = new Map<string, SyncItem>()
  private acceptedNow: AcceptedChange[] = []

  private readonly keptItems = new Map<string, SyncItem>()
  private readonly keptAccepted: AcceptedChange[] = []

  constructor(
    readonly manager: EntityManager,
    private readonly store: SyncRepository,
    account: Account,
    readonly now: Date,
  ) {
    this.accountId = account.id
    this.current = countersOf(account)
    this.keptCounters = countersOf(account)
  }

  // What the account holds

  async load(names: ItemName[]) {
    const missing = new Map(
      names
        .filter((name) => !this.items.has(keyOf(name)))
        .map((name) => [keyOf(name), name]),
    )
    this.remember(
      await this.store.loadItems(this.manager, this.accountId, [
        ...missing.values(),
      ]),
    )
    for (const key of missing.keys())
      if (!this.items.has(key)) this.items.set(key, null)
  }

  /** `condition` is SQL on `sync_record`, with $2 and following. */
  async loadWhere(condition: string, parameters: unknown[]) {
    this.remember(
      await this.store.loadItemsWhere(
        this.manager,
        this.accountId,
        condition,
        parameters,
      ),
    )
  }

  /** Items read from the table before anything was changed. */
  remember(items: readonly SyncItem[]) {
    for (const item of items) {
      this.items.set(keyOf(item), item)
      this.notify(item)
    }
  }

  /** Runs on items of this kind already loaded and on any loaded or written later. */
  observe(kind: string, onItem: (item: SyncItem) => void) {
    const list = this.observers.get(kind) ?? []
    list.push(onItem)
    this.observers.set(kind, list)
    for (const item of this.items.values())
      if (item?.kind === kind) onItem(item)
  }

  private notify(item: SyncItem) {
    const list = this.observers.get(item.kind)
    if (!list) return
    for (let i = 0; i < list.length; i++) list[i](item)
  }

  find(kind: string, recordId: string): SyncItem | null {
    const item = this.items.get(keyOf({ kind, recordId }))
    if (item === undefined)
      throw new Error(`This ${kind} must be loaded before it is read`)
    return item
  }

  /** The items of a kind that were loaded or written, not all of them. */
  itemsOf(kind: string): SyncItem[] {
    const all = [...this.items.values()]
    return all.filter((item): item is SyncItem => item?.kind === kind)
  }

  // What a change does

  /** Gives the item the next version. */
  put(item: Omit<SyncItem, "version">): SyncItem {
    const before = this.items.get(keyOf(item)) ?? null
    const stored: SyncItem = { ...item, version: ++this.current.version }
    this.current.totalRecords += numberOf(!before)
    this.current.liveRecords +=
      numberOf(!item.deletedAt) - numberOf(before && !before.deletedAt)
    this.current.storedBytes +=
      storedSizeOf(stored) - (before ? storedSizeOf(before) : 0)
    this.items.set(keyOf(stored), stored)
    this.changedNow.set(keyOf(stored), stored)
    this.notify(stored)
    return stored
  }

  /**
   * Leaves the marker of a deleted item, even of one the server never had. The
   * last values stay for 30 days, for support. `written` names the fields of
   * `discarded` that this change wrote: they have the version of the marker.
   */
  mark(
    kind: string,
    recordId: string,
    {
      discarded = null,
      mergedInto = null,
      written = [],
    }: Partial<Pick<SyncItem, "discarded" | "mergedInto">> & {
      written?: readonly string[]
    } = {},
  ): SyncItem {
    const present = this.items.get(keyOf({ kind, recordId }))
    const fieldVersions = { ...present?.fieldVersions }
    // `fields` keeps the value before this change, and the time of that one.
    for (const name of written)
      fieldVersions[name] = {
        version: this.version + 1,
        typed: fieldVersions[name]?.typed ?? 0,
      }
    return this.put({
      kind,
      recordId,
      fields: present?.fields ?? {},
      fieldVersions,
      deletedAt: this.now,
      mergedInto,
      discarded,
    })
  }

  hasRoomForAnItem(): boolean {
    return this.current.totalRecords < SYNC_LIMITS.allRecords
  }

  /** Whether a new item with these fields goes above a limit of the account. */
  isFullFor(fields: Record<string, unknown>): boolean {
    return (
      !this.hasRoomForAnItem() ||
      this.current.liveRecords >= SYNC_LIMITS.liveRecords ||
      this.current.storedBytes + sizeOf(fields) > SYNC_LIMITS.accountBytes
    )
  }

  /** Whether an edit that adds these bytes to an item may be stored. */
  hasRoomToGrow(bytes: number): boolean {
    return (
      bytes <= 0 || this.current.storedBytes + bytes <= EDITED_ACCOUNT_BYTES
    )
  }

  get version(): number {
    return this.current.version
  }

  // What was accepted, now and before

  async loadAccepted(ids: string[]) {
    const found = await this.store.loadAccepted(this.manager, this.accountId, [
      ...new Set(ids),
    ])
    for (const change of found) this.accepted.set(change.changeId, change)
  }

  findAccepted(changeId: string): AcceptedChange | undefined {
    return this.accepted.get(changeId)
  }

  accept(change: AcceptedChange) {
    this.accepted.set(change.changeId, change)
    this.acceptedNow.push(change)
  }

  /** The changes after it, in this request, have seen what it wrote. */
  noteWritten({
    kind,
    recordId,
    written,
  }: Pick<AcceptedChange, "kind" | "recordId" | "written">) {
    if (kind === null || recordId === null) return
    const key = keyOf({ kind, recordId })
    for (const [field, version] of Object.entries(written)) {
      const before = this.writtenHere.get(`${key}\n${field}`) ?? 0
      this.writtenHere.set(`${key}\n${field}`, Math.max(before, version))
    }
  }

  lastWrittenHere(item: ItemName, field: string): number {
    return this.writtenHere.get(`${keyOf(item)}\n${field}`) ?? 0
  }

  // The end of a change, and of the request

  /** The items the change being applied wrote. */
  get changed(): SyncItem[] {
    return [...this.changedNow.values()]
  }

  keep() {
    for (const [key, item] of this.changedNow) this.keptItems.set(key, item)
    this.keptAccepted.push(...this.acceptedNow)
    this.changedNow = new Map()
    this.acceptedNow = []
    this.keptCounters = countersOf(this.current)
  }

  get kept() {
    return {
      items: [...this.keptItems.values()],
      accepted: this.keptAccepted,
      counters: this.keptCounters,
    }
  }
}
