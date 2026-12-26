// The home/lock screen widget snapshot: a compact, versioned JSON document the
// native WidgetKit (iOS) and Jetpack Glance (Android) widgets render without
// JavaScript running. It carries the next upcoming/ongoing timed events across
// a week, so the native timeline can roll from class to class and from today to
// the next school day entirely offline; the app republishes it whenever the
// schedule changes or comes back to the foreground.
//
// The input events come from the calendar events-source seam
// (`useCalendarEventsSnapshot`), which already applies cancellation, hidden
// events (by uid and by name) and user-calendar visibility (storage.md: hidden
// events are filtered at that seam, never re-implemented downstream). The
// builder only selects, caps and projects.

import type { ExamOverridesInput } from "@timecalendar/client-core/exams"

import {
  type CalendarEvent,
  type EventDate,
  eventKey,
  isExamCalendarEvent,
  startOfDayInZone,
} from "@/features/calendar/data"
import type { ChecklistProgressMap } from "@/features/event-checklists"

export const WIDGET_SNAPSHOT_VERSION = 1
/** Events beyond this cap are dropped (payload size and reload cost). */
export const WIDGET_SNAPSHOT_EVENT_LIMIT = 16
/** The look-ahead the widget rolls over into while the app stays closed. */
export const WIDGET_SNAPSHOT_HORIZON_DAYS = 7

const DAY_MS = 24 * 60 * 60 * 1000

export type WidgetEventKind = "synced" | "personal"

export interface WidgetSnapshotEventV1 {
  uid: string
  /** Null when the event has no title; the widget shows its own fallback. */
  title: string | null
  location: string | null
  /** Epoch milliseconds (UTC) — parsed natively without an ISO-8601 parser. */
  startsAt: number
  endsAt: number
  /** Validated `#RRGGBB`. */
  color: string
  isExam: boolean
  /** Unchecked checklist items attached to this event. */
  pendingTasksCount: number
  kind: WidgetEventKind
  /** Route path for the tap deep link: `<scheme>://<path>`. */
  path: string
}

export interface WidgetSnapshotV1 {
  version: typeof WIDGET_SNAPSHOT_VERSION
  /** Epoch milliseconds of the publication. */
  generatedAt: number
  locale: "fr" | "en"
  /** IANA zone the widget renders times and day boundaries in. */
  timeZone: string
  events: WidgetSnapshotEventV1[]
}

export interface BuildWidgetSnapshotInput {
  now: Date
  /** Seam-filtered events (cancelled, hidden and invisible-calendar removed). */
  events: readonly CalendarEvent[]
  checklistProgress: ChecklistProgressMap
  examUids: ReadonlySet<string>
  examOverrides?: ExamOverridesInput | undefined
  locale: "fr" | "en"
  timeZone: string
  /** Builds the deep-link path for an event (the event-details route). */
  eventPath: (date: EventDate) => string
}

/**
 * What a snapshot reads. From the start of the day, so a return on the same day reads
 * nothing again. Two days more than the horizon: `now` can be a day of 25 hours later than
 * that start.
 */
export function widgetRange(now: Date, timeZone: string) {
  const from = startOfDayInZone(now, timeZone)
  return {
    from,
    to: new Date(from.getTime() + (WIDGET_SNAPSHOT_HORIZON_DAYS + 2) * DAY_MS),
  }
}

/**
 * The events a widget can show: timed, not yet ended, starting within the
 * horizon, ordered by start (uid breaks ties, like Home), capped.
 */
export function selectWidgetEvents(
  events: readonly CalendarEvent[],
  now: Date,
): CalendarEvent[] {
  const nowMs = now.getTime()
  const horizonMs = nowMs + WIDGET_SNAPSHOT_HORIZON_DAYS * DAY_MS
  return events
    .filter(
      (event) =>
        event.kind === "timed" &&
        !event.canceled &&
        event.endsAt.getTime() > nowMs &&
        event.startsAt.getTime() < horizonMs,
    )
    .sort((a, b) => {
      const byStart = a.startsAt.getTime() - b.startsAt.getTime()
      return byStart === 0 ? a.id.localeCompare(b.id) : byStart
    })
    .slice(0, WIDGET_SNAPSHOT_EVENT_LIMIT)
}

export function buildWidgetSnapshot({
  now,
  events,
  checklistProgress,
  examUids,
  examOverrides,
  locale,
  timeZone,
  eventPath,
}: BuildWidgetSnapshotInput): WidgetSnapshotV1 {
  return {
    version: WIDGET_SNAPSHOT_VERSION,
    generatedAt: now.getTime(),
    locale,
    timeZone,
    events: selectWidgetEvents(events, now).map((event) => {
      const progress = checklistProgress.get(eventKey(event.identity))
      return {
        uid: eventKey(event.identity),
        title: event.title ?? null,
        location: event.location ?? null,
        startsAt: event.startsAt.getTime(),
        endsAt: event.endsAt.getTime(),
        color: event.color,
        // The event carries its subject override, so the canonical detector
        // badges a course renamed "Partiel Algo" as Search, the Tasks hub and
        // reminders do. A personal event is never badged on the widget.
        isExam:
          event.identity.source === "synced" &&
          isExamCalendarEvent(event, examUids, examOverrides),
        pendingTasksCount:
          progress === undefined ? 0 : progress.total - progress.completed,
        kind: event.identity.source,
        path: eventPath(event.identity),
      }
    }),
  }
}

/**
 * What the widget renders, without the publication time: two snapshots with
 * the same key draw the same widget, so publishing the second is a wasted
 * timeline reload.
 */
export function widgetSnapshotContentKey(snapshot: WidgetSnapshotV1): string {
  const { generatedAt: _generatedAt, ...content } = snapshot
  return JSON.stringify(content)
}
