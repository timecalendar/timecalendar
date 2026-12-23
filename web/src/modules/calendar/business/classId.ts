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

const CUT_ID_MAX_LENGTH = 300

/**
 * An id as it was saved until ids were kept whole. It only serves to find the
 * exam marks of then (`cutItems.ts`): several classes can share it.
 */
export const cutClassId = (id: string) => {
  const trimmed = id.trim()
  return trimmed.length > CUT_ID_MAX_LENGTH
    ? `${trimmed.slice(0, CUT_ID_MAX_LENGTH - 1)}…`
    : trimmed
}
