import { getTableConfig, type SQLiteTable } from "drizzle-orm/sqlite-core"
import { addDatabaseChangeListener } from "expo-sqlite"

// Single multiplexed native listener across every live query and store:
// expo-sqlite fires sqlite3_update_hook once per changed row, so registering
// one native listener per hook would multiply every bulk sync's 2N row hooks by
// ~30-40 mounted subscribers. One shared listener collects dirty table names in
// O(1) and flushes affected subscribers once on the trailing macrotask.
const listenersByTable = new Map<string, Set<() => void>>()
let nativeSubscription: { remove(): void } | undefined
let pendingTables = new Set<string>()
let flushTimer: ReturnType<typeof setTimeout> | undefined

function flushPendingChanges(): void {
  flushTimer = undefined
  const changed = pendingTables
  pendingTables = new Set<string>()
  const toNotify = new Set<() => void>()
  for (const tableName of changed) {
    const subscribers = listenersByTable.get(tableName)
    if (subscribers === undefined) continue
    for (const listener of subscribers) toNotify.add(listener)
  }
  for (const listener of toNotify) listener()
}

function attachNativeListener(): void {
  if (nativeSubscription !== undefined) return
  nativeSubscription = addDatabaseChangeListener(({ tableName }) => {
    if (!listenersByTable.has(tableName)) return
    pendingTables.add(tableName)
    if (flushTimer !== undefined) clearTimeout(flushTimer)
    flushTimer = setTimeout(flushPendingChanges, 0)
  })
}

function detachNativeListenerIfIdle(): void {
  if (listenersByTable.size > 0) return
  if (flushTimer !== undefined) {
    clearTimeout(flushTimer)
    flushTimer = undefined
  }
  pendingTables.clear()
  nativeSubscription?.remove()
  nativeSubscription = undefined
}

/**
 * Calls `listener` once after each burst of changes to any of `tableNames`.
 */
export function subscribeToTableNameChanges(
  tableNames: readonly string[],
  listener: () => void,
): () => void {
  if (tableNames.length === 0) return () => {}
  for (const name of tableNames) {
    let set = listenersByTable.get(name)
    if (set === undefined) {
      set = new Set<() => void>()
      listenersByTable.set(name, set)
    }
    set.add(listener)
  }
  attachNativeListener()
  return () => {
    for (const name of tableNames) {
      const set = listenersByTable.get(name)
      if (set === undefined) continue
      set.delete(listener)
      if (set.size === 0) listenersByTable.delete(name)
    }
    detachNativeListenerIfIdle()
  }
}

/**
 * Calls `listener` once after each burst of changes to any of `tables`.
 * expo-sqlite emits one event per changed row, so a bulk write would otherwise
 * trigger one re-read per row; a trailing macrotask collapses the burst.
 */
export function subscribeToTableChanges(
  tables: readonly SQLiteTable[],
  listener: () => void,
): () => void {
  return subscribeToTableNameChanges(
    tables.map((table) => getTableConfig(table).name),
    listener,
  )
}
