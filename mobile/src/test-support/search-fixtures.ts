import type { PersonalEventRow } from "@/features/personal-events/data"
import type {
  SearchSources,
  SearchTask,
  SyncedEventRow,
} from "@/features/search/data"
import {
  buildSubjectOverride,
  type SubjectOverrideInput,
  type SubjectOverrideMap,
  toSubjectOverrideMap,
} from "@/features/subject-customization/data"

// Row builders shared by the search feature tests.

export function syncedRow(
  overrides: Partial<SyncedEventRow> = {},
): SyncedEventRow {
  return {
    uid: "sync-1",
    title: "Mathématiques",
    color: "#112233",
    groupColor: "#112233",
    startsAt: "2026-12-14T08:00:00.000Z",
    endsAt: "2026-12-14T10:00:00.000Z",
    exportedAt: "2026-12-01T08:00:00.000Z",
    location: "Amphi B12",
    description: null,
    allDay: false,
    teachers: '["Mme Dupré"]',
    tags: "[]",
    fields: null,
    type: "cm",
    userCalendarId: "cal-1",
    ...overrides,
  }
}

export function personalRow(
  overrides: Partial<PersonalEventRow> = {},
): PersonalEventRow {
  return {
    uid: "personal-1",
    title: "Révisions",
    color: "#334455",
    startsAt: "2026-12-15T16:00:00.000Z",
    endsAt: "2026-12-15T18:00:00.000Z",
    exportedAt: "2026-12-01T08:00:00.000Z",
    location: null,
    description: null,
    exam: null,
    fieldStates: null,
    repeat: null,
    partOf: null,
    ...overrides,
  }
}

type TaskOfEvent = SearchTask & { eventUid: string }

export function checklistRow(
  overrides: Partial<TaskOfEvent> = {},
): TaskOfEvent {
  return {
    eventUid: "sync-1",
    content: "Apporter la blouse",
    isChecked: false,
    ...overrides,
  }
}

/** The tasks of each event, as `useTasks` gives them for events that do not repeat. */
export function tasksOfEvents(
  rows: readonly TaskOfEvent[],
): Map<string, { item: TaskOfEvent }[]> {
  const byEvent = new Map<string, { item: TaskOfEvent }[]>()
  for (const item of rows)
    byEvent.set(item.eventUid, [
      ...(byEvent.get(item.eventUid) ?? []),
      { item },
    ])
  return byEvent
}

export type SourcesInput = Partial<SearchSources> & {
  checklistRows?: readonly TaskOfEvent[]
}

export function sources({
  checklistRows = [],
  ...overrides
}: SourcesInput = {}): SearchSources {
  return {
    syncedRows: [],
    personalRows: [],
    taskRows: [],
    tasksByDate: tasksOfEvents(checklistRows),
    hidden: { uidHiddenEvents: [], namedHiddenEvents: [] },
    visibleCalendarIds: new Set(["cal-1"]),
    subjects: new Map(),
    ...overrides,
  }
}

/** A subject override map, built the way the editor persists overrides. */
export function subjectOverrides(
  ...inputs: SubjectOverrideInput[]
): SubjectOverrideMap {
  return toSubjectOverrideMap(
    inputs.flatMap((input) => {
      const override = buildSubjectOverride(input, new Date(0))
      return override === null ? [] : [override]
    }),
  )
}
