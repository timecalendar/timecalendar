import {
  createMemoryBackend,
  type TableWrites,
  type WorkspaceBackend,
} from "../../calendar/store/workspaceBackend"
import { copiesOf } from "../../calendar/store/cutSubjects"
import { removeBrowserText } from "../../calendar/store/browserText"
import { LEGACY_STORAGE_KEY } from "../../calendar/store/legacyWorkspace"
import { openLocalDatabase } from "../../calendar/store/localDatabase"
import {
  keyOf,
  type SubjectRow,
  WORKSPACE_TABLES,
  type WorkspaceTable,
} from "../../calendar/store/workspaceRows"
import { writeWorkspace } from "../../calendar/store/workspaceWriter"

// What this browser held before the account. It stays in its own database,
// hidden, until the student signs out or 30 days have passed.

const ASIDE_DAYS = 30

export const isAsideTooOld = (since: string, now = Date.now()) =>
  !(now - Date.parse(since) < ASIDE_DAYS * 24 * 60 * 60 * 1000)

const ITEM_TABLES = WORKSPACE_TABLES.filter((table) => table !== "meta")

/** Without the subjects of a cut title that whole titles took the place of. */
const withoutReplaced = (table: WorkspaceTable, rows: readonly object[]) =>
  table === "subjects"
    ? (rows as SubjectRow[]).filter(
        ({ key }, _, subjects) => copiesOf(subjects, key).length === 0,
      )
    : rows

/** Everything to give to the account, the old block included. */
export async function readBeforeAccount(
  workspace: WorkspaceBackend,
): Promise<TableWrites> {
  // A write first brings in what the old block holds.
  const { value } = await writeWorkspace(workspace, async ({ all }) => {
    const writes: TableWrites = new Map()
    for (const table of ITEM_TABLES) {
      const rows = withoutReplaced(table, await all(table))
      writes.set(table, new Map(rows.map((row) => [keyOf(table, row), row])))
    }
    return writes
  })
  return value
}

/** Replaces the rows of this browser's own workspace, all of them. */
async function replaceBefore(writes: TableWrites) {
  const workspace = await openLocalDatabase(() => {})
  try {
    await workspace.transaction(async ({ all, save }) => {
      const replaced: TableWrites = new Map()
      for (const table of WORKSPACE_TABLES) {
        const cleared = (await all(table)).map(
          (row) => [keyOf(table, row), null] as const,
        )
        replaced.set(table, new Map([...cleared, ...(writes.get(table) ?? [])]))
      }
      await save(replaced)
    })
  } finally {
    workspace.close()
  }
}

/** Erases what this browser held before the account, the old block included. */
export async function eraseBefore() {
  // The block first: a page that opens meanwhile would bring it in again.
  removeBrowserText(LEGACY_STORAGE_KEY)
  await replaceBefore(new Map())
}

/** Gives back what the account held before it was joined, edits included. */
export const giveBack = (writes: TableWrites) => replaceBefore(writes)

/** Shows nothing and keeps nothing. */
export const createBlankWorkspace = (): WorkspaceBackend => ({
  ...createMemoryBackend(),
  account: { leavesNoTrace: true, keptIn: null, leave: () => {} },
})
