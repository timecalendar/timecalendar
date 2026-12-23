import { Dexie } from "dexie"
import type { SyncStore, Tx } from "../packages/sync-core/src/index"
export const openDexie = (name: string) => { const db: any = new Dexie(name); db.version(1).stores({ rows: "key", unsent: "[key+field]", meta: "id" }); return db }
export const dexieStore = (db: any): SyncStore => {
  const tx: Tx = {
    getRow: (k) => db.rows.get(k), putRow: async (r) => { await db.rows.put(r) },
    listUnsent: () => db.unsent.toArray(), addUnsent: async (u) => { await db.unsent.put(u) }, clearUnsent: async () => { await db.unsent.clear() },
    getState: async () => { const m = await db.meta.get("sync"); return { cursor: m?.cursor ?? 0, batch: m?.batch ?? null } },
    setState: async (s) => { await db.meta.put({ id: "sync", ...s }) },
  }
  return { tx: (fn) => db.transaction("rw", db.rows, db.unsent, db.meta, () => fn(tx)) }
}
