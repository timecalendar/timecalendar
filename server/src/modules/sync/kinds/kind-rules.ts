import type { SyncChange } from "modules/sync/engine/read-request"
import type { Outcome, SyncItem } from "modules/sync/engine/sync-item"
import type { SyncWork } from "modules/sync/engine/sync-work"
import type { RefusalReason } from "modules/sync/engine/refusal-reason"
import type { FieldCheck } from "modules/sync/kinds/field-checks"
import type { SyncKind } from "modules/sync/kinds/sync-kind"

/**
 * Everything the server needs to accept edits on one kind. A new kind is one
 * file with this, and one line in `SYNC_RULES`.
 */
export interface KindRules<Fields extends object = Record<string, unknown>> {
  kind: SyncKind<Fields>
  /** Each field, with its form, its limit and whether null clears it. */
  fields: { readonly [Name in keyof Fields]-?: FieldCheck }
  /** Fields that never change once written. */
  writtenOnce?: readonly (keyof Fields)[]
  /**
   * What a student would miss: a deletion that had not seen the latest of one
   * of them carries the whole item as `discarded`.
   */
  offeredBack?: readonly (keyof Fields)[]
  /**
   * What the kind does beside its fields. Called once in each sync that holds
   * the lock of the account, before anything is applied, with the changes of
   * this kind. It loads what they need, and may remember it for its actions.
   */
  open?: (
    work: SyncWork,
    changes: readonly SyncChange[],
  ) => Promise<KindActions>
}

/** What an edit wrote on an item: nothing when `version` is null. */
export interface WrittenFields {
  version: number | null
  /** The fields where the value of the account stays. */
  older: string[]
  reason?: "record_too_large" | "account_full"
}

/** What an action may do with the fields of the change. */
export interface EditTools {
  /** Puts fields on an item, with the rules of any edit. */
  write: (item: SyncItem, fields: Record<string, unknown>) => WrittenFields
  /** The fields that `write` would take, with their values. It writes nothing. */
  win: (
    item: SyncItem,
    fields: Record<string, unknown>,
  ) => Record<string, unknown>
  /**
   * Gives `into` the fields it never had, from the item of this change as it is
   * once the change is applied. `own` is that item, null for a creation. Returns
   * the fields of the change that `into` did not take.
   */
  fill: (
    into: SyncItem,
    own: SyncItem | null,
    fields: Record<string, unknown>,
  ) => string[]
}

/** Every one is optional. They run in the transaction of the sync. */
export interface KindActions {
  /**
   * Why an unknown item cannot be created, for a reason about the whole item.
   * With `incomplete`, the reasons of its fields are left out.
   */
  refuseCreation?: (change: SyncChange) => RefusalReason | null
  /**
   * Answers a good creation in another way: `gone`, `merged`.
   */
  insteadOfCreation?: (
    change: SyncChange,
    fields: Record<string, unknown>,
    tools: EditTools,
  ) => Outcome | null
  /**
   * Answers a good edit of a live item that does more than write its fields.
   * Null: an edit like any other.
   */
  insteadOfEdit?: (
    change: SyncChange,
    fields: Record<string, unknown>,
    present: SyncItem,
    tools: EditTools,
  ) => Outcome | null
  /**
   * Answers the deletion of a live item that does not delete it. Null: a deletion like
   * any other.
   */
  insteadOfDeletion?: (
    change: SyncChange,
    present: SyncItem,
    tools: EditTools,
  ) => Outcome | null
  /**
   * The items that a deletion takes along, in the order of their versions. The
   * account may not have the item itself.
   */
  deletedWith?: (recordId: string) => SyncItem[]
  /** What a live record shows beside its fields. */
  describe?: (item: SyncItem) => object
  /**
   * Writes in the other tables of the kind. It receives the items of this kind
   * that changed, as they are stored: a change that did not fit in the answer
   * was not applied, and is not there.
   */
  save?: (items: readonly SyncItem[]) => Promise<void>
}
