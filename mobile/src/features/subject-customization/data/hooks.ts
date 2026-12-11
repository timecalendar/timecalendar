import { calendarEvents, db, eq, subjectOverrides, useLiveQuery } from "@/db"
import { useRecordedAction } from "@/hooks/use-recorded-action"

import {
  applySubjectOverride,
  type EffectiveSubject,
  subjectOverrideSignature,
  type SubjectOverrideMap,
  toSubjectOverrideMap,
} from "./apply"
import {
  deleteSubjectOverride,
  resetAllSubjectOverrides,
  saveSubjectOverride,
  subjectOccurrencesQuery,
} from "./repository"
import { buildSubjectList, type SubjectEntry } from "./subjects"
import {
  rowToSubjectOverride,
  type SubjectOverride,
  type SubjectOverrideInput,
} from "./types"

// Reactive reads over the seam's coalescing useLiveQuery (the React Compiler
// memoizes the derivations below — no manual useMemo, react-doctor). Each observes ONE
// table (the seam's contract); the manager joins the two reads in JS, which is
// a join of ~dozens of subjects against ~dozens of overrides.

export interface SubjectOverridesState {
  overrides: SubjectOverride[]
  /** True once the first read of subject_overrides resolved. */
  ready: boolean
  error: Error | undefined
}

export function useSubjectOverrides(): SubjectOverridesState {
  const { data, updatedAt, error } = useLiveQuery(
    db.select().from(subjectOverrides),
  )
  return {
    overrides: data.map(rowToSubjectOverride),
    ready: updatedAt !== undefined,
    error,
  }
}

/** The overrides keyed by normalized title — the input of applySubjectOverride. */
export function useSubjectOverrideMap(): SubjectOverrideMap {
  return toSubjectOverrideMap(useSubjectOverrides().overrides)
}

export interface SubjectOverrideSnapshot {
  map: SubjectOverrideMap
  ready: boolean
  /** Changes iff an override was added, removed or edited — a cache key. */
  signature: string
}

/**
 * The overrides for a surface that caches its presentation (the Calendar page
 * cache, the Home/Agenda range snapshot): the map, whether it is loaded (so a
 * surface does not paint the feed title and then swap it), and a signature to
 * key its cache on.
 */
export function useSubjectOverrideSnapshot(): SubjectOverrideSnapshot {
  const { overrides, ready } = useSubjectOverrides()
  return {
    map: toSubjectOverrideMap(overrides),
    ready,
    signature: subjectOverrideSignature(overrides),
  }
}

/**
 * Every course in calendar_events, merged with the overrides (customized first).
 * `loaded` waits for BOTH reads: an editor mounted from the events alone would
 * start from an empty form and a Save would erase the stored customization.
 * A failed read surfaces as `error` instead of an endless spinner.
 */
export function useDistinctSubjects(): {
  subjects: SubjectEntry[]
  loaded: boolean
  error: Error | undefined
} {
  const events = useLiveQuery(subjectOccurrencesQuery())
  const overrides = useSubjectOverrides()
  return {
    subjects: buildSubjectList(events.data, overrides.overrides),
    loaded: events.updatedAt !== undefined && overrides.ready,
    error: events.error ?? overrides.error,
  }
}

/**
 * The effective subject of one SYNCED event, by uid — undefined for a personal
 * event (not in calendar_events), an unknown uid, a blank title, or while the
 * overrides are still loading (so the feed title never flashes in first).
 */
export function useEventSubject(
  uid: string | undefined,
): EffectiveSubject | undefined {
  const { data } = useLiveQuery(
    db
      .select({ title: calendarEvents.title, color: calendarEvents.color })
      .from(calendarEvents)
      .where(eq(calendarEvents.uid, uid ?? "")),
    [uid],
  )
  const { map, ready } = useSubjectOverrideSnapshot()
  const row = data[0]
  if (row === undefined || !ready) return undefined
  const subject = applySubjectOverride(row, map)
  return subject.key === "" ? undefined : subject
}

export interface SubjectActions {
  /** Persist the editor's values; resolves true iff the write landed. */
  save: (input: SubjectOverrideInput) => Promise<boolean>
  /** Drop one subject's customization. */
  reset: (normalizedKey: string) => Promise<boolean>
  /** Drop every customization. */
  resetAll: () => Promise<boolean>
  /** True after a write threw — the UI shows an accessible error notice. */
  failed: boolean
}

// The one write controller the UI calls. A failed local write is recorded
// through @/firebase under "subject-customization/<action>" (no title or note
// leaves the device — recordUnknownError only carries the error) and flips the
// accessible failure flag (ADR 024 / D6 posture).
export function useSubjectActions(): SubjectActions {
  const { run, failed } = useRecordedAction("subject-customization")

  const save = (input: SubjectOverrideInput) =>
    run("save", async () => {
      await saveSubjectOverride(input)
    })
  const reset = (normalizedKey: string) =>
    run("reset", () => deleteSubjectOverride(normalizedKey))
  const resetAll = () => run("resetAll", () => resetAllSubjectOverrides())

  return { save, reset, resetAll, failed }
}
