/** `x.y` or `x.y.z`, as `parseClient` reads it. */
const VERSION = /^(\d{1,3})\.(\d{1,3})(?:\.(\d{1,3}))?$/

const read = (version: string) =>
  VERSION.exec(version)
    ?.slice(1)
    .map((part) => Number(part ?? 0)) ?? null

export const isVersion = (version: string) => read(version) !== null

/** A version that cannot be read is below every limit. */
export const isAtLeast = (version: string, minimum: string) => {
  const mine = read(version)
  const lowest = read(minimum)
  if (!mine || !lowest) return false
  for (const [index, part] of mine.entries())
    if (part !== lowest[index]) return part > lowest[index]
  return true
}
