// A shared, stateful in-memory fake of the `@/db` seam for the repository +
// restart tests (TIM-151 R-2 — collapses ~200 lines of near-identical hand-rolled
// `jest.mock("@/db", …)` factories). It reproduces exactly the Drizzle slice the
// repositories touch — `select().from().where().orderBy().limit()` (thenable,
// plus the synchronous `.all()` executor), `insert().values().onConflictDoUpdate()`,
// `update().set().where()`, `delete().where()`, `transaction(cb)`, plus the
// `eq`/`lt`/`inArray`/`notInArray`/`asc`/`desc` operators, projected selects,
// reactive reads, and one
// column-token object per table — nothing more. Each table's rows live in a
// per-table Map "disk" held inside the returned `FakeDb` closure, so
// `jest.resetModules()` (a simulated process restart) never clears them; only
// `reset()` (in `beforeEach`) does. Every builder step is a shared `jest.fn`, so
// query-shape assertions (`toHaveBeenCalledWith(<table>)`, `invocationCallOrder`,
// chunk counts) aggregate across builder instances the same way the old inline
// spies did.
//
// CONSUMER HOISTING RULE: `babel-plugin-jest-hoist` lifts `jest.mock(...)` above
// the imports and forbids the factory from closing over out-of-scope variables
// UNLESS the identifier matches /^mock/i. So name the instance with a `mock`
// prefix and hand `.module` straight to the factory:
//
//     import { createFakeDb } from "@/test-support/fake-db"
//     const mockFake = createFakeDb({ tables: { … } })
//     jest.mock("@/db", () => mockFake.module)
//
// It lives under `src/test-support/` (not `jest/`) because `jest/` is for
// config-loaded `setupFilesAfterEnv` files, never test imports — test-imported
// helpers belong here (precedent: `calendar-dense-week.ts`), reached by the
// `@/test-support/*` alias and already coverage-excluded (jest.config.js).

export interface TableSpec {
  /** Column names → become `${table}.${col}` token strings on the table object. */
  columns: readonly string[]
  /** Primary-key column used to key the store Map. Defaults to "id". */
  pk?: string
}

export interface FakeDb {
  /** Object to return verbatim from `jest.mock("@/db", () => mockFake.module)`.
   *  Carries `db`, the operators, and one column-token object per configured table. */
  module: Record<string, unknown>
  /** Shared jest.fn spies for query-shape assertions (one per builder step). */
  spies: {
    select: jest.Mock
    insert: jest.Mock
    update: jest.Mock
    delete: jest.Mock
    from: jest.Mock
    where: jest.Mock
    orderBy: jest.Mock
    limit: jest.Mock
    values: jest.Mock
    set: jest.Mock
    onConflictDoUpdate: jest.Mock
    transaction: jest.Mock
    eq: jest.Mock
    asc: jest.Mock
    desc: jest.Mock
    lt: jest.Mock
    gt: jest.Mock
    gte: jest.Mock
    and: jest.Mock
    or: jest.Mock
    inArray: jest.Mock
    notInArray: jest.Mock
    sql: jest.Mock
    useLiveQuery: jest.Mock
  }
  /** Clear every table store and reset every spy. Call in `beforeEach`. */
  reset(): void
  /** Pre-populate a table's store with raw rows (for read-shape assertions). */
  seed(table: string, rows: Record<string, unknown>[]): void
  /** Number of currently mounted reactive-query consumers. */
  liveQueryListenerCount(): number
  /** Queue one hook result to exercise pending/error branches before the default ready result. */
  queueLiveQueryResult(result: {
    data?: Row[]
    error?: Error
    updatedAt?: Date
  }): void
}

type Row = Record<string, unknown>
// A resolved condition — one operator applied to one column, or `null` for a
// where-less read/write. Each operator resolves to its own leaf, so the
// `spies.<op>(col, val)` contract consumers assert on is per-operator.
type Condition =
  | { op: "eq" | "lt" | "gt" | "gte"; field: string; val: unknown }
  | { op: "inArray"; field: string; val: readonly unknown[] }
  | { op: "isNotNull"; field: string }
  | { op: "notInArray"; field: string; val: readonly unknown[] }
  | { op: "and"; conditions: readonly Condition[] }
  | { op: "or"; conditions: readonly Condition[] }
  | { op: "alwaysFalse" }
  | { op: "alwaysTrue" }
  | null
// A resolved `asc()` / `desc()` order. `orderBy` takes one or more.
type Order = { field: string; dir: "asc" | "desc" }

export function createFakeDb(config: {
  tables: Record<string, TableSpec>
}): FakeDb {
  const names = Object.keys(config.tables)
  // The "disk": a Map<pkValue, row> per table, keyed by the table NAME. Held in
  // this closure so jest.resetModules() (the restart) never clears it.
  const stores = new Map<string, Map<string, Row>>()
  const pks = new Map<string, string>()
  // The identity-equal table-token object each consumer imports from the mocked
  // "@/db"; `from`/`insert`/`update`/`delete` receive it and it routes to a store.
  const tokens = new Map<string, Record<string, string>>()
  // token object → table name, so a builder can route by identity.
  const tokenToName = new Map<Record<string, string>, string>()
  const listeners = new Set<() => void>()
  const liveQueryResults: {
    data?: Row[]
    error?: Error
    updatedAt?: Date
  }[] = []
  let version = 0

  for (const name of names) {
    const spec = config.tables[name]!
    stores.set(name, new Map())
    pks.set(name, spec.pk ?? "id")
    const token: Record<string, string> = {}
    for (const col of spec.columns) token[col] = `${name}.${col}`
    tokens.set(name, token)
    tokenToName.set(token, name)
  }

  const storeOf = (token: unknown): Map<string, Row> =>
    stores.get(tokenToName.get(token as Record<string, string>) ?? names[0]!)!
  const pkOf = (token: unknown): string =>
    pks.get(tokenToName.get(token as Record<string, string>) ?? names[0]!)!

  // Ordering/comparison mirrors SQLite closely enough for the columns the
  // repositories use: numbers compare numerically, everything else compares as
  // text. Canonical UTC ISO-8601 date TEXT (the schema's posture) sorts
  // chronologically either way, which is what the Activity newest-first read and
  // the one-year age cutoff rely on.
  const compare = (x: unknown, y: unknown): number => {
    if (typeof x === "number" && typeof y === "number") return x - y
    return String(x).localeCompare(String(y))
  }

  const conditionValue = (row: Row, value: unknown): unknown =>
    typeof value === "string" && /^[A-Za-z][A-Za-z0-9_]*\.[A-Za-z]/.test(value)
      ? row[fieldOf(value)]
      : value

  // A field is a column name, or `trim(<column>)` for the app's
  // `sql\`trim(${column}, …)\`` legacy-padding predicate.
  const fieldValue = (row: Row, field: string): unknown => {
    const trimmed = /^trim\((\w+)\)$/.exec(field)
    if (trimmed === null) return row[field]
    const value = row[trimmed[1]!]
    return typeof value === "string" ? value.trim() : value
  }

  const matches = (row: Row, cond: Condition): boolean => {
    if (cond === null) return true
    switch (cond.op) {
      case "eq": {
        const value = conditionValue(row, cond.val)
        return fieldValue(row, cond.field) === value
      }
      case "lt":
        return (
          compare(fieldValue(row, cond.field), conditionValue(row, cond.val)) <
          0
        )
      case "gt":
        return (
          compare(fieldValue(row, cond.field), conditionValue(row, cond.val)) >
          0
        )
      case "gte":
        return (
          compare(fieldValue(row, cond.field), conditionValue(row, cond.val)) >=
          0
        )
      case "inArray":
        return cond.val.includes(fieldValue(row, cond.field))
      case "isNotNull":
        return (row[cond.field] ?? null) !== null
      case "notInArray":
        return !cond.val.includes(fieldValue(row, cond.field))
      case "alwaysFalse":
        return false
      case "alwaysTrue":
        return true
      case "and":
        return cond.conditions.every((child) => matches(row, child))
      case "or":
        return cond.conditions.some((child) => matches(row, child))
    }
  }

  const spies: FakeDb["spies"] = {
    select: jest.fn(),
    insert: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    from: jest.fn(),
    where: jest.fn(),
    orderBy: jest.fn(),
    limit: jest.fn(),
    values: jest.fn(),
    set: jest.fn(),
    onConflictDoUpdate: jest.fn(),
    transaction: jest.fn(),
    eq: jest.fn(),
    asc: jest.fn(),
    desc: jest.fn(),
    lt: jest.fn(),
    gt: jest.fn(),
    gte: jest.fn(),
    and: jest.fn(),
    or: jest.fn(),
    inArray: jest.fn(),
    notInArray: jest.fn(),
    sql: jest.fn(),
    useLiveQuery: jest.fn(),
  }

  // The segment after the "." in a "table.field" column token.
  const fieldOf = (token: string): string => token.split(".").pop() ?? token

  const eq = (col: string, val: unknown): Condition => {
    spies.eq(col, val)
    return { op: "eq", field: fieldOf(col), val }
  }
  const lt = (col: string, val: unknown): Condition => {
    spies.lt(col, val)
    return { op: "lt", field: fieldOf(col), val }
  }
  const gt = (col: string, val: unknown): Condition => {
    spies.gt(col, val)
    return { op: "gt", field: fieldOf(col), val }
  }
  const gte = (col: string, val: unknown): Condition => {
    spies.gte(col, val)
    return { op: "gte", field: fieldOf(col), val }
  }
  const and = (...conditions: Condition[]): Condition => {
    spies.and(...conditions)
    return { op: "and", conditions }
  }
  const or = (...conditions: Condition[]): Condition => {
    spies.or(...conditions)
    return { op: "or", conditions }
  }
  // The values, or a select of one column.
  const inArray = (
    col: string,
    val: readonly unknown[] | { all: () => Row[] },
  ): Condition => {
    spies.inArray(col, val)
    return {
      op: "inArray",
      field: fieldOf(col),
      val: "all" in val ? val.all().flatMap((row) => Object.values(row)) : val,
    }
  }
  const isNotNull = (col: string): Condition => ({
    op: "isNotNull",
    field: fieldOf(col),
  })
  const notInArray = (col: string, val: readonly unknown[]): Condition => {
    spies.notInArray(col, val)
    return { op: "notInArray", field: fieldOf(col), val }
  }
  const asc = (col: string): Order => {
    spies.asc(col)
    return { field: fieldOf(col), dir: "asc" }
  }
  const desc = (col: string): Order => {
    spies.desc(col)
    return { field: fieldOf(col), dir: "desc" }
  }

  const notify = (): void => {
    version += 1
    for (const listener of listeners) listener()
  }

  const makeSelect = (
    projection?: Record<string, string>,
  ): Record<string, unknown> => {
    let store = stores.get(names[0]!)!
    let cond: Condition = null
    let orders: Order[] = []
    let take: number | null = null
    // Filter, then sort by each order key in turn (the Activity read is
    // `orderBy(desc(created_at), desc(id))` — the second key breaks ties on the
    // first), then apply the limit.
    const rows = (): Row[] => {
      const result = [...store.values()].filter((row) => matches(row, cond))
      if (orders.length > 0) {
        result.sort((a, b) => {
          for (const order of orders) {
            const sign = order.dir === "desc" ? -1 : 1
            const delta = compare(a[order.field], b[order.field]) * sign
            if (delta !== 0) return delta
          }
          return 0
        })
      }
      const selected = take === null ? result : result.slice(0, take)
      if (projection === undefined) return selected
      const projectedEntries = Object.entries(projection)
      return selected.map((row) =>
        Object.fromEntries(
          projectedEntries.map(([key, token]) => [key, row[fieldOf(token)]]),
        ),
      )
    }
    const builder: Record<string, unknown> = {
      from: (token: unknown) => {
        spies.from(token)
        store = storeOf(token)
        return builder
      },
      where: (c: Condition) => {
        spies.where(c)
        cond = c
        return builder
      },
      orderBy: (...o: Order[]) => {
        spies.orderBy(...o)
        orders = o
        return builder
      },
      limit: (n: number) => {
        spies.limit(n)
        take = n
        return builder
      },
      then: (resolve: (result: Row[]) => unknown) => resolve(rows()),
      // The SYNCHRONOUS read executor. drizzle-orm/expo-sqlite is a 'sync'
      // session, so `.all()` returns rows without a promise — which is the only
      // way to read inside a synchronous transaction callback (the Activity page
      // write reads its state row and its newest cached timestamp there).
      all: rows,
    }
    return builder
  }

  const PLACEHOLDER = Symbol("placeholder")

  const resolveRow = (template: Row, params?: Row): Row => {
    const resolved: Row = {}
    for (const [k, v] of Object.entries(template)) {
      if (
        v !== null &&
        typeof v === "object" &&
        PLACEHOLDER in (v as Record<symbol, unknown>)
      ) {
        const name = (v as Record<symbol, string>)[PLACEHOLDER]!
        resolved[k] = params?.[name]
      } else {
        resolved[k] = v
      }
    }
    return resolved
  }

  const makeInsert = (token: unknown): Record<string, unknown> => {
    const store = storeOf(token)
    const pk = pkOf(token)
    let staged: Row[] = []
    let conflictSet: Row | null = null
    // Insert or upsert the staged rows (resolving placeholders when executed
    // via a prepared statement). Handles both single-row explicit `set` and
    // multi-row `excluded.*` batch upserts. Shared by awaited (`then`),
    // synchronous (`run`), and prepared (`prepare().run(params)`) executors.
    const flush = (params?: Row) => {
      if (conflictSet !== null) {
        const set = resolveRow(conflictSet, params)
        for (const rawRow of staged) {
          const row = resolveRow(rawRow, params)
          const key = String(row[pk] ?? set[pk])
          const patch: Row = {}
          for (const [col, val] of Object.entries(set)) {
            patch[col] =
              typeof val === "string" && val.startsWith("excluded.")
                ? row[col]
                : val
          }
          store.set(key, { ...store.get(key), ...row, ...patch })
        }
        return
      }
      for (const row of staged) {
        const resolved = resolveRow(row, params)
        store.set(String(resolved[pk]), { ...resolved })
      }
    }
    const builder: Record<string, unknown> = {
      values: (rowOrRows: Row | Row[]) => {
        spies.values(rowOrRows)
        staged = Array.isArray(rowOrRows) ? rowOrRows : [rowOrRows]
        return builder
      },
      onConflictDoUpdate: ({ target, set }: { target: unknown; set: Row }) => {
        spies.onConflictDoUpdate({ target, set })
        conflictSet = set
        return builder
      },
      prepare: () => ({
        run: (params?: Row) => {
          flush(params)
          notify()
        },
      }),
      then: (resolve: (v: unknown) => unknown) => {
        flush()
        notify()
        return resolve(undefined)
      },
      run: () => {
        flush()
        notify()
      },
    }
    return builder
  }

  const makeUpdate = (token: unknown): Record<string, unknown> => {
    const store = storeOf(token)
    let patch: Row = {}
    const builder: Record<string, unknown> = {
      set: (p: Row) => {
        spies.set(p)
        patch = p
        return builder
      },
      // The mutation is applied here; `then`/`run` are terminal no-ops (the
      // synchronous-transaction `reorder` uses `.run()`, the awaited writers `.then`).
      where: (c: Condition) => {
        spies.where(c)
        for (const [key, row] of store) {
          if (matches(row, c)) store.set(key, { ...row, ...patch })
        }
        return {
          then: (r: (v: unknown) => unknown) => {
            notify()
            return r(undefined)
          },
          run: notify,
        }
      },
    }
    return builder
  }

  const makeDelete = (token: unknown): Record<string, unknown> => {
    const store = storeOf(token)
    const builder: Record<string, unknown> = {
      where: (c: Condition) => {
        spies.where(c)
        for (const [key, row] of store) {
          if (matches(row, c)) store.delete(key)
        }
        return {
          then: (r: (v: unknown) => unknown) => {
            notify()
            return r(undefined)
          },
          run: notify,
        }
      },
      // delete(table) with NO where: clear the whole table (the sync drop /
      // replaceAll's drop step). `run` is the synchronous-transaction executor,
      // `then` the awaited one.
      then: (resolve: (v: unknown) => unknown) => {
        store.clear()
        notify()
        return resolve(undefined)
      },
      run: () => {
        store.clear()
        notify()
      },
    }
    return builder
  }

  const db: Record<string, unknown> = {
    select: (projection?: Record<string, string>) => {
      spies.select(projection)
      return makeSelect(projection)
    },
    insert: (token: unknown) => {
      spies.insert(token)
      return makeInsert(token)
    },
    update: (token: unknown) => {
      spies.update(token)
      return makeUpdate(token)
    },
    delete: (token: unknown) => {
      spies.delete(token)
      return makeDelete(token)
    },
    // tx IS the same instrumented db: transaction-scoped calls record to the
    // shared spies (design decision 3 — collapses the old mockTx* spy set). The
    // callback is passed to the spy so a test can assert the synchronous form (a
    // non-async callback — the expo driver never awaits, so an async one would
    // break atomicity). Called synchronously (no await), mirroring the sync driver.
    transaction: (cb: (tx: unknown) => unknown) => {
      spies.transaction(cb)
      return cb(db)
    },
  }

  // The literal predicates the app writes: the empty-set read's always-false,
  // the full-table DELETE's `1 = 1` (which keeps SQLite's update hook firing),
  // and `trim(${column}, …)`, a column token (`trim(<field>)`) for eq/inArray.
  const sql = Object.assign(
    (parts: TemplateStringsArray, ...values: unknown[]): Condition => {
      spies.sql(parts)
      if (
        values.length === 1 &&
        values[0] !== null &&
        typeof values[0] === "object" &&
        PLACEHOLDER in (values[0] as Record<symbol, unknown>)
      ) {
        return values[0] as unknown as Condition
      }
      const text = parts.join("").trim()
      if (parts[0]?.trim() === "trim(" && typeof values[0] === "string") {
        // A column token, not a predicate: eq/inArray consume it as `col`.
        return `trim(${fieldOf(values[0])})` as unknown as Condition
      }
      if (text.startsWith("excluded.")) {
        return text as unknown as Condition
      }
      return text === "1 = 1" ? { op: "alwaysTrue" } : { op: "alwaysFalse" }
    },
    {
      placeholder: (name: string) => ({ [PLACEHOLDER]: name }),
    },
  )
  const useLiveQuery = (query: { all: () => Row[] }, deps: unknown[]) => {
    spies.useLiveQuery(query, deps)
    const React = jest.requireActual<typeof import("react")>("react")
    React.useSyncExternalStore(
      (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      () => version,
      () => version,
    )
    const queued = liveQueryResults.shift()
    return {
      data: queued?.data ?? query.all(),
      error: queued?.error,
      updatedAt: queued?.updatedAt,
      ...(queued === undefined ? { updatedAt: new Date(0) } : {}),
    }
  }

  const module: Record<string, unknown> = {
    db,
    eq,
    asc,
    desc,
    lt,
    gt,
    gte,
    and,
    or,
    inArray,
    isNotNull,
    notInArray,
    sql,
    useLiveQuery,
  }
  for (const name of names) module[name] = tokens.get(name)!

  return {
    module,
    spies,
    reset() {
      for (const store of stores.values()) store.clear()
      listeners.clear()
      liveQueryResults.length = 0
      version = 0
      for (const spy of Object.values(spies)) spy.mockClear()
    },
    seed(table: string, rows: Row[]) {
      const store = stores.get(table)!
      const pk = pks.get(table)!
      for (const row of rows) store.set(String(row[pk]), { ...row })
    },
    liveQueryListenerCount() {
      return listeners.size
    },
    queueLiveQueryResult(result) {
      liveQueryResults.push(result)
    },
  }
}
