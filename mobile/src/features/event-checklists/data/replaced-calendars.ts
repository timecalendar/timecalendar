import { getString, setString, STORAGE_KEYS } from "@/storage"

// The copy of a class names the calendar it was in, and never changes. When another
// calendar takes the place of that one, its classes are looked for there: among all the
// calendars, two with the same class would hide which one it was.

/** The calendar of today, by the id of each one it replaced. */
export function readReplacedCalendars(): ReadonlyMap<string, string> {
  try {
    const stored: unknown = JSON.parse(
      getString(STORAGE_KEYS.replacedCalendars) ?? "{}",
    )
    return new Map(
      Object.entries(stored ?? {}).filter(
        (pair): pair is [string, string] => typeof pair[1] === "string",
      ),
    )
  } catch {
    // Unreadable: every calendar is searched.
    return new Map()
  }
}

export function saveReplacedCalendar(id: string, replacement: string): void {
  if (id === replacement) return
  const replaced = new Map(readReplacedCalendars())
  for (const [older, current] of replaced)
    if (current === id) replaced.set(older, replacement)
  replaced.set(id, replacement)
  replaced.delete(replacement)
  setString(
    STORAGE_KEYS.replacedCalendars,
    JSON.stringify(Object.fromEntries(replaced)),
  )
}
