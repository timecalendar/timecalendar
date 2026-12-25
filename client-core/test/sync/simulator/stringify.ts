/** The names of an object in one order: Postgres keeps them in its own. */
const inOrder = (_name: string, value: unknown): unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1)),
      )
    : value

/** The same text for equal values, whatever the order of their names. */
export const stringify = (value: unknown): string =>
  typeof value === "object" && value !== null
    ? JSON.stringify(value, inOrder)
    : JSON.stringify(value)
