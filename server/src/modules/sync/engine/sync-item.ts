import type { SyncResult } from "modules/sync/models/sync-message.model"
import type { SyncRecord } from "modules/sync/models/sync-record.entity"

/** One item as it is stored. Never changed in place: an edit makes a new one. */
export type SyncItem = Readonly<
  Pick<
    SyncRecord,
    | "kind"
    | "recordId"
    | "version"
    | "fields"
    | "fieldVersions"
    | "deletedAt"
    | "mergedInto"
    | "discarded"
  >
>

/** What names an item in its account. */
export type ItemName = Pick<SyncItem, "kind" | "recordId">

export const keyOf = ({ kind, recordId }: ItemName) => `${kind}\n${recordId}`

/** The result of a change, without its id. */
export type Outcome = Omit<SyncResult, "id">

/** The size of a value in an answer and in the table, in bytes. */
export const sizeOf = (value: unknown): number =>
  Buffer.byteLength(JSON.stringify(value))

/** What an item counts in the stored size of its account. */
export const storedSizeOf = ({
  fields,
  discarded,
}: Pick<SyncItem, "fields" | "discarded">): number =>
  sizeOf(fields) + (discarded ? sizeOf(discarded) : 0)
