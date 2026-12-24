import { useEffect, useRef } from "react"
import { create } from "zustand"
import type { EventFields } from "@timecalendar/client-core/events"
import type { SubjectKey } from "@timecalendar/client-core/subjects"
import type { MarkableClass } from "../business/classMarks"
import type {
  NewCalendarInput,
  SavedCalendar,
  SyncedCalendar,
  WorkspacePreferences,
  WorkspaceState,
} from "../types"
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
import {
  createMemoryBackend,
  type TableWrites,
  type WorkspaceBackend,
} from "./workspaceBackend"
import { EMPTY_WORKSPACE } from "./workspaceDefaults"
import * as edits from "./workspaceEdits"
import {
  keyOf,
  WORKSPACE_TABLES,
  type PersonalEventRow,
  type TaskRow,
  type WorkspaceRows,
  type WorkspaceTable,
} from "./workspaceRows"
import {
  mergeTimetables,
  toExamOverrides,
  toHiddenSubjects,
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
  /** In no order. */
  personalEvents: PersonalEventRow[]
  /** In no order, and on no screen yet. */
  tasks: TaskRow[]
  /** Until "ready", an empty workspace only means that it is not known yet. */
  status: "loading" | "ready"
  storage: StorageMode
  /** This page's code is older than the database: it can no longer save. */
  outdated: boolean
  /** The last edit that was not saved; a new object each time. */
  failure: { reason: SaveFailure } | null
  /** What the previous version of the page saved could not all be brought in. */
  importFailed: boolean
  /** The rows cannot be read again: the screens show what was there before. */
  readFailed: boolean
}

const INITIAL: WorkspaceStore = {
  ...EMPTY_WORKSPACE,
  personalEvents: [],
  tasks: [],
  status: "loading",
  storage: "saved",
  outdated: false,
  failure: null,
  importFailed: false,
  readFailed: false,
}

/** Select narrowly: `useWorkspaceStore((state) => state.calendars)`. */
export const useWorkspaceStore = create<WorkspaceStore>()(() => INITIAL)

const { setState, getState } = useWorkspaceStore

type OpenWorkspace = { backend: WorkspaceBackend; close: () => void }

let opened: Promise<OpenWorkspace> | null = null

type AllRows = { [T in ShownTable]: WorkspaceRows[T][] }
type ShownTable = Exclude<WorkspaceTable, "meta">
const SHOWN_TABLES = WORKSPACE_TABLES.filter((table) => table !== "meta")

const hasAll = (rows: Partial<AllRows>): rows is AllRows =>
  SHOWN_TABLES.every((table) => rows[table])

/** Reads the rows and follows every change; `show` lets them into the store. */
function mirror(backend: WorkspaceBackend) {
  const rows: Partial<AllRows> = {}
  const stops: (() => void)[] = []
  const unread = new Set<WorkspaceTable>()
  let shown = false
  const publish = (changed: ShownTable | null) => {
    if (!hasAll(rows)) return
    const { calendars, subjects, classMarks, timetables } = rows
    const all = changed === null
    setState((state) => {
      const next: Partial<WorkspaceStore> = {
        status: "ready",
        readFailed: unread.size > 0,
      }
      if (all || changed === "calendars")
        next.calendars = toSavedCalendars(calendars)
      if (all || changed === "subjects")
        next.subjects = toSubjectRules(subjects)
      if (all || changed === "subjects")
        next.hiddenSubjects = toHiddenSubjects(subjects)
      if (all || changed === "classMarks") next.classMarks = classMarks
      if (all || changed === "subjects" || changed === "classMarks")
        next.examOverrides = toExamOverrides(subjects, classMarks)
      if (all || changed === "personalEvents")
        next.personalEvents = rows.personalEvents
      if (all || changed === "tasks") next.tasks = rows.tasks
      if (all || changed === "timetables")
        next.eventCache = mergeTimetables(
          timetables,
          state.eventCache,
          next.calendars ?? state.calendars,
        )
      return next
    })
  }
  /** Once everything is read: whether there is a calendar. */
  const loaded = new Promise<boolean>((resolve, reject) => {
    for (const table of SHOWN_TABLES)
      stops.push(
        backend.watch(
          table,
          (next) => {
            Object.assign(rows, { [table]: next })
            unread.delete(table)
            if (shown) publish(table)
            if (hasAll(rows)) resolve(rows.calendars.length > 0)
          },
          (error) => {
            reject(error)
            // The first read has its own answer to a failure, and an outdated
            // page is expected to stop reading.
            if (!shown || getState().outdated) return
            unread.add(table)
            setState({ readFailed: true })
            reportStoreError(`read ${table}`, error)
          },
        ),
      )
  })
  // Nobody waits for a view that another one replaced.
  loaded.catch(() => undefined)
  return {
    loaded,
    show: () => {
      shown = true
      publish(null)
    },
    stop: () => stops.forEach((stop) => stop()),
  }
}

/**
 * The write of every edit, refresh and import; refused on an outdated page.
 * When the storage is full, all of it is tried again without the timetables.
 */
async function write<R>(backend: WorkspaceBackend, work: WorkspaceWork<R>) {
  if (getState().outdated) throw new OutdatedPageError()
  try {
    const written = await writeWorkspace(backend, work).catch(
      (error: unknown) => {
        if (failureOf(error) !== "full") throw error
        return writeWorkspace(backend, work, { withTimetables: false })
      },
    )
    setState({ importFailed: written.isBlockMissing })
    return written
  } catch (error) {
    // The page can become outdated in the middle of a write.
    throw getState().outdated ? new OutdatedPageError() : error
  }
}

/** Imports what the old block holds; resolves to why it could not. */
async function importOldBlock(backend: WorkspaceBackend): Promise<unknown> {
  try {
    await write(backend, () => Promise.resolve())
    return null
  } catch (error) {
    // An outdated page already asks to be reloaded, which imports again.
    if (failureOf(error) !== "outdated") {
      reportStoreError("import", error)
      setState({ importFailed: true })
    }
    return error
  }
}

async function openBackend(): Promise<WorkspaceBackend> {
  try {
    return await openLocalDatabase(() => setState({ outdated: true }))
  } catch (error) {
    reportStoreError("open", error)
    setState({ storage: "blocked" })
    return createMemoryBackend()
  }
}

/**
 * A copy of the workspace for this visit only, with what the old block holds.
 * That block is only read, so it is imported for good at a visit that can save.
 */
async function copyInMemory(saved: WorkspaceBackend) {
  const memory = createMemoryBackend()
  const copy: TableWrites = new Map()
  for (const table of WORKSPACE_TABLES) {
    const rows = await saved.transaction((from) => from.all(table))
    copy.set(table, new Map(rows.map((row) => [keyOf(table, row), row])))
  }
  await memory.transaction((to) => to.save(copy))
  await write(memory, () => Promise.resolve())
  return memory
}

function followOtherTabs(backendNow: () => WorkspaceBackend) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === LEGACY_STORAGE_KEY) void importOldBlock(backendNow())
    if (event.key === PREFERENCES_STORAGE_KEY)
      setState({ preferences: readPreferences() })
  }
  window.addEventListener("storage", onStorage)
  return () => window.removeEventListener("storage", onStorage)
}

/**
 * Opens the workspace, once per page: imports what the old block holds, then
 * fills the store and follows the other tabs. Tests give their own `backend`.
 *
 * The rows are read once the import is over, whichever tab did it: before that,
 * a student who comes back from the old version would see calendars missing. The
 * page stays in loading, never empty, when the calendars cannot be known.
 */
export function openWorkspace(
  open: () => Promise<WorkspaceBackend> = openBackend,
): Promise<OpenWorkspace> {
  opened ??= (async () => {
    setState({ preferences: readPreferences() })
    let backend = await open()
    const unfollow = followOtherTabs(() => backend)
    const error = await importOldBlock(backend)
    let view = mirror(backend)
    try {
      const hasCalendars = await view.loaded
      // An outdated page could not import: it does not know that it has none.
      const isKnown = hasCalendars || !getState().outdated
      if (error && !hasCalendars && isKnown) {
        const memory = await copyInMemory(backend)
        view.stop()
        backend.close()
        setState({ storage: failureOf(error) === "full" ? "full" : "blocked" })
        backend = memory
        view = mirror(backend)
        await view.loaded
      }
      if (isKnown) view.show()
    } catch (readError) {
      reportStoreError("read", readError)
    }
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
    const { value, changes } = await write(backend, work)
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

/** Refuses, and says so, an edit that would reach the server and not this page. */
export function refuseWhenOutdated(): boolean {
  const { outdated } = getState()
  if (outdated) setState({ failure: { reason: "outdated" } })
  return outdated
}

/** Saves a refresh. Even when that fails, this page shows its timetables. */
async function applySyncResults(
  results: readonly SyncedCalendar[],
  syncedAt: string,
) {
  const { backend } = await openWorkspace()
  try {
    const { withTimetables } = await write(
      backend,
      edits.applySyncResults(results, syncedAt),
    )
    if (!withTimetables) hold(results, syncedAt)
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
  setEventExamStatus: (
    event: edits.ExamEvent,
    isExam: boolean,
    scope: edits.SessionScope,
  ) =>
    saveEdit(
      edits.setEventExamStatus(event, isExam, scope, getState().eventCache),
    ),
  /** Its value is false when this class cannot be hidden on its own. */
  hideClass: (event: MarkableClass, scope: edits.SessionScope) =>
    saveEdit(edits.hideClass(event, scope, getState().eventCache)),
  showClass: (event: MarkableClass) =>
    saveEdit(edits.showClass(event, getState().eventCache)),
  showSubject: (key: SubjectKey) => saveEdit(edits.showSubject(key)),
  addPersonalEvent: (fields: EventFields) =>
    saveEdit(edits.addPersonalEvent(fields)),
  changePersonalEvent: (id: string, changes: Partial<EventFields>) =>
    saveEdit(edits.changePersonalEvent(id, changes)),
  removePersonalEvent: (id: string) => saveEdit(edits.removePersonalEvent(id)),
}

/** Opens the workspace with the page; false until it is ready. */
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
