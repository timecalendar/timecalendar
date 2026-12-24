import type { ExamMark } from "@timecalendar/client-core/classes"
import { copiesOf } from "./cutSubjects"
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
import { classMarkOf, type CalendarRow, type ItemTable } from "./workspaceRows"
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
  /** When each timetable was fetched. */
  timetables: Record<string, string>
}

const NOTHING: LastImport = {
  calendars: {},
  subjects: {},
  subjectExams: {},
  marks: {},
  timetables: {},
  unread: [],
  edited: [],
  newerMarks: {},
}

type LastImport = Imported & {
  /** The fields that the block had and that could not be read. */
  unread: string[]
  /** Those edited here while they could not be read, or nothing could. */
  edited: string[]
  /**
   * The marks of classes edited here that are newer than a mark of the block, by
   * the key of the latter: which class that one is on can be known much later.
   */
  newerMarks?: Record<string, string[]>
}

/** Among the unread fields: any of them, when an item could not be read. */
const ANY_FIELD = "*"
const isUnread = (field: string, unread: readonly string[]) =>
  unread.includes(ANY_FIELD) || unread.includes(field)

/** What a page compared last: the same text and import have nothing new. */
export type Comparison = {
  raw: string | null
  importId: string
  /** A calendar of the block found no room. */
  isWaiting?: boolean
}

const fieldId = (table: ItemTable, key: string, field: string) =>
  `${table} ${key} ${field}`

const lastImportOf = async (tx: WorkspaceTransaction) =>
  (await tx.get("meta", LEGACY_IMPORT_KEY))?.value as
    | (LastImport & { id: string })
    | undefined

/** Each one has an id of its own. */
const saveImport = async (tx: WorkspaceTransaction, value: LastImport) => {
  const id = newId()
  await tx.keep("meta", { key: LEGACY_IMPORT_KEY, value: { ...value, id } })
  return id
}

/**
 * Leaves out the fields edited while the block could not be read: what it says
 * of them can be older. A subject under a cut title also changes its whole
 * titles, where the same goes.
 */
const sparing = (
  tx: WorkspaceTransaction,
  edited: readonly string[],
): WorkspaceTransaction => ({
  ...tx,
  set: async (table, key, fields, created) => {
    const pick = (row: object, isWanted: (field: string) => boolean) =>
      Object.fromEntries(
        Object.entries(row).filter(([field]) => isWanted(field)),
      )
    const isEdited = (rowKey: string) => (field: string) =>
      edited.includes(fieldId(table, rowKey, field))
    const free = pick(fields, (field) => !isEdited(key)(field))
    const copies =
      table === "subjects" ? copiesOf(await tx.all("subjects"), key) : []
    await tx.set(table, key, free as typeof fields, created)
    for (const copy of copies)
      await tx.set("subjects", copy.key, pick(copy, isEdited(copy.key)))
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
  { values, damaged }: LegacyItem<Values>,
): Partial<Values> {
  const changed: Partial<Values> = {}
  for (const name of Object.keys(values) as (keyof Values)[]) {
    if (values[name] !== before[name]) changed[name] = values[name]
  }
  if (damaged.length > 0) return changed
  for (const name of Object.keys(before)) {
    if (!(name in values)) Object.assign(changed, { [name]: null })
  }
  return changed
}

/** What to compare the next block with: a damaged field keeps its old value. */
const nextBase = <Values extends object>(
  before: Values | undefined,
  { values, damaged }: LegacyItem<Values>,
): Values => (damaged.length > 0 ? { ...before, ...values } : values)

async function importCalendars(
  tx: WorkspaceTransaction,
  block: LegacyBlock,
  last: Imported["calendars"],
  unread: string[],
) {
  const imported = { ...last }
  for (const calendar of block.calendars) {
    const { token, values, lastSyncedAt } = calendar
    const previous = last[token]
    const rows = await tx.all("calendars")
    const row = rows.find((candidate) => candidate.token === token)
    let id = row?.id
    if (row) {
      // One that both versions added keeps what it has here.
      const before = previous ?? values
      const { id: _, ...changed } = changedFields(before, calendar)
      await tx.set("calendars", row.id, changed)
      // Not there any more under the same id: it was removed in this version.
      // A new id means that the student added it again in an old tab.
    } else if (previous?.id !== values.id) {
      // Left for a later import, once there is room.
      if (rows.length >= MAX_CALENDARS) continue
      const isTaken = rows.some((other) => other.id === values.id)
      id = isTaken ? newId() : values.id
      await tx.add("calendars", {
        name: DEFAULT_CALENDAR_NAME,
        color: CALENDAR_COLORS[0],
        visible: true,
        ...values,
        id,
        token,
        position: nextPosition(rows),
        ...(lastSyncedAt ? { lastSyncedAt } : {}),
      })
      const timetable = block.timetableOf(token)
      if (timetable) {
        const { events, syncedAt } = timetable
        await tx.keep("timetables", { token, events, syncedAt })
      }
    }
    if (id)
      for (const field of calendar.damaged)
        unread.push(fieldId("calendars", id, field))
    imported[token] = nextBase(previous, calendar)
  }
  return imported
}

/** A refresh made by the old version, after the last one made here. */
async function importNewerTimetable(
  tx: WorkspaceTransaction,
  block: LegacyBlock,
  { id, token, lastSyncedAt }: CalendarRow,
  syncedAt: string,
) {
  const current =
    lastSyncedAt ?? (await tx.get("timetables", token))?.syncedAt ?? ""
  // A date in the future (the device clock moved back) proves nothing.
  if (syncedAt <= current || isInFuture(syncedAt)) return
  const timetable = block.timetableOf(token)
  if (!timetable?.whole) return
  await tx.keep("timetables", { token, events: timetable.events, syncedAt })
  await tx.set("calendars", id, { lastSyncedAt: syncedAt })
}

async function importTimetables(
  tx: WorkspaceTransaction,
  block: LegacyBlock,
  last: Imported["timetables"],
) {
  const imported = { ...last }
  for (const calendar of await tx.all("calendars")) {
    const { token } = calendar
    const syncedAt = block.syncedAtOf(token)
    // One seen before is not new, even once the clock has passed its date.
    if (!syncedAt || syncedAt === last[token]) continue
    imported[token] = syncedAt
    await importNewerTimetable(tx, block, calendar, syncedAt)
  }
  return imported
}

async function importSubjects(
  tx: WorkspaceTransaction,
  { subjects, examOverrides }: LegacyBlock,
  last: Pick<Imported, "subjects" | "subjectExams">,
  unread: string[],
) {
  const imported = { ...last.subjects }
  for (const [key, subject] of Object.entries(subjects)) {
    const previous = last.subjects[key]
    const changed = changedFields(previous ?? {}, subject)
    imported[key] = nextBase(previous, subject)
    const { damaged } = subject
    if (Object.keys(changed).length + damaged.length === 0) continue
    for (const field of damaged) unread.push(fieldId("subjects", key, field))
    await tx.set("subjects", key, changed, { key })
  }

  const exams = examsOf(
    examOverrides.forcedSubjects,
    examOverrides.dismissedSubjects,
  )
  for (const [key, exam] of Object.entries(exams)) {
    if (last.subjectExams[key] === exam) continue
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
  last: LastImport,
) {
  const marks = examsOf(examOverrides.forcedUids, examOverrides.dismissedUids)
  const newerMarks = { ...last.newerMarks }
  const edited = (await tx.all("classMarks"))
    .map(({ key }) => key)
    .filter((key) => last.edited.includes(fieldId("classMarks", key, "exam")))
  for (const [uid, exam] of Object.entries(marks)) {
    if (last.marks[uid] === exam) continue
    const mark = classMarkOf(uid)
    await tx.set("classMarks", mark.key, { exam }, mark)
    if (edited.length > 0) newerMarks[mark.key] = edited
    else delete newerMarks[mark.key]
  }
  return { marks: { ...last.marks, ...marks }, newerMarks }
}

/** By the key of a mark of the block, those of the edits newer than it. */
export const newerMarksOf = async (tx: WorkspaceTransaction) =>
  (await lastImportOf(tx))?.newerMarks ?? {}

/**
 * Compares the old block with the last import and saves the differences.
 * `known` is what this page compared before, which is enough most of the time.
 * Resolves to null when the block cannot be read: that is not an absent block,
 * so nothing is recorded as imported.
 */
export async function importLegacyBlock(
  tx: WorkspaceTransaction,
  known: Comparison | undefined,
  // Read inside the transaction: two tabs then import one after the other, and
  // the second one sees what the first one saved.
  raw = readLegacyBlock(),
): Promise<Comparison | null> {
  const saved = await lastImportOf(tx)
  const isKnown = saved?.id === known?.importId && raw === known?.raw
  if (known && isKnown && !known.isWaiting) return known
  if (raw === null)
    return { raw, importId: saved?.id ?? (await saveImport(tx, NOTHING)) }
  const block = raw ? parseLegacyBlock(raw) : null
  if (!raw || !block) return null
  const last = saved ?? NOTHING
  const items = sparing(tx, last.edited)
  const unread: string[] = block.isWhole ? [] : [ANY_FIELD]
  const imported: LastImport = {
    calendars: await importCalendars(items, block, last.calendars, unread),
    ...(await importSubjects(items, block, last, unread)),
    ...(await importMarks(items, block, last)),
    timetables: await importTimetables(tx, block, last.timetables),
    unread,
    edited: last.edited.filter((field) => isUnread(field, unread)),
  }
  const isWaiting = block.calendars.some(
    ({ token, values }) => imported.calendars[token]?.id !== values.id,
  )
  if (saved && isSameImport(saved, imported))
    return { raw, importId: saved.id, isWaiting }
  return { raw, importId: await saveImport(tx, imported), isWaiting }
}

const isSameImport = (
  { id: _, ...last }: LastImport & { id: string },
  imported: LastImport,
) => JSON.stringify(last) === JSON.stringify(imported)

/** Keeps the edits of fields that could not be read from their old values. */
export async function rememberEdits(
  tx: WorkspaceTransaction,
  changes: readonly ItemChange[],
  isBlockRead: boolean,
) {
  const last = (await lastImportOf(tx)) ?? NOTHING
  const edited = changes
    .flatMap((change) =>
      Object.keys(change.type === "set" ? change.after : change.row).map(
        (field) => fieldId(change.table, change.key, field),
      ),
    )
    .filter((field) => !isBlockRead || isUnread(field, last.unread))
  if (edited.length === 0) return
  await saveImport(tx, {
    ...last,
    edited: [...new Set([...last.edited, ...edited])],
  })
}
