/** `x.y` or `x.y.z`, as the server reads it. */
const VERSION = /^(\d{1,3})\.(\d{1,3})(?:\.(\d{1,3}))?$/u

const read = (version: string) => {
  const parts = VERSION.exec(version)
  return parts && [1, 2, 3].map((index) => Number(parts[index] ?? 0))
}

export const isVersion = (version: string): boolean => read(version) !== null

/** A version that cannot be read is below every limit, as on the server. */
export function isAtLeast(version: string, minimum: string): boolean {
  const mine = read(version)
  const lowest = read(minimum)
  if (!mine || !lowest) return false
  const index = mine.findIndex((part, place) => part !== lowest[place])
  return index === -1 || (mine[index] ?? 0) > (lowest[index] ?? 0)
}
