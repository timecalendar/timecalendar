import type { ExamOverridesSet } from "@timecalendar/client-core/exams"

import {
  calendarEvents,
  classEventId,
  classMarks,
  db,
  importedTexts,
  personalEvents,
} from "@/db"
import {
  getMarkBook,
  type HiddenEventsSet,
  startClassMarks,
} from "@/features/class-marks/data"
import { remove, setString, STORAGE_KEYS } from "@/storage"

// Marks for the tests on a real database (node-expo-sqlite.ts).

/** The hidden classes of the old app, as the import of its data saves them. */
export const saveOldText = (hidden: Partial<HiddenEventsSet>): void =>
  setString(
    STORAGE_KEYS.hiddenEvents,
    JSON.stringify({ uidHiddenEvents: [], namedHiddenEvents: [], ...hidden }),
  )

export const removeOldText = (): void => remove(STORAGE_KEYS.hiddenEvents)

/**
 * What the marks do after a start, sorted. The store can keep the id of a class that
 * left during the session: it marks no class.
 */
export function marksOfToday(): HiddenEventsSet & ExamOverridesSet {
  startClassMarks()
  const { hidden, exams } = getMarkBook()
  const present = new Set(
    [
      ...db.select({ uid: classEventId }).from(calendarEvents).all(),
      ...db.select({ uid: personalEvents.uid }).from(personalEvents).all(),
    ].map(({ uid }) => uid.trim()),
  )
  const sorted = (uids: readonly string[]) =>
    uids.filter((uid) => present.has(uid)).toSorted()
  return {
    uidHiddenEvents: sorted(hidden.uidHiddenEvents),
    namedHiddenEvents: hidden.namedHiddenEvents.toSorted(),
    forcedUids: sorted(exams.forcedUids),
    dismissedUids: sorted(exams.dismissedUids),
    forcedSubjects: exams.forcedSubjects.toSorted(),
    dismissedSubjects: exams.dismissedSubjects.toSorted(),
  }
}

export const readMarkTable = () => db.select().from(classMarks).all()
export const readImportedTexts = () => db.select().from(importedTexts).all()
export const examOfEvent = (uid: string) =>
  db
    .select({ uid: personalEvents.uid, exam: personalEvents.exam })
    .from(personalEvents)
    .all()
    .find((row) => row.uid.trim() === uid)?.exam ?? null
