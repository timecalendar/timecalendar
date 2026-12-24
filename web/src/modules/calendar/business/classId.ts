/** Longest id in a class mark. */
export const MAX_CLASS_ID_LENGTH = 300

/**
 * The id of a class as a class mark keeps it: the version before saved it so,
 * and an old tab still does. A timetable has the whole id.
 */
export const cutClassId = (id: string) => {
  const trimmed = id.trim()
  return trimmed.length > MAX_CLASS_ID_LENGTH
    ? `${trimmed.slice(0, MAX_CLASS_ID_LENGTH - 1)}…`
    : trimmed
}
