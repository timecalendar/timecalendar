import { is } from "drizzle-orm"
import type { AnySQLiteSelect } from "drizzle-orm/sqlite-core"
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core"
import { useEffect, useRef, useState } from "react"

import { subscribeToTableNameChanges } from "./table-changes"

// The seam's reactive relational read — a DROP-IN for Drizzle's `useLiveQuery`
// (same `(query, deps?)` signature, same `{ data, error, updatedAt }` return), so
// no consumer changes when the @/db seam swaps its re-export for this. It exists
// because the stock hook re-runs its FULL query on EVERY expo-sqlite change event,
// and expo-sqlite fires that event PER ROW (sqlite3_update_hook) while the Drizzle
// expo driver executes queries SYNCHRONOUSLY on the JS thread: a bulk write of N
// rows to an observed table emits ~2N events → ~2N synchronous whole-table
// re-reads per mounted subscriber → the JS thread pegs for minutes on a real
// calendar (~588 events). This wrapper shares the single multiplexed table-change
// listener (`./table-changes`) to collapse a change burst into ONE trailing
// re-read (O(N) not O(N²), ADR 021 revisit-trigger fix), and adds the cancellation
// guard the stock hook lacks (a late resolve must not land after unmount / a deps
// change). Only db.select().from(table) queries are observed — every call site is
// a select, never a relational `.query` (D2). Re-verify the query.config.table /
// getTableConfig touchpoints on any drizzle-orm upgrade.

const EMPTY_DEPS: unknown[] = []

function dependenciesMatch(left: unknown[], right: unknown[]): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => Object.is(value, right[index]))
  )
}

export function useLiveQuery<T extends Pick<AnySQLiteSelect, "_" | "then">>(
  query: T,
  deps: unknown[] = EMPTY_DEPS,
): { data: Awaited<T>; error: Error | undefined; updatedAt: Date | undefined } {
  const [result, setResult] = useState<{
    request: unknown[] | null
    data: Awaited<T>
    error: Error | undefined
    updatedAt: Date | undefined
  }>({
    request: null,
    data: [] as Awaited<T>,
    error: undefined,
    updatedAt: undefined,
  })
  const [tracked, setTracked] = useState<{
    deps: unknown[]
    version: number
  }>(() => ({ deps, version: 0 }))

  if (!dependenciesMatch(tracked.deps, deps)) {
    setTracked({ deps, version: tracked.version + 1 })
  }

  // Resolve the observed table (the single drizzle-internal touchpoint) and its
  // name via the public getTableConfig — during render, so the "unsupported query"
  // case surfaces as a derived error rather than a synchronous setState in the
  // effect (which triggers cascading renders). A cheap pure lookup, so it needs no
  // memo. Only db.select().from(table) selects carry `config.table`; anything else
  // yields a null name (no subscription).
  const entity = (query as { config?: { table?: unknown } }).config?.table
  const tableName = is(entity, SQLiteTable) ? getTableConfig(entity).name : null

  const latest = useRef({ query, deps })
  useEffect(() => {
    latest.current = { query, deps }
  })

  const { version } = tracked
  useEffect(() => {
    if (tableName === null) return

    // Ignore any in-flight/pending re-read once this effect is torn down (unmount
    // or a deps change): the stock hook removes only the listener, so a late
    // `then` could setData against a stale subscription. `active` closes that gap.
    let active = true
    const { query: currentQuery, deps: currentDeps } = latest.current

    const runRead = () => {
      currentQuery
        .then((rows) => {
          if (!active) return
          setResult({
            request: currentDeps,
            data: rows as Awaited<T>,
            error: undefined,
            updatedAt: new Date(),
          })
        })
        .catch((e: unknown) => {
          if (active) {
            setResult({
              request: currentDeps,
              data: [] as Awaited<T>,
              error: e as Error,
              updatedAt: undefined,
            })
          }
        })
    }

    // The INITIAL read runs immediately so first paint is never delayed; only
    // change-triggered re-reads are coalesced.
    runRead()

    const unsubscribe = subscribeToTableNameChanges([tableName], runRead)

    return () => {
      active = false
      unsubscribe()
    }
  }, [tableName, version])

  const isCurrentRequest =
    result.request !== null && dependenciesMatch(result.request, deps)
  const data = isCurrentRequest ? result.data : ([] as Awaited<T>)
  const error = isCurrentRequest ? result.error : undefined
  const updatedAt = isCurrentRequest ? result.updatedAt : undefined

  // An unsupported query (no observed table) has no subscription — surface it as a
  // derived error without ever writing state from the effect.
  const resolvedError =
    tableName === null
      ? new Error("useLiveQuery supports only db.select().from(table) queries")
      : error

  return { data, error: resolvedError, updatedAt }
}
