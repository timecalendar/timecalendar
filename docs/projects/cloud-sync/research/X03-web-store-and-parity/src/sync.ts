import { edit, syncOnce } from "../packages/sync-core/src/index"
import { Dexie, liveQuery } from "dexie"
import { dexieStore, openDexie } from "./dexieStore"
const p = new URLSearchParams(location.search); const name = p.get("db") ?? "tc-acc1"
const db = openDexie(name); const store = dexieStore(db); const tab = p.get("tab") ?? "?"
const transport = async (body: unknown) => { const r = await fetch(`/api/sync?tab=${tab}`, { method: "POST", body: JSON.stringify(body) }); if (!r.ok) throw new Error("http " + r.status); return r.json() }
const events: string[] = []
/** One tab syncs at a time; the lock frees itself when that tab dies. */
const syncNow = () => navigator.locks.request(`sync:${name}`, async () => { events.push("lock"); for (let i = 0; i < 5; i++) if (await syncOnce(store, transport, () => crypto.randomUUID())) return "clean"; return "dirty" })
const seen: any[] = []
const watch = () => { liveQuery(() => db.rows.toArray()).subscribe((rows: any) => seen.push({ at: Date.now(), n: rows.length, rows })) }
Object.assign(window, { db, store, edit: (k: string, f: any, track = true) => edit(store, k, f, track), syncNow, seen, watch, events, Dexie, ready: true })
