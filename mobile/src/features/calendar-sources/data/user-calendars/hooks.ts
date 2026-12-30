import { useSyncExternalStore } from "react"

import {
  db,
  subscribeToTableChanges,
  trackTableChanges,
  useLiveQuery,
  userCalendars,
} from "@/db"

import { rowToCalendar, type UserCalendar } from "./types"

export interface UserCalendarsSnapshot {
  calendars: UserCalendar[]
  /**
   * The read has settled: answered, OR failed (`error` set). A failed read
   * degrades to "no calendar filter" instead of holding every event snapshot
   * (Home, Calendar, Search, Tasks) in its loading state forever. A consumer
   * that ACTS on an empty list (onboarding, "import a calendar") must also
   * check `error`: a failed read is not a device holding nothing.
   */
  ready: boolean
  error?: Error | undefined
  revision: string
}

const EMPTY_CALENDARS: UserCalendar[] = []

const listeners = new Set<() => void>()
let unsubscribeTable: (() => void) | undefined
let tableRevision: (() => number) | undefined
let cachedSnapshot: UserCalendarsSnapshot | undefined
let cachedRevision: number | undefined
let notifyOnAttach = false
let revisionSeq = 0

function currentTableRevision(): number {
  tableRevision ??= trackTableChanges([userCalendars])
  return tableRevision()
}

function readUserCalendarsSnapshot(): UserCalendarsSnapshot {
  try {
    const calendars = db.select().from(userCalendars).all().map(rowToCalendar)
    revisionSeq += 1
    return {
      calendars,
      ready: true,
      error: undefined,
      revision: String(revisionSeq),
    }
  } catch (error) {
    return {
      calendars: EMPTY_CALENDARS,
      ready: true,
      error: error instanceof Error ? error : new Error(String(error)),
      revision: "error",
    }
  }
}

function getUserCalendarsSnapshot(): UserCalendarsSnapshot {
  const revision = currentTableRevision()
  if (
    cachedSnapshot === undefined ||
    (listeners.size === 0 && cachedRevision !== revision)
  ) {
    cachedSnapshot = readUserCalendarsSnapshot()
    cachedRevision = revision
  }
  return cachedSnapshot
}

function refreshUserCalendars(): void {
  const revision = currentTableRevision()
  cachedSnapshot = readUserCalendarsSnapshot()
  cachedRevision = revision
  for (const listener of [...listeners]) listener()
}

function subscribeUserCalendars(listener: () => void): () => void {
  const isFirst = listeners.size === 0
  listeners.add(listener)
  if (isFirst) {
    unsubscribeTable = subscribeToTableChanges(
      [userCalendars],
      refreshUserCalendars,
    )
    if (
      cachedSnapshot === undefined ||
      cachedRevision !== currentTableRevision()
    ) {
      refreshUserCalendars()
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
    cachedSnapshot = undefined
    cachedRevision = undefined
    notifyOnAttach = false
  }
}

function useUserCalendarsStoreSnapshot(): UserCalendarsSnapshot {
  return useSyncExternalStore(subscribeUserCalendars, getUserCalendarsSnapshot)
}

function useUserCalendarsLiveQuerySnapshot(): UserCalendarsSnapshot {
  const { data, error, updatedAt } = useLiveQuery(
    db.select().from(userCalendars),
  )
  const calendars = data.map(rowToCalendar)
  return {
    calendars,
    ready: updatedAt !== undefined || error !== undefined,
    error,
    revision: `${updatedAt?.getTime() ?? (error === undefined ? "pending" : "error")}`,
  }
}

// Share one SQLite read + table-change subscription across every mounted
// consumer (Home, Activity, Notifications, Widgets, Reminders, Onboarding),
// while keeping unit tests that mock only @/db's useLiveQuery working.
const useSharedUserCalendarsSnapshot: () => UserCalendarsSnapshot =
  typeof db?.select === "function" &&
  typeof subscribeToTableChanges === "function" &&
  typeof trackTableChanges === "function"
    ? useUserCalendarsStoreSnapshot
    : useUserCalendarsLiveQuerySnapshot

export function useUserCalendarsSnapshot(): UserCalendarsSnapshot {
  return useSharedUserCalendarsSnapshot()
}

// Reactive read over the shared user_calendars store: re-renders consumers when
// the user_calendars table changes while sharing one SQLite query and stable
// array identity across every mounted consumer.
export function useUserCalendars(): UserCalendar[] {
  return useUserCalendarsSnapshot().calendars
}

// Whether the reactive read has resolved at least once. Consumers gate a
// load-sensitive empty state on this so it does not flash (and false-announce)
// before the read arrives.
// Strictly a SUCCESSFUL read: the activity-ownership reconciliation acts on an
// observed empty set, so a failed read must never count as loaded here.
export function useUserCalendarsLoaded(): boolean {
  const { ready, error } = useUserCalendarsSnapshot()
  return ready && error === undefined
}
