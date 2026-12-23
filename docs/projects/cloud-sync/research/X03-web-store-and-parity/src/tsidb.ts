import { createCollection, createIndexedDB, indexedDBCollectionOptions } from "@tanstack/db"
const q = new URLSearchParams(location.search); const version = Number(q.get("v") ?? 1); const stores = version > 1 ? ["ev", "outbox", "hidden"] : ["ev", "outbox"]
const start = async () => { const db = await (createIndexedDB as any)({ name: "ts-idb", version, stores }); const col: any = createCollection((indexedDBCollectionOptions as any)({ db, name: "ev", getKey: (r: any) => r.id })); await col.preload(); col.subscribeChanges(() => {}); (window as any).col = col; return col.status }
Object.assign(window, { start, ready: true })
