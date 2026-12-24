import {
  copyClass,
  findClass,
  getClassMarkKey,
  indexTimetable,
  matchClassMarks,
} from "@timecalendar/client-core/classes"
import { cutClassId } from "../business/classId"
import {
  asSchoolGives,
  canCopy,
  classesOf,
  type CopiedMark,
  hasCopy,
  type MarkableClass,
  readTimetable,
  type SchoolClass,
} from "../business/classMarks"
import { classMarkOf, type ClassMarkRow } from "./workspaceRows"
import { type EventCache, mergeTimetables } from "./workspaceView"
import type { WorkspaceTransaction } from "./workspaceWriter"

/**
 * The one way to mark a class: a screen hands over the class, never a key. The
 * change goes to every mark that applies to the class, so that an older one does
 * not bring back what the student removed. The first mark on a class gets the key
 * and the copy of the class; `null` creates none.
 *
 * `held` are the timetables of this tab, which a full storage did not save.
 * Resolves to false when this class cannot be hidden on its own.
 */
export async function markClass(
  tx: WorkspaceTransaction,
  event: MarkableClass,
  fields: Pick<ClassMarkRow, "exam"> | Pick<ClassMarkRow, "hidden">,
  held: EventCache = {},
): Promise<boolean> {
  const calendars = await tx.all("calendars")
  const timetable = readTimetable(
    calendars,
    mergeTimetables(await tx.all("timetables"), held, calendars),
  )
  const marks = await tx.all("classMarks")

  // The screen can be older than a refresh that moved the class.
  const shown = asSchoolGives(event)
  const now = findClass(copyClass(shown, timetable), timetable)?.events
  const target =
    now?.find(({ calendarId }) => calendarId === shown.calendarId) ??
    now?.[0] ??
    shown
  const key = getClassMarkKey(target)

  const { marksOf, notFound } = matchClassMarks(
    marks.filter(hasCopy),
    timetable,
  )
  // A class that left the timetable keeps its marks, under its last copy.
  const copied =
    marksOf(target)?.records ??
    notFound.filter((mark) => key && getClassMarkKey(mark.class) === key)
  // A mark without copy never receives "hidden": it can apply to other classes.
  const uid = cutClassId(target.uid)
  const uids = [uid, cutClassId(shown.uid)]
  const byId =
    "exam" in fields
      ? marks.filter((mark) => !hasCopy(mark) && uids.includes(mark.uid))
      : []
  for (const mark of [...copied, ...byId])
    await tx.set("classMarks", mark.key, fields)

  const isCleared = Object.values(fields).every((value) => value === null)
  if (copied.length > 0 || isCleared) return true

  const copy = canCopy(target) ? copyClass(target, timetable) : null
  if (key && copy) {
    await tx.set("classMarks", key, fields, { key, uid, class: copy })
    return true
  }
  if (!("exam" in fields)) return false
  const mark = classMarkOf(target.uid)
  await tx.set("classMarks", mark.key, fields, mark)
  return true
}

/** The only class that each mark names by its id, by the id. */
function findOnlyClasses(
  marks: readonly ClassMarkRow[],
  classes: readonly SchoolClass[],
): Map<string, SchoolClass> {
  const found = new Map<string, Map<string, SchoolClass>>(
    marks.map(({ uid }) => [uid, new Map()]),
  )
  for (const event of classes)
    found
      .get(cutClassId(event.uid))
      // The same class in two calendars is one class.
      ?.set(getClassMarkKey(event) ?? event.uid, event)
  return new Map(
    [...found].flatMap(([uid, candidates]) => {
      const [only, another] = candidates.values()
      return only && !another && canCopy(only) ? [[uid, only]] : []
    }),
  )
}

/**
 * Gives a mark known by an id alone the copy of its class, once, when exactly one
 * class of all the saved calendars has that id. It runs before the edit of each
 * write, and is not part of its undo. Without such a class the mark keeps
 * applying by its id.
 *
 * Only an old tab still writes a mark by its id. It does not see the other marks
 * of the class, while an edit made here changes them all: when the two differ,
 * what the old tab wrote is the newest, and the others take it. No old tab writes
 * into an account: there, the copy is all that is added.
 *
 * Resolves to what was compared: the same marks and timetables, given back as
 * `known`, have nothing new. So the timetables are not read at each write.
 */
export async function fillClassCopies(
  tx: WorkspaceTransaction,
  known?: string,
): Promise<string> {
  const marks = await tx.all("classMarks")
  const missing = marks.filter((mark) => !hasCopy(mark))
  if (missing.length === 0) return ""
  const calendars = await tx.all("calendars")
  const compared = JSON.stringify([
    calendars.map(({ id, token, lastSyncedAt }) => [id, token, lastSyncedAt]),
    missing.map(({ key }) => key),
  ])
  if (compared === known) return compared

  const rows = await tx.all("timetables")
  const isLoaded = calendars.every(({ token }) =>
    rows.some((row) => row.token === token),
  )
  if (!isLoaded) return compared
  const classes = classesOf(calendars, mergeTimetables(rows, {}, calendars))
  const only = findOnlyClasses(missing, classes)
  if (only.size === 0) return compared

  const timetable = indexTimetable(classes, calendars)
  const filled = new Set<string>()
  for (const { key, uid } of missing) {
    const event = only.get(uid)
    const copy = event && copyClass(event, timetable)
    if (!copy) continue
    await tx.set("classMarks", key, { class: copy })
    filled.add(key)
  }
  if (tx.isAccount) return compared
  const copied = (await tx.all("classMarks")).filter(hasCopy)
  for (const { records } of matchClassMarks(copied, timetable).marked)
    await followOldTab(tx, records, filled)
  return compared
}

async function followOldTab(
  tx: WorkspaceTransaction,
  records: readonly CopiedMark[],
  filled: ReadonlySet<string>,
) {
  const exam = records.find(({ key }) => filled.has(key))?.exam
  if (exam === undefined) return
  for (const { key } of records) await tx.set("classMarks", key, { exam })
}

/**
 * Takes back what `fillClassCopies` did since the marks were `before`, while the
 * timetables that it read are still there. What the student changed since stays.
 */
export async function takeBackClassCopies(
  tx: WorkspaceTransaction,
  before: readonly ClassMarkRow[],
) {
  const previous = new Map(before.map((mark) => [mark.key, mark]))
  const isFilled = ({ key }: ClassMarkRow) => {
    const mark = previous.get(key)
    return mark !== undefined && !hasCopy(mark)
  }
  const copied = (await tx.all("classMarks")).filter(hasCopy)
  const filled = copied.filter(isFilled)
  if (filled.length === 0) return

  const calendars = await tx.all("calendars")
  const timetable = readTimetable(
    calendars,
    mergeTimetables(await tx.all("timetables"), {}, calendars),
  )
  for (const { records } of matchClassMarks(copied, timetable).marked) {
    const source = records.find(isFilled)
    // The student changes all the marks of a class at once.
    const isUnchanged =
      source &&
      (source.exam ?? null) === (previous.get(source.key)?.exam ?? null)
    if (!isUnchanged) continue
    for (const { key } of records) {
      const mark = previous.get(key)
      if (mark) await tx.set("classMarks", key, { exam: mark.exam })
    }
  }
  for (const { key } of filled)
    await tx.set("classMarks", key, { class: undefined })
}
