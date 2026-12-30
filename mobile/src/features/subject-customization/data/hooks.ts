import { useSyncExternalStore } from "react"

import {
  db,
  subjectOverrides,
  subscribeToTableChanges,
  trackTableChanges,
  useLiveQuery,
} from "@/db"
import { useRecordedAction } from "@/hooks/use-recorded-action"

import {
  applySubjectOverride,
  type EffectiveSubject,
  subjectOverrideSignature,
  type SubjectOverrideMap,
  type SubjectSource,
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
  type SubjectEdit,
  type SubjectOverride,
} from "./types"

// Reactive reads over the shared subject_overrides store (and the seam's
// coalescing useLiveQuery for subject occurrences; the React Compiler memoizes
// derivations — no manual useMemo, react-doctor).

export interface SubjectOverridesState {
  overrides: SubjectOverride[]
  /** True once the first read of subject_overrides resolved. */
  ready: boolean
  error: Error | undefined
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

interface SubjectOverridesRecord {
  state: SubjectOverridesState
  snapshot: SubjectOverrideSnapshot
}

const EMPTY_OVERRIDES: SubjectOverride[] = []
const EMPTY_MAP: SubjectOverrideMap = new Map()

const listeners = new Set<() => void>()
let unsubscribeTable: (() => void) | undefined
let tableRevision: (() => number) | undefined
let cachedRecord: SubjectOverridesRecord | undefined
let cachedRevision: number | undefined
let notifyOnAttach = false

function currentTableRevision(): number {
  tableRevision ??= trackTableChanges([subjectOverrides])
  return tableRevision()
}

function readSubjectOverridesRecord(): SubjectOverridesRecord {
  try {
    const overrides = db
      .select()
      .from(subjectOverrides)
      .all()
      .map(rowToSubjectOverride)
    const map = toSubjectOverrideMap(overrides)
    const signature = subjectOverrideSignature(overrides)
    return {
      state: { overrides, ready: true, error: undefined },
      snapshot: { map, ready: true, signature, error: undefined },
    }
  } catch (error) {
    const failure = error instanceof Error ? error : new Error(String(error))
    return {
      state: { overrides: EMPTY_OVERRIDES, ready: false, error: failure },
      snapshot: {
        map: EMPTY_MAP,
        ready: true,
        signature: "",
        error: failure,
      },
    }
  }
}

function getSubjectOverridesRecord(): SubjectOverridesRecord {
  const revision = currentTableRevision()
  if (
    cachedRecord === undefined ||
    (listeners.size === 0 && cachedRevision !== revision)
  ) {
    cachedRecord = readSubjectOverridesRecord()
    cachedRevision = revision
  }
  return cachedRecord
}

function refreshSubjectOverrides(): void {
  const revision = currentTableRevision()
  cachedRecord = readSubjectOverridesRecord()
  cachedRevision = revision
  for (const listener of [...listeners]) listener()
}

function subscribeSubjectOverrides(listener: () => void): () => void {
  const isFirst = listeners.size === 0
  listeners.add(listener)
  if (isFirst) {
    unsubscribeTable = subscribeToTableChanges(
      [subjectOverrides],
      refreshSubjectOverrides,
    )
    if (
      cachedRecord === undefined ||
      cachedRevision !== currentTableRevision()
    ) {
      refreshSubjectOverrides()
      if (listeners.size > 0) {
        notifyOnAttach = true
        queueMicrotask(() => {
          notifyOnAttach = false
        })
      }
    }
  } else if (notifyOnAttach) {
    listener()
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    unsubscribeTable?.()
    unsubscribeTable = undefined
    cachedRecord = undefined
    cachedRevision = undefined
    notifyOnAttach = false
  }
}

function useSubjectOverridesStoreRecord(): SubjectOverridesRecord {
  return useSyncExternalStore(
    subscribeSubjectOverrides,
    getSubjectOverridesRecord,
  )
}

function useSubjectOverridesLiveQueryRecord(): SubjectOverridesRecord {
  const { data, updatedAt, error } = useLiveQuery(
    db.select().from(subjectOverrides),
  )
  const overrides = data.map(rowToSubjectOverride)
  const ready = updatedAt !== undefined
  return {
    state: { overrides, ready, error },
    snapshot: {
      map: toSubjectOverrideMap(overrides),
      // A failed read degrades to "no overrides" (as useEventSubject does)
      // instead of holding every snapshot consumer in its loading state forever.
      ready: ready || error !== undefined,
      signature: subjectOverrideSignature(overrides),
      error,
    },
  }
}

// Share one SQLite read, map, and signature across every mounted consumer on
// Home/Calendar/Widgets/Reminders, while preserving partial @/db unit test mocks.
const useSharedSubjectOverridesRecord: () => SubjectOverridesRecord =
  typeof db?.select === "function" &&
  typeof subscribeToTableChanges === "function" &&
  typeof trackTableChanges === "function"
    ? useSubjectOverridesStoreRecord
    : useSubjectOverridesLiveQueryRecord

export function useSubjectOverrides(): SubjectOverridesState {
  return useSharedSubjectOverridesRecord().state
}

/** The overrides keyed by normalized title — the input of applySubjectOverride. */
export function useSubjectOverrideMap(): SubjectOverrideMap {
  return useSharedSubjectOverridesRecord().snapshot.map
}

/**
 * The overrides for a surface that caches its presentation (the Calendar page
 * cache, the Home/Agenda range snapshot): the map, whether it is loaded (so a
 * surface does not paint the feed title and then swap it), and a signature to
 * key its cache on.
 */
export function useSubjectOverrideSnapshot(): SubjectOverrideSnapshot {
  return useSharedSubjectOverridesRecord().snapshot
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
  const { state, snapshot } = useSharedSubjectOverridesRecord()
  if (event === undefined) return { subject: undefined, ready: true }
  if (!state.ready && state.error === undefined)
    return { subject: undefined, ready: false }
  const subject = applySubjectOverride(event, snapshot.map)
  return { subject: subject.key === "" ? undefined : subject, ready: true }
}

export interface SubjectActions {
  /** Save what the student changed; resolves true iff the write landed. */
  save: (edit: SubjectEdit) => Promise<boolean>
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

  const save = (edit: SubjectEdit) =>
    run("save", () => saveSubjectOverride(edit))
  const reset = (normalizedKey: string) =>
    run("reset", () => deleteSubjectOverride(normalizedKey))
  const resetAll = () => run("resetAll", () => resetAllSubjectOverrides())

  return { save, reset, resetAll, failed }
}
