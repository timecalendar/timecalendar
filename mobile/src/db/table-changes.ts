import { getTableConfig, type SQLiteTable } from "drizzle-orm/sqlite-core"
import { addDatabaseChangeListener } from "expo-sqlite"

// expo-sqlite sends one event per changed row, to each of its listeners, and a sync
// changes thousands of rows. So the app has one listener for all who follow a table,
// and tells them all in the same task: React then draws the screens once for the whole
// write, where a timer for each of them would draw after every single read.

interface Follower {
  names: ReadonlySet<string>
  /** At each changed row, before anyone reads. Keep it to a few instructions. */
  onRow?: () => void
  /** Once, after the last event of a burst. */
  onSettled?: () => void
}

const followers = new Set<Follower>()
const waiting = new Set<Follower>()
let timer: ReturnType<typeof setTimeout> | undefined
let connection: { remove: () => void } | undefined

function tellAll(): void {
  timer = undefined
  const told = [...waiting]
  waiting.clear()
  const failures: unknown[] = []
  for (const follower of told) {
    // One of those before may have made this one leave.
    if (!followers.has(follower)) continue
    try {
      follower.onSettled?.()
    } catch (error) {
      failures.push(error)
    }
  }
  if (failures.length > 0) throw failures[0]
}

function hear({ tableName }: { tableName: string }): void {
  let isAwaited = false
  for (const follower of followers) {
    if (!follower.names.has(tableName)) continue
    follower.onRow?.()
    if (!follower.onSettled) continue
    waiting.add(follower)
    isAwaited = true
  }
  if (!isAwaited) return
  if (timer !== undefined) clearTimeout(timer)
  timer = setTimeout(tellAll, 0)
}

function follow(follower: Follower): () => void {
  followers.add(follower)
  connection ??= addDatabaseChangeListener(hear)
  return () => {
    followers.delete(follower)
    waiting.delete(follower)
    if (waiting.size === 0 && timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
    if (followers.size > 0) return
    connection?.remove()
    connection = undefined
  }
}

const namesOf = (tables: readonly SQLiteTable[]): ReadonlySet<string> =>
  new Set(tables.map((table) => getTableConfig(table).name))

/**
 * Calls `listener` once after each burst of changes to any of `tables`, in the same
 * task as everyone else who follows one of them.
 */
export function subscribeToTableChanges(
  tables: readonly SQLiteTable[],
  listener: () => void,
): () => void {
  return follow({ names: namesOf(tables), onSettled: listener })
}

/**
 * A number that grows with each change of `tables`, as soon as the change is known:
 * what was read under another number is out of date.
 */
export function trackTableChanges(
  tables: readonly SQLiteTable[],
): () => number {
  let changes = 0
  // Never removed: whoever keeps a read keeps it for the life of the app.
  follow({ names: namesOf(tables), onRow: () => (changes += 1) })
  return () => changes
}
