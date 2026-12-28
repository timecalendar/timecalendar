import {
  getIdOnlyMarkKey,
  type MatchedMarks,
  matchClassMarks,
} from "@timecalendar/client-core/classes"

import { classMarks, personalEvents, readFields, subjectOverrides } from "@/db"
import {
  copyPresentClass,
  type Reader,
  type StudentClass,
  type StudentTimetable,
} from "@/features/event-checklists/data/timetable"

import type { MarkRecord } from "./types"

/** Everything the student marked, as it is stored. */
export interface MarkRows {
  classes: readonly (typeof classMarks.$inferSelect)[]
  /** Every subject that has a row, marked or not, by key. */
  subjects: ReadonlyMap<
    string,
    Pick<
      typeof subjectOverrides.$inferSelect,
      "exam" | "hidden" | "normalizedKey" | "rawTitle"
    >
  >
  /** The exam mark of every event of the student, by id. */
  events: ReadonlyMap<string, string | null>
}

export function readMarkRows(reader: Reader): MarkRows {
  const subjects = reader
    .select({
      normalizedKey: subjectOverrides.normalizedKey,
      rawTitle: subjectOverrides.rawTitle,
      hidden: subjectOverrides.hidden,
      exam: subjectOverrides.exam,
    })
    .from(subjectOverrides)
    .all()
  const events = new Map<string, string | null>()
  for (const { uid, exam } of reader
    .select({ uid: personalEvents.uid, exam: personalEvents.exam })
    .from(personalEvents)
    .all()) {
    const id = uid.trim()
    // Of two events with one id, the one that an edit changes (write-records.ts).
    if (uid === id || !events.has(id)) events.set(id, exam)
  }
  return {
    classes: reader.select().from(classMarks).all(),
    subjects: new Map(subjects.map((row) => [row.normalizedKey, row])),
    events,
  }
}

/** The marks on classes, each one on its class of a timetable. */
export interface PlacedMarks {
  timetable: StudentTimetable
  records: readonly MarkRecord[]
  matched: MatchedMarks<StudentClass, MarkRecord>
}

// Each one is a SHA-256: a refresh only pays for the ids it brings.
const keysByUid = new Map<string, string>()

function idOnlyKeyOf(uid: string): string {
  let key = keysByUid.get(uid)
  if (key === undefined) {
    key = getIdOnlyMarkKey(uid) ?? ""
    keysByUid.set(uid, key)
  }
  return key
}

const uidsByKey = new WeakMap<StudentTimetable, ReadonlyMap<string, string>>()

/**
 * The id behind a mark that has no copy. One that comes from an account only has its
 * key, made from the id: the classes are read, once, only when there is such a mark.
 */
export function findIdOfMark(
  { key, classUid }: { key: string; classUid: string | null },
  timetable: StudentTimetable,
): string | null {
  if (classUid !== null) return classUid
  let uids = uidsByKey.get(timetable)
  if (!uids) {
    uids = new Map(
      timetable.sources.map(({ uid }) => [idOnlyKeyOf(uid.trim()), uid.trim()]),
    )
    uidsByKey.set(timetable, uids)
  }
  return uids.get(key) ?? null
}

/**
 * A mark known by an id alone counts for the class that has this id, as it does until
 * `saveMarks` gives it a copy. One whose copy is damaged stays on no class: its id may
 * be the one of another class today.
 */
export function placeMarks(
  { classes }: MarkRows,
  timetable: StudentTimetable,
): PlacedMarks {
  const records = classes.map((row): MarkRecord => {
    const fields: Partial<MarkRecord> = readFields(
      "classMark",
      row,
      () => false,
    )
    const { key } = row
    if (fields.class) return { ...fields, key, classUid: row.classUid }
    if (row.class !== null) return { ...fields, key, classUid: null }
    const classUid = findIdOfMark(row, timetable)
    // Only for a mark without a copy: with many marks, one for each is half of the time
    // of an edit. The key of its title comes from the shared rules, like SubjectKey.
    const present = (
      classUid === null ? null : copyPresentClass(timetable, classUid)
    ) as MarkRecord["class"]
    return { ...fields, key, classUid, class: present }
  })
  return {
    timetable,
    records,
    matched: matchClassMarks(records, timetable.index),
  }
}
