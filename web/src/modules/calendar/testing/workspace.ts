import { matchMarks } from "../business/classMarks"
import {
  applyWorkspaceOverrides,
  mergeVisibleEvents,
} from "../business/workspaceEvents"
import {
  closeWorkspace,
  openWorkspace,
  useWorkspaceStore,
} from "../store/calendarStore"
import {
  createMemoryBackend,
  type WorkspaceBackend,
} from "../store/workspaceBackend"
import type { CalendarEventData, SyncedCalendar } from "../types"

/**
 * Opens an empty workspace for one test. Writing to the returned backend is
 * what another tab does.
 */
export async function openTestWorkspace(
  backend: WorkspaceBackend = createMemoryBackend(),
) {
  await closeWorkspace()
  localStorage.clear()
  await openWorkspace(() => Promise.resolve(backend))
  return backend
}

/** The classes of the visible calendars with the student's changes, hidden too. */
export const readEvents = () => {
  const { calendars, eventCache, subjects, examOverrides, classMarks } =
    useWorkspaceStore.getState()
  const { marksOf } = matchMarks(classMarks, calendars, eventCache)
  return applyWorkspaceOverrides(
    mergeVisibleEvents(
      calendars,
      ({ token }) => eventCache[token]?.events ?? [],
    ),
    subjects,
    examOverrides,
    (event) => marksOf(event)?.exam,
  )
}

export const makeEventData = (
  overrides: Partial<CalendarEventData> = {},
): CalendarEventData => ({
  uid: "evt-1",
  title: "Réseaux",
  start: "2026-12-14T08:30:00.000Z",
  end: "2026-12-14T10:30:00.000Z",
  allDay: false,
  type: "cm",
  color: "#0EA5E9",
  location: "Amphi B",
  description: null,
  teachers: [],
  tags: [],
  canceled: false,
  ...overrides,
})

export const makeSynced = (
  token: string,
  name: string,
  events: CalendarEventData[] = [],
): SyncedCalendar => ({
  calendar: {
    id: `srv-${token}`,
    token,
    name,
    schoolId: null,
    schoolName: null,
    lastUpdatedAt: null,
  },
  events,
})
