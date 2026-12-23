import type { ExamMark } from "@timecalendar/client-core/classes"
import type { WorkspaceState } from "../types"
import { parseLegacyWorkspace, readLegacyBlock } from "./legacyWorkspace"
import { MAX_CALENDARS } from "./workspaceDefaults"
import {
  classMarkKey,
  type CalendarRow,
  type ClassMarkRow,
  type SubjectRow,
} from "./workspaceRows"
import { nextPosition } from "./workspaceEdits"
import type { WorkspaceTransaction, WorkspaceWork } from "./workspaceWriter"

// Brings the old block of `localStorage` into the database: everything the
// first time, then only what a tab still running the old code changed since.
// The previous import is kept to tell the two apart, so a change made here
// since is never undone by an old value. Something missing from the block is
// never a deletion: the block may be damaged.

export const LEGACY_IMPORT_KEY = "legacyImport"
const LOCK_NAME = "tc-import"
/** A frozen tab can hold the lock: the student does not wait for it. */
const LOCK_TIMEOUT_MS = 2000

type LegacyCalendar = Omit<CalendarRow, "position" | "lastSyncedAt">
type LegacySubject = Omit<SubjectRow, "cutKey">

/** The items of an old block, by token, subject key and class id. */
type LegacyItems = {
  calendars: Record<string, LegacyCalendar>
  subjects: Record<string, LegacySubject>
  marks: Record<string, ExamMark>
}

const NOTHING: LegacyItems = { calendars: {}, subjects: {}, marks: {} }

const examsOf = (forced: readonly string[], dismissed: readonly string[]) => [
  ...dismissed.map((key) => [key, "dismissed"] as const),
  // The old code gives priority to the forced list.
  ...forced.map((key) => [key, "forced"] as const),
]

function toItems({ calendars, subjects, examOverrides }: WorkspaceState) {
  const items: LegacyItems = {
    calendars: Object.fromEntries(
      calendars.map(({ lastSyncedAt: _, ...calendar }) => [
        calendar.token,
        calendar,
      ]),
    ),
    subjects: Object.fromEntries(
      Object.entries(subjects).map(([key, rule]) => [
        key,
        {
          key,
          rawTitle: rule.rawTitle,
          ...(rule.customTitle ? { title: rule.customTitle } : {}),
          ...(rule.customColor ? { color: rule.customColor } : {}),
          ...(rule.emoji ? { emoji: rule.emoji } : {}),
          ...(rule.note ? { note: rule.note } : {}),
        },
      ]),
    ),
    marks: Object.fromEntries(
      examsOf(examOverrides.forcedUids, examOverrides.dismissedUids),
    ),
  }
  for (const [key, exam] of examsOf(
    examOverrides.forcedSubjects,
    examOverrides.dismissedSubjects,
  ))
    items.subjects[key] = { ...(items.subjects[key] ?? { key }), exam }
  return items
}

/** The fields that differ from the last import. */
function changedFields<Row extends object>(
  before: Row,
  now: Row,
  clearable: readonly (keyof Row)[],
): Partial<Row> {
  const changed: Partial<Row> = {}
  for (const name of Object.keys(now) as (keyof Row)[]) {
    if (now[name] !== before[name]) changed[name] = now[name]
  }
  for (const name of clearable) {
    if (before[name] !== undefined && now[name] === undefined)
      Object.assign(changed, { [name]: null })
  }
  return changed
}

async function importCalendars(
  tx: WorkspaceTransaction,
  block: WorkspaceState,
  before: LegacyItems["calendars"],
  now: LegacyItems["calendars"],
  withTimetables: boolean,
) {
  const imported = { ...before }
  for (const { token, lastSyncedAt } of block.calendars) {
    const calendar = now[token]!
    const previous = before[token]
    const rows = await tx.all("calendars")
    const row = rows.find((candidate) => candidate.token === token)
    if (row) {
      const { id: _, ...changed } = changedFields(
        previous ?? calendar,
        calendar,
        [],
      )
      await tx.set("calendars", row.id, changed)
      // Not there any more under the same id: it was removed in this version.
      // A new id means that the student added it again in an old tab.
    } else if (previous?.id !== calendar.id) {
      // Left for a later import, once there is room.
      if (rows.length >= MAX_CALENDARS) continue
      const timetable = block.eventCache[token]
      await tx.add("calendars", {
        ...calendar,
        position: nextPosition(rows),
        ...(lastSyncedAt ? { lastSyncedAt } : {}),
      })
      if (withTimetables && timetable)
        await tx.keep("timetables", { token, ...timetable })
    }
    imported[token] = calendar
  }
  return imported
}

async function importSubjects(
  tx: WorkspaceTransaction,
  before: LegacyItems["subjects"],
  now: LegacyItems["subjects"],
) {
  const rows = await tx.all("subjects")
  for (const [oldKey, subject] of Object.entries(now)) {
    const { key: _, ...changed } = changedFields(
      before[oldKey] ?? { key: oldKey },
      subject,
      ["title", "color", "emoji", "note"],
    )
    if (Object.keys(changed).length === 0) continue
    const key = rows.find((row) => row.cutKey === oldKey)?.key ?? oldKey
    if (key !== oldKey) delete changed.rawTitle
    await tx.set("subjects", key, changed, { key })
  }
  return { ...before, ...now }
}

async function importMarks(
  tx: WorkspaceTransaction,
  before: LegacyItems["marks"],
  now: LegacyItems["marks"],
) {
  for (const [uid, exam] of Object.entries(now)) {
    if (before[uid] === exam) continue
    const mark: ClassMarkRow = { key: classMarkKey(uid), uid }
    await tx.set("classMarks", mark.key, { exam }, mark)
  }
  return { ...before, ...now }
}

/** Compares the old block with the last import and saves the differences. */
export const importLegacyBlock =
  ({ withTimetables = true } = {}): WorkspaceWork<void> =>
  async (tx) => {
    const saved = await tx.get("meta", LEGACY_IMPORT_KEY)
    // Read inside the transaction: two tabs then import one after the other,
    // and the second one sees what the first one saved.
    const raw = readLegacyBlock()
    if (raw === null) return
    const before = (saved?.value as LegacyItems | undefined) ?? NOTHING
    const block = parseLegacyWorkspace(raw)
    const now = toItems(block)
    const value: LegacyItems = {
      calendars: await importCalendars(
        tx,
        block,
        before.calendars,
        now.calendars,
        withTimetables,
      ),
      subjects: await importSubjects(tx, before.subjects, now.subjects),
      marks: await importMarks(tx, before.marks, now.marks),
    }
    if (saved && JSON.stringify(value) === JSON.stringify(before)) return
    await tx.keep("meta", { key: LEGACY_IMPORT_KEY, value })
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
