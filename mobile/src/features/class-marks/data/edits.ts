import {
  getClassMarkKey,
  getIdOnlyMarkKey,
} from "@timecalendar/client-core/classes"
import type { SubjectKey } from "@timecalendar/client-core/subjects"

import type { SavedClass, StudentEdit } from "@/db"
import { copyPresentClass } from "@/features/event-checklists/data/timetable"

import type { MarkRows, PlacedMarks } from "./match"
import type { MarkRecord, Marks } from "./types"

// The edits behind one action of the student, or behind one line of an old text. They
// all go to the write function in one call.

const isSet = (record: MarkRecord, marks: Marks): boolean =>
  (marks.hidden !== undefined && (record.hidden ?? null) !== null) ||
  (marks.exam !== undefined && (record.exam ?? null) !== null)

const isClearing = ({ hidden, exam }: Marks): boolean => !hidden && !exam

/**
 * A change goes to every record of the class: one that kept the former value could
 * give it back the day the school moves the class. `shown` is what the class showed,
 * for an undo.
 */
function changeRecords(
  records: readonly MarkRecord[],
  marks: Marks,
  shown: Pick<MarkRecord, "hidden" | "exam">,
  copy?: SavedClass | null,
): StudentEdit[] {
  if (isClearing(marks) && !records.some((record) => isSet(record, marks)))
    return []
  return records.map(({ key }) => ({
    do: "change",
    kind: "classMark",
    record: key,
    fields: { ...(copy && { class: copy }), ...marks },
    shown: { hidden: shown.hidden, exam: shown.exam },
  }))
}

/**
 * Marks the class that has this id today, or the id alone when no class has it. Null
 * when nothing could find the mark again: an id of more than 512 bytes, or a start
 * that cannot be read.
 */
function markClass(
  { timetable, records, matched }: PlacedMarks,
  uid: string,
  marks: Marks,
): StudentEdit[] | null {
  const present = timetable.classes.get(uid)
  const copy = present && copyPresentClass(timetable, uid)
  const known = present && matched.marksOf(present)
  // A mark of an account that only has an id may wait for its copy (`saveMarkCopies`).
  // The student now marked this class, so it is the one. A copy that is there stays.
  if (known) return changeRecords(known.records, marks, known, copy)

  if (!present) {
    const former = records.filter(({ classUid }) => classUid === uid)
    if (former.length > 0) return changeRecords(former, marks, former[0]!)
  }
  if (isClearing(marks)) return []

  const key = present ? getClassMarkKey(present) : getIdOnlyMarkKey(uid)
  if (key === null || (present && !copy)) return null
  return [
    {
      do: "change",
      kind: "classMark",
      record: key,
      fields: { ...(copy && { class: copy }), ...marks },
      details: { classUid: present?.uid ?? uid },
    },
  ]
}

/** The exam mark of an event of the student is on the event itself. */
function markEvent(
  { events }: MarkRows,
  uid: string,
  exam: Marks["exam"],
): StudentEdit[] {
  // Hiding is for the classes of a school: no screen offers it for an event.
  return exam === undefined || events.get(uid) === exam
    ? []
    : [{ do: "change", kind: "personalEvent", record: uid, fields: { exam } }]
}

/**
 * Marks whatever has this id: a class and an event with the same id both take the
 * mark, as they always did. Null when it cannot be marked.
 */
export function markUid(
  rows: MarkRows,
  placed: PlacedMarks,
  paddedUid: string,
  marks: Marks,
): StudentEdit[] | null {
  const uid = paddedUid.trim()
  if (uid === "") return []
  const isEvent = rows.events.has(uid)
  const onEvent = isEvent ? markEvent(rows, uid, marks.exam) : []
  if (isEvent && !placed.timetable.classes.has(uid)) return onEvent
  const onClass = markClass(placed, uid, marks)
  return onClass && [...onEvent, ...onClass]
}

/**
 * Takes one mark away for a text of an older version, which only knows the id. The class
 * that has this id today is the one that version shows. When it does not have the mark,
 * it is the mark that was made on this id, wherever its class is now.
 */
export function unmarkUid(
  rows: MarkRows,
  { timetable, matched }: PlacedMarks,
  paddedUid: string,
  mark: Marks,
): StudentEdit[] {
  const uid = paddedUid.trim()
  const marks: Marks =
    mark.hidden === undefined ? { exam: null } : { hidden: null }
  const onEvent = rows.events.has(uid) ? markEvent(rows, uid, marks.exam) : []

  const present = timetable.classes.get(uid)
  const today = present && matched.marksOf(present)
  const hasMark =
    mark.hidden === undefined
      ? today?.exam === mark.exam
      : today?.hidden === mark.hidden
  if (today && hasMark)
    return [...onEvent, ...changeRecords(today.records, marks, today)]

  // Another value was set since, by the student or on the class that has this id now.
  const isFormer = ({ classUid, hidden, exam }: MarkRecord) =>
    classUid === uid &&
    (mark.hidden === undefined ? exam === mark.exam : hidden === mark.hidden)
  return [
    ...onEvent,
    ...matched.marked.flatMap((marked) =>
      marked.records.some(isFormer)
        ? changeRecords(marked.records, marks, marked)
        : [],
    ),
    ...matched.notFound.flatMap((record) =>
      isFormer(record) ? changeRecords([record], marks, record) : [],
    ),
  ]
}

/** Clears marks whose class is not in the timetable, by the key of their record. */
export function clearLostMarks(
  { records }: PlacedMarks,
  keys: readonly string[],
  marks: Marks,
): StudentEdit[] {
  const wanted = new Set(keys)
  return records.flatMap((record) =>
    wanted.has(record.key) ? changeRecords([record], marks, record) : [],
  )
}

/** The name of a subject at the school. */
export function findTitle(
  { timetable }: PlacedMarks,
  key: SubjectKey,
): string | undefined {
  for (const { title } of timetable.classes.values())
    if (timetable.index.keyOf(title) === key) return title.trim()
  return undefined
}

/** Marks a whole subject. `title` is its name at the school, when it is known. */
export function markSubject(
  { subjects }: MarkRows,
  key: SubjectKey,
  marks: Marks,
  title: string | undefined,
): StudentEdit[] {
  if (key === "") return []
  const row = subjects.get(key)
  const isUnset =
    (marks.hidden === undefined || (row?.hidden ?? null) === null) &&
    (marks.exam === undefined || (row?.exam ?? null) === null)
  // A subject has one record: nothing to clear when nothing was set.
  if (isClearing(marks) && isUnset) return []
  // The key stands in for a name that nobody gave yet.
  const isNamed = row !== undefined && row.rawTitle !== key
  return [
    {
      do: "change",
      kind: "subject",
      record: key,
      fields: { ...marks, ...(!isNamed && title && { rawTitle: title }) },
    },
  ]
}
