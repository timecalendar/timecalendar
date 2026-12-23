/** Longest usable id of a class, in UTF-8 bytes: the same on every device. */
const CLASS_ID_MAX_BYTES = 512

const fits = (id: string) =>
  new TextEncoder().encode(id).length <= CLASS_ID_MAX_BYTES

/**
 * The id of a class as the school gives it, because an account identifies the
 * class with it. A longer one is cut above the limit: it stays unusable there,
 * instead of becoming another id.
 */
export const keepClassId = (id: string) =>
  [id, id.trim()].find(fits) ?? `${id.trim().slice(0, CLASS_ID_MAX_BYTES)}…`

const MARKED_ID_MAX_LENGTH = 300

/**
 * The form of an id under which exam marks are saved: ids used to be trimmed
 * and cut here, and the marks students already have must still match.
 */
export const markedClassId = (id: string) => {
  const trimmed = id.trim()
  return trimmed.length > MARKED_ID_MAX_LENGTH
    ? `${trimmed.slice(0, MARKED_ID_MAX_LENGTH - 1)}…`
    : trimmed
}
