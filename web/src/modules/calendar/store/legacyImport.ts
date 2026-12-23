import type { ExamMark } from "@timecalendar/client-core/classes"
import { followCutItems } from "./cutItems"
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
import { classMarkKey, type CalendarRow } from "./workspaceRows"
import type { WorkspaceTransaction, WorkspaceWork } from "./workspaceWriter"

// Brings the old block of `localStorage` into the database: everything the
// first time, then only what a tab still running the old code changed since.
// The previous import is kept to tell the two apart, so a change made here
// since is never undone by an old value. The block may be damaged: an item that
// is missing was not deleted, and a field counts only when it is there and valid.

const LEGACY_IMPORT_KEY = "legacyImport"
const LOCK_NAME = "tc-import"
/** A frozen tab can hold the lock: the student does not wait for it. */
const LOCK_TIMEOUT_MS = 2000

/** The last import: what the block really said, by token, key and class id. */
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
  before: Imported["calendars"],
  withTimetables: boolean,
) {
  const imported = { ...before }
  let refreshed = false
  for (const calendar of block.calendars) {
    const { token, values, lastSyncedAt } = calendar
    const previous = before[token]
    const rows = await tx.all("calendars")
    const row = rows.find((candidate) => candidate.token === token)
    if (row) {
      const { id: _, ...changed } = changedFields(previous ?? values, calendar)
      await tx.set("calendars", row.id, changed)
      if (withTimetables && (await importNewerTimetable(tx, block, row)))
        refreshed = true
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
      const timetable = withTimetables ? block.timetableOf(token) : null
      if (timetable) {
        const { events, syncedAt } = timetable
        await tx.keep("timetables", { token, events, syncedAt })
      }
    }
    imported[token] = nextBase(previous, calendar)
  }
  return { imported, refreshed }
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
  if (syncedAt <= current || syncedAt > new Date().toISOString()) return false
  const timetable = block.timetableOf(token)
  if (!timetable?.whole) return false
  await tx.keep("timetables", { token, events: timetable.events, syncedAt })
  await tx.set("calendars", id, { lastSyncedAt: syncedAt })
  return true
}

async function importSubjects(
  tx: WorkspaceTransaction,
  { subjects, examOverrides }: LegacyBlock,
  before: Pick<Imported, "subjects" | "subjectExams">,
) {
  const rows = await tx.all("subjects")
  /** The subject now, when a whole title took the place of a cut one. */
  const keyOf = (oldKey: string) =>
    rows.find((row) => row.cutKey === oldKey)?.key ?? oldKey

  const imported = { ...before.subjects }
  for (const [oldKey, subject] of Object.entries(subjects)) {
    const previous = before.subjects[oldKey]
    const changed = changedFields(previous ?? {}, subject)
    imported[oldKey] = nextBase(previous, subject)
    if (Object.keys(changed).length === 0) continue
    const key = keyOf(oldKey)
    if (key !== oldKey) delete changed.rawTitle
    await tx.set("subjects", key, changed, { key })
  }

  const exams = examsOf(
    examOverrides.forcedSubjects,
    examOverrides.dismissedSubjects,
  )
  for (const [oldKey, exam] of Object.entries(exams)) {
    if (before.subjectExams[oldKey] === exam) continue
    const key = keyOf(oldKey)
    await tx.set("subjects", key, { exam }, { key })
  }
  return {
    subjects: imported,
    subjectExams: { ...before.subjectExams, ...exams },
  }
}

async function importMarks(
  tx: WorkspaceTransaction,
  { examOverrides }: LegacyBlock,
  before: Imported["marks"],
) {
  const rows = await tx.all("classMarks")
  const marks = examsOf(examOverrides.forcedUids, examOverrides.dismissedUids)
  for (const [uid, exam] of Object.entries(marks)) {
    if (before[uid] === exam) continue
    const oldKey = classMarkKey(uid)
    const key = rows.find((row) => row.cutKey === oldKey)?.key ?? oldKey
    await tx.set("classMarks", key, { exam }, { key, uid })
  }
  return { ...before, ...marks }
}

/**
 * Compares the old block with the last import and saves the differences.
 * Resolves to whether there was any.
 */
export const importLegacyBlock =
  ({ withTimetables = true } = {}): WorkspaceWork<boolean> =>
  async (tx) => {
    const saved = await tx.get("meta", LEGACY_IMPORT_KEY)
    // Read inside the transaction: two tabs then import one after the other,
    // and the second one sees what the first one saved.
    const raw = readLegacyBlock()
    if (raw === null) return false
    const before = (saved?.value as Imported | undefined) ?? NOTHING
    const block = parseLegacyBlock(raw)
    const { imported, refreshed } = await importCalendars(
      tx,
      block,
      before.calendars,
      withTimetables,
    )
    const value: Imported = {
      calendars: imported,
      ...(await importSubjects(tx, block, before)),
      marks: await importMarks(tx, block, before.marks),
    }
    if (saved && JSON.stringify(value) === JSON.stringify(before))
      return refreshed
    // A cut title or id can come after the whole one.
    await followCutItems(tx)
    await tx.keep("meta", { key: LEGACY_IMPORT_KEY, value })
    return true
  }

/** Runs `task` while no other tab imports. */
export async function withImportLock<R>(task: () => Promise<R>): Promise<R> {
  // Missing on an old browser. The transaction alone is enough to be correct.
  if (!("locks" in navigator)) return task()
  let started = false
  const run = () => {
    started = true
    return task()
  }
  const waiting = new AbortController()
  const timeout = setTimeout(() => waiting.abort(), LOCK_TIMEOUT_MS)
  try {
    return await navigator.locks.request(
      LOCK_NAME,
      { signal: waiting.signal },
      run,
    )
  } catch (error) {
    if (started) throw error
    return run()
  } finally {
    clearTimeout(timeout)
  }
}
