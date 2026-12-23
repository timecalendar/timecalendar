import { createCollection, localStorageCollectionOptions } from "@tanstack/db"
const col: any = createCollection(localStorageCollectionOptions({ id: "ev", storageKey: "ts-ev", getKey: (r: any) => r.id }) as any)
col.subscribeChanges(() => {}); Object.assign(window, { col, ready: true })
