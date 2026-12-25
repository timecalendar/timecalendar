const sortNames = (_: string, value: unknown): unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1)),
      )
    : value

/**
 * One text for a value, to compare it with another one. The names of an object may come
 * in any order, because PostgreSQL has its own. The order of a list counts.
 */
export const toText = (value: unknown): string =>
  JSON.stringify(
    value,
    typeof value === "object" && value !== null ? sortNames : undefined,
  )
