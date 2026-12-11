import { db, subjectOverrides, useLiveQuery } from "@/db"
import { useRecordedAction } from "@/hooks/use-recorded-action"

import {
  applySubjectOverride,
  type EffectiveSubject,
  subjectOverrideSignature,
  type SubjectSource,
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
  /**
   * The failed read, when there is one: `ready` still turns true (the map
   * degrades to "no overrides") so screens render, but data consumers can
   * tell a degraded snapshot from a loaded one.
   */
  error?: Error | undefined
}

/**
 * The overrides for a surface that caches its presentation (the Calendar page
 * cache, the Home/Agenda range snapshot): the map, whether it is loaded (so a
 * surface does not paint the feed title and then swap it), and a signature to
 * key its cache on.
 */
export function useSubjectOverrideSnapshot(): SubjectOverrideSnapshot {
  const { overrides, ready, error } = useSubjectOverrides()
  return {
    map: toSubjectOverrideMap(overrides),
    // A failed read degrades to "no overrides" (as useEventSubject does)
    // instead of holding every snapshot consumer in its loading state forever.
    ready: ready || error !== undefined,
    signature: subjectOverrideSignature(overrides),
    error,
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

export interface EventSubjectState {
  /** The effective subject, or undefined for no event / a blank title. */
  subject: EffectiveSubject | undefined
  /**
   * False only while the overrides of an event are still loading: a screen
   * holds its loading state until then, so the feed title and color never
   * paint first and then swap (the cold-open flash). A failed overrides read
   * is ready too — the feed title shows instead of an endless spinner.
   */
  ready: boolean
}

/**
 * The effective subject of one SYNCED event the caller already loaded (its
 * feed title and color) — pass undefined for a personal event. Reads only the
 * overrides, so a screen can call it beside its own event read and both
 * resolve in the same pass.
 */
export function useEventSubject(
  event: SubjectSource | undefined,
): EventSubjectState {
  const { overrides, ready, error } = useSubjectOverrides()
  if (event === undefined) return { subject: undefined, ready: true }
  if (!ready && error === undefined) return { subject: undefined, ready: false }
  const subject = applySubjectOverride(event, toSubjectOverrideMap(overrides))
  return { subject: subject.key === "" ? undefined : subject, ready: true }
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
