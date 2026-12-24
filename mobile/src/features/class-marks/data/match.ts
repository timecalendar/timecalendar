import {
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
  const events = reader
    .select({ uid: personalEvents.uid, exam: personalEvents.exam })
    .from(personalEvents)
    .all()
  return {
    classes: reader.select().from(classMarks).all(),
    subjects: new Map(subjects.map((row) => [row.normalizedKey, row])),
    events: new Map(events.map(({ uid, exam }) => [uid.trim(), exam])),
  }
}

/** The marks on classes, each one on its class of a timetable. */
export interface PlacedMarks {
  timetable: StudentTimetable
  records: readonly MarkRecord[]
  matched: MatchedMarks<StudentClass, MarkRecord>
}

/**
 * A mark known by an id alone counts for the class that has this id, as it does until
 * `saveMarks` gives it a copy.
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
    // Only for a mark without a copy: with many marks, one for each is half of the time
    // of an edit. The key of its title comes from the shared rules, like SubjectKey.
    const present = (
      fields.class || row.classUid === null
        ? null
        : copyPresentClass(timetable, row.classUid)
    ) as MarkRecord["class"]
    return {
      ...fields,
      key: row.key,
      classUid: row.classUid,
      class: fields.class ?? present,
    }
  })
  return {
    timetable,
    records,
    matched: matchClassMarks(records, timetable.index),
  }
}
