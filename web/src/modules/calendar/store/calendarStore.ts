import { useEffect, useRef, useState } from "react"
import { create } from "zustand"
import type { EventFields } from "@timecalendar/client-core/events"
import type { SubjectKey } from "@timecalendar/client-core/subjects"
import type { MarkableClass } from "../business/classMarks"
import type { Task, TaskTarget } from "../business/tasks"
import {
  ACCOUNT_STORAGE_KEY,
  hasAccountSignal,
  isBackFromSignIn,
} from "../../sync/session/accountMarker"
import type {
  NewCalendarInput,
  SavedCalendar,
  SyncedCalendar,
  WorkspacePreferences,
  WorkspaceState,
} from "../types"
import type * as AccountSession from "../../sync/session/accountSession"
import { readGiven } from "./givenToAccount"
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
  ClosedCalendarError,
  failureOf,
  OutdatedPageError,
  reportStoreError,
  type SaveFailure,
} from "./storeErrors"
import {
  createEmptyBackend,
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

/** A calendar that this page opened. The screens show nothing of it at first. */
type OpenedCalendar = {
  backend: WorkspaceBackend
  /** Puts it on the screens, all at once. */
  show: () => void
  /** Stops following it. The database stays open until `backend.close`. */
  stop: () => void
}

/**
 * The latest that this page heard of each calendar, saved or not. Every screen
 * and every write of that workspace knows it, and no other workspace does.
 */
const heardVerdicts = new WeakMap<WorkspaceBackend, Verdicts>()
const heardOf = (backend: WorkspaceBackend) => heardVerdicts.get(backend) ?? {}

/**
 * The workspace of this page. The promise itself tells which one it is: a form
 * keeps the one of its opening, and saves into no other.
 */
let opened: Promise<OpenedCalendar> | null = null
/** The one on the screens. */
let shown: OpenedCalendar | null = null
const isShown = (backend: WorkspaceBackend) => shown?.backend === backend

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
  let isRead = false
  /** Without `changed`, all of it takes the place of what is on the screens. */
  const publish = (
    changed: ShownTable | null,
    others: Partial<WorkspaceStore> = {},
  ) => {
    if (!hasAll(rows)) return
    const { calendars, subjects, classMarks, timetables } = rows
    const all = changed === null
    setState((state) => {
      const next: Partial<WorkspaceStore> = {
        ...others,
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
          all ? {} : state.eventCache,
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
            if (isRead) publish(table)
            if (hasAll(rows)) resolve(rows.calendars.length > 0)
          },
          (error) => {
            reject(error)
            // The first read has its own answer to a failure, and an outdated
            // page is expected to stop reading.
            if (!isRead || getState().outdated) return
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
    show: (others: Partial<WorkspaceStore>) => {
      isRead = true
      publish(null, others)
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
  const attempt = (withTimetables: boolean) =>
    writeWorkspace(backend, work, {
      withTimetables,
      verdicts: () => heardOf(backend),
      // What the screens show is of one workspace, and says nothing of another.
      held: () => (isShown(backend) ? getState().eventCache : {}),
    })
  try {
    const written = await attempt(true).catch((error: unknown) => {
      if (failureOf(error) !== "full") throw error
      return attempt(false)
    })
    if (isShown(backend)) setState({ importFailed: written.isBlockMissing })
    return written
  } catch (error) {
    // The page can become outdated in the middle of a write.
    throw getState().outdated ? new OutdatedPageError() : error
  }
}

/** Imports what the old block holds; resolves to why it could not. */
async function importOldBlock(backend: WorkspaceBackend) {
  try {
    const { isBlockMissing } = await write(backend, () => Promise.resolve())
    return { error: null, importFailed: isBlockMissing }
  } catch (error) {
    // An outdated page already asks to be reloaded, which imports again.
    const importFailed = failureOf(error) !== "outdated"
    if (importFailed) reportStoreError("import", error)
    return { error, importFailed }
  }
}

export const markOutdated = () => setState({ outdated: true })

/** What this visit holds without an account when the browser keeps nothing. */
let ofThisVisit: WorkspaceBackend | null = null
export const forgetThisVisit = () => {
  ofThisVisit = null
}

/** The workspace of this browser without an account. */
export async function openOwnBackend(): Promise<WorkspaceBackend> {
  try {
    return await openLocalDatabase(markOutdated)
  } catch (error) {
    reportStoreError("open", error)
    return (ofThisVisit ??= { ...createMemoryBackend(), storage: "blocked" })
  }
}

let accountSession: typeof AccountSession | null = null

/** What to show when an account is kept here; null when that is `previous`. */
async function openWithAccount(previous: WorkspaceBackend | null) {
  accountSession ??= await import("../../sync/session/accountSession")
  return accountSession.openShown(previous)
}

/**
 * What to show when a page opens. When the browser cannot read which account it
 * keeps, never the calendar of before in its place: the page stays in loading,
 * and offers to reload.
 */
const openFirst = async () => {
  try {
    return (await openWithAccount(null)) ?? createEmptyBackend()
  } catch (error) {
    reportStoreError("open account", error)
    return createEmptyBackend()
  }
}

/** Opens what this browser keeps: an account, or the workspace without one. */
const openBackend = () =>
  hasAccountSignal() || isBackFromSignIn() ? openFirst() : openOwnBackend()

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
  const { isBlockMissing } = await write(memory, () => Promise.resolve())
  return { memory, importFailed: isBlockMissing }
}

/** Calls back when another tab writes `key`. */
function onOtherTab(key: string, callBack: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key) callBack()
  }
  window.addEventListener("storage", onStorage)
  return () => window.removeEventListener("storage", onStorage)
}

/** Shows the account that another page gave this workspace to. */
async function leaveIfGiven(backend: WorkspaceBackend) {
  const given = await backend.transaction(readGiven).catch(() => null)
  if (given && isShown(backend))
    await switchWorkspace(openWithAccount).catch((error: unknown) =>
      reportStoreError("open account", error),
    )
}

/** Looks whether another page signed in or out in this browser. */
function checkAccount(backend: WorkspaceBackend) {
  if (backend.account) void backend.account.check()
  else void leaveIfGiven(backend)
}

/** Follows the other pages of this browser. */
function follow(backend: WorkspaceBackend) {
  const check = () => {
    if (backend.account || hasAccountSignal()) checkAccount(backend)
  }
  const stops = [
    onOtherTab(ACCOUNT_STORAGE_KEY, check),
    onOtherTab(PREFERENCES_STORAGE_KEY, () => {
      if (!backend.account?.leavesNoTrace)
        setState({ preferences: readPreferences() })
    }),
  ]
  // A page that comes back as it was left heard nothing meanwhile.
  window.addEventListener("pageshow", check)
  document.addEventListener("visibilitychange", check)
  check()
  return () => {
    stops.forEach((stop) => stop())
    window.removeEventListener("pageshow", check)
    document.removeEventListener("visibilitychange", check)
  }
}

type Read = {
  backend: WorkspaceBackend
  /** Null when the page does not know the rows: it stays in loading. */
  view: ReturnType<typeof mirror> | null
  flags?: Partial<Pick<WorkspaceStore, "storage" | "importFailed">>
  unfollow?: () => void
}

/** Reads a workspace of this browser, once the old block is in it. */
async function readLocal(local: WorkspaceBackend): Promise<Read> {
  let backend = local
  const unfollow = onOtherTab(LEGACY_STORAGE_KEY, () => {
    void importOldBlock(backend).then(({ importFailed }) => {
      if (importFailed && isShown(backend)) setState({ importFailed })
    })
  })
  const { error, importFailed } = await importOldBlock(backend)
  if (error instanceof ClosedCalendarError) {
    // Another page just signed in, or the browser lost the signal of it.
    unfollow()
    backend.close()
    return read(await openFirst())
  }
  let flags: Read["flags"] = {
    storage: backend.storage ?? "saved",
    importFailed,
  }
  let view = mirror(backend)
  try {
    const hasCalendars = await view.loaded
    // An outdated page could not import: it does not know that it has none.
    const isKnown = hasCalendars || !getState().outdated
    if (error && !hasCalendars && isKnown) {
      const copy = await copyInMemory(backend)
      view.stop()
      backend.close()
      flags = {
        storage: failureOf(error) === "full" ? "full" : "blocked",
        importFailed: copy.importFailed,
      }
      backend = copy.memory
      view = mirror(backend)
      await view.loaded
    }
    if (isKnown) return { backend, view, flags, unfollow }
  } catch (readError) {
    reportStoreError("read", readError)
  }
  view.stop()
  return { backend, view: null, flags, unfollow }
}

async function read(backend: WorkspaceBackend): Promise<Read> {
  if (backend.isEmpty) return { backend, view: null }
  if (!backend.account) return readLocal(backend)
  const view = mirror(backend)
  try {
    await view.loaded
    return { backend, view }
  } catch (error) {
    reportStoreError("read", error)
    view.stop()
    return { backend, view: null }
  }
}

/** Reads everything of a workspace, and shows nothing yet. */
async function prepare(opening: WorkspaceBackend): Promise<OpenedCalendar> {
  if (!opening.account?.leavesNoTrace) importPreferences()
  const { backend, view, flags, unfollow } = await read(opening)
  let unfollowOthers = () => {}
  return {
    backend,
    show: () => {
      const { outdated, failure, keptHere } = getState()
      const others = {
        ...INITIAL,
        ...flags,
        preferences: readPreferences(),
        outdated,
        failure,
        keptHere,
      }
      if (view) view.show(others)
      else setState(others)
      backend.onShown?.()
      unfollowOthers = follow(backend)
    },
    stop: () => {
      unfollowOthers()
      unfollow?.()
      view?.stop()
    },
  }
}

/** Puts `next` on the screens in the place of what they show. */
function replaceShown(next: OpenedCalendar) {
  shown?.stop()
  shown?.backend.close()
  shown = next
  next.show()
  return next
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
): Promise<OpenedCalendar> {
  opened ??= (async () => {
    setState({ preferences: readPreferences() })
    return replaceShown(await prepare(await open()))
  })()
  return opened
}

let switching: Promise<unknown> = Promise.resolve()

/**
 * Opens another workspace, which takes the place of this one once it is all
 * read. Until then, and when `open` rejects, the page shows what it did. `open`
 * resolves to null when that is what the page has to show.
 */
export function switchWorkspace(
  open: (previous: WorkspaceBackend) => Promise<WorkspaceBackend | null>,
): Promise<void> {
  const next = switching.then(async () => {
    const { backend: first } = await openWorkspace()
    const backend = await open(shown?.backend ?? first)
    if (!backend) return
    const calendar = await prepare(backend)
    opened = Promise.resolve(calendar)
    replaceShown(calendar)
  })
  switching = next.catch(() => undefined)
  return next
}

/** Takes everything off the screens at once. Only a switch brings a calendar. */
export function hideWorkspace() {
  const calendar: OpenedCalendar = {
    backend: createEmptyBackend(),
    show: () =>
      setState({
        ...INITIAL,
        preferences: readPreferences(),
        outdated: getState().outdated,
      }),
    stop: () => {},
  }
  opened = Promise.resolve(calendar)
  replaceShown(calendar)
}

/** Closes the workspace and empties the store (tests). */
export async function closeWorkspace() {
  await opened?.catch(() => null)
  await switching
  shown?.stop()
  shown?.backend.close()
  shown = null
  opened = null
  forgetThisVisit()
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
 * the screens keep showing what is really saved. `calendar` is the workspace
 * that the student was editing: the edit goes to no other one.
 */
export async function saveEdit<R>(
  work: WorkspaceWork<R>,
  calendar = openWorkspace(),
): Promise<SavedEdit<R> | null> {
  try {
    const { backend } = await calendar
    if (calendar !== opened) throw new ClosedCalendarError()
    const { value, changes } = await write(backend, work)
    if (backend.account && changes.some(staysHere)) setState({ keptHere: {} })
    const takeBack = undoWork(changes)
    const undo = async () => {
      await saveEdit(takeBack, calendar)
    }
    return { value, undo }
  } catch (error) {
    if (
      error instanceof edits.CalendarLimitError ||
      error instanceof edits.CalendarChangedError
    )
      throw error
    if (error instanceof ClosedCalendarError && shown)
      checkAccount(shown.backend)
    // A database that this page closed says that it failed.
    const reason = calendar === opened ? failureOf(error) : "outdated"
    if (reason !== "outdated") reportStoreError("edit", error)
    setState({ failure: { reason } })
    return null
  }
}

/** Refuses, and says so, an edit that would reach the server and not this page. */
function refuseWhenOutdated(calendar: Promise<OpenedCalendar>): boolean {
  const isOutdated = getState().outdated || calendar !== opened
  if (isOutdated) setState({ failure: { reason: "outdated" } })
  return isOutdated
}

/** Saves a refresh. Even when that fails, this page shows what it says. */
async function applySyncResults(
  results: readonly SyncedCalendar[],
  syncedAt: string,
  /** The tokens of the calendars that the server no longer has. */
  missing: readonly string[] = [],
) {
  const calendar = openWorkspace()
  const { backend } = await calendar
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
    if (!withTimetables && calendar === opened) hold(value, syncedAt)
  } catch (error) {
    if (calendar === opened)
      hold(newsOf(refresh, getState().calendars), syncedAt)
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
  calendar: Promise<OpenedCalendar>,
  seen: Pick<SavedCalendar, "id" | "token">,
  input: NewCalendarInput,
  synced?: { result: SyncedCalendar; syncedAt: string },
) {
  await calendar
  const { eventCache } = getState()
  const saved = await saveEdit(
    replaceCalendar(seen, input, synced, eventCache),
    calendar,
  )
  if (!saved) return null
  const { calendar: value, undo } = saved.value
  return {
    value,
    undo: undo && (() => saveEdit(undo, calendar).then(() => {})),
  }
}

/** The edits of the workspace that `current` tells when one of them is made. */
const createActions = (current: () => Promise<OpenedCalendar>) => {
  const save = <R>(work: WorkspaceWork<R>) => saveEdit(work, current())
  return {
    /** Adds (or shows again) a calendar; rejects when the workspace is full. */
    addCalendar: (
      input: NewCalendarInput,
      synced?: { result: SyncedCalendar; syncedAt: string },
    ): Promise<SavedEdit<SavedCalendar> | null> =>
      save(edits.addCalendar(input, synced)),
    replaceCalendar: (
      ...args: DropFirst<Parameters<typeof replaceMissingCalendar>>
    ) => replaceMissingCalendar(current(), ...args),
    /** Refuses, and says so, before an edit that reaches the server first. */
    refuseWhenOutdated: () => refuseWhenOutdated(current()),
    renameCalendar: (id: string, name: string) =>
      save(edits.renameCalendar(id, name)),
    toggleCalendar: (id: string) => save(edits.toggleCalendar(id)),
    recolorCalendar: (id: string, color: string) =>
      save(edits.recolorCalendar(id, color)),
    removeCalendar: (id: string, seenToken?: string) =>
      save(edits.removeCalendar(id, seenToken)),
    applySyncResults,
    setPreferences: (patch: Partial<WorkspacePreferences>) => {
      const preferences = { ...getState().preferences, ...patch }
      setState({ preferences })
      if (!shown?.backend.account?.leavesNoTrace) savePreferences(preferences)
    },
    saveSubject: (input: edits.SaveSubjectInput) =>
      save(edits.saveSubject(input)),
    resetSubject: (key: SubjectKey) => save(edits.resetSubject(key)),
    resetAllSubjects: () => save(edits.resetAllSubjects),
    setEventExamStatus: (
      event: edits.ExamEvent,
      isExam: boolean,
      scope: edits.SessionScope,
    ) =>
      save(
        edits.setEventExamStatus(event, isExam, scope, getState().eventCache),
      ),
    /** Its value is false when this class cannot be hidden on its own. */
    hideClass: (event: MarkableClass, scope: edits.SessionScope) =>
      save(edits.hideClass(event, scope, getState().eventCache)),
    showClass: (event: MarkableClass) =>
      save(edits.showClass(event, getState().eventCache)),
    showSubject: (key: SubjectKey) => save(edits.showSubject(key)),
    addPersonalEvent: (fields: EventFields) =>
      save(edits.addPersonalEvent(fields)),
    changePersonalEvent: (id: string, changes: Partial<EventFields>) =>
      save(edits.changePersonalEvent(id, changes)),
    removePersonalEvent: (id: string) => save(edits.removePersonalEvent(id)),
    /** Its value is false when no copy can be made of this class. */
    addTask: (target: TaskTarget, text: string) =>
      save(taskEdits.addTask(target, text, getState().eventCache)),
    saveTaskText: (task: Task, text: string, again?: string) =>
      save(taskEdits.saveTaskText(task, text, again)),
    setTaskDone: (id: string, done: boolean) =>
      save(taskEdits.setTaskDone(id, done)),
    moveTask: (target: TaskTarget, id: string, direction: "down" | "up") =>
      save(taskEdits.moveTask(target, id, direction, getState().eventCache)),
    attachTask: (id: string, target: TaskTarget) =>
      save(taskEdits.attachTask(id, target, getState().eventCache)),
    removeTask: (id: string) => save(taskEdits.removeTask(id)),
  }
}

type DropFirst<T extends unknown[]> = T extends [unknown, ...infer Rest]
  ? Rest
  : never

export type WorkspaceActions = ReturnType<typeof createActions>

/**
 * The workspace actions; a stable object, safe in effect dependencies. For what
 * is done at once on what the screen shows: a form has `useFormActions`.
 */
export const workspaceActions = createActions(() => openWorkspace())

/** The actions on the workspace of now, refused once the page shows another. */
export function tieActions(): WorkspaceActions {
  const calendar = openWorkspace()
  return createActions(() => calendar)
}

/** Those of a form: what it holds was made for the workspace of its opening. */
export const useFormActions = () => useState(tieActions)[0]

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
