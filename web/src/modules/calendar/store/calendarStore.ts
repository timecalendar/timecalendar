import { useEffect, useRef } from "react"
import { create, type StateCreator } from "zustand"
import { persist } from "zustand/middleware"
import { createStore } from "zustand/vanilla"
import type {
  ExamOverridesSet,
  SubjectExamOverride,
} from "@timecalendar/client-core/exams"
import type { SubjectRuleInput } from "../business/subjectOverrides"
import type {
  NewCalendarInput,
  SavedCalendar,
  SubjectRulesSnapshot,
  SyncedCalendar,
  WorkspacePreferences,
  WorkspaceState,
} from "../types"
import * as subjects from "./subjectReducers"
import {
  browserStorage,
  createWorkspaceStorage,
  requestPersistentStorage,
  type StorageLike,
} from "./workspacePersistence"
import * as calendars from "./workspaceReducers"
import { EMPTY_WORKSPACE, WORKSPACE_STORAGE_KEY } from "./workspaceReducers"

// The student's workspace lives in this browser only: saved calendars, view
// preferences, local subject rules and the last events of every calendar, so
// the page paints from the cache at once while a sync refreshes it in the
// background. The pure reducers live next door; this store applies them and
// persists the result under `WORKSPACE_STORAGE_KEY`.

export type WorkspaceActions = {
  /** Adds (or shows again) a calendar; throws when the workspace is full. */
  addCalendar: (input: NewCalendarInput) => SavedCalendar
  renameCalendar: (id: string, name: string) => void
  toggleCalendar: (id: string) => void
  recolorCalendar: (id: string, color: string) => void
  removeCalendar: (id: string) => void
  applySyncResults: (
    results: readonly SyncedCalendar[],
    syncedAt: string,
  ) => void
  setPreferences: (patch: Partial<WorkspacePreferences>) => void
  saveSubjectRule: (
    input: SubjectRuleInput & { examRule?: SubjectExamOverride },
  ) => void
  resetSubjectRule: (rawTitleOrKey: string) => void
  resetAllSubjectRules: () => void
  restoreSubjectRulesSnapshot: (snapshot: SubjectRulesSnapshot) => void
  markExamByUid: (uid: string) => void
  dismissExamByUid: (uid: string) => void
  clearExamByUid: (uid: string) => void
  markExamBySubject: (rawTitleOrKey: string, uidToClear?: string) => void
  dismissExamBySubject: (rawTitleOrKey: string, uidToClear?: string) => void
  clearExamBySubject: (rawTitleOrKey: string, uidToClear?: string) => void
  restoreExamOverrides: (snapshot: ExamOverridesSet) => void
  setEventExamStatus: (
    event: Parameters<typeof subjects.setEventExamStatus>[1],
    isExam: boolean,
    scope: subjects.ExamScope,
  ) => void
}

export type WorkspaceStore = WorkspaceState & { actions: WorkspaceActions }

/** The persisted part of the store: the workspace without its actions. */
export const selectWorkspaceState = (
  store: WorkspaceState,
): WorkspaceState => ({
  calendars: store.calendars,
  preferences: store.preferences,
  eventCache: store.eventCache,
  subjects: store.subjects,
  examOverrides: store.examOverrides,
})

const initializer: StateCreator<WorkspaceStore> = (set, get) => {
  // Reducers return the state they were given when nothing changes, and
  // Zustand skips such an update.
  const apply = (reducer: (state: WorkspaceState) => WorkspaceState) =>
    set((store) => reducer(store))

  return {
    ...EMPTY_WORKSPACE,
    actions: {
      addCalendar: (input) => {
        const result = calendars.addCalendar(get(), input)
        set(result.state)
        return result.calendar
      },
      renameCalendar: (id, name) =>
        apply((state) => calendars.renameCalendar(state, id, name)),
      toggleCalendar: (id) =>
        apply((state) => calendars.toggleCalendar(state, id)),
      recolorCalendar: (id, color) =>
        apply((state) => calendars.recolorCalendar(state, id, color)),
      removeCalendar: (id) =>
        apply((state) => calendars.removeCalendar(state, id)),
      applySyncResults: (results, syncedAt) =>
        apply((state) => calendars.applySyncResults(state, results, syncedAt)),
      setPreferences: (patch) =>
        apply((state) => calendars.setPreferences(state, patch)),
      saveSubjectRule: (input) =>
        apply((state) => subjects.saveSubjectRule(state, input)),
      resetSubjectRule: (key) =>
        apply((state) => subjects.resetSubjectRule(state, key)),
      resetAllSubjectRules: () => apply(subjects.resetAllSubjectRules),
      restoreSubjectRulesSnapshot: (snapshot) =>
        apply((state) => subjects.restoreSubjectRulesSnapshot(state, snapshot)),
      markExamByUid: (uid) =>
        apply((state) => subjects.markExamByUid(state, uid)),
      dismissExamByUid: (uid) =>
        apply((state) => subjects.dismissExamByUid(state, uid)),
      clearExamByUid: (uid) =>
        apply((state) => subjects.clearExamByUid(state, uid)),
      markExamBySubject: (key, uid) =>
        apply((state) => subjects.markExamBySubject(state, key, uid)),
      dismissExamBySubject: (key, uid) =>
        apply((state) => subjects.dismissExamBySubject(state, key, uid)),
      clearExamBySubject: (key, uid) =>
        apply((state) => subjects.clearExamBySubject(state, key, uid)),
      restoreExamOverrides: (snapshot) =>
        apply((state) => subjects.restoreExamOverrides(state, snapshot)),
      setEventExamStatus: (event, isExam, scope) =>
        apply((state) =>
          subjects.setEventExamStatus(state, event, isExam, scope),
        ),
    },
  }
}

const persistOptions = (storage: StorageLike | null) => ({
  name: WORKSPACE_STORAGE_KEY,
  storage: createWorkspaceStorage(storage),
  partialize: selectWorkspaceState,
})

/**
 * A standalone workspace store persisted to `storage` (tests, and code that
 * must read what the storage really holds).
 */
export const createWorkspaceStore = (
  storage: StorageLike | null = browserStorage(),
) =>
  createStore<WorkspaceStore>()(persist(initializer, persistOptions(storage)))

export type WorkspaceStoreApi = ReturnType<typeof createWorkspaceStore>

/**
 * The page's workspace store, persisted to `localStorage`. On the server, or
 * with a blocked storage, it lives in memory only. Select narrowly:
 * `useWorkspaceStore((state) => state.calendars)`.
 */
export const useWorkspaceStore = create<WorkspaceStore>()(
  persist(initializer, persistOptions(browserStorage())),
)

/** The workspace actions; a stable object, safe in effect dependencies. */
export const useWorkspaceActions = () =>
  useWorkspaceStore((state) => state.actions)

/** Reloads the workspace when another tab (or page) changes the storage. */
export function useWorkspaceTabSync() {
  useEffect(() => {
    void useWorkspaceStore.persist.rehydrate()
    const onStorage = (event: StorageEvent) => {
      if (event.key === WORKSPACE_STORAGE_KEY)
        void useWorkspaceStore.persist.rehydrate()
    }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [])
}

/** Requests persistent browser storage once when the workspace mounts. */
export function usePersistentStorage() {
  const requested = useRef(false)
  useEffect(() => {
    if (requested.current) return
    requested.current = true
    requestPersistentStorage()
  }, [])
}
