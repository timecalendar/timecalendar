import { KIND_TABLES, type RecordKind } from "@/db/record-kinds"

/**
 * Runs `work` as a version that does not know this field, or this whole kind. What
 * runs after it is the later version, the one that learned it.
 */
export async function withoutKnowing(
  kind: RecordKind,
  field: string | null,
  work: () => Promise<void>,
): Promise<void> {
  const known: Record<string, unknown> =
    field === null ? KIND_TABLES : KIND_TABLES[kind].fields
  const before = { ...known }
  const replaceWith = (names: Record<string, unknown>) => {
    // In the same order: a reader goes through them.
    for (const name of Object.keys(known)) delete known[name]
    Object.assign(known, names)
  }
  const { [field ?? kind]: taken, ...others } = before
  if (taken === undefined) throw new Error(`Unknown field ${kind}.${field}`)
  replaceWith(others)
  try {
    await work()
  } finally {
    replaceWith(before)
  }
}
