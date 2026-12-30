import { useEffect, useRef } from "react"
import { create } from "zustand"
import {
  type AskedQuestion,
  type DateMove,
  type EventFields,
  type SeenDate,
  type SeriesAnswer,
  type SeriesRequest,
  withDayOf,
} from "@timecalendar/client-core/events"
import type { SubjectKey } from "@timecalendar/client-core/subjects"
import { hasCopy, type MarkableClass } from "../business/classMarks"
import { browserClock } from "../business/dateHelpers"
import { movedBy, seenDateOf } from "../business/personalEvents"
import type { Task, TaskTarget } from "../business/tasks"
import {
  ACCOUNT_STORAGE_KEY,
  hasAccountSignal,
  readSignedIn,
} from "../../sync/session/accountMarker"
import { loadAccountSession } from "../../sync/session/loadAccountSession"
import type {
  NewCalendarInput,
  SavedCalendar,
  SyncedCalendar,
  WorkspacePreferences,
  WorkspaceState,
} from "../types"
import { GIVEN_KEY, readGiven } from "./givenToAccount"
import { LEGACY_STORAGE_KEY, readLegacyBlock } from "./legacyWorkspace"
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
import * as seriesEdits from "./seriesEdits"
import * as taskEdits from "./taskEdits"
import {
  ClosedCalendarError,
  EventChangedError,
  failureOf,
  NotJoinedError,
  OutdatedPageError,
  reportStoreError,
  type SaveFailure,
} from "./storeErrors"
import {
  createEmptyBackend,
  createMemoryBackend,
  readTransactionOf,
  type TableWrites,
  type WorkspaceBackend,
} from "./workspaceBackend"
import { EMPTY_WORKSPACE } from "./workspaceDefaults"
import * as edits from "./workspaceEdits"
import {
  keyOf,
  staysInBrowser,
  WORKSPACE_TABLES,
  type DateMarkRow,
  type PersonalEventRow,
  type TaskRow,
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
  type WrittenTables,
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
  dateMarks: DateMarkRow[]
  /** In no order. */
  tasks: TaskRow[]
  /**
   * Where each edit of this page put the date that it was about, the last one at the end:
   * what is open on that date goes there. They come with the rows of the edit, never after.
   */
  moves: readonly DateMove[]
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
  dateMarks: [],
  tasks: [],
  moves: [],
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

/** An edit that is being written: the screens hear of nothing until it is released. */
type Hold = {
  /** What it leaves in the tables that it changed. */
  leave: (written: WrittenTables) => void
  /**
   * The screens then have its rows and what it moved, at the same time. Null when it was
   * not saved.
   */
  release: (moves: readonly DateMove[] | null) => void
}
const none = () => {}
const NO_HOLD: Hold = { leave: none, release: none }

/** A calendar that this page opened. The screens show nothing of it at first. */
type OpenedCalendar = {
  backend: WorkspaceBackend
  /** Puts it on the screens, all at once. */
  show: () => void
  hold: () => Hold
  /** Stops following it. The database stays open until `backend.close`. */
  stop: () => void
}

/**
 * The latest that this page heard of each calendar, saved or not. Every screen
 * and every write of that workspace knows it, and no other workspace does.
 */
const heardVerdicts = new WeakMap<WorkspaceBackend, Verdicts>()
const heardOf = (backend: WorkspaceBackend) => heardVerdicts.get(backend) ?? {}

/** The workspace of this page: one, for as long as the page is open. */
let opened: Promise<OpenedCalendar> | null = null
/** The same once it is on the screens, or nothing once the page is emptied. */
let shown: OpenedCalendar | null = null
const isShown = (backend: WorkspaceBackend) => shown?.backend === backend

type AllRows = Required<WrittenTables>
type ShownTable = keyof AllRows
const SHOWN_TABLES = WORKSPACE_TABLES.filter((table) => table !== "meta")

const hasAll = (rows: Partial<AllRows>): rows is AllRows =>
  SHOWN_TABLES.every((table) => rows[table])

/** Reads the rows and follows every change; `show` lets them into the store. */
function mirror(
  backend: WorkspaceBackend,
  { skipInitial = false }: { skipInitial?: boolean } = {},
) {
  const rows: Partial<AllRows> = {}
  const stops: (() => void)[] = []
  const unread = new Set<WorkspaceTable>()
  let bootstrapping = skipInitial
  const dirtyDuringBootstrap = new Set<ShownTable>()
  let bootstrapError: Error | null = null
  let isRead = false
  /** What the screens did not hear of yet, while `writing` edits are being written. */
  let writing = 0
  let changedTables = new Set<ShownTable>()
  let newMoves: DateMove[] = []
  /**
   * What the edit being written leaves. `watch` tells of it too, table by table and later:
   * the moves would then be on the screens before the rows. It wins once it was heard,
   * but not with a read that started before the edit left its rows.
   */
  let written: WrittenTables = {}
  /** What `written` was when the last read of each table started. */
  const knownBy = new Map<ShownTable, WrittenTables>()
  /** Without `changed`, all of it takes the place of what is on the screens. */
  const publish = (
    changed: ReadonlySet<ShownTable> | null,
    others: Partial<WorkspaceStore> = {},
    moves: readonly DateMove[] = [],
  ) => {
    if (!hasAll(rows)) return
    const { calendars, subjects, classMarks, timetables } = rows
    const all = changed === null
    setState((state) => {
      const next: Partial<WorkspaceStore> = {
        ...others,
        ...(moves.length > 0 && { moves: [...state.moves, ...moves] }),
        status: "ready",
        readFailed: unread.size > 0,
      }
      if (all || changed.has("calendars"))
        next.calendars = withVerdicts(
          toSavedCalendars(calendars),
          heardOf(backend),
        )
      if (all || changed.has("subjects"))
        next.subjects = toSubjectRules(subjects)
      if (all || changed.has("subjects"))
        next.hiddenSubjects = toHiddenSubjects(subjects)
      if (all || changed.has("classMarks")) next.classMarks = classMarks
      if (all || changed.has("subjects") || changed.has("classMarks"))
        next.examOverrides = toExamOverrides(subjects, classMarks)
      if (all || changed.has("personalEvents"))
        next.personalEvents = rows.personalEvents
      if (all || changed.has("dateMarks")) next.dateMarks = rows.dateMarks
      if (all || changed.has("tasks")) next.tasks = rows.tasks
      if (all || changed.has("timetables"))
        next.eventCache = mergeTimetables(
          timetables,
          all ? {} : state.eventCache,
          next.calendars ?? state.calendars,
        )
      return next
    })
  }
  const publishNew = () => {
    if (!isRead || writing > 0) return
    if (changedTables.size === 0 && newMoves.length === 0) return
    const [changed, moves] = [changedTables, newMoves]
    changedTables = new Set()
    newMoves = []
    publish(changed, {}, moves)
  }
  let resolveLoaded!: (hasCalendars: boolean) => void
  /** Once everything is read: whether there is a calendar. */
  const loaded = new Promise<boolean>((resolve, reject) => {
    resolveLoaded = resolve
    for (const table of SHOWN_TABLES)
      stops.push(
        backend.watch(
          table,
          (next) => {
            if (bootstrapping) {
              dirtyDuringBootstrap.add(table)
              return
            }
            Object.assign(rows, { [table]: next })
            if (knownBy.get(table) === written) delete written[table]
            unread.delete(table)
            if (isRead) changedTables.add(table)
            publishNew()
            if (hasAll(rows)) resolve(rows.calendars.length > 0)
          },
          (error) => {
            if (bootstrapping) bootstrapError = error
            reject(error)
            // The first read has its own answer to a failure, and an outdated
            // page is expected to stop reading.
            if (!isRead || getState().outdated) return
            unread.add(table)
            setState({ readFailed: true })
            reportStoreError(`read ${table}`, error)
          },
          () => {
            if (bootstrapping) dirtyDuringBootstrap.add(table)
            knownBy.set(table, written)
          },
          skipInitial ? { skipInitial: true } : undefined,
        ),
      )
  })
  // Nobody waits for a view of a page that is empty.
  loaded.catch(() => undefined)
  return {
    loaded,
    takeDirty: (): ShownTable[] => {
      const dirty = [...dirtyDuringBootstrap]
      dirtyDuringBootstrap.clear()
      return dirty
    },
    seed: (initialRows: AllRows) => {
      bootstrapping = false
      Object.assign(rows, initialRows)
      if (!bootstrapError) resolveLoaded(initialRows.calendars.length > 0)
    },
    show: (others: Partial<WorkspaceStore>) => {
      isRead = true
      publish(null, others)
    },
    hold: (): Hold => {
      writing += 1
      return {
        leave: (left) => {
          written = left
        },
        release: (moves) => {
          writing -= 1
          if (moves) {
            Object.assign(rows, written)
            for (const table of SHOWN_TABLES)
              if (written[table]) changedTables.add(table)
            newMoves.push(...moves)
          }
          written = {}
          publishNew()
        },
      }
    },
    stop: () => {
      // An edit can still be under way.
      isRead = false
      stops.forEach((stop) => stop())
    },
  }
}

type WriteOptions = {
  tables?: readonly WorkspaceTable[]
  skipSelfWatch?: readonly WorkspaceTable[]
}

/**
 * The write of every edit, refresh and import; refused on an outdated page.
 * When the storage is full, all of it is tried again without the timetables that
 * the server can send again. Those of missing calendars are never given up.
 */
async function write<R>(
  backend: WorkspaceBackend,
  work: WorkspaceWork<R>,
  onWritten?: Hold["leave"],
  options?: WriteOptions,
) {
  if (getState().outdated) throw new OutdatedPageError()
  const attempt = (withTimetables: boolean) =>
    writeWorkspace(backend, work, {
      withTimetables,
      verdicts: () => heardOf(backend),
      // What the screens show is of one workspace, and says nothing of another.
      held: () => (isShown(backend) ? getState().eventCache : {}),
      onWritten,
      tables: options?.tables,
      skipSelfWatch: options?.skipSelfWatch,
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

type GivenStatus =
  | { status: "given" }
  | { status: "absent" }
  | { status: "unreadable"; error: unknown }

/**
 * Reads only `meta` to check account handoff without opening an 8-table RW
 * transaction. Distinguishes an unreadable marker from an absent one so a
 * failed metadata read can never expose a handed-over local calendar.
 */
const readGivenOnce = async (
  backend: WorkspaceBackend,
): Promise<GivenStatus> => {
  try {
    const given = await readTransactionOf(backend, ["meta"], readGiven)
    return given ? { status: "given" } : { status: "absent" }
  } catch (error) {
    return { status: "unreadable", error }
  }
}

/** Imports what the old block holds; resolves to why it could not. */
async function importOldBlock(backend: WorkspaceBackend) {
  if (readLegacyBlock() === null) {
    const given = await readGivenOnce(backend)
    if (given.status === "given")
      return {
        error: new ClosedCalendarError(),
        importFailed: false,
        unreadable: false,
      }
    if (given.status === "unreadable")
      return { error: given.error, importFailed: false, unreadable: true }
    return { error: null, importFailed: false, unreadable: false }
  }
  try {
    const { isBlockMissing } = await write(backend, () => Promise.resolve())
    return { error: null, importFailed: isBlockMissing, unreadable: false }
  } catch (error) {
    if (error instanceof ClosedCalendarError) {
      return { error, importFailed: false, unreadable: false }
    }
    // If the failure also prevented reading `meta` (or `meta` records a handoff),
    // never publish a potentially handed-over local calendar.
    const given = await readGivenOnce(backend)
    if (given.status === "given") {
      return {
        error: new ClosedCalendarError(),
        importFailed: false,
        unreadable: false,
      }
    }
    if (given.status === "unreadable") {
      return { error: given.error, importFailed: false, unreadable: true }
    }
    // An outdated page already asks to be reloaded, which imports again.
    const importFailed = failureOf(error) !== "outdated"
    if (importFailed) reportStoreError("import", error)
    return { error, importFailed, unreadable: false }
  }
}

export const markOutdated = () => setState({ outdated: true })

/** The workspace of this browser without an account. */
export async function openOwnBackend(): Promise<WorkspaceBackend> {
  try {
    return await openLocalDatabase(markOutdated)
  } catch (error) {
    reportStoreError("open", error)
    return { ...createMemoryBackend(), storage: "blocked" }
  }
}

/**
 * What an account can have to do with. When the browser cannot read which account
 * it keeps, never the calendar of before in its place: the page stays in loading,
 * and offers to reload.
 */
async function openFirst() {
  try {
    const { openShown } = await loadAccountSession()
    return await openShown()
  } catch (error) {
    reportStoreError("open account", error)
    return createEmptyBackend()
  }
}

/** Without an account here and nobody signed in, no code of it is loaded. */
const openBackend = () =>
  hasAccountSignal() || readSignedIn() ? openFirst() : openOwnBackend()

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

/**
 * Compares this page with the account of this browser. The calendar of before an
 * account only stops taking edits: it is closed, and the student can still read it.
 */
async function checkAccount(backend: WorkspaceBackend) {
  if (backend.account) return backend.account.check()
  const given = await readTransactionOf(backend, ["meta"], readGiven).catch(
    () => null,
  )
  if (given && isShown(backend)) markOutdated()
}

/** Follows the other pages of this browser. */
function follow(backend: WorkspaceBackend) {
  const check = () => {
    if (backend.account || hasAccountSignal()) void checkAccount(backend)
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
  window.addEventListener("focus", check)
  document.addEventListener("visibilitychange", check)
  check()
  return () => {
    stops.forEach((stop) => stop())
    window.removeEventListener("pageshow", check)
    window.removeEventListener("focus", check)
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
  // Fast path on cold load: when no legacy localStorage block exists, avoid an
  // unconditional 8-table "rw" lock and bootstrap all 7 tables + meta in one
  // single "readonly" transaction. Watchers are subscribed BEFORE taking the
  // snapshot so any concurrent cross-tab edit is recorded and re-read before
  // publishing.
  if (readLegacyBlock() === null) {
    const view = mirror(backend, { skipInitial: true })
    let bootstrap: { given: unknown; rows: AllRows } | null = null
    try {
      bootstrap = await readTransactionOf(
        backend,
        WORKSPACE_TABLES,
        async (tables) => {
          const [
            meta,
            calendars,
            subjects,
            classMarks,
            personalEvents,
            dateMarks,
            tasks,
            timetables,
          ] = await Promise.all([
            tables.all("meta"),
            tables.all("calendars"),
            tables.all("subjects"),
            tables.all("classMarks"),
            tables.all("personalEvents"),
            tables.all("dateMarks"),
            tables.all("tasks"),
            tables.all("timetables"),
          ])
          return {
            given: meta.find(({ key }) => key === GIVEN_KEY)?.value ?? null,
            rows: {
              calendars,
              subjects,
              classMarks,
              personalEvents,
              dateMarks,
              tasks,
              timetables,
            },
          }
        },
      )
      let dirty = view.takeDirty()
      while (dirty.length > 0) {
        const rereadTables = dirty
        const fresh = await readTransactionOf(
          backend,
          ["meta", ...rereadTables],
          async (tables) => {
            const [meta, ...tableRows] = await Promise.all([
              tables.all("meta"),
              ...rereadTables.map((table) => tables.all(table)),
            ])
            return { meta, tableRows }
          },
        )
        bootstrap.given =
          fresh.meta.find(({ key }) => key === GIVEN_KEY)?.value ?? null
        rereadTables.forEach((table, i) => {
          Object.assign(bootstrap!.rows, { [table]: fresh.tableRows[i] })
        })
        dirty = view.takeDirty()
      }
    } catch {
      view.stop()
      bootstrap = null
    }
    if (bootstrap) {
      if (bootstrap.given) {
        view.stop()
        unfollow()
        backend.close()
        return read(await openFirst())
      }
      const needsLegacyWrite =
        readLegacyBlock() !== null ||
        bootstrap.rows.classMarks.some((mark) => !hasCopy(mark))
      if (!needsLegacyWrite) {
        const flags: Read["flags"] = {
          storage: backend.storage ?? "saved",
          importFailed: false,
        }
        view.seed(bootstrap.rows)
        try {
          await view.loaded
          return { backend, view, flags, unfollow }
        } catch (readError) {
          reportStoreError("read", readError)
          view.stop()
          return { backend, view: null, flags, unfollow }
        }
      }
      view.stop()
    }
  }
  const { error, importFailed, unreadable } = await importOldBlock(backend)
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
  if (unreadable) {
    if (failureOf(error) !== "outdated") reportStoreError("read", error)
    return { backend, view: null, flags, unfollow }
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
    hold: () => view?.hold() ?? NO_HOLD,
    stop: () => {
      unfollowOthers()
      unfollow?.()
      view?.stop()
    },
  }
}

function close({ stop, backend }: OpenedCalendar) {
  stop()
  backend.close()
}

/** A page shows one calendar in its whole life: a second one throws. */
function show(calendar: OpenedCalendar) {
  if (shown) throw new Error("This page already shows a calendar")
  shown = calendar
  calendar.show()
  return calendar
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
    for (;;) {
      const signedIn = readSignedIn()?.signIn
      const calendar = await prepare(await open())
      // Nothing was shown yet: somebody else is there now, so it starts again.
      if (readSignedIn()?.signIn === signedIn) return show(calendar)
      close(calendar)
    }
  })()
  return opened
}

/** Takes everything off the screens at once, for as long as this page is open. */
export function emptyWorkspace() {
  if (shown) close(shown)
  shown = {
    backend: createEmptyBackend(),
    show: none,
    hold: () => NO_HOLD,
    stop: none,
  }
  opened = Promise.resolve(shown)
  const { outdated } = getState()
  setState({ ...INITIAL, outdated, preferences: readPreferences() })
}

/** Closes the workspace and empties the store (tests). */
export async function closeWorkspace() {
  await opened?.catch(() => null)
  if (shown) close(shown)
  shown = null
  opened = null
  lastEdit = Promise.resolve()
  setState(INITIAL, true)
}

/** Whether it marks a class that no account can know. */
const staysHere = (change: ItemChange) =>
  change.table === "classMarks" &&
  change.type === "set" &&
  staysInBrowser(change.key) &&
  Object.values(change.after).some((value) => (value ?? null) !== null)

/** An edit that is saved, and how to take that edit alone back, once. */
export type SavedEdit<R> = { value: R; undo: () => Promise<void> }

/**
 * Saves `takeBack` once: played again, it would take back what the student did
 * since. When nothing was saved, it can be played again. Resolves to whether
 * this call took the edit back.
 */
const takeBackOnce = (takeBack: WorkspaceWork<unknown>) => {
  let isPlayed = false
  return async (): Promise<boolean> => {
    if (isPlayed) return false
    isPlayed = true
    let saved = null
    try {
      saved = await saveEdit(takeBack)
    } finally {
      isPlayed = saved !== null
    }
    return isPlayed
  }
}

const undoOnce = (takeBack: WorkspaceWork<unknown>) => {
  const play = takeBackOnce(takeBack)
  return async () => {
    await play()
  }
}

/** The edits of the student are written one after the other, in their order. */
let lastEdit: Promise<unknown> = Promise.resolve()

/**
 * Saves a student's edit. Every write of the screens goes through here.
 * Resolves to null when it could not be saved: the student is then told, and
 * the screens keep showing what is really saved. Refused on an emptied page.
 */
export function saveEdit<R>(
  work: WorkspaceWork<R>,
  options?: WriteOptions,
): Promise<SavedEdit<R> | null> {
  const saving = lastEdit.then(() => saveNow(work, options))
  lastEdit = saving.catch(() => undefined)
  return saving
}

/**
 * Where a date is now, that the student saw when `heard` moves were known. An edit that was
 * still being written then can have put it elsewhere. Null when it deleted the date.
 */
const whereNow = (seen: SeenDate, heard: number) =>
  movedBy(seen, getState().moves.slice(heard))

/** Saves an edit of a date from where it is once the edits before are written. */
function saveOnDate<R>(
  seen: SeenDate,
  workOn: (now: SeenDate) => WorkspaceWork<R>,
  heard = getState().moves.length,
) {
  return saveEdit(async (tx) => {
    const now = whereNow(seen, heard)
    if (!now) throw new EventChangedError()
    return workOn(now)(tx)
  })
}

async function saveNow<R>(
  work: WorkspaceWork<R>,
  options?: WriteOptions,
): Promise<SavedEdit<R> | null> {
  const calendar = await openWorkspace()
  const { backend } = calendar
  const { leave, release } = calendar.hold()
  let moves: readonly DateMove[] | null = null
  try {
    if (!isShown(backend)) throw new ClosedCalendarError()
    const written = await write(backend, work, leave, options)
    const { value, changes } = written
    moves = written.moves
    if (backend.account && changes.some(staysHere)) setState({ keptHere: {} })
    return { value, undo: undoOnce(undoWork(changes)) }
  } catch (error) {
    if (
      error instanceof edits.CalendarLimitError ||
      error instanceof edits.CalendarChangedError
    )
      throw error
    if (error instanceof ClosedCalendarError) void checkAccount(backend)
    // A database that this page closed says that it failed.
    const reason = isShown(backend) ? failureOf(error) : "outdated"
    if (reason !== "outdated") reportStoreError("edit", error)
    setState({ failure: { reason } })
    return null
  } finally {
    release(moves)
  }
}

/** Refuses, and says so, an edit that would reach the server and not this page. */
function refuseWhenOutdated(): boolean {
  const isOutdated = getState().outdated || shown?.backend.isEmpty === true
  if (isOutdated) setState({ failure: { reason: "outdated" } })
  return isOutdated
}

/** Saves a refresh. Even when that fails, this page shows what it says. */
async function applySyncResults(
  results: readonly SyncedCalendar[],
  syncedAt: string,
  /** The tokens of the calendars that the server no longer has. */
  missing: readonly string[] = [],
): Promise<boolean> {
  const { backend } = await openWorkspace()
  if (backend.isEmpty) return false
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
      undefined,
      { skipSelfWatch: ["timetables"] },
    )
    const heldDirectly = !withTimetables || !backend.account
    if (isShown(backend) && heldDirectly) hold(value.news, syncedAt)
    if (!value.applied || !isShown(backend)) return false
    if (heldDirectly) {
      const { eventCache } = getState()
      return results.every(
        ({ calendar }) => eventCache[calendar.token]?.syncedAt === syncedAt,
      )
    }
    return true
  } catch (error) {
    if (isShown(backend)) hold(newsOf(refresh, getState().calendars), syncedAt)
    const isExpected =
      error instanceof NotJoinedError || failureOf(error) === "outdated"
    if (!isExpected) reportStoreError("refresh", error)
    return false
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
  const { eventCache } = getState()
  const saved = await saveEdit(replaceCalendar(seen, input, synced, eventCache))
  if (!saved) return null
  const { calendar: value, undo } = saved.value
  return { value, undo: undo && undoOnce(undo) }
}

/** The request about its date where it is now, with the day that the form then shows. */
function requestNow(request: SeriesRequest, now: SeenDate): SeriesRequest {
  const { edit } = request
  if (edit.do !== "change") return { ...request, ...now }
  const form = withDayOf(edit.form, now.shownAt, browserClock)
  return { ...now, edit: { ...edit, form } }
}

/** How many moves were known when the first question about an edit was asked for. */
const askedWhen = new WeakMap<AskedQuestion, number>()

/** What to ask about an edit. Its value is null when the edit cannot be written. */
async function askSeries(request: SeriesRequest) {
  const { length } = getState().moves
  const saved = await saveOnDate(request, (now) =>
    seriesEdits.askSeries(requestNow(request, now)),
  )
  if (saved?.value) askedWhen.set(saved.value, length)
  return saved
}

/**
 * Writes an edit of one date of a series, the following ones or all of them. Says what to
 * ask again when the series changed since the question.
 */
async function editSeries(
  request: SeriesRequest,
  asked: AskedQuestion,
  answer: SeriesAnswer,
) {
  const heard = askedWhen.get(asked) ?? getState().moves.length
  const saved = await saveOnDate(
    request,
    (now) => seriesEdits.editSeries(requestNow(request, now), asked, answer),
    heard,
  )
  if (!saved) return null
  const result = saved.value
  if (result.status === "changed") {
    // The request still says where the student saw the date first.
    if (result.asked) askedWhen.set(result.asked, heard)
    return result
  }
  return { ...result, undo: takeBackOnce(result.undo) }
}

const sayEventChanged = () => setState({ failure: { reason: "eventChanged" } })

/**
 * Adds an event of the student's own. Its undo is refused when it changed since. `lost` is
 * the event that is added again: refused, with a message, while something of it shows.
 */
async function addPersonalEvent(
  fields: edits.NewEventFields,
  lost: seriesEdits.LostEvent | null = null,
): Promise<SavedEdit<string> | null> {
  const add = async <R>(work: WorkspaceWork<R>) => {
    const saved = await saveEdit<R | null>(
      lost ? seriesEdits.whenGone(lost, work) : work,
    )
    if (saved?.value === null) sayEventChanged()
    return saved
  }
  if (!fields.repeat) {
    const saved = await add(edits.addPersonalEvent(fields))
    return saved?.value ? { value: saved.value, undo: saved.undo } : null
  }
  const saved = await add(seriesEdits.addSeries(fields))
  return saved?.value
    ? { value: saved.value.id, undo: undoOnce(saved.value.undo) }
    : null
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
  /** Refuses, and says so, before an edit that reaches the server first. */
  refuseWhenOutdated,
  renameCalendar: (id: string, name: string) =>
    saveEdit(edits.renameCalendar(id, name), { tables: ["calendars"] }),
  toggleCalendar: (id: string) =>
    saveEdit(edits.toggleCalendar(id), { tables: ["calendars"] }),
  recolorCalendar: (id: string, color: string) =>
    saveEdit(edits.recolorCalendar(id, color), { tables: ["calendars"] }),
  removeCalendar: (id: string, seenToken?: string) =>
    saveEdit(edits.removeCalendar(id, seenToken)),
  applySyncResults,
  setPreferences: (patch: Partial<WorkspacePreferences>) => {
    const preferences = { ...getState().preferences, ...patch }
    setState({ preferences })
    if (!shown?.backend.account?.leavesNoTrace) savePreferences(preferences)
  },
  saveSubject: (input: edits.SaveSubjectInput) =>
    saveEdit(edits.saveSubject(input)),
  resetSubject: (key: SubjectKey) =>
    saveEdit(edits.resetSubject(key), { tables: ["subjects"] }),
  resetAllSubjects: () =>
    saveEdit(edits.resetAllSubjects, { tables: ["subjects"] }),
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
  showSubject: (key: SubjectKey) =>
    saveEdit(edits.showSubject(key), { tables: ["subjects"] }),
  addPersonalEvent,
  changePersonalEvent: (id: string, changes: Partial<EventFields>) =>
    saveEdit(edits.changePersonalEvent(id, changes), {
      tables: ["personalEvents"],
    }),
  /** Its value is false when the event is no longer the one that the student saw. */
  changeOnce: (seen: SeenDate, changes: Partial<EventFields>) =>
    saveEdit(seriesEdits.changeOnce(seen, changes)),
  /** It stays when it is no longer as the student saw it. */
  removePersonalEvent: (id: string, seen?: edits.SeenEvent) => {
    if (!seen) return saveEdit(edits.removePersonalEvent(id))
    const { shownAt, tasks } = seen
    return saveOnDate({ event: id, isOnce: true, shownAt, name: null }, (now) =>
      edits.removePersonalEvent(now.event, { shownAt: now.shownAt, tasks }),
    )
  },
  askSeries,
  editSeries,
  /** An edit was not written: its event is no longer what the student saw. */
  sayEventChanged,
  /** Its value is false when no copy can be made of this class. */
  addTask: (
    target: TaskTarget,
    text: string,
    /** Where it was typed, when it was left there and not submitted. */
    on?: SeenDate,
    /** The id of the task, for who must know it before it is saved. */
    id?: string,
  ) => {
    const { eventCache } = getState()
    const { personalId } = target
    const add = (now?: SeenDate) =>
      taskEdits.addTask(target, text, eventCache, now, id)
    return personalId === undefined
      ? saveEdit(add())
      : saveOnDate(on ?? seenDateOf(personalId, target), add)
  },
  /** `on` is where the task shows, for one of an event of the student. */
  saveTaskText: (
    task: Task,
    text: string,
    again?: string,
    on?: SeenDate | null,
  ) => {
    const { length } = getState().moves
    return saveEdit((tx) => {
      const now = on ? whereNow(on, length) : null
      return taskEdits.saveTaskText(task, text, again, now)(tx)
    })
  },
  setTaskDone: (id: string, done: boolean) =>
    saveEdit(taskEdits.setTaskDone(id, done), { tables: ["tasks"] }),
  moveTask: (target: TaskTarget, id: string, direction: "down" | "up") =>
    saveEdit(taskEdits.moveTask(target, id, direction, getState().eventCache)),
  attachTask: (id: string, target: TaskTarget) =>
    saveEdit(taskEdits.attachTask(id, target, getState().eventCache)),
  removeTask: (id: string) =>
    saveEdit(taskEdits.removeTask(id), { tables: ["tasks"] }),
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
