/** What a task, an exam mark or a hidden class keeps of its class. */
export interface SavedClass {
  id: string
  title: string
  start: string
  end: string
  place: string
}

const FIELDS = ["id", "title", "start", "end", "place"] as const

const nameOf = (one: SavedClass) => `"${one.title}" of ${one.start}`

/**
 * One text for each class that is not the same any more. A class is found again
 * by its id, then by its title and start, then by its order in the file.
 */
export const changedClasses = (before: SavedClass[], after: SavedClass[]) => {
  const left = [...after]
  const pairs = new Map<SavedClass, SavedClass>()
  const pairBy = (same: (a: SavedClass, b: SavedClass) => boolean) => {
    for (const old of before) {
      if (pairs.has(old)) continue
      const index = left.findIndex((one) => same(old, one))
      if (index >= 0) pairs.set(old, left.splice(index, 1)[0])
    }
  }
  pairBy((a, b) => a.id === b.id)
  pairBy((a, b) => a.title === b.title && a.start === b.start)
  pairBy(() => true)

  const changes = before.flatMap((old) => {
    const now = pairs.get(old)
    if (!now) return [`  - ${nameOf(old)} is gone`]
    const fields = FIELDS.filter((field) => old[field] !== now[field])
    if (fields.length === 0) return []
    return [
      [
        `  - ${nameOf(old)}`,
        ...fields.map(
          (field) => `      ${field}: "${old[field]}" is now "${now[field]}"`,
        ),
      ].join("\n"),
    ]
  })
  return [...changes, ...left.map((one) => `  - ${nameOf(one)} is new`)]
}
