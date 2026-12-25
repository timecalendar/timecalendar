import type { ExamOverridesInput } from "@timecalendar/client-core/exams"
import { fromZonedTime } from "date-fns-tz"
import type { TFunction } from "i18next"

import {
  addDaysInZone,
  type AppLocale,
  type CalendarEvent,
  dayKey,
  displayEventTitle,
  type EventDate,
  eventKey,
  formatTime,
  startOfDayInZone,
  type TimedCalendarEventV1,
} from "@/features/calendar/data"

import { isExamEvent } from "./exam"
import type { ClassReminderPrefs } from "./types"

// The pure, deterministic class-reminder planner: the same inputs always plan
// the same notifications (same ids, same order), so the scheduler can diff the
// plan against what the OS already holds instead of re-scheduling everything.
// No React, no native module, no clock read — `now` is an input.

/** Every TimeCalendar local reminder id starts with this; nothing else does. */
export const CLASS_REMINDER_ID_PREFIX = "tc-class-reminder:"

/** The rolling planning window. */
export const CLASS_REMINDER_HORIZON_DAYS = 10

/**
 * The hard cap on planned notifications. iOS keeps at most 64 pending local
 * notifications per app and silently drops the rest; 48 leaves headroom for
 * anything else the OS or a future feature schedules.
 */
export const CLASS_REMINDER_MAX_NOTIFICATIONS = 48

/** A break this long (or longer) before a class makes it a "post-gap" class. */
export const POST_GAP_MIN_BREAK_MINUTES = 120
export const POST_GAP_LEAD_MINUTES = 15
export const EVERY_CLASS_LEAD_MINUTES = 15
export const EXAM_LEAD_MINUTES = 60
export const CHECKLIST_LEAD_MINUTES = 30

/** How many unchecked checklist items a notification body names. */
const MAX_LISTED_ITEMS = 3

export type ClassReminderKind =
  | "exam"
  | "checklist"
  | "first-class"
  | "post-gap"
  | "every-class"
  | "evening-briefing"

/** Where a tap on the notification goes. */
export type ClassReminderTarget =
  | ({ kind: "event" } & EventDate)
  | { kind: "home" }

export interface PlannedClassReminder {
  /** `tc-class-reminder:…` — stable for identical content and fire time. */
  id: string
  kind: ClassReminderKind
  fireAt: Date
  title: string
  body: string
  target: ClassReminderTarget
}

export interface ChecklistItemSummary {
  content: string
  isChecked: boolean
}

export interface PlanClassRemindersInput {
  now: Date
  /** Already decoded calendar events (synced + personal). */
  events: readonly CalendarEvent[]
  /** Synced event uids the student hid ("this event"). */
  hiddenUids: ReadonlySet<string>
  /** Checklist items by the `eventKey` of the date that shows them, in display order. */
  checklistsByEventUid: ReadonlyMap<string, readonly ChecklistItemSummary[]>
  /** Synced event uids whose server-side type is `exam`. */
  examUids?: ReadonlySet<string> | undefined
  /** Local tri-state exam overrides (occurrence and subject scope). */
  examOverrides?: ExamOverridesInput | undefined
  prefs: ClassReminderPrefs
  locale: AppLocale
  /** The display time zone (day boundaries, briefing time, printed times). */
  zone: string
  t: TFunction
}

// Trigger precedence when one class matches several triggers: the most
// important kind names the notification, the longest lead decides when it fires.
const KIND_PRIORITY: readonly ClassReminderKind[] = [
  "exam",
  "checklist",
  "first-class",
  "post-gap",
  "every-class",
]

interface Trigger {
  kind: ClassReminderKind
  lead: number
}

const MINUTE_MS = 60_000

/** The two values that open an event. A day that is not there is not in the payload. */
const dateOf = ({ identity: { uid, day } }: CalendarEvent): EventDate =>
  day === undefined ? { uid } : { uid, day }

function hashString(value: string): string {
  // djb2 — a content fingerprint for the id, not a security hash.
  let hash = 5381
  for (let i = 0; i < value.length; i += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(i)) | 0
  }
  return (hash >>> 0).toString(36)
}

function reminderId(
  scope: string,
  fireAt: Date,
  title: string,
  body: string,
): string {
  return `${CLASS_REMINDER_ID_PREFIX}${scope}:${fireAt.getTime()}:${hashString(`${title}\n${body}`)}`
}

/** "30 min", "1 h", "1 h 30" — the catalog's duration copy. */
export function formatReminderDuration(minutes: number, t: TFunction): string {
  if (minutes < 60) return t("classReminders.duration.minutes", { minutes })
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0
    ? t("classReminders.duration.hours", { hours })
    : t("classReminders.duration.hoursMinutes", { hours, minutes: rest })
}

function byStart(a: TimedCalendarEventV1, b: TimedCalendarEventV1): number {
  return (
    a.startsAt.getTime() - b.startsAt.getTime() ||
    a.endsAt.getTime() - b.endsAt.getTime() ||
    (a.identity.uid < b.identity.uid
      ? -1
      : a.identity.uid > b.identity.uid
        ? 1
        : 0)
  )
}

function isHidden(
  event: CalendarEvent,
  hiddenUids: ReadonlySet<string>,
): boolean {
  return (
    event.identity.source === "synced" && hiddenUids.has(event.identity.uid)
  )
}

function uncheckedItems(
  event: CalendarEvent,
  checklists: PlanClassRemindersInput["checklistsByEventUid"],
): string[] {
  const items: string[] = []
  for (const item of checklists.get(eventKey(event.identity)) ?? []) {
    const content = item.content.trim()
    if (!item.isChecked && content.length > 0) items.push(content)
  }
  return items
}

function joinParts(
  parts: readonly (string | undefined)[],
  separator = ", ",
): string {
  return parts
    .filter((part): part is string => part !== undefined && part.length > 0)
    .join(separator)
}

/** The briefing body's short sentences: "CM Algo, Amphi B. Ends at 17:30". */
function joinSentences(parts: readonly (string | undefined)[]): string {
  return joinParts(parts, ". ")
}

function location(event: CalendarEvent): string | undefined {
  const trimmed = event.location?.trim()
  return trimmed === undefined || trimmed.length === 0 ? undefined : trimmed
}

/**
 * Plan every TimeCalendar class reminder for the next
 * {@link CLASS_REMINDER_HORIZON_DAYS} days. Returns an empty plan while the
 * master switch is off (opt-in only). Hidden, cancelled, past and all-day
 * events (except all-day exams, which the briefing mentions) never produce a
 * reminder. The result is sorted by fire time and capped at
 * {@link CLASS_REMINDER_MAX_NOTIFICATIONS}, keeping the soonest.
 */
export function planClassReminders(
  input: PlanClassRemindersInput,
): PlannedClassReminder[] {
  const { now, prefs, zone, locale, t } = input
  if (!prefs.enabled) return []

  const horizonEnd = new Date(
    now.getTime() + CLASS_REMINDER_HORIZON_DAYS * 24 * 60 * MINUTE_MS,
  )
  const examUids = input.examUids ?? new Set<string>()
  const untitled = t("classReminders.notification.untitled")
  const title = (event: CalendarEvent) =>
    displayEventTitle(event.title, untitled)
  const time = (date: Date) => formatTime(date, locale, zone)

  const visible = input.events.filter(
    (event) => !event.canceled && !isHidden(event, input.hiddenUids),
  )

  // Timed classes grouped by their civil day in the display zone. The window
  // starts at today's midnight — a class already under way still counts as
  // today's first class and still ends today's break — and runs one day past
  // the horizon so the last briefing can describe its day — through that day's
  // END in the display zone (the runtime's read window), not `now`'s wall
  // clock on it, which would drop its evening classes.
  const today = startOfDayInZone(now, zone)
  const briefingWindowEnd = addDaysInZone(
    today,
    CLASS_REMINDER_HORIZON_DAYS + 2,
    zone,
  )
  const timedByDay = new Map<string, TimedCalendarEventV1[]>()
  for (const event of visible) {
    if (event.kind !== "timed") continue
    if (event.startsAt < today || event.startsAt >= briefingWindowEnd) continue
    const key = dayKey(event.startsAt, zone)
    const day = timedByDay.get(key)
    if (day) day.push(event)
    else timedByDay.set(key, [event])
  }
  for (const day of timedByDay.values()) day.sort(byStart)

  const planned: PlannedClassReminder[] = []

  // 1. Per-class reminders — at most one per class.
  for (const day of timedByDay.values()) {
    let latestEnd: number | undefined
    day.forEach((event, index) => {
      const gapMinutes =
        latestEnd === undefined
          ? undefined
          : (event.startsAt.getTime() - latestEnd) / MINUTE_MS
      latestEnd = Math.max(latestEnd ?? 0, event.endsAt.getTime())

      const items = prefs.examsAndChecklistsEnabled
        ? uncheckedItems(event, input.checklistsByEventUid)
        : []
      const exam =
        prefs.examsAndChecklistsEnabled &&
        isExamEvent(event, examUids, input.examOverrides)

      const triggers: Trigger[] = []
      if (exam) triggers.push({ kind: "exam", lead: EXAM_LEAD_MINUTES })
      if (items.length > 0)
        triggers.push({ kind: "checklist", lead: CHECKLIST_LEAD_MINUTES })
      if (index === 0 && prefs.firstClassEnabled)
        triggers.push({
          kind: "first-class",
          lead: prefs.firstClassLeadMinutes,
        })
      if (
        prefs.postGapEnabled &&
        gapMinutes !== undefined &&
        gapMinutes >= POST_GAP_MIN_BREAK_MINUTES
      )
        triggers.push({ kind: "post-gap", lead: POST_GAP_LEAD_MINUTES })
      if (prefs.everyClassEnabled)
        triggers.push({ kind: "every-class", lead: EVERY_CLASS_LEAD_MINUTES })
      if (triggers.length === 0) return

      const kind =
        KIND_PRIORITY.find((candidate) =>
          triggers.some((trigger) => trigger.kind === candidate),
        ) ?? "every-class"
      const lead = Math.max(...triggers.map((trigger) => trigger.lead))
      const fireAt = new Date(event.startsAt.getTime() - lead * MINUTE_MS)
      if (fireAt <= now || fireAt > horizonEnd) return

      const duration = formatReminderDuration(lead, t)
      const titleKey =
        kind === "exam"
          ? "classReminders.notification.examTitle"
          : kind === "post-gap"
            ? "classReminders.notification.postGapTitle"
            : "classReminders.notification.title"
      // Lock-screen invariant: lead time, title, then the room — so OS
      // truncation never hides where the class is.
      const notificationTitle = t(titleKey, { duration, title: title(event) })
      const range = `${time(event.startsAt)}–${time(event.endsAt)}`
      const bring =
        items.length > 0
          ? t("classReminders.notification.bring", {
              items: items.slice(0, MAX_LISTED_ITEMS).join(", "),
              count: items.length,
            })
          : undefined
      const body = joinSentences([
        joinParts([location(event), bring === undefined ? range : undefined]),
        bring,
      ])
      planned.push({
        id: reminderId(
          `${kind}:${eventKey(event.identity)}`,
          fireAt,
          notificationTitle,
          body,
        ),
        kind,
        fireAt,
        title: notificationTitle,
        body,
        target: { kind: "event", ...dateOf(event) },
      })
    })
  }

  // 2. The evening briefing, the evening before each day in the window.
  if (prefs.eveningBriefingEnabled) {
    const allDayExams = prefs.examsAndChecklistsEnabled
      ? visible.filter(
          (event) =>
            event.kind === "date-only" &&
            isExamEvent(event, examUids, input.examOverrides),
        )
      : []
    const hh = String(prefs.eveningBriefingHour).padStart(2, "0")
    const mm = String(prefs.eveningBriefingMinute).padStart(2, "0")
    for (let offset = 0; offset <= CLASS_REMINDER_HORIZON_DAYS; offset += 1) {
      const evening = addDaysInZone(today, offset, zone)
      const fireAt = fromZonedTime(
        `${dayKey(evening, zone)}T${hh}:${mm}:00`,
        zone,
      )
      if (fireAt <= now || fireAt > horizonEnd) continue
      const targetKey = dayKey(addDaysInZone(evening, 1, zone), zone)
      const briefing = planBriefing({
        classes: timedByDay.get(targetKey) ?? [],
        exams: allDayExams.filter(
          (event) =>
            event.kind === "date-only" &&
            event.startDay <= targetKey &&
            event.endDay > targetKey,
        ),
        input,
        title,
        time,
        examUids,
      })
      if (briefing === undefined) continue
      planned.push({
        id: reminderId(
          `briefing:${targetKey}`,
          fireAt,
          briefing.title,
          briefing.body,
        ),
        kind: "evening-briefing",
        fireAt,
        title: briefing.title,
        body: briefing.body,
        target: { kind: "home" },
      })
    }
  }

  planned.sort(
    (a, b) =>
      a.fireAt.getTime() - b.fireAt.getTime() ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )
  return planned.slice(0, CLASS_REMINDER_MAX_NOTIFICATIONS)
}

function planBriefing({
  classes,
  exams,
  input,
  title,
  time,
  examUids,
}: {
  classes: readonly TimedCalendarEventV1[]
  exams: readonly CalendarEvent[]
  input: PlanClassRemindersInput
  title: (event: CalendarEvent) => string
  time: (date: Date) => string
  examUids: ReadonlySet<string>
}): { title: string; body: string } | undefined {
  const { prefs, t } = input
  const first = classes[0]
  if (first === undefined && exams.length === 0) {
    if (prefs.silentWhenNoClasses) return undefined
    return {
      title: t("classReminders.briefing.emptyTitle"),
      body: t("classReminders.briefing.emptyBody"),
    }
  }

  const examTitles = [
    ...exams,
    ...(prefs.examsAndChecklistsEnabled
      ? classes.filter((event) =>
          isExamEvent(event, examUids, input.examOverrides),
        )
      : []),
  ].map(title)
  const examCallout =
    examTitles.length > 0
      ? t("classReminders.briefing.exam", {
          title: examTitles.slice(0, 2).join(", "),
        })
      : undefined
  // Every event of the day counts once: its classes AND its all-day exams.
  const checklistOwners = new Map<string, CalendarEvent>()
  for (const event of [...classes, ...exams]) {
    checklistOwners.set(eventKey(event.identity), event)
  }
  const checklistCount = prefs.examsAndChecklistsEnabled
    ? [...checklistOwners.values()].reduce(
        (sum, event) =>
          sum + uncheckedItems(event, input.checklistsByEventUid).length,
        0,
      )
    : 0
  const checklistCallout =
    checklistCount > 0
      ? t("classReminders.briefing.checklist", { count: checklistCount })
      : undefined

  if (first === undefined) {
    // The title already names the first exam: the callout lists only the rest.
    // The body always leads with "All day" (and the room when there is one),
    // so a lone all-day exam never posts a blank notification body.
    const [named, ...others] = examTitles
    return {
      title: t("classReminders.briefing.allDayTitle", { title: named }),
      body: joinSentences([
        joinParts([
          t("classReminders.briefing.allDay"),
          exams[0] === undefined ? undefined : location(exams[0]),
        ]),
        others.length > 0
          ? t("classReminders.briefing.exam", {
              title: others.slice(0, 2).join(", "),
            })
          : undefined,
        checklistCallout,
      ]),
    }
  }

  const lastEnd = Math.max(...classes.map((event) => event.endsAt.getTime()))
  return {
    title: t("classReminders.briefing.title", {
      time: time(first.startsAt),
      count: classes.length,
    }),
    body: joinSentences([
      joinParts([title(first), location(first)]),
      t("classReminders.briefing.endsAt", { time: time(new Date(lastEnd)) }),
      examCallout,
      checklistCallout,
    ]),
  }
}
