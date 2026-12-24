const SAVED_ID_MAX_LENGTH = 300

/**
 * The id of a class as an exam mark keeps it: the version before saved it so,
 * and an old tab still does. A timetable has the whole id.
 */
export const cutClassId = (id: string) => {
  const trimmed = id.trim()
  return trimmed.length > SAVED_ID_MAX_LENGTH
    ? `${trimmed.slice(0, SAVED_ID_MAX_LENGTH - 1)}…`
    : trimmed
}
