import type { SavedClass } from "./copy"
import { type ClassRule, locate } from "./find"
import { readClassId, readInstant } from "./identity"
import {
  type ClassEntry,
  identityOf,
  type Timetable,
  type TimetableClass,
} from "./timetable"

/** The student says that this class is an exam, or that it is not one. */
export type ExamMark = "forced" | "dismissed"

/**
 * What a student marked on one class. An absent field was never set, a null one
 * was cleared. A record is emptied, never deleted.
 */
export type ClassMark = {
  /** Written once. */
  class?: SavedClass | null | undefined
  hidden?: boolean | null | undefined
  exam?: ExamMark | null | undefined
}

/** A stored mark, under the key it received when it was created. */
export type ClassMarkRecord = ClassMark & { key: string }

export type MarkedClass<
  T extends TimetableClass = TimetableClass,
  R extends ClassMarkRecord = ClassMarkRecord,
> = Pick<ClassMark, "hidden" | "exam"> & {
  events: readonly [T, ...T[]]
  /** Every record of this class, the closest first: a change goes to all. */
  records: readonly R[]
}

export type MatchedMarks<
  T extends TimetableClass = TimetableClass,
  R extends ClassMarkRecord = ClassMarkRecord,
> = {
  marked: readonly MarkedClass<T, R>[]
  /** The records whose class cannot be found. They are kept. */
  notFound: readonly R[]
  /** The marks of a class of this timetable, undefined when it has none. */
  marksOf: (event: TimetableClass) => MarkedClass<T, R> | undefined
}

type Found<R> = { rule: ClassRule; record: R }

const closestFirst = <R extends ClassMarkRecord>(a: Found<R>, b: Found<R>) =>
  a.rule - b.rule ||
  (a.record.key < b.record.key ? -1 : a.record.key > b.record.key ? 1 : 0)

/**
 * Puts every record on its class. When several name the same class, each field
 * comes from the closest rule that carries it, then from the smallest key. A
 * cleared field counts: a removed mark does not come back from another record.
 */
export function matchClassMarks<
  T extends TimetableClass,
  R extends ClassMarkRecord,
>(records: readonly R[], timetable: Timetable<T>): MatchedMarks<T, R> {
  const groups = new Map<ClassEntry<T>, Found<R>[]>()
  const notFound: R[] = []
  for (const record of records) {
    const match = locate(record.class, timetable)
    if (!match) {
      notFound.push(record)
      continue
    }
    const found = { rule: match.rule, record }
    const group = groups.get(match.entry)
    if (group) group.push(found)
    else groups.set(match.entry, [found])
  }

  const byEntry = new Map<ClassEntry<T>, MarkedClass<T, R>>()
  for (const [entry, group] of groups) {
    group.sort(closestFirst)
    const records = group.map(({ record }) => record)
    byEntry.set(entry, {
      events: entry.events,
      records,
      hidden: records.find(({ hidden }) => hidden !== undefined)?.hidden,
      exam: records.find(({ exam }) => exam !== undefined)?.exam,
    })
  }

  return {
    marked: [...byEntry.values()],
    notFound,
    marksOf(event) {
      const start = readInstant(event.start)
      if (start === null) return undefined
      const entry = timetable.entries.get(
        identityOf(readClassId(event.uid), timetable.keyOf(event.title), start),
      )
      return entry && byEntry.get(entry)
    },
  }
}
