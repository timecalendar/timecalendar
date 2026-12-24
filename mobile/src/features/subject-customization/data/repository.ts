import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import {
  and,
  calendarEvents,
  db,
  eq,
  isNotNull,
  isNull,
  or,
  sql,
  subjectOverrides,
} from "@/db"

import type { SubjectOccurrenceRow } from "./subjects"
import {
  buildSubjectOverride,
  rowToSubjectOverride,
  type SubjectOverride,
  type SubjectOverrideInput,
  subjectOverrideToRow,
} from "./types"

// Async CRUD over the @/db seam — a module of functions (R-2, like the
// event-checklists repository). The ONLY @/db write site for subject_overrides.
// The table is never touched by the calendar sync: calendar_events is dropped
// and replaced, subject_overrides is keyed by normalized title and applied at
// read time, so an override outlives every sync by construction.

export async function listSubjectOverrides(): Promise<SubjectOverride[]> {
  const rows = await db.select().from(subjectOverrides)
  return rows.map(rowToSubjectOverride)
}

/** Insert or replace the override stored under its normalized key. */
export async function upsertSubjectOverride(
  override: SubjectOverride,
): Promise<void> {
  const row = subjectOverrideToRow(override)
  await db
    .insert(subjectOverrides)
    .values(row)
    .onConflictDoUpdate({
      target: subjectOverrides.normalizedKey,
      set: {
        rawTitle: row.rawTitle,
        customTitle: row.customTitle,
        customColor: row.customColor,
        emoji: row.emoji,
        note: row.note,
        updatedAt: row.updatedAt,
      },
    })
}

// A row can also hold the marks of the subject (hidden, exam), written by the
// write function. Those stay: only the customization goes, and the row with it
// when nothing else is in it.
async function clearOverrides(where = sql`1 = 1`): Promise<void> {
  const { hidden, exam, fieldStates } = subjectOverrides
  await db
    .update(subjectOverrides)
    .set({
      customTitle: null,
      customColor: null,
      emoji: null,
      note: null,
      updatedAt: new Date().toISOString(),
    })
    .where(
      and(
        where,
        or(isNotNull(hidden), isNotNull(exam), isNotNull(fieldStates)),
      ),
    )
  await db
    .delete(subjectOverrides)
    .where(and(where, isNull(hidden), isNull(exam), isNull(fieldStates)))
}

export async function deleteSubjectOverride(
  normalizedKey: string,
): Promise<void> {
  await clearOverrides(eq(subjectOverrides.normalizedKey, normalizedKey))
}

export async function resetAllSubjectOverrides(): Promise<void> {
  await clearOverrides()
}

/**
 * Persist an editor submission: write the override, or delete the row when the
 * submission customizes nothing (so a cleared form leaves no empty row behind).
 */
export async function saveSubjectOverride(
  input: SubjectOverrideInput,
  now: Date = new Date(),
): Promise<"saved" | "cleared"> {
  const override = buildSubjectOverride(input, now)
  if (override === null) {
    // A blank title also builds null; deleting the "" key is a harmless no-op.
    await deleteSubjectOverride(normalizeSubjectKey(input.rawTitle))
    return "cleared"
  }
  await upsertSubjectOverride(override)
  return "saved"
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
    .groupBy(calendarEvents.title, calendarEvents.color)

export async function listSubjectOccurrences(): Promise<
  SubjectOccurrenceRow[]
> {
  return subjectOccurrencesQuery()
}
