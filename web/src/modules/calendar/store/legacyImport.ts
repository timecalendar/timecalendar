import type { ExamMark } from "@timecalendar/client-core/classes"
import { followCutItems, movedItem } from "./cutItems"
import {
  parseLegacyBlock,
  readLegacyBlock,
  type LegacyBlock,
  type LegacyCalendar,
  type LegacyItem,
  type LegacySubject,
} from "./legacyWorkspace"
import {
  CALENDAR_COLORS,
  DEFAULT_CALENDAR_NAME,
  MAX_CALENDARS,
} from "./workspaceDefaults"
import { newId, nextPosition } from "./workspaceEdits"
import { classMarkKey, type CalendarRow, type ItemTable } from "./workspaceRows"
import { isInFuture } from "./workspaceView"
import type { ItemChange, WorkspaceTransaction } from "./workspaceWriter"

// Brings the old block of `localStorage` into the database: everything the
// first time, then only what a tab still running the old code changed since.
// The previous import is kept to tell the two apart, so a change made here
// since is never undone by an old value. The block may be damaged: an item that
// is missing was not deleted, and a field counts only when it is there and valid.

const LEGACY_IMPORT_KEY = "legacyImport"

/** What the block really said, by token, key and class id. */
type Imported = {
  calendars: Record<string, LegacyCalendar["values"]>
  subjects: Record<string, LegacySubject["values"]>
  subjectExams: Record<string, ExamMark>
  marks: Record<string, ExamMark>
}

const NOTHING: Imported = {
  calendars: {},
  subjects: {},
  subjectExams: {},
  marks: {},
}

type LastImport = Imported & {
  /** A new one each time. */
  id: string
  /** The fields edited since while the block could not be read. */
  edited?: string[]
}

/** What a page compared last: the same text and import have nothing new. */
export type Comparison = { raw: string | null; importId: string }

const fieldId = (table: ItemTable, key: string, field: string) =>
  `${table} ${key} ${field}`

const lastImportOf = async (tx: WorkspaceTransaction) =>
  (await tx.get("meta", LEGACY_IMPORT_KEY))?.value as LastImport | undefined

const saveImport = (
  tx: WorkspaceTransaction,
  value: Omit<LastImport, "id">,
) => {
  const id = newId()
  tx.keep("meta", { key: LEGACY_IMPORT_KEY, value: { ...value, id } })
  return id
}

/**
 * Leaves out the fields that may have a newer value than the block: those
 * edited while it could not be read and, without a last import to tell what
 * changed in it, every field that was ever set.
 */
const sparing = (
  tx: WorkspaceTransaction,
  last: LastImport | undefined,
): WorkspaceTransaction => ({
  ...tx,
  set: async (table, key, fields, created) => {
    const row: object | undefined = await tx.get(table, key)
    const free = Object.entries(fields).filter(([field]) =>
      last
        ? !last.edited?.includes(fieldId(table, key, field))
        : Reflect.get(row ?? {}, field) === undefined,
    )
    await tx.set(table, key, Object.fromEntries(free) as typeof fields, created)
  },
})

const examsOf = (
  forced: readonly string[],
  dismissed: readonly string[],
): Record<string, ExamMark> =>
  Object.fromEntries([
    ...dismissed.map((key) => [key, "dismissed"] as const),
    // The old code gives priority to the forced list.
    ...forced.map((key) => [key, "forced"] as const),
  ])

/**
 * The fields that the old version changed since the last import. One that is
 * not there any more was cleared, but only in an item with nothing damaged.
 */
function changedFields<Values extends object>(
  before: Values,
  { values, whole }: LegacyItem<Values>,
): Partial<Values> {
  const changed: Partial<Values> = {}
  for (const name of Object.keys(values) as (keyof Values)[]) {
    if (values[name] !== before[name]) changed[name] = values[name]
  }
  if (!whole) return changed
  for (const name of Object.keys(before)) {
    if (!(name in values)) Object.assign(changed, { [name]: null })
  }
  return changed
}

/** What to compare the next block with: a damaged field keeps its old value. */
const nextBase = <Values extends object>(
  before: Values | undefined,
  { values, whole }: LegacyItem<Values>,
): Values => (whole ? values : { ...before, ...values })

async function importCalendars(
  tx: WorkspaceTransaction,
  block: LegacyBlock,
  last: LastImport | undefined,
) {
  const imported = { ...last?.calendars }
  for (const calendar of block.calendars) {
    const { token, values, lastSyncedAt } = calendar
    const previous = last?.calendars[token]
    const rows = await tx.all("calendars")
    const row = rows.find((candidate) => candidate.token === token)
    if (row) {
      // One that both versions added keeps what it has here.
      const before = previous ?? (last ? values : {})
      const { id: _, ...changed } = changedFields(before, calendar)
      await tx.set("calendars", row.id, changed)
      // Not there any more under the same id: it was removed in this version.
      // A new id means that the student added it again in an old tab.
    } else if (previous?.id !== values.id) {
      // Left for a later import, once there is room.
      if (rows.length >= MAX_CALENDARS) continue
      const isTaken = rows.some(({ id }) => id === values.id)
      await tx.add("calendars", {
        name: DEFAULT_CALENDAR_NAME,
        color: CALENDAR_COLORS[0],
        visible: true,
        ...values,
        id: isTaken ? newId() : values.id,
        token,
        position: nextPosition(rows),
        ...(lastSyncedAt ? { lastSyncedAt } : {}),
      })
      const timetable = block.timetableOf(token)
      if (timetable) {
        const { events, syncedAt } = timetable
        tx.keep("timetables", { token, events, syncedAt })
      }
    }
    imported[token] = nextBase(previous, calendar)
  }
  return imported
}

/** A refresh made by the old version, after the last one made here. */
async function importNewerTimetable(
  tx: WorkspaceTransaction,
  block: LegacyBlock,
  { id, token, lastSyncedAt }: CalendarRow,
) {
  const syncedAt = block.syncedAtOf(token)
  const current =
    lastSyncedAt ?? (await tx.get("timetables", token))?.syncedAt ?? ""
  // A date in the future (the device clock moved back) proves nothing.
  if (syncedAt <= current || isInFuture(syncedAt)) return
  const timetable = block.timetableOf(token)
  if (!timetable?.whole) return
  tx.keep("timetables", { token, events: timetable.events, syncedAt })
  await tx.set("calendars", id, { lastSyncedAt: syncedAt })
}

async function importSubjects(
  tx: WorkspaceTransaction,
  { subjects, examOverrides }: LegacyBlock,
  last: Pick<Imported, "subjects" | "subjectExams">,
) {
  const imported = { ...last.subjects }
  for (const [oldKey, subject] of Object.entries(subjects)) {
    const previous = last.subjects[oldKey]
    const changed = changedFields(previous ?? {}, subject)
    imported[oldKey] = nextBase(previous, subject)
    if (Object.keys(changed).length === 0) continue
    const { key } = await movedItem(tx, "subjects", { key: oldKey })
    if (key !== oldKey) delete changed.rawTitle
    await tx.set("subjects", key, changed, { key })
  }

  const exams = examsOf(
    examOverrides.forcedSubjects,
    examOverrides.dismissedSubjects,
  )
  for (const [oldKey, exam] of Object.entries(exams)) {
    if (last.subjectExams[oldKey] === exam) continue
    const { key } = await movedItem(tx, "subjects", { key: oldKey })
    await tx.set("subjects", key, { exam }, { key })
  }
  return {
    subjects: imported,
    subjectExams: { ...last.subjectExams, ...exams },
  }
}

async function importMarks(
  tx: WorkspaceTransaction,
  { examOverrides }: LegacyBlock,
  last: Imported["marks"],
) {
  const marks = examsOf(examOverrides.forcedUids, examOverrides.dismissedUids)
  for (const [uid, exam] of Object.entries(marks)) {
    if (last[uid] === exam) continue
    const mark = { key: classMarkKey(uid), uid }
    const { key } = await movedItem(tx, "classMarks", mark)
    await tx.set("classMarks", key, { exam }, mark)
  }
  return { ...last, ...marks }
}

/**
 * Compares the old block with the last import and saves the differences.
 * `last` is what this page compared before, which is enough most of the time.
 * Resolves to null when the block cannot be read: that is not an absent block,
 * so nothing is recorded as imported.
 */
export async function importLegacyBlock(
  tx: WorkspaceTransaction,
  last: Comparison | undefined,
): Promise<Comparison | null> {
  const saved = await lastImportOf(tx)
  // Read inside the transaction: two tabs then import one after the other, and
  // the second one sees what the first one saved.
  const raw = readLegacyBlock()
  if (saved && saved.id === last?.importId && raw === last.raw) return last
  const block = raw ? parseLegacyBlock(raw) : null
  if (!block) {
    if (raw !== null) return null
    return { raw, importId: saved?.id ?? saveImport(tx, NOTHING) }
  }
  const items = sparing(tx, saved)
  const before = saved ?? NOTHING
  const imported: Imported = {
    calendars: await importCalendars(items, block, saved),
    ...(await importSubjects(items, block, before)),
    marks: await importMarks(items, block, before.marks),
  }
  for (const calendar of await tx.all("calendars"))
    await importNewerTimetable(tx, block, calendar)
  if (saved && isSameImport(saved, imported)) return { raw, importId: saved.id }
  // A cut title or id can come after the whole one.
  await followCutItems(tx)
  return { raw, importId: saveImport(tx, imported) }
}

const isSameImport = ({ id: _, ...last }: LastImport, imported: Imported) =>
  JSON.stringify(last) === JSON.stringify(imported)

/** Keeps the edits made while the block could not be read from its old values. */
export async function rememberEdits(
  tx: WorkspaceTransaction,
  changes: readonly ItemChange[],
) {
  const last = await lastImportOf(tx)
  // Without a last import, only the fields never set are filled anyway.
  if (!last || changes.length === 0) return
  const fields = changes.flatMap((change) =>
    Object.keys(change.type === "set" ? change.after : change.row).map(
      (field) => fieldId(change.table, change.key, field),
    ),
  )
  saveImport(tx, { ...last, edited: [...(last.edited ?? []), ...fields] })
}
