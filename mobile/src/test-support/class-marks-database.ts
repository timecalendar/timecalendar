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

/** The texts as the version before the rows writes them. */
export function saveOldTexts({
  uidHiddenEvents,
  namedHiddenEvents,
  ...exams
}: Partial<HiddenEventsSet & ExamOverridesSet>): void {
  setString(
    STORAGE_KEYS.hiddenEvents,
    JSON.stringify({
      uidHiddenEvents: uidHiddenEvents ?? [],
      namedHiddenEvents: namedHiddenEvents ?? [],
    }),
  )
  setString(
    STORAGE_KEYS.examOverrides,
    JSON.stringify({
      forcedUids: [],
      dismissedUids: [],
      forcedSubjects: [],
      dismissedSubjects: [],
      ...exams,
    }),
  )
}

export function removeOldTexts(): void {
  remove(STORAGE_KEYS.hiddenEvents)
  remove(STORAGE_KEYS.examOverrides)
}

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
