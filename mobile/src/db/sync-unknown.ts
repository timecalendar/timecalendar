import type { RecordRef } from "@timecalendar/client-core/sync"
import { and, eq, sql } from "drizzle-orm"

import type { Fields } from "./record-kinds"
import { syncUnknown } from "./schema"
import type { Statements } from "./statements"
import type { Writer } from "./write-records"

// What an account sent and this version has no place for: a copy beside the item. It
// goes away with the item, and an undo brings it back with it (write-records.ts).

type Copy = typeof syncUnknown.$inferSelect

export const isUnknown = ({ kind, record }: RecordRef) =>
  and(eq(syncUnknown.kind, kind), eq(syncUnknown.record, record))

export const findUnknown = (
  { tx, statements }: { tx: Writer; statements: Statements },
  { kind, record }: RecordRef,
): Copy | undefined =>
  statements
    .reuse("read unknown", () =>
      tx
        .select()
        .from(syncUnknown)
        .where(
          and(
            eq(syncUnknown.kind, sql.placeholder("kind")),
            eq(syncUnknown.record, sql.placeholder("record")),
          ),
        )
        .prepare(),
    )
    .get({ kind, record })

export function keepUnknown(
  tx: Writer,
  { kind, record }: RecordRef,
  fields: Fields,
  whole: boolean,
): Copy {
  const set = { fields: JSON.stringify(fields), whole }
  tx.insert(syncUnknown)
    .values({ kind, record, ...set })
    .onConflictDoUpdate({
      target: [syncUnknown.kind, syncUnknown.record],
      set,
    })
    .run()
  return { kind, record, ...set }
}
