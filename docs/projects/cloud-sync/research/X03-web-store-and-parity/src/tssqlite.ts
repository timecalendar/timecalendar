import { createCollection } from "@tanstack/db"
import { BrowserCollectionCoordinator, createBrowserWASQLitePersistence, openBrowserWASQLiteOPFSDatabase, persistedCollectionOptions } from "@tanstack/browser-db-sqlite-persistence"
const run = async (v: number, write: boolean) => { const database = await openBrowserWASQLiteOPFSDatabase({ databaseName: "tc.sqlite", timeoutMs: 8000 } as any)
  const persistence = createBrowserWASQLitePersistence({ database, coordinator: new BrowserCollectionCoordinator({ dbName: "tc" }) } as any)
  const col: any = createCollection(persistedCollectionOptions({ id: "personal", getKey: (r: any) => r.id, persistence, schemaVersion: v } as any) as any)
  await col.preload(); if (write) await col.insert({ id: "p1", title: "Dentiste" }).when('settled'); return col.toArray.map((r: any) => r.title) }
Object.assign(window, { run, ready: true })
