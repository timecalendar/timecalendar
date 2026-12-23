import { closeWorkspace, openWorkspace } from "../store/calendarStore"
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
