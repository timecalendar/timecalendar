import { useEffect, useRef } from "react"
import { create } from "zustand"
import type { EventFields } from "@timecalendar/client-core/events"
import type { SubjectKey } from "@timecalendar/client-core/subjects"
import type { MarkableClass } from "../business/classMarks"
import type { Task, TaskTarget } from "../business/tasks"
import {
  ACCOUNT_STORAGE_KEY,
  readAccountDatabase,
  readAccountMarker,
} from "../../sync/session/accountMarker"
import type {
  NewCalendarInput,
  SavedCalendar,
  SyncedCalendar,
  WorkspacePreferences,
  WorkspaceState,
} from "../types"
import type * as AccountSession from "../../sync/session/accountSession"
import { GivenToAccountError, readGiven } from "./givenToAccount"
import { LEGACY_STORAGE_KEY } from "./legacyWorkspace"
import { openLocalDatabase } from "./localDatabase"
import {
  importPreferences,
  PREFERENCES_STORAGE_KEY,
  readPreferences,
  savePreferences,
} from "./preferences"
import {
  mergeVerdicts,
  newsOf,
  type Refresh,
  type Verdicts,
  verdictsOf,
  withVerdicts,
} from "./missingAt"
import { applyRefresh, replaceCalendar } from "./missingCalendars"
import { requestPersistentStorage } from "./persistentStorage"
import * as taskEdits from "./taskEdits"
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
  staysInBrowser,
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
import {
  type ItemChange,
  undoWork,
  writeWorkspace,
  type WorkspaceWork,
} from "./workspaceWriter"

// The student's workspace, of this browser or of an account (`modules/sync`).
// The rows are in a database; this store is the copy the screens read. Nothing
// writes to the copy: an edit goes to the database, and every tab then reads it
// back. So a screen never shows an edit that was not saved.

/** Where edits are kept: for good, or for this visit only and why. */
export type StorageMode = "saved" | "blocked" | "full"

export type WorkspaceStore = WorkspaceState & {
  /** In no order. */
  personalEvents: PersonalEventRow[]
  /** In no order. */
  tasks: TaskRow[]
  /** Until "ready", an empty workspace only means that it is not known yet. */
  status: "loading" | "ready"
  storage: StorageMode
  /** This page's code is older than the database: it can no longer save. */
  outdated: boolean
  /** The last edit that was not saved; a new object each time. */
  failure: { reason: SaveFailure } | null
  /** The last edit that no account can take; a new object each time. */
  keptHere: object | null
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
  keptHere: null,
  importFailed: false,
  readFailed: false,
}

/** Select narrowly: `useWorkspaceStore((state) => state.calendars)`. */
export const useWorkspaceStore = create<WorkspaceStore>()(() => INITIAL)

const { setState, getState } = useWorkspaceStore

type ShownWorkspace = {
  backend: WorkspaceBackend
  /** Stops showing it. The database stays open until `backend.close`. */
  stop: () => void
}
/** `turn` tells apart the workspaces that this page showed one after another. */
type OpenWorkspace = ShownWorkspace & { turn: number }

/**
 * The latest that this page heard of each calendar, saved or not. Every screen
 * and every write of that workspace knows it, and no other workspace does.
 */
const heardVerdicts = new WeakMap<WorkspaceBackend, Verdicts>()
const heardOf = (backend: WorkspaceBackend) => heardVerdicts.get(backend) ?? {}

let turns = 0
let opened: Promise<OpenWorkspace> | null = null
/** An account that the student did not ask to keep in this browser. */
let leavesNoTrace = false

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
        next.calendars = withVerdicts(
          toSavedCalendars(calendars),
          heardOf(backend),
        )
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
 * When the storage is full, all of it is tried again without the timetables that
 * the server can send again. Those of missing calendars are never given up.
 */
async function write<R>(backend: WorkspaceBackend, work: WorkspaceWork<R>) {
  if (getState().outdated) throw new OutdatedPageError()
  const turn = turns
  const attempt = (withTimetables: boolean) =>
    writeWorkspace(backend, work, {
      withTimetables,
      verdicts: () => heardOf(backend),
      held: () => getState().eventCache,
    })
  try {
    const written = await attempt(true).catch((error: unknown) => {
      if (failureOf(error) !== "full") throw error
      return attempt(false)
    })
    if (turn === turns) setState({ importFailed: written.isBlockMissing })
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

export const markOutdated = () => setState({ outdated: true })

let accountSession: typeof AccountSession | null = null

/** The account kept in this browser, null when it has none. */
async function openAccountBackend(options?: { isInterrupted: boolean }) {
  accountSession ??= await import("../../sync/session/accountSession")
  return accountSession.resumeAccount(options)
}

/** The workspace without an account; null when one has it. */
async function openOwnBackend() {
  const local = await openLocalDatabase(markOutdated)
  // An outdated page cannot write, so it cannot ask either.
  const given = await local.transaction(readGiven).catch(() => null)
  if (!given) return local
  local.close()
  return null
}

/** Opens what this browser keeps: an account, or the workspace without one. */
export async function openBackend(): Promise<WorkspaceBackend> {
  const keptIn = readAccountDatabase()
  try {
    const shown =
      (readAccountMarker() && (await openAccountBackend())) ||
      (await openOwnBackend()) ||
      // A page gives it to an account right now, or closed before the end.
      (await openAccountBackend({ isInterrupted: true })) ||
      (await openOwnBackend())
    if (!shown) throw new GivenToAccountError()
    return shown
  } catch (error) {
    reportStoreError("open", error)
    setState({ storage: "blocked" })
    const memory = createMemoryBackend()
    if (!keptIn) return memory
    // Never what this browser held before, in place of the account.
    const check = () => {
      if (readAccountDatabase() !== keptIn) void switchWorkspace()
    }
    return { ...memory, account: { leavesNoTrace: true, check } }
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

/** Calls back when another tab writes `key`. */
function onOtherTab(key: string, callBack: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key) callBack()
  }
  window.addEventListener("storage", onStorage)
  return () => window.removeEventListener("storage", onStorage)
}

/** Follows a page that signs in or out in this browser. */
function followAccount({ account }: WorkspaceBackend) {
  const check = () => {
    if (account) void account.check()
    else if (readAccountDatabase()) void switchWorkspace()
  }
  const unfollow = onOtherTab(ACCOUNT_STORAGE_KEY, check)
  // A page that comes back as it was left heard nothing meanwhile.
  window.addEventListener("pageshow", check)
  document.addEventListener("visibilitychange", check)
  check()
  return () => {
    unfollow()
    window.removeEventListener("pageshow", check)
    document.removeEventListener("visibilitychange", check)
  }
}

/** Shows a workspace of this browser, once the old block is in it. */
async function showLocal(opened: WorkspaceBackend): Promise<ShownWorkspace> {
  let backend = opened
  const unfollow = onOtherTab(
    LEGACY_STORAGE_KEY,
    () => void importOldBlock(backend),
  )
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
    stop: () => {
      unfollow()
      view.stop()
    },
  }
}

async function showAccount(backend: WorkspaceBackend): Promise<ShownWorkspace> {
  const view = mirror(backend)
  try {
    await view.loaded
    view.show()
  } catch (error) {
    reportStoreError("read", error)
  }
  return { backend, stop: view.stop }
}

async function show(
  backend: WorkspaceBackend,
  turn: number,
): Promise<OpenWorkspace> {
  leavesNoTrace = backend.account?.leavesNoTrace ?? false
  if (!leavesNoTrace) importPreferences()
  const unfollow = [
    onOtherTab(PREFERENCES_STORAGE_KEY, () => {
      if (!leavesNoTrace) setState({ preferences: readPreferences() })
    }),
  ]
  const workspace = await (backend.account
    ? showAccount(backend)
    : showLocal(backend))
  unfollow.push(followAccount(backend))
  return {
    ...workspace,
    turn,
    stop: () => {
      unfollow.forEach((stop) => stop())
      workspace.stop()
    },
  }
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
  opened ??= (async (turn) => {
    setState({ preferences: readPreferences() })
    return show(await open(), turn)
  })(turns)
  return opened
}

/**
 * Opens another workspace in place of this one, at once empty on the screens.
 * An edit made meanwhile waits for the new one. `open` gets the one it replaces,
 * null when the page had not opened any.
 */
export function switchWorkspace(
  open: (
    previous: WorkspaceBackend | null,
  ) => Promise<WorkspaceBackend> = openBackend,
): Promise<OpenWorkspace> {
  const replaced = opened
  const next = (async (turn) => {
    const previous = await replaced?.catch(() => null)
    previous?.stop()
    setState({ ...INITIAL, preferences: readPreferences() }, true)
    const backend = await open(previous?.backend ?? null)
    previous?.backend.close()
    return show(backend, turn)
  })(++turns)
  opened = next
  return next
}

/** Closes the workspace and empties the store (tests). */
export async function closeWorkspace() {
  const workspace = await opened?.catch(() => null)
  workspace?.stop()
  workspace?.backend.close()
  opened = null
  setState(INITIAL, true)
}

/** Whether it marks a class that no account can know. */
const staysHere = (change: ItemChange) =>
  change.table === "classMarks" &&
  change.type === "set" &&
  staysInBrowser(change.key) &&
  Object.values(change.after).some((value) => (value ?? null) !== null)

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
  const { backend, turn } = await openWorkspace()
  try {
    const { value, changes } = await write(backend, work)
    const takeBack = undoWork(changes)
    if (backend.account && changes.some(staysHere)) setState({ keptHere: {} })
    return {
      value,
      undo: async () => {
        // Never into the workspace of somebody else.
        if ((await openWorkspace()).turn === turn) await saveEdit(takeBack)
      },
    }
  } catch (error) {
    if (error instanceof edits.CalendarLimitError) throw error
    if (error instanceof GivenToAccountError) {
      // Another page signed in, and this one did not hear of it yet.
      if ((await openWorkspace()).turn === turn) await switchWorkspace()
      return saveEdit(work)
    }
    const reason = failureOf(error)
    if (reason !== "outdated") reportStoreError("edit", error)
    setState({ failure: { reason } })
    return null
  }
}

const undoIn = (turn: number, takeBack: WorkspaceWork<void>) => async () => {
  // Never into the workspace of somebody else.
  if ((await openWorkspace()).turn === turn) await saveEdit(takeBack)
}

/** Refuses, and says so, an edit that would reach the server and not this page. */
export function refuseWhenOutdated(): boolean {
  const { outdated } = getState()
  if (outdated) setState({ failure: { reason: "outdated" } })
  return outdated
}

/** Saves a refresh. Even when that fails, this page shows what it says. */
async function applySyncResults(
  results: readonly SyncedCalendar[],
  syncedAt: string,
  /** The tokens of the calendars that the server no longer has. */
  missing: readonly string[] = [],
) {
  const { backend, turn } = await openWorkspace()
  const refresh: Refresh = {
    calendars: [...results],
    missing: [...missing],
    syncedAt,
  }
  // Before any wait: a write under way that makes room then spares them too.
  const heard = mergeVerdicts(heardOf(backend), verdictsOf(refresh))
  heardVerdicts.set(backend, heard)
  setState(({ calendars }) => ({ calendars: withVerdicts(calendars, heard) }))
  // On its own first, as the rest may not fit. The write below tries it again.
  if (missing.length > 0)
    await write(backend, () => Promise.resolve()).catch(() => undefined)
  try {
    const { withTimetables, value } = await write(
      backend,
      applyRefresh(refresh),
    )
    if (!withTimetables && turn === turns) hold(value, syncedAt)
  } catch (error) {
    if (turn === turns) hold(newsOf(refresh, getState().calendars), syncedAt)
    if (failureOf(error) !== "outdated") reportStoreError("refresh", error)
  }
}

/** Shows on this page the timetables that are not saved. */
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

/**
 * Puts a calendar imported again in the place of the missing one that the
 * student saw; `undo` is null when there is none (`replaceCalendar`).
 */
async function replaceMissingCalendar(
  seen: Pick<SavedCalendar, "id" | "token">,
  input: NewCalendarInput,
  synced?: { result: SyncedCalendar; syncedAt: string },
) {
  const { turn } = await openWorkspace()
  const { eventCache } = getState()
  const saved = await saveEdit(replaceCalendar(seen, input, synced, eventCache))
  if (!saved) return null
  const { calendar, undo } = saved.value
  return { value: calendar, undo: undo && undoIn(turn, undo) }
}

/** The workspace actions; a stable object, safe in effect dependencies. */
export const workspaceActions = {
  /** Adds (or shows again) a calendar; rejects when the workspace is full. */
  addCalendar: (
    input: NewCalendarInput,
    synced?: { result: SyncedCalendar; syncedAt: string },
  ): Promise<SavedEdit<SavedCalendar> | null> =>
    saveEdit(edits.addCalendar(input, synced)),
  replaceCalendar: replaceMissingCalendar,
  renameCalendar: (id: string, name: string) =>
    saveEdit(edits.renameCalendar(id, name)),
  toggleCalendar: (id: string) => saveEdit(edits.toggleCalendar(id)),
  recolorCalendar: (id: string, color: string) =>
    saveEdit(edits.recolorCalendar(id, color)),
  removeCalendar: (id: string, seenToken?: string) =>
    saveEdit(edits.removeCalendar(id, seenToken)),
  applySyncResults,
  setPreferences: (patch: Partial<WorkspacePreferences>) => {
    const preferences = { ...getState().preferences, ...patch }
    setState({ preferences })
    if (!leavesNoTrace) savePreferences(preferences)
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
  /** Its value is false when no copy can be made of this class. */
  addTask: (target: TaskTarget, text: string) =>
    saveEdit(taskEdits.addTask(target, text, getState().eventCache)),
  saveTaskText: (task: Task, text: string) =>
    saveEdit(taskEdits.saveTaskText(task, text)),
  setTaskDone: (id: string, done: boolean) =>
    saveEdit(taskEdits.setTaskDone(id, done)),
  moveTask: (target: TaskTarget, id: string, direction: "down" | "up") =>
    saveEdit(taskEdits.moveTask(target, id, direction, getState().eventCache)),
  attachTask: (id: string, target: TaskTarget) =>
    saveEdit(taskEdits.attachTask(id, target, getState().eventCache)),
  removeTask: (id: string) => saveEdit(taskEdits.removeTask(id)),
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
