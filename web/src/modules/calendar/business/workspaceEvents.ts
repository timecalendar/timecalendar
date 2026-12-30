import type { ExamMark } from "@timecalendar/client-core/classes"
import {
  type ExamOverridesLookup,
  type ExamOverridesSet,
  type ExamResolution,
  resolveExamStatus,
  type SubjectExamOverride,
  toExamOverridesLookup,
} from "@timecalendar/client-core/exams"
import type { SubjectKey } from "@timecalendar/client-core/subjects"
import { CALENDAR_COLORS } from "../store/workspaceDefaults"
import type { CalendarEventData, SavedCalendar, WorkspaceEvent } from "../types"
import { cutClassId } from "./classId"
import type { ExamOfClass } from "./classMarks"
import { cutKeyOf, cutTitle, subjectKeyOf } from "./longTitles"
import {
  formatSubjectDisplayTitle,
  type DistinctSubject,
  type SubjectRule,
} from "./subjectOverrides"

// Derived, pure views of the workspace: the merged events of the visible
// calendars, restyled by the student's local subject rules.

const NO_CLASS: ReadonlySet<string> = new Set()
const MAX_SUBJECT_KEY_CACHE = 4096
const subjectKeyCache = new Map<string, SubjectKey>()

const cachedSubjectKey = (rawTitle: string): SubjectKey => {
  let key = subjectKeyCache.get(rawTitle)
  if (key !== undefined) return key
  key = subjectKeyOf(rawTitle)
  if (subjectKeyCache.size >= MAX_SUBJECT_KEY_CACHE) subjectKeyCache.clear()
  subjectKeyCache.set(rawTitle, key)
  return key
}

const compareAscii = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** The mark of the class itself, a cleared one too, replaces those of its id. */
const withExamOfClass = (
  lookup: ExamOverridesLookup,
  exam: ExamMark | null | undefined,
  uid: string,
): ExamOverridesLookup =>
  exam === undefined
    ? lookup
    : {
        ...lookup,
        forcedUids: exam === "forced" ? new Set([uid]) : NO_CLASS,
        dismissedUids: exam === "dismissed" ? new Set([uid]) : NO_CLASS,
      }

const EMPTY_TAGS: readonly string[] = []

/**
 * Applies local subject rules (custom title, OKLCH color, emoji, note) and
 * tri-state exam overrides onto merged workspace events. Pure and instant.
 */
export function applyWorkspaceOverrides(
  events: readonly WorkspaceEvent[],
  subjects: Readonly<Record<string, SubjectRule>>,
  examOverrides: ExamOverridesSet,
  examOfClass?: ExamOfClass,
): WorkspaceEvent[] {
  const lookup = toExamOverridesLookup(examOverrides)
  const hasUidOverrides =
    lookup.forcedUids.size > 0 || lookup.dismissedUids.size > 0
  const titleCache = new Map<
    string,
    { rule: SubjectRule | undefined; displayTitle: string }
  >()
  const examCache = new Map<string, ExamResolution>()

  return events.map((event) => {
    const rawTitle = event.originalTitle ?? event.title
    let titleInfo = titleCache.get(rawTitle)
    if (!titleInfo) {
      const key = cachedSubjectKey(rawTitle)
      const rule = key ? subjects[key] : undefined
      const displayTitle = formatSubjectDisplayTitle(cutTitle(rawTitle), rule)
      titleInfo = { rule, displayTitle }
      titleCache.set(rawTitle, titleInfo)
    }
    const { rule, displayTitle } = titleInfo
    const exam = examOfClass
      ? examOfClass(
          event.originalTitle === undefined
            ? event
            : { ...event, title: rawTitle },
        )
      : undefined
    // Looked up in what the student saved, which is cut.
    const uid =
      exam !== undefined || hasUidOverrides ? cutClassId(event.uid) : ""
    const hasPerUidOverride =
      exam !== undefined ||
      (hasUidOverrides &&
        (lookup.forcedUids.has(uid) || lookup.dismissedUids.has(uid)))

    let resolution: ExamResolution
    if (!hasPerUidOverride) {
      const tagsKey =
        event.tags.length === 0
          ? ""
          : event.tags.length === 1
            ? event.tags[0]!.name
            : event.tags.map((tag) => tag.name).join("\0")
      const cacheKey = `${event.type}\0${rawTitle}\0${rule?.customTitle ?? ""}\0${tagsKey}`
      const cached = examCache.get(cacheKey)
      if (cached) {
        resolution = cached
      } else {
        const tagNames =
          event.tags.length === 0
            ? EMPTY_TAGS
            : event.tags.map((tag) => tag.name)
        resolution = resolveExamStatus(
          {
            originalTitle: rawTitle,
            type: event.type,
            title: rule?.customTitle ?? rawTitle,
            tags: tagNames,
          },
          lookup,
        )
        examCache.set(cacheKey, resolution)
      }
    } else {
      resolution = resolveExamStatus(
        {
          uid,
          originalTitle: rawTitle,
          type: event.type,
          title: rule?.customTitle ?? rawTitle,
          tags:
            event.tags.length === 0
              ? EMPTY_TAGS
              : event.tags.map((tag) => tag.name),
        },
        withExamOfClass(lookup, exam, uid),
      )
    }

    const effectiveType = resolution.isExam
      ? "exam"
      : event.type === "exam"
        ? "class"
        : event.type
    return {
      ...event,
      title: displayTitle,
      color: rule?.customColor ?? event.color,
      type: effectiveType,
      ...(displayTitle !== rawTitle ? { originalTitle: rawTitle } : {}),
      ...(rule?.note ? { subjectNote: rule.note } : {}),
      isCustomized: rule !== undefined,
      examResolution: resolution,
    }
  })
}

/**
 * Builds the sorted list of distinct subjects across visible events plus any
 * orphaned saved subject rules so the student can always manage or reset them.
 */
export function collectDistinctSubjects(
  rawEvents: readonly WorkspaceEvent[],
  subjects: Readonly<Record<string, SubjectRule>>,
  examOverrides: ExamOverridesSet,
): DistinctSubject[] {
  type SubjectInfo = {
    rawTitle: string
    feedColor: string
    occurrences: number
  }
  const byKey = new Map<SubjectKey, SubjectInfo>()
  const byRawTitle = new Map<string, SubjectInfo | null>()

  for (const event of rawEvents) {
    const rawTitle = event.originalTitle ?? event.title
    const cached = byRawTitle.get(rawTitle)
    if (cached !== undefined) {
      if (cached !== null) cached.occurrences += 1
      continue
    }
    const key = cachedSubjectKey(rawTitle)
    if (!key) {
      byRawTitle.set(rawTitle, null)
      continue
    }
    let existing = byKey.get(key)
    if (existing) {
      existing.occurrences += 1
    } else {
      existing = {
        rawTitle,
        feedColor: event.color,
        occurrences: 1,
      }
      byKey.set(key, existing)
    }
    byRawTitle.set(rawTitle, existing)
  }
  // A subject saved under a cut title is shown as its whole titles.
  const replaced = new Set(
    [...byKey.values(), ...Object.values(subjects)].map(({ rawTitle }) =>
      cutKeyOf(rawTitle),
    ),
  )
  for (const [storedKey, rule] of Object.entries(subjects)) {
    const key = storedKey as SubjectKey
    if (!byKey.has(key) && !replaced.has(key)) {
      byKey.set(key, {
        rawTitle: rule.rawTitle,
        feedColor: rule.customColor ?? CALENDAR_COLORS[0],
        occurrences: 0,
      })
    }
  }

  const forcedSubjects = new Set(examOverrides.forcedSubjects)
  const dismissedSubjects = new Set(examOverrides.dismissedSubjects)

  return [...byKey.entries()]
    .map(([key, info]): DistinctSubject => {
      const rule = subjects[key]
      const examRule: SubjectExamOverride = forcedSubjects.has(key)
        ? "forced"
        : dismissedSubjects.has(key)
          ? "dismissed"
          : "auto"
      return {
        key,
        rawTitle: info.rawTitle,
        displayTitle: formatSubjectDisplayTitle(cutTitle(info.rawTitle), rule),
        feedColor: info.feedColor,
        effectiveColor: rule?.customColor ?? info.feedColor,
        occurrences: info.occurrences,
        ...(rule ? { rule } : {}),
        examRule,
        isCustomized: rule !== undefined || examRule !== "auto",
      }
    })
    .sort(
      (a, b) =>
        Number(b.isCustomized) - Number(a.isCustomized) ||
        a.displayTitle.localeCompare(b.displayTitle, "fr"),
    )
}

/**
 * The events of every visible calendar, each tagged with its calendar, without
 * duplicates, sorted by start. Like for the shared rules, two events are one class
 * when they have the same id, title and start.
 */
export function mergeVisibleEvents(
  calendars: readonly SavedCalendar[],
  eventsFor: (calendar: SavedCalendar) => readonly CalendarEventData[],
): WorkspaceEvent[] {
  const seen = new Set<string>()
  const merged: WorkspaceEvent[] = []
  for (const calendar of calendars) {
    if (!calendar.visible) continue
    for (const event of eventsFor(calendar)) {
      const key = `${calendar.id}:${event.uid}:${event.start}:${cachedSubjectKey(event.title)}`
      if (seen.has(key)) continue
      seen.add(key)
      merged.push({
        ...event,
        key,
        calendarId: calendar.id,
        calendarName: calendar.name,
        calendarColor: calendar.color,
      })
    }
  }
  return merged.sort(
    (a, b) =>
      compareAscii(a.start, b.start) ||
      compareAscii(a.end, b.end) ||
      a.title.localeCompare(b.title),
  )
}
