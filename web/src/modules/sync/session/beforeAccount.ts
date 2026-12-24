import { copiesOf } from "../../calendar/store/cutSubjects"
import {
  givenRow,
  type GivenTo,
  GIVEN_KEY,
  readGiven,
} from "../../calendar/store/givenToAccount"
import { LEGACY_STORAGE_KEY } from "../../calendar/store/legacyWorkspace"
import type {
  TableWrites,
  WorkspaceBackend,
} from "../../calendar/store/workspaceBackend"
import {
  type CalendarRow,
  keyOf,
  type SubjectRow,
  WORKSPACE_TABLES,
  type WorkspaceTable,
} from "../../calendar/store/workspaceRows"
import { writeWorkspace } from "../../calendar/store/workspaceWriter"
import { isSame } from "../store/accountRows"

// What this browser held before the account. It stays in its own database,
// hidden, until the student signs out or 30 days have passed.

/** Without the subjects of a cut title that whole titles took the place of. */
const withoutReplaced = (table: WorkspaceTable, rows: readonly object[]) =>
  table === "subjects"
    ? (rows as SubjectRow[]).filter(
        ({ key }, _, subjects) => copiesOf(subjects, key).length === 0,
      )
    : rows

/**
 * Everything that this browser holds, the old block and the history of its
 * import included. In the same transaction it becomes the account's: no tab
 * writes there after this copy.
 */
export async function giveToAccount(
  workspace: WorkspaceBackend,
  given: GivenTo,
): Promise<TableWrites> {
  // A write first brings in what the old block holds.
  const { value } = await writeWorkspace(workspace, async ({ all, keep }) => {
    const writes: TableWrites = new Map()
    for (const table of WORKSPACE_TABLES) {
      const rows = withoutReplaced(table, await all(table))
      writes.set(table, new Map(rows.map((row) => [keyOf(table, row), row])))
    }
    await keep("meta", givenRow(given))
    return writes
  })
  return value
}

export type Return = {
  /** Null when the account has no database here. */
  database: string | null
  /** What to have again; null when it is still there, as it was. */
  rows: TableWrites | null
  /** What an account in memory only took a copy of. */
  copied?: TableWrites
  /** Also erases the old block, which would bring all of it in again. */
  withBlock?: boolean
  /** The account is still here: this database stays closed to every write. */
  staysGiven?: boolean
}

const NONE = new Map<string, object | null>()

/**
 * Gives this browser its own workspace back once the account left. What it had
 * given to that account is replaced by `rows`. The rest is the student's of
 * now: a row takes the place of the copied one only when nothing changed it.
 */
export function takeBack(
  { transaction }: WorkspaceBackend,
  { database, rows, copied, withBlock, staysGiven = false }: Return,
) {
  return transaction(async (tables) => {
    const given = await readGiven(tables)
    const isGiven = given !== null && given.database === database
    // First, and it can fail: a page that opens would import it again.
    if (withBlock && (isGiven || copied))
      window.localStorage.removeItem(LEGACY_STORAGE_KEY)
    const calendars = [...(rows?.get("calendars")?.values() ?? [])]
    const tokens = new Set(
      (calendars as CalendarRow[]).map(({ token }) => token),
    )
    const writes: TableWrites = new Map()
    for (const table of WORKSPACE_TABLES) {
      const present = new Map<string, object | null>(
        (await tables.all(table)).map((row) => [keyOf(table, row), row]),
      )
      const taken = isGiven ? present : copied?.get(table)
      const replaced = (rows && taken) ?? NONE
      const next = rows?.get(table) ?? NONE
      const written = new Map<string, object | null>()
      for (const key of new Set([...replaced.keys(), ...next.keys()])) {
        const isUnchanged = isSame(present.get(key), replaced.get(key))
        // The account lets go of a timetable that its calendar had here.
        const isKept =
          table === "timetables" && tokens.has(key) && !next.has(key)
        if (isUnchanged && !isKept) written.set(key, next.get(key) ?? null)
      }
      writes.set(table, written)
    }
    if (isGiven)
      writes.get("meta")?.set(GIVEN_KEY, staysGiven ? givenRow(given) : null)
    await tables.save(writes)
  })
}
