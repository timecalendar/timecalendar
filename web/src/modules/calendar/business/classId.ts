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
