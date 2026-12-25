/**
 * What the load of the sync must meet: the row "Load" of
 * `docs/projects/cloud-sync/design.md`. Durations are in milliseconds.
 */

/** Our own margin. */
export const LIMIT_MS = 500
/** The phone gives up after 15 seconds. */
export const LONGEST_MS = 10_000
/**
 * How much longer the median import may take with syncs beside it. People start to
 * notice a delay at about this value. A share of the import alone says less: 25% of
 * an import of 64 ms is 16 ms, which nobody notices.
 */
export const SLOWER_IMPORT_MS = 100
export const LEAST_IMPORTS = 60
/**
 * One return has 20 imports, so the slowest two decide. Five are judged together, and
 * each one alone: a machine that is often too slow can have one lucky return.
 */
export const RETURNS = 5

const KINDS = ["syncs", "imports", "refreshes"] as const
export type Durations = Record<(typeof KINDS)[number], number[]>

export interface Load {
  /** Imports with nothing beside them. */
  importsAlone: number[]
  steady: Durations
  /** Each time that the devices came back over seconds. */
  returns: Durations[]
  atOnce: Durations
  /** Open at the same time when all devices came back at once. */
  connections: number
  /** How many devices come back. */
  returning: number
  /** How many answers were wrong or never came. */
  errors: number
  /** How many servers did not live until the end. */
  stopped: number
}

export interface Limit {
  what: string
  value: number
  limit: number
  isMet: boolean
}

export const summarize = (durations: number[]) => {
  const sorted = [...durations].sort((a, b) => a - b)
  const at = (part: number) =>
    Math.round(sorted[Math.ceil(sorted.length * part) - 1] ?? 0)
  return {
    count: sorted.length,
    p50: at(0.5),
    p95: at(0.95),
    p99: at(0.99),
    max: at(1),
  }
}

export const describeDurations = ({
  syncs,
  imports,
  refreshes,
}: Durations) => ({
  syncs: summarize(syncs),
  imports: summarize(imports),
  refreshes: summarize(refreshes),
})

/** Every request of the returns in one list: not the median of the five. */
export const joinReturns = (returns: Durations[]): Durations => ({
  syncs: returns.flatMap(({ syncs }) => syncs),
  imports: returns.flatMap(({ imports }) => imports),
  refreshes: returns.flatMap(({ refreshes }) => refreshes),
})

const under = (what: string, value: number, limit: number): Limit => ({
  what,
  value,
  limit,
  isMet: value < limit,
})
const atMost = (what: string, value: number, limit: number): Limit => ({
  what,
  value,
  limit,
  isMet: value <= limit,
})
const atLeast = (what: string, value: number, limit: number): Limit => ({
  what,
  value,
  limit,
  isMet: value >= limit,
})
/** Nothing measured is not a limit met. */
const measured = ({ count }: { count: number }, limit: Limit): Limit => ({
  ...limit,
  isMet: count > 0 && limit.isMet,
})

export const judgeLoad = (load: Load): Limit[] => {
  const alone = summarize(load.importsAlone)
  const steady = describeDurations(load.steady)
  const returns = describeDurations(joinReturns(load.returns))
  const eachReturn = load.returns.map(describeDurations)
  const atOnce = describeDurations(load.atOnce)
  return [
    // Enough was measured.
    atLeast("imports alone", alone.count, LEAST_IMPORTS),
    atLeast("steady, imports", steady.imports.count, LEAST_IMPORTS),
    atLeast("returns over seconds", load.returns.length, RETURNS),
    atLeast(
      "return in one instant, connections open at once",
      load.connections,
      load.returning,
    ),
    atMost("errors", load.errors, 0),
    atMost("servers that stopped", load.stopped, 0),
    under("steady, 95% of syncs", steady.syncs.p95, LIMIT_MS),
    under("steady, 95% of imports", steady.imports.p95, LIMIT_MS),
    atMost(
      "steady, median import",
      steady.imports.p50,
      alone.p50 + SLOWER_IMPORT_MS,
    ),
    ...KINDS.flatMap((kind) => [
      measured(
        returns[kind],
        under(
          `returns over seconds, 95% of ${kind}`,
          returns[kind].p95,
          LIMIT_MS,
        ),
      ),
      measured(
        { count: Math.min(...eachReturn.map((one) => one[kind].count)) },
        under(
          `slowest of the returns alone, 95% of ${kind}`,
          Math.max(...eachReturn.map((one) => one[kind].p95)),
          LIMIT_MS,
        ),
      ),
      measured(
        atOnce[kind],
        under(
          `return in one instant, longest of ${kind}`,
          atOnce[kind].max,
          LONGEST_MS,
        ),
      ),
    ]),
  ]
}
