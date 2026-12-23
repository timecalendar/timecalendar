import { useEffect, useRef } from "react"
import { create } from "zustand"
import type { SubjectKey } from "@timecalendar/client-core/subjects"
import type {
  NewCalendarInput,
  SavedCalendar,
  SyncedCalendar,
  WorkspacePreferences,
  WorkspaceState,
} from "../types"
import {
  importLegacyBlock,
  LEGACY_IMPORT_KEY,
  withImportLock,
} from "./legacyImport"
import { LEGACY_STORAGE_KEY } from "./legacyWorkspace"
import { openLocalDatabase } from "./localDatabase"
import {
  PREFERENCES_STORAGE_KEY,
  readPreferences,
  savePreferences,
} from "./preferences"
import { requestPersistentStorage } from "./persistentStorage"
import {
  failureOf,
  OutdatedPageError,
  reportStoreError,
  type SaveFailure,
} from "./storeErrors"
import { createMemoryBackend, type WorkspaceBackend } from "./workspaceBackend"
import { EMPTY_WORKSPACE } from "./workspaceDefaults"
import * as edits from "./workspaceEdits"
import type { WorkspaceRows, WorkspaceTable } from "./workspaceRows"
import {
  mergeTimetables,
  toExamOverrides,
  toSavedCalendars,
  toSubjectRules,
} from "./workspaceView"
import { undoWork, writeWorkspace, type WorkspaceWork } from "./workspaceWriter"

// The student's workspace lives in this browser only. The rows are in the
// browser's database; this store is the copy the screens read. Nothing writes
// to the copy: an edit goes to the database, and every tab then reads it back.
// So a screen never shows an edit that was not saved.

/** Where edits are kept: for good, or for this visit only and why. */
export type StorageMode = "saved" | "blocked" | "full"

export type WorkspaceStore = WorkspaceState & {
  /** Until "ready", an empty workspace only means that it was not read yet. */
  status: "loading" | "ready"
  storage: StorageMode
  /** This page's code is older than the database: it can no longer save. */
  outdated: boolean
  /** The last edit that was not saved; a new object each time. */
  failure: { reason: SaveFailure } | null
}

const INITIAL: WorkspaceStore = {
  ...EMPTY_WORKSPACE,
  status: "loading",
  storage: "saved",
  outdated: false,
  failure: null,
}

/** Select narrowly: `useWorkspaceStore((state) => state.calendars)`. */
export const useWorkspaceStore = create<WorkspaceStore>()(() => INITIAL)

const { setState, getState } = useWorkspaceStore

type OpenWorkspace = { backend: WorkspaceBackend; close: () => void }

let opened: Promise<OpenWorkspace> | null = null

/** Fills the store from the rows and follows every change; resolves once read. */
function mirror(backend: WorkspaceBackend) {
  const rows: Partial<{ [T in WorkspaceTable]: WorkspaceRows[T][] }> = {}
  const stops: (() => void)[] = []
  const loaded = new Promise<void>((resolve, reject) => {
    const show = (changed: WorkspaceTable | null) => {
      const { calendars, subjects, classMarks, timetables } = rows
      if (!calendars || !subjects || !classMarks || !timetables) return
      const first = getState().status === "loading"
      const all = first || changed === null
      setState((state) => {
        const next: Partial<WorkspaceStore> = { status: "ready" }
        if (all || changed === "calendars")
          next.calendars = toSavedCalendars(calendars)
        if (all || changed === "subjects")
          next.subjects = toSubjectRules(subjects)
        if (all || changed === "subjects" || changed === "classMarks")
          next.examOverrides = toExamOverrides(subjects, classMarks)
        if (all || changed === "timetables")
          next.eventCache = mergeTimetables(
            timetables,
            state.eventCache,
            next.calendars ?? state.calendars,
          )
        return next
      })
      if (first) resolve()
    }
    const watch = <T extends WorkspaceTable>(table: T) =>
      stops.push(
        backend.watch(
          table,
          (next) => {
            Object.assign(rows, { [table]: next })
            show(table)
          },
          (error) => {
            reject(error)
            // The first read has its own answer to a failure, and an outdated
            // page is expected to stop reading.
            const { outdated, status } = getState()
            if (status === "ready" && !outdated)
              reportStoreError(`read ${table}`, error)
          },
        ),
      )
    watch("calendars")
    watch("subjects")
    watch("classMarks")
    watch("timetables")
  })
  return { loaded, stop: () => stops.forEach((stop) => stop()) }
}

/** The write of every edit, refresh and import; refused on an outdated page. */
async function write<R>(backend: WorkspaceBackend, work: WorkspaceWork<R>) {
  if (getState().outdated) throw new OutdatedPageError()
  try {
    return await writeWorkspace(backend, work)
  } catch (error) {
    // The page can become outdated in the middle of a write.
    throw getState().outdated ? new OutdatedPageError() : error
  }
}

const importInto = (backend: WorkspaceBackend, withTimetables = true) =>
  withImportLock(() => write(backend, importLegacyBlock({ withTimetables })))

/** The first import; without the timetables when they do not fit. */
const importEverything = (backend: WorkspaceBackend) =>
  importInto(backend).catch((error: unknown) => {
    if (failureOf(error) !== "full") throw error
    return importInto(backend, false)
  })

async function openBackend(): Promise<WorkspaceBackend> {
  let backend: WorkspaceBackend | null = null
  try {
    backend = await openLocalDatabase(() => setState({ outdated: true }))
    if (getState().outdated) return backend
    const imported = await backend.transaction((tables) =>
      tables.get("meta", LEGACY_IMPORT_KEY),
    )
    if (!imported) await importEverything(backend)
    return backend
  } catch (error) {
    backend?.close()
    return openInMemory(error)
  }
}

/**
 * Rows for this visit only. The student still finds their calendars: the old
 * block is only read, so it is imported for good at a visit that can save.
 */
async function openInMemory(error: unknown): Promise<WorkspaceBackend> {
  reportStoreError("open", error)
  setState({ storage: failureOf(error) === "full" ? "full" : "blocked" })
  const memory = createMemoryBackend()
  await writeWorkspace(memory, importLegacyBlock())
  return memory
}

function followOtherTabs(backend: WorkspaceBackend) {
  const importChanges = () =>
    void importInto(backend).catch((error: unknown) => {
      if (failureOf(error) !== "outdated") reportStoreError("import", error)
    })
  const onStorage = (event: StorageEvent) => {
    if (event.key === LEGACY_STORAGE_KEY) importChanges()
    if (event.key === PREFERENCES_STORAGE_KEY)
      setState({ preferences: readPreferences() })
  }
  window.addEventListener("storage", onStorage)
  // What an old tab saved while no page of this version was open.
  importChanges()
  return () => window.removeEventListener("storage", onStorage)
}

/**
 * Opens the workspace, once per page: imports what the old block holds, fills
 * the store and follows the other tabs. Tests give their own `backend`.
 */
export function openWorkspace(
  open: () => Promise<WorkspaceBackend> = openBackend,
): Promise<OpenWorkspace> {
  opened ??= (async () => {
    setState({ preferences: readPreferences() })
    let backend = await open()
    let view = mirror(backend)
    try {
      await view.loaded
    } catch (error) {
      view.stop()
      backend.close()
      backend = await openInMemory(error)
      view = mirror(backend)
      await view.loaded
    }
    const unfollow = followOtherTabs(backend)
    return {
      backend,
      close: () => {
        unfollow()
        view.stop()
        backend.close()
      },
    }
  })()
  return opened
}

/** Closes the workspace and empties the store (tests). */
export async function closeWorkspace() {
  const workspace = await opened?.catch(() => null)
  workspace?.close()
  opened = null
  setState(INITIAL, true)
}

/** An edit that is saved, and how to take that edit alone back. */
export type SavedEdit<R> = { value: R; undo: () => Promise<void> }

/**
 * Saves a student's edit. Every write of the screens goes through here.
 * Resolves to null when it could not be saved: the student is then told, and
 * the screens keep showing what is really saved.
 */
export async function saveEdit<R>(
  work: WorkspaceWork<R>,
): Promise<SavedEdit<R> | null> {
  const { backend } = await openWorkspace()
  try {
    const { value, changes } = await write(backend, work).catch(
      async (error: unknown) => {
        if (failureOf(error) !== "full") throw error
        // A student's edit is worth more than what the server can send again.
        await write(backend, edits.forgetTimetables)
        return write(backend, work)
      },
    )
    return {
      value,
      undo: async () => {
        await saveEdit(undoWork(changes))
      },
    }
  } catch (error) {
    if (error instanceof edits.CalendarLimitError) throw error
    const reason = failureOf(error)
    if (reason !== "outdated") reportStoreError("edit", error)
    setState({ failure: { reason } })
    return null
  }
}

/** Saves a refresh. Even when that fails, this page shows its timetables. */
async function applySyncResults(
  results: readonly SyncedCalendar[],
  syncedAt: string,
) {
  const { backend } = await openWorkspace()
  const save = (keepTimetables: boolean) =>
    write(
      backend,
      edits.applySyncResults(results, syncedAt, { keepTimetables }),
    )
  try {
    await save(true).catch((error: unknown) => {
      if (failureOf(error) !== "full") throw error
      hold(results, syncedAt)
      return save(false)
    })
  } catch (error) {
    hold(results, syncedAt)
    if (failureOf(error) !== "outdated") reportStoreError("refresh", error)
  }
}

const hold = (results: readonly SyncedCalendar[], syncedAt: string) =>
  setState(({ eventCache, calendars }) => ({
    eventCache: mergeTimetables(
      results.map(({ calendar, events }) => ({
        token: calendar.token,
        events,
        syncedAt,
      })),
      eventCache,
      calendars,
    ),
  }))

/** The workspace actions; a stable object, safe in effect dependencies. */
export const workspaceActions = {
  /** Adds (or shows again) a calendar; rejects when the workspace is full. */
  addCalendar: (
    input: NewCalendarInput,
    synced?: { result: SyncedCalendar; syncedAt: string },
  ): Promise<SavedEdit<SavedCalendar> | null> =>
    saveEdit(edits.addCalendar(input, synced)),
  renameCalendar: (id: string, name: string) =>
    saveEdit(edits.renameCalendar(id, name)),
  toggleCalendar: (id: string) => saveEdit(edits.toggleCalendar(id)),
  recolorCalendar: (id: string, color: string) =>
    saveEdit(edits.recolorCalendar(id, color)),
  removeCalendar: (id: string) => saveEdit(edits.removeCalendar(id)),
  applySyncResults,
  setPreferences: (patch: Partial<WorkspacePreferences>) => {
    const preferences = { ...getState().preferences, ...patch }
    setState({ preferences })
    savePreferences(preferences)
  },
  saveSubject: (input: edits.SaveSubjectInput) =>
    saveEdit(edits.saveSubject(input)),
  resetSubject: (key: SubjectKey) => saveEdit(edits.resetSubject(key)),
  resetAllSubjects: () => saveEdit(edits.resetAllSubjects),
  markExamByUid: (uid: string) => saveEdit(edits.markExamByUid(uid)),
  clearExamByUid: (uid: string) => saveEdit(edits.clearExamByUid(uid)),
  setEventExamStatus: (...args: Parameters<typeof edits.setEventExamStatus>) =>
    saveEdit(edits.setEventExamStatus(...args)),
}

/** Opens the workspace with the page; false until it is read. */
export function useOpenWorkspace(): boolean {
  useEffect(() => {
    void openWorkspace()
  }, [])
  return useWorkspaceStore((state) => state.status === "ready")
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
