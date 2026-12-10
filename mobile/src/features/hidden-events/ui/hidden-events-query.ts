export const UNDO_TIMEOUT_MS = 5000

export function matchesHiddenQuery(
  fields: readonly string[],
  query: string,
): boolean {
  const needle = query.trim().toLocaleLowerCase()
  if (needle.length === 0) return true
  return fields.some((field) => field.toLocaleLowerCase().includes(needle))
}
