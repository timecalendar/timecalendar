import {
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react"

import {
  calendarEvents,
  checklistItems,
  dateMarks,
  personalEvents,
  subscribeToTableChanges,
  userCalendars,
} from "@/db"

import { useIsCalendarShown } from "./calendar-shown"
import {
  readCalendarWindow,
  readCalendarWindowChecklists,
} from "./calendar-window-reader"
import {
  type CalendarWindowReader,
  type CalendarWindowSnapshot,
  type CalendarWindowStore,
  createCalendarWindowStore,
} from "./calendar-window-store"
import { createHiddenWork } from "./hidden-calendar"
import { createCalendarRejectionReporter } from "./rejection-diagnostics"
import type { FirstWeekday } from "./week"

const CALENDAR_TABLES = [
  calendarEvents,
  personalEvents,
  dateMarks,
  userCalendars,
]

const CHECKLIST_TABLES = [checklistItems]

const ALL_OBSERVED_TABLES = [...CALENDAR_TABLES, ...CHECKLIST_TABLES]

function subscribeToCalendarChanges(listener: () => void): () => void {
  return subscribeToTableChanges(CALENDAR_TABLES, listener)
}

function subscribeToChecklistChanges(listener: () => void): () => void {
  return subscribeToTableChanges(CHECKLIST_TABLES, listener)
}

function subscribeToAllChanges(listener: () => void): () => void {
  return subscribeToTableChanges(ALL_OBSERVED_TABLES, listener)
}

function createStore(
  reader: CalendarWindowReader,
  environment: { displayZone: string; firstWeekday: FirstWeekday },
  usesDefaultReader: boolean,
): CalendarWindowStore {
  const reporter = createCalendarRejectionReporter()
  return createCalendarWindowStore({
    reader,
    subscribeToChanges: usesDefaultReader
      ? subscribeToCalendarChanges
      : subscribeToAllChanges,
    ...(usesDefaultReader
      ? {
          subscribeToChecklistChanges,
          readChecklist: readCalendarWindowChecklists,
        }
      : {}),
    later: createHiddenWork(),
    displayZone: environment.displayZone,
    firstWeekday: environment.firstWeekday,
    onRejectedRows: (revision, counts) => reporter.report(revision, counts),
  })
}

/**
 * The Calendar screen's window store, connected to database changes while
 * mounted. A different reader starts a new store.
 */
export function useCalendarWindow(environment: {
  displayZone: string
  firstWeekday: FirstWeekday
  reader?: CalendarWindowReader | undefined
}): { store: CalendarWindowStore; snapshot: CalendarWindowSnapshot } {
  const usesDefaultReader = environment.reader === undefined
  const reader = environment.reader ?? readCalendarWindow
  const [owned, setOwned] = useState(() => ({
    reader,
    store: createStore(reader, environment, usesDefaultReader),
  }))
  let store = owned.store
  if (owned.reader !== reader) {
    store = createStore(reader, environment, usesDefaultReader)
    setOwned({ reader, store })
  }
  useEffect(() => store.connect(), [store])
  const { displayZone, firstWeekday } = environment
  useEffect(() => {
    store.configure({ displayZone, firstWeekday })
  }, [store, displayZone, firstWeekday])
  // In the draw that shows Calendar, not in an effect after it: a link changes the tab with
  // this draw, and the old week would be on screen until the next.
  const isShown = useIsCalendarShown()
  const snapshot = useSyncExternalStore(
    store.subscribe,
    isShown ? store.getShownSnapshot : store.getSnapshot,
  )
  useLayoutEffect(() => store.setShown(isShown), [store, isShown])
  return { store, snapshot }
}
