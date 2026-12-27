import {
  type ExamOverridesInput,
  toExamOverridesLookup,
} from "@timecalendar/client-core/exams"

import type { calendarEvents } from "@/db"
import {
  type CalendarEvent,
  decodePersonalEventRows,
  decodeSyncedEventRows,
  type EventDate,
  eventKey,
  isVisibleCalendarEvent,
} from "@/features/calendar/data"
import type { ChecklistItem } from "@/features/event-checklists/data"
import type {
  EventSeries,
  PersonalEventRow,
} from "@/features/personal-events/data"
import {
  applySubjectOverride,
  subjectDisplayTitle,
  type SubjectOverrideMap,
} from "@/features/subject-customization/data"

import { isExamEvent } from "./exam"
import { type FoldedText, foldText } from "./fold"

export type SyncedEventRow = typeof calendarEvents.$inferSelect
export type SearchTask = Pick<ChecklistItem, "content" | "isChecked">

export interface SearchChecklistItem {
  content: string
  checked: boolean
  folded: FoldedText
}

/** The searchable fields of a document, each folded once at build time. */
export type SearchField =
  | "title"
  | "originalTitle"
  | "location"
  | "teachers"
  | "tags"
  | "description"
  | "note"

/**
 * One searchable event, decoded and pre-folded once per data change so a
 * keystroke only scans folded strings (no decoding, no JSON, no SQL).
 */
export interface SearchDocument extends EventDate {
  source: CalendarEvent["identity"]["source"]
  /** The title the calendar shows: a subject override's emoji + custom name. */
  title: string | undefined
  /**
   * Validated `#RRGGBB` event color, the subject override's when customized
   * (user data, not a theme token).
   */
  color: string
  allDay: boolean
  startsAt: Date
  endsAt: Date
  /**
   * The exclusive floating end day (`YYYY-MM-DD`) of a date-only event, so
   * "upcoming" is judged on the display zone's civil day, not UTC midnight.
   */
  endDay?: string | undefined
  /**
   * The display text of each searchable field, `undefined` when empty.
   * `originalTitle` is the feed title of a renamed subject ("INF3042_TD"), so
   * the course code still finds it; `note` is the subject's private note.
   */
  fields: Readonly<Record<SearchField, string | undefined>>
  folded: Readonly<Partial<Record<SearchField, FoldedText>>>
  isExam: boolean
  checklist: readonly SearchChecklistItem[]
  /** Unchecked checklist items: the "With tasks" filter. */
  openTaskCount: number
  /** Its rule stands on the line of an event that repeats. */
  series?: EventSeries | undefined
  /**
   * The series has its line at another date, and this one is only there for its tasks: a
   * match on the title alone does not show it.
   */
  isForTasks: boolean
}

export interface HiddenEventsInput {
  uidHiddenEvents: readonly string[]
  namedHiddenEvents: readonly string[]
}

export interface SearchSources {
  syncedRows: readonly SyncedEventRow[]
  personalRows: readonly PersonalEventRow[]
  /** The dates of a series that can have tasks, also those that are in `personalRows`. */
  taskRows: readonly PersonalEventRow[]
  /** The tasks that each date shows, in order, by its `eventKey`. */
  tasksByDate: ReadonlyMap<string, readonly { item: SearchTask }[]>
  hidden: HiddenEventsInput
  /** `user_calendars.id` of every calendar the user keeps visible. */
  visibleCalendarIds: ReadonlySet<string>
  /** The student's subject overrides, keyed by normalized feed title. */
  subjects: SubjectOverrideMap
  /** Optional local tri-state exam overrides (occurrence and subject scope). */
  examOverrides?: ExamOverridesInput | undefined
}

function joined(values: readonly string[]): string | undefined {
  return values.length > 0 ? values.join(", ") : undefined
}

function collapseWhitespace(value: string | undefined): string | undefined {
  const collapsed = value?.replace(/\s+/g, " ").trim()
  return collapsed === undefined || collapsed.length === 0
    ? undefined
    : collapsed
}

/**
 * Whether the user can see this event in the calendar: the calendar's own
 * visibility rule (isVisibleCalendarEvent), evaluated on the feed event before
 * any subject override renames it.
 */
export function isSearchable(
  event: CalendarEvent,
  hiddenUids: ReadonlySet<string>,
  hiddenNames: ReadonlySet<string>,
  visibleCalendarIds: ReadonlySet<string>,
): boolean {
  return isVisibleCalendarEvent(event, {
    hiddenUids,
    hiddenNames,
    visibleCalendarIds,
  })
}

/**
 * What the calendar shows for this event: a SYNCED event takes its subject
 * override (emoji + custom name, custom color, note); a personal event is the
 * student's own and keeps its own title and color, as in the calendar.
 */
interface PresentedSubject {
  title: string | undefined
  color: string
  customTitle?: string | undefined
  note?: string | undefined
  original: string | undefined
}

function presentSubject(
  event: CalendarEvent,
  subjects: SubjectOverrideMap,
): PresentedSubject {
  const feed = { title: event.title, color: event.color, original: undefined }
  if (event.identity.source !== "synced" || subjects.size === 0) return feed
  const subject = applySubjectOverride(event, subjects)
  if (!subject.isCustomized) return feed
  const title = subjectDisplayTitle(subject)
  return {
    title,
    color: subject.color,
    customTitle: subject.title,
    note: subject.note,
    // Only searchable separately when it differs from what is displayed.
    original: subject.originalTitle === title ? undefined : event.title,
  }
}

function foldFields(
  fields: Record<SearchField, string | undefined>,
): Partial<Record<SearchField, FoldedText>> {
  const folded: Partial<Record<SearchField, FoldedText>> = {}
  for (const field of Object.keys(fields) as SearchField[]) {
    const value = fields[field]
    if (value !== undefined) folded[field] = foldText(value)
  }
  return folded
}

/** Decode, filter and pre-fold every searchable event. Pure. */
export function buildSearchDocuments(sources: SearchSources): SearchDocument[] {
  const types = new Map<string, string>()
  for (const row of sources.syncedRows) types.set(row.uid, row.type)
  const hiddenUids = new Set(sources.hidden.uidHiddenEvents)
  const hiddenNames = new Set(sources.hidden.namedHiddenEvents)
  const examOverrides =
    sources.examOverrides === undefined
      ? undefined
      : toExamOverridesLookup(sources.examOverrides)
  const { tasksByDate } = sources
  const personal = decodePersonalEventRows(sources.personalRows).accepted
  const lines = new Set(personal.map(({ identity }) => eventKey(identity)))
  const others = decodePersonalEventRows(sources.taskRows).accepted.filter(
    ({ identity }) =>
      tasksByDate.has(eventKey(identity)) && !lines.has(eventKey(identity)),
  )
  const events = [
    ...decodeSyncedEventRows(sources.syncedRows).accepted,
    ...personal,
    ...others,
  ]
  const forTasks = new Set<CalendarEvent>(others)

  return events.flatMap((event): SearchDocument[] => {
    if (
      !isSearchable(event, hiddenUids, hiddenNames, sources.visibleCalendarIds)
    ) {
      return []
    }
    const uid = event.identity.uid
    const items = (tasksByDate.get(eventKey(event.identity)) ?? []).map(
      ({ item }) => ({
        content: item.content,
        checked: item.isChecked,
        folded: foldText(item.content),
      }),
    )
    const subject = presentSubject(event, sources.subjects)
    const fields = {
      title: subject.title,
      originalTitle: subject.original,
      location: event.location,
      teachers: joined(event.teachers),
      tags: joined(event.tags),
      description: collapseWhitespace(event.description),
      note: collapseWhitespace(subject.note),
    }
    return [
      {
        uid,
        day: event.identity.day,
        source: event.identity.source,
        title: subject.title,
        color: subject.color,
        allDay: event.allDay,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        endDay: event.kind === "date-only" ? event.endDay : undefined,
        fields,
        folded: foldFields(fields),
        // Local overrides win first; otherwise the server type, custom title
        // or feed title/tags decide.
        isExam: isExamEvent(
          {
            uid,
            source: event.identity.source,
            type: types.get(uid),
            title: subject.customTitle ?? event.title,
            originalTitle: event.title,
            tags: event.tags,
          },
          examOverrides,
        ),
        checklist: items,
        ...(event.series && { series: event.series }),
        isForTasks: forTasks.has(event),
        openTaskCount: items.reduce(
          (count, item) => (item.checked ? count : count + 1),
          0,
        ),
      },
    ]
  })
}
