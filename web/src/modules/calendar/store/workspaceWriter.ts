import type { DateMove, SeenDate } from "@timecalendar/client-core/events"
import {
  MAX_DISPLAYED_TITLE_LENGTH,
  subjectKeyOf,
} from "../business/longTitles"
import type { CalendarEventData } from "../types"
import { fillClassCopies } from "./classMarkEdits"
import {
  canBeCut,
  copiesOf,
  copyCutSubjects,
  longTitlesOf,
} from "./cutSubjects"
import { readGiven } from "./givenToAccount"
import {
  importLegacyBlock,
  newerMarksOf,
  rememberEdits,
  type Comparison,
} from "./legacyImport"
import { readLegacyBlock } from "./legacyWorkspace"
import { hasCopy } from "../business/classMarks"
import type {
  TableAccess,
  TableWrites,
  WorkspaceBackend,
  WrittenEdit,
} from "./workspaceBackend"
import {
  canComeAgain,
  missingSince,
  saveMissing,
  type Verdicts,
} from "./missingAt"
import { ClosedCalendarError, UndoRefusedError } from "./storeErrors"
import { hasOwner, newId, onceAt, repeatOf } from "./workspaceEdits"
import {
  type CalendarRow,
  keyOf,
  type ItemTable,
  type PersonalEventRow,
  type SupportTable,
  type TimetableRow,
  type WorkspaceRows,
  type WorkspaceTable,
} from "./workspaceRows"
import { type EventCache, mergeTimetables } from "./workspaceView"

// The only way to write to the store. Every write first brings in what the old
// block holds, in the same transaction: an edit is then newer than all of it,
// and no comparison can come after the edit.
//
// A change names the fields it changes, so two tabs that edit different fields
// of one item both keep their edit. What was done to the items is recorded,
// which gives an undo of that edit alone.

type Fields = Record<string, unknown>

// `null`, not a missing field, when there was nothing before: taking an edit
// back clears a field, it does not pretend that it was never set. A class mark is
// different, because several can apply to one class: there a cleared field would
// hide what an older mark says, so the field goes away again.

export type ItemChange = { table: ItemTable; key: string } & (
  | { type: "add"; row: Fields }
  | { type: "remove"; row: Fields }
  | { type: "set"; before: Fields; after: Fields }
)

/** A calendar comes from its link: the device never makes one by itself. */
type RepairedTable = Exclude<ItemTable, "calendars">

/** An account never takes a deleted id of these again. */
const hasNewIds = (table: ItemTable) =>
  table === "personalEvents" || table === "tasks"

/** What a write can do. Everything it does is saved, or nothing is. */
export type WorkspaceTransaction = Pick<TableAccess, "all"> & {
  /** The workspace of an account: a calendar's name is the student's own. */
  isAccount: boolean
  get: <T extends WorkspaceTable>(
    table: T,
    key: string,
  ) => Promise<WorkspaceRows[T] | undefined>
  /** Adds an item; does nothing when its key is taken. */
  add: <T extends ItemTable>(table: T, row: WorkspaceRows[T]) => Promise<void>
  /**
   * Changes fields of an item: `null` clears one, and `undefined`, which only an
   * undo gives, takes it away. A missing item is made from
   * `created`, or left missing without it: another tab removed it. An undo
   * clears the fields of an item made this way and keeps the item. A change of
   * a subject saved under a cut title also changes its copies, where they were
   * alike. The first one makes the copies that the timetables call for, saved or
   * only held by this page.
   */
  set: <T extends ItemTable>(
    table: T,
    key: string,
    fields: Partial<WorkspaceRows[T]>,
    created?: WorkspaceRows[T],
  ) => Promise<void>
  /**
   * Adds an item that the device makes by itself, such as the copy of a series
   * for one of its dates. One that is there gets the fields that it never had:
   * an emptied one stays empty. Nobody typed it, so an account receives it
   * without a time, and an undo leaves it. What the student types in it is a
   * `set` in the same write, and the account receives the two apart. The field is
   * then the student's, whichever comes first.
   *
   * Rejects for the id of an event or a task of an account whose deletion was not
   * sent yet. It would bring the item back everywhere: give another id.
   */
  fill: <T extends RepairedTable>(
    table: T,
    row: WorkspaceRows[T],
  ) => Promise<void>
  /**
   * Changes values that only follow others, such as those of a series. As for
   * `fill`, nobody typed them, and what the student types in the same write stays.
   * A missing item is left missing.
   */
  repair: <T extends RepairedTable>(
    table: T,
    key: string,
    fields: Partial<WorkspaceRows[T]>,
  ) => Promise<void>
  /** Removes an item. */
  remove: (table: ItemTable, key: string) => Promise<void>
  /** Saves what can be fetched or computed again: never part of an undo. */
  keep: <T extends SupportTable>(
    table: T,
    row: WorkspaceRows[T],
  ) => Promise<void>
  forget: (table: SupportTable, key: string) => Promise<void>
  /**
   * What comes next is another edit. An item changed before and after it is then sent
   * twice, each time in its place, for a work whose order counts for the other devices.
   */
  separate: () => void
  /** Says where the edit puts a date: what is open on it goes there too, once it is saved. */
  moved: (move: DateMove) => void
  /** The same transaction, for changes that the undo of the edit must leave. */
  readonly withoutUndo: WorkspaceTransaction
}

export type WorkspaceWork<R> = (tx: WorkspaceTransaction) => Promise<R>

/** Whole tables, as a write leaves them. */
export type WrittenTables = {
  [T in Exclude<WorkspaceTable, "meta">]?: WorkspaceRows[T][]
}

const same = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(a) === JSON.stringify(b)

/** Whether two rows hold the same, in any order: an account gives another one. */
const isSameRow = (a: Fields | undefined, b: Fields) =>
  a !== undefined &&
  Object.keys({ ...a, ...b }).every((name) =>
    same(a[name] ?? null, b[name] ?? null),
  )

/**
 * The tables with the changes of this transaction, which are sent at its end.
 * Every operation waits for `load` once, then reads and writes in one go: those
 * made on a table at the same time run in the order they were called. One that
 * only writes does not start a read of the table, but waits for one under way.
 */
export function openDraft<Rows>(
  tables: TableAccess<Rows>,
  keyOf: (table: keyof Rows & string, row: object) => string,
) {
  type Name = keyof Rows & string
  const writes: TableWrites<Rows> = new Map()
  type Edit = { writes: TableWrites<Rows>; order: [Name, string][] }
  const startEdit = (): Edit => ({ writes: new Map(), order: [] })
  let edit = startEdit()
  const edits = [edit]
  /** Read once per transaction: nobody else can write meanwhile. */
  const rows = new Map<Name, Map<string, object | null>>()
  const loads = new Map<Name, Promise<void>>()
  const read = async (table: Name) => {
    const saved = await tables.all(table)
    rows.set(
      table,
      new Map([
        ...saved.map(
          (row) => [keyOf(table, row as object), row as object] as const,
        ),
        ...(writes.get(table) ?? []),
      ]),
    )
  }
  return {
    writes,
    edits,
    separate: () => {
      edit = startEdit()
      edits.push(edit)
    },
    load: (table: Name) => {
      const load = loads.get(table) ?? read(table)
      loads.set(table, load)
      return load
    },
    loading: (table: Name) => loads.get(table),
    rowsOf: <T extends Name>(table: T) =>
      [...(rows.get(table)?.values() ?? [])].filter(
        (row) => row !== null,
      ) as Rows[T][],
    rowOf: <T extends Name>(table: T, key: string) =>
      (rows.get(table)?.get(key) ?? undefined) as Rows[T] | undefined,
    write: (table: Name, key: string, row: object | null) => {
      if (!edit.writes.get(table)?.has(key)) edit.order.push([table, key])
      for (const all of [writes, edit.writes]) {
        const written = all.get(table) ?? new Map<string, object | null>()
        all.set(table, written.set(key, row))
      }
      rows.get(table)?.set(key, row)
    },
  }
}

/** The timetables on this page, saved or not, of the calendars that are left. */
const heldTimetables = (held: EventCache, calendars: readonly CalendarRow[]) =>
  Object.values(mergeTimetables([], held, calendars))

/**
 * Who wrote each field in an edit. One that the student types is theirs, before
 * or after what the device writes by itself there.
 */
function openRepairs({ assumed = () => [] }: Pick<TableAccess, "assumed">) {
  type Writers = Map<string, Map<string, "student" | "device">>
  let writers: Writers = new Map()
  /** Those of each edit, like the `edits` of the draft. */
  const all = [writers]
  const idOf = (table: WorkspaceTable, key: string) =>
    JSON.stringify([table, key])
  const writerOf = (table: WorkspaceTable, key: string, field: string) =>
    writers.get(idOf(table, key))?.get(field)
  const noteAs =
    (writer: "student" | "device") =>
    (table: ItemTable, key: string, fields: Fields): void => {
      const noted = Object.keys(fields).map((name) => [name, writer] as const)
      const id = idOf(table, key)
      writers.set(id, new Map([...(writers.get(id) ?? []), ...noted]))
    }
  return {
    separateWriters: () => {
      writers = new Map()
      all.push(writers)
    },
    noteTyped: noteAs("student"),
    noteRepair: noteAs("device"),
    noteRemoved: (table: ItemTable, key: string) => {
      writers.delete(idOf(table, key))
    },
    isTyped: (table: ItemTable, key: string, field: string) =>
      writerOf(table, key, field) === "student",
    isRepairIn:
      (edit: number) => (table: WorkspaceTable, key: string, field: string) =>
        all[edit]?.get(idOf(table, key))?.get(field) === "device",
    /** What `row` really has, and not what a screen shows without it. */
    withoutAssumed: (table: ItemTable, key: string, row: Fields): Fields => {
      const names = assumed(table, key).filter(
        (name) => writerOf(table, key, name) === undefined,
      )
      return Object.fromEntries(
        Object.entries(row).filter(([name]) => !names.includes(name)),
      )
    },
  }
}

type Draft = ReturnType<typeof openDraft<WorkspaceRows>> &
  ReturnType<typeof openRepairs>

const recordInto = (
  draft: Draft,
  { changes, moves }: { changes: ItemChange[]; moves: DateMove[] },
  isAccount: boolean,
  held: () => EventCache,
): WorkspaceTransaction => {
  const { load, loading, rowOf, rowsOf, write, noteTyped, noteRepair } = draft
  const set = (
    table: ItemTable,
    key: string,
    fields: Fields,
    created?: object,
  ) => {
    const row: Fields | undefined = rowOf(table, key)
    if (!row && !created) return
    const changed = Object.keys(fields).filter(
      (name) => !row || !same(row[name], fields[name]),
    )
    if (row && changed.length === 0) return
    const nothing = table === "classMarks" ? undefined : null
    const before: Fields = {}
    const after: Fields = {}
    for (const name of changed) {
      before[name] = row?.[name] === undefined ? nothing : row[name]
      after[name] = fields[name]
    }
    // An account sends the fields in the order of the row: the last written come last.
    const next: Fields = { ...(row ?? created) }
    for (const name of changed) {
      delete next[name]
      if (after[name] !== undefined) next[name] = after[name]
    }
    write(table, key, next)
    noteTyped(table, key, after)
    changes.push({ type: "set", table, key, before, after })
    if (table !== "subjects") return
    // An old tab, or an editor opened before the refresh, knows the cut title.
    for (const copy of copiesOf(rowsOf(table), key)) {
      const held: Fields = copy
      const alike = Object.entries(after).filter(([name]) =>
        same(held[name] ?? null, before[name]),
      )
      if (alike.length > 0) set(table, copy.key, Object.fromEntries(alike))
    }
  }
  /** Not among `changes`: an undo takes back only what the student did. */
  const repair = (
    table: ItemTable,
    key: string,
    fields: Fields,
    isWanted: (value: unknown, here: unknown) => boolean,
  ) => {
    const row: Fields = rowOf(table, key) ?? {}
    const here = draft.withoutAssumed(table, key, row)
    const written = Object.fromEntries(
      Object.entries(fields).filter(
        ([name, value]) =>
          value !== undefined &&
          !draft.isTyped(table, key, name) &&
          isWanted(value, here[name]),
      ),
    )
    if (Object.keys(written).length === 0) return
    write(table, key, { ...row, ...written })
    noteRepair(table, key, written)
  }
  return {
    isAccount,
    get: async (table, key) => {
      await load(table)
      return rowOf(table, key)
    },
    all: async (table) => {
      await load(table)
      return rowsOf(table)
    },
    add: async (table, row) => {
      await load(table)
      const key = keyOf(table, row)
      if (rowOf(table, key)) return
      write(table, key, row)
      noteTyped(table, key, row)
      changes.push({ type: "add", table, key, row })
    },
    fill: async (table, row) => {
      await load(table)
      const key = keyOf(table, row)
      // Both in one transaction, the account would hear of no deletion.
      const isRemoved = draft.writes.get(table)?.get(key) === null
      if (isAccount && hasNewIds(table) && isRemoved)
        throw new Error(
          `The item ${key} was deleted: what the device makes by itself needs another id`,
        )
      repair(table, key, row, (_, here) => here === undefined)
    },
    repair: async (table, key, fields) => {
      await load(table)
      if (!rowOf(table, key)) return
      repair(table, key, fields, (value, here) => !same(value, here))
    },
    set: async (table, key, fields, created) => {
      await load(table)
      const isFirst = created !== undefined && !rowOf(table, key)
      set(table, key, fields, created)
      if (table !== "subjects" || !isFirst || !canBeCut(key)) return
      // The refresh had nothing to copy: the subject had no edit yet.
      await Promise.all([load("timetables"), load("calendars")])
      const timetables = [
        ...rowsOf("timetables"),
        ...heldTimetables(held(), rowsOf("calendars")),
      ]
      const { rawTitle: _, ...edited }: Fields = fields
      for (const [rawTitle, cutKey] of longTitlesOf(timetables)) {
        const whole = subjectKeyOf(rawTitle)
        if (cutKey === key && !rowOf(table, whole))
          set(table, whole, edited, { key: whole, rawTitle })
      }
    },
    remove: async (table, key) => {
      await load(table)
      const row = rowOf(table, key)
      if (!row) return
      write(table, key, null)
      draft.noteRemoved(table, key)
      changes.push({ type: "remove", table, key, row })
    },
    keep: async (table, row) => {
      const load = loading(table)
      if (load) await load
      write(table, keyOf(table, row), row)
    },
    forget: async (table, key) => {
      const load = loading(table)
      if (load) await load
      write(table, key, null)
    },
    separate: () => {
      draft.separate()
      draft.separateWriters()
    },
    moved: (move) => void moves.push(move),
    get withoutUndo() {
      return recordInto(draft, { changes: [], moves }, isAccount, held)
    },
  }
}

/** What this page last compared the old block with, by database. */
const comparisons = new WeakMap<WorkspaceBackend, Comparison>()
/** What it last looked for the copies of the class marks with. */
const searches = new WeakMap<WorkspaceBackend, string>()

class NeedsFullScopeError extends Error {
  override name = "NeedsFullScopeError"
}

const longTitleCache = new WeakMap<readonly CalendarEventData[], boolean>()

/** Whether any in-memory held timetable contains a title exceeding 300 chars. */
function hasHeldLongTitles(held: EventCache): boolean {
  for (const entry of Object.values(held)) {
    let has = longTitleCache.get(entry.events)
    if (has === undefined) {
      has = entry.events.some(
        ({ title }) => title.trim().length > MAX_DISPLAYED_TITLE_LENGTH,
      )
      longTitleCache.set(entry.events, has)
    }
    if (has) return true
  }
  return false
}

/**
 * Brings in what the old block holds, then runs `work`, in one transaction.
 * Rejects, with nothing saved, on failure. `verdicts` is what the page heard of
 * the calendars: which ones are missing is saved first, so that `work` and every
 * other page know it too. `withTimetables: false` makes room: the server can send
 * the timetables again, except those of the calendars that it no longer has.
 * `held` are the timetables of this page, which a full storage did not save.
 * `onWritten` gets the tables that changed, at the end of the transaction: it can still
 * fail then.
 */
export async function writeWorkspace<R>(
  backend: WorkspaceBackend,
  work: WorkspaceWork<R>,
  {
    withTimetables = true,
    verdicts = () => ({}),
    held = () => ({}),
    onWritten,
    tables: scopedTables,
    skipSelfWatch,
  }: {
    withTimetables?: boolean
    verdicts?: () => Verdicts
    held?: () => EventCache
    onWritten?: ((written: WrittenTables) => void) | undefined
    tables?: readonly WorkspaceTable[]
    skipSelfWatch?: readonly WorkspaceTable[]
  } = {},
) {
  const isAccount = backend.account !== undefined

  const runTransaction = (narrowScope: readonly WorkspaceTable[] | null) =>
    backend.transaction(
      async (tables) => {
        const draft = { ...openDraft(tables, keyOf), ...openRepairs(tables) }
        if (narrowScope) {
          await Promise.all(narrowScope.map((table) => draft.load(table)))
        }
        const moves: DateMove[] = []
        const unrecorded = recordInto(
          draft,
          { changes: [], moves },
          isAccount,
          held,
        )
        if (!isAccount && (await readGiven(unrecorded)))
          throw new ClosedCalendarError()
        const rawLegacy = isAccount ? null : readLegacyBlock()
        if (narrowScope && rawLegacy !== null) throw new NeedsFullScopeError()
        let comparison = isAccount
          ? null
          : await importLegacyBlock(
              unrecorded,
              comparisons.get(backend),
              rawLegacy,
            )
        if (narrowScope && !comparison) throw new NeedsFullScopeError()
        const currentVerdicts = verdicts()
        if (
          narrowScope &&
          !narrowScope.includes("calendars") &&
          Object.values(currentVerdicts).some(({ missing }) => missing)
        )
          throw new NeedsFullScopeError()
        await saveMissing(currentVerdicts)(unrecorded)
        if (narrowScope) {
          const marks = await unrecorded.all("classMarks")
          if (marks.some((mark) => !hasCopy(mark)))
            throw new NeedsFullScopeError()
        }
        if (
          narrowScope &&
          hasHeldLongTitles(held()) &&
          (!narrowScope.includes("calendars") ||
            !narrowScope.includes("subjects"))
        )
          throw new NeedsFullScopeError()
        const fillCopies = (known?: string) =>
          fillClassCopies(unrecorded, known, held(), newerMarksOf)
        let search = narrowScope ? "" : await fillCopies(searches.get(backend))
        const changes: ItemChange[] = []
        const value = await work(
          recordInto(draft, { changes, moves }, isAccount, held),
        )
        // The edit can make room for a calendar of the same block.
        if (comparison?.isWaiting)
          comparison = await importLegacyBlock(
            unrecorded,
            comparison,
            comparison.raw,
          )
        // Now, as these timetables may not be saved.
        if (draft.writes.has("timetables")) search = await fillCopies()
        const refreshed = [...(draft.writes.get("timetables")?.values() ?? [])]
        const hasLongHeld = hasHeldLongTitles(held())
        if (
          narrowScope &&
          (refreshed.length > 0 || hasLongHeld) &&
          (!narrowScope.includes("calendars") ||
            !narrowScope.includes("subjects"))
        )
          throw new NeedsFullScopeError()
        const needsCalendars =
          !withTimetables ||
          refreshed.length > 0 ||
          hasLongHeld ||
          (!isAccount && !comparison)
        const calendars = needsCalendars
          ? await unrecorded.all("calendars")
          : []
        if (refreshed.length > 0 || hasLongHeld) {
          const copies = await copyCutSubjects(
            [
              ...(refreshed.filter((row) => row !== null) as TimetableRow[]),
              ...heldTimetables(held(), calendars),
            ],
            () => unrecorded.all("subjects"),
          )
          for (const subject of copies)
            await unrecorded.fill("subjects", subject)
        }
        if (!isAccount)
          await rememberEdits(unrecorded, changes, comparison !== null)
        const timetables = withTimetables
          ? []
          : await unrecorded.all("timetables")
        if (timetables.length > 0) {
          // Every read is over: nothing is waited for from here to the last write, so
          // what the page heard during the reads counts too.
          const heard = verdicts()
          const canGo = canComeAgain(
            calendars.map((row) => ({
              token: row.token,
              missingAt: row.missingAt || missingSince(row, heard),
            })),
          )
          for (const row of timetables.filter(canGo))
            draft.write("timetables", row.token, null)
        }
        const edits = draft.edits.map((edit, rank): WrittenEdit => ({
          ...edit,
          isRepair: draft.isRepairIn(rank),
        }))
        await tables.save(draft.writes, edits)
        if (onWritten) {
          const written: WrittenTables = {}
          for (const table of draft.writes.keys()) {
            if (table === "meta") continue
            Object.assign(written, {
              [table]: draft.loading(table)
                ? draft.rowsOf(table)
                : await tables.all(table),
            })
          }
          onWritten(written)
        }
        return {
          comparison,
          search,
          value,
          changes,
          moves,
          withTimetables,
          /** The old block cannot be read, and may hold calendars. */
          isBlockMissing: !isAccount && !comparison && calendars.length === 0,
        }
      },
      {
        ...(narrowScope ? { tables: narrowScope } : {}),
        ...(skipSelfWatch &&
        withTimetables &&
        (isAccount || readLegacyBlock() === null)
          ? { skipSelfWatch }
          : {}),
      },
    )

  const canNarrow =
    !isAccount &&
    scopedTables !== undefined &&
    withTimetables &&
    readLegacyBlock() === null &&
    !hasHeldLongTitles(held()) &&
    !Object.values(verdicts()).some(({ missing }) => missing)
  const narrowScope = canNarrow
    ? [...new Set<WorkspaceTable>([...scopedTables, "meta", "classMarks"])]
    : null

  const { comparison, search, ...result } = narrowScope
    ? await runTransaction(narrowScope).catch((error: unknown) => {
        if (error instanceof NeedsFullScopeError) return runTransaction(null)
        throw error
      })
    : await runTransaction(null)

  if (comparison) comparisons.set(backend, comparison)
  searches.set(backend, search)
  return result
}

/**
 * The work that takes `changes` back. Only fields that still hold what the edit
 * wrote are restored: what was changed since, here or in another tab, stays.
 * An account never takes a deleted id again, so there an event or a task comes
 * back as a new item. Running the work twice adds it once.
 *
 * Refused when an event that it would change is in a series now, made elsewhere since:
 * the undo is of one date, and would write them all. A deleted event still comes back.
 * Refused too when it would give a task to an event that is gone, or take away an event
 * with a task that was added to it since.
 */
export const undoWork = (
  changes: readonly ItemChange[],
): WorkspaceWork<void> => {
  const newIds = new Map(
    changes
      .filter(({ type, table }) => type === "remove" && hasNewIds(table))
      .map(({ key }) => [key, newId()]),
  )
  return async (tx) => {
    const idOf = (id: string) => (tx.isAccount && newIds.get(id)) || id
    const renamed = (key: string, row: Fields): Fields =>
      idOf(key) === key
        ? row
        : {
            ...row,
            id: idOf(key),
            ...(typeof row.owner === "string" && { owner: idOf(row.owner) }),
          }
    const writtenTasks: Fields[] = []
    for (const change of [...changes].reverse()) {
      const { table } = change
      const key = idOf(change.key)
      if (
        table === "personalEvents" &&
        change.type !== "remove" &&
        (await repeatOf(tx, key))
      )
        throw new UndoRefusedError()
      const row: Fields | undefined = await tx.get(table, key)
      if (change.type === "remove") {
        const removed = renamed(change.key, change.row)
        if (table === "tasks") writtenTasks.push(removed)
        await tx.add(table, removed as object as WorkspaceRows[typeof table])
      } else if (change.type === "add") {
        if (!isSameRow(row, renamed(change.key, change.row))) continue
        // The tasks of the same edit are gone already.
        if (
          table === "personalEvents" &&
          (await tx.all("tasks")).some(({ owner }) => owner === key)
        )
          throw new UndoRefusedError()
        await tx.remove(table, key)
      } else if (row) {
        const restored: Fields = Object.fromEntries(
          Object.entries(change.before).filter(([name]) =>
            same(row[name], change.after[name]),
          ),
        )
        if (table === "tasks") writtenTasks.push(restored)
        if (table === "personalEvents" && restored.time) {
          const [from, to] = [change.after, change.before].map(({ time }) =>
            onceAt(key, time as PersonalEventRow["time"]),
          ) as [SeenDate, SeenDate]
          tx.moved({ from, to })
        }
        await tx.set(table, key, restored)
      }
    }
    // Only now: the undo itself may have brought the event back after its task.
    for (const task of writtenTasks)
      if (!(await hasOwner(tx, task))) throw new UndoRefusedError()
  }
}
