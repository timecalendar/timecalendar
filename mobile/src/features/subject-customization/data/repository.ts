import {
  calendarEvents,
  preferredClass,
  db,
  placeLearned,
  readRecord,
  sql,
  type StudentEdit,
  subjectOverrides,
  writeStudentEdits,
} from "@/db"

import type { SubjectOccurrenceRow } from "./subjects"
import {
  cleanSubjectFields,
  rowToSubjectOverride,
  type SubjectEdit,
  type SubjectOverride,
} from "./types"

// Async CRUD over the @/db seam — a module of functions (R-2, like the
// event-checklists repository). The write site of the name, color, emoji and note.
// The table is never touched by the calendar sync: calendar_events is dropped
// and replaced, subject_overrides is keyed by normalized title and applied at
// read time, so an override outlives every sync by construction.

export async function listSubjectOverrides(): Promise<SubjectOverride[]> {
  const rows = await db.select().from(subjectOverrides)
  return rows.map(rowToSubjectOverride)
}

/** The same, at once and not with a promise. */
export const readSubjectOverrides = (): SubjectOverride[] =>
  db.select().from(subjectOverrides).all().map(rowToSubjectOverride)

/** The edit of a reset. The exam and hidden marks of the subject stay. */
const reset = (record: string): StudentEdit => ({
  do: "change",
  kind: "subject",
  record,
  fields: { title: null, color: null, emoji: null, note: null },
})

export async function deleteSubjectOverride(
  normalizedKey: string,
): Promise<void> {
  writeStudentEdits([reset(normalizedKey)])
}

/** Every subject this phone knows, and no other one of the account. */
export async function resetAllSubjectOverrides(): Promise<void> {
  db.transaction((tx) => {
    placeLearned(tx)
    const rows = tx
      .select({ key: subjectOverrides.normalizedKey })
      .from(subjectOverrides)
      .all()
    writeStudentEdits(
      rows.map(({ key }) => reset(key)),
      { tx },
    )
  })
}

/** Saves the fields that the edit names, and leaves the others as they are now. */
export async function saveSubjectOverride(
  { key, ...input }: SubjectEdit,
  now: Date = new Date(),
): Promise<void> {
  const fields = cleanSubjectFields(input)
  const isFilled = Object.values(fields).some((value) => value !== null)
  db.transaction((tx) => {
    placeLearned(tx)
    // The feed's title is kept once, for a course that leaves the feed.
    const isTitleKnown =
      readRecord("subject", key, { tx })?.rawTitle !== undefined
    writeStudentEdits(
      [
        {
          do: "change",
          kind: "subject",
          record: key,
          fields: {
            ...fields,
            ...(isFilled &&
              !isTitleKnown && { rawTitle: input.rawTitle.trim() }),
          },
        },
      ],
      { tx, now },
    )
  })
}

// The (title, color) groups of the synced cache, counted — the manager's input.
// GROUP BY keeps the read to one row per distinct pair instead of one per
// occurrence; buildSubjectList folds the pairs by normalized key.
export const subjectOccurrencesQuery = () =>
  db
    .select({
      title: calendarEvents.title,
      color: calendarEvents.color,
      occurrences: sql<number>`count(*)`,
    })
    .from(calendarEvents)
    .where(preferredClass)
    .groupBy(calendarEvents.title, calendarEvents.color)

export async function listSubjectOccurrences(): Promise<
  SubjectOccurrenceRow[]
> {
  return subjectOccurrencesQuery()
}
