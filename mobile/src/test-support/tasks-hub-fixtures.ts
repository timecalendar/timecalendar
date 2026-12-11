import type { CalendarEvent } from "@/features/calendar/data"
import type { ChecklistItem } from "@/features/event-checklists/data"

// Shared builders for the tasks-hub tests: a timed synced event, a date-only
// event and a checklist item, each overridable field by field.

export function timedEvent(
  uid: string,
  startsAt: string,
  endsAt: string,
  overrides: Partial<Omit<CalendarEvent, "kind" | "allDay">> = {},
): CalendarEvent {
  return {
    version: 1,
    identity: { source: "synced", uid },
    id: uid,
    title: `Event ${uid}`,
    color: "#3366FF",
    location: undefined,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: "cal-1",
    ...overrides,
    kind: "timed",
    allDay: false,
    startsAt: new Date(startsAt),
    endsAt: new Date(endsAt),
  }
}

export function dateOnlyEvent(
  uid: string,
  startDay: string,
  endDay: string,
  overrides: Partial<Omit<CalendarEvent, "kind" | "allDay">> = {},
): CalendarEvent {
  return {
    version: 1,
    identity: { source: "synced", uid },
    id: uid,
    title: `Event ${uid}`,
    color: "#3366FF",
    location: undefined,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: "cal-1",
    ...overrides,
    kind: "date-only",
    allDay: true,
    startDay,
    endDay,
    startsAt: new Date(`${startDay}T00:00:00Z`),
    endsAt: new Date(`${endDay}T00:00:00Z`),
  }
}

export function checklistItem(
  uuid: string,
  eventUid: string,
  overrides: Partial<ChecklistItem> = {},
): ChecklistItem {
  return {
    uuid,
    eventUid,
    content: `Task ${uuid}`,
    isChecked: false,
    order: 1,
    createdAt: undefined,
    updatedAt: undefined,
    deletedAt: undefined,
    ...overrides,
  }
}
