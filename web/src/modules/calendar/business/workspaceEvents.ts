import type { ExamMark } from "@timecalendar/client-core/classes"
import {
  type ExamOverridesLookup,
  type ExamOverridesSet,
  getSubjectExamOverride,
  resolveExamStatus,
  toExamOverridesLookup,
} from "@timecalendar/client-core/exams"
import {
  normalizeSubjectKey,
  type SubjectKey,
} from "@timecalendar/client-core/subjects"
import { CALENDAR_COLORS } from "../store/workspaceDefaults"
import type { CalendarEventData, SavedCalendar, WorkspaceEvent } from "../types"
import { cutClassId } from "./classId"
import type { ExamOfClass } from "./classMarks"
import { cutTitle, subjectKeyOf } from "./longTitles"
import {
  formatSubjectDisplayTitle,
  type DistinctSubject,
  type SubjectRule,
} from "./subjectOverrides"

// Derived, pure views of the workspace: the merged events of the visible
// calendars, restyled by the student's local subject rules.

/**
 * The shared rules read one title, to find an exam word and the choice made for
 * the subject. They get the whole one: a word that the cut leaves out counts,
 * and one that it breaks does not. This gives them, under the key of the whole
 * title, the choice that is saved under the key of the cut one.
 */
function lookupForTitle(
  lookup: ExamOverridesLookup,
  rawTitle: string,
): ExamOverridesLookup {
  if (cutTitle(rawTitle) === rawTitle.trim()) return lookup
  const key = subjectKeyOf(rawTitle)
  const wholeKey = normalizeSubjectKey(rawTitle)
  const ofTitle = (saved: ReadonlySet<string>) =>
    new Set(saved.has(key) ? [wholeKey] : [])
  return {
    ...lookup,
    forcedSubjects: ofTitle(lookup.forcedSubjects),
    dismissedSubjects: ofTitle(lookup.dismissedSubjects),
  }
}

const NO_CLASS: ReadonlySet<string> = new Set()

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

/**
 * Applies local subject rules (custom title, OKLCH color, emoji, note) and
 * tri-state exam overrides onto merged workspace events. Pure and instant.
 */
export function applyWorkspaceOverrides(
  events: readonly WorkspaceEvent[],
  subjects: Readonly<Record<string, SubjectRule>>,
  examOverrides: ExamOverridesSet,
  examOfClass: ExamOfClass = () => undefined,
): WorkspaceEvent[] {
  const lookup = toExamOverridesLookup(examOverrides)
  return events.map((event) => {
    const rawTitle = event.originalTitle ?? event.title
    const key = subjectKeyOf(rawTitle)
    const rule = key ? subjects[key] : undefined
    const displayTitle = formatSubjectDisplayTitle(cutTitle(rawTitle), rule)
    // Looked up in what the student saved, which is cut.
    const uid = cutClassId(event.uid)
    const exam = examOfClass({ ...event, title: rawTitle })
    const resolution = resolveExamStatus(
      {
        uid,
        originalTitle: rawTitle,
        type: event.type,
        title: rule?.customTitle ?? rawTitle,
        tags: event.tags.map((tag) => tag.name),
      },
      withExamOfClass(lookupForTitle(lookup, rawTitle), exam, uid),
    )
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
  const byKey = new Map<
    SubjectKey,
    { rawTitle: string; feedColor: string; occurrences: number }
  >()
  for (const event of rawEvents) {
    const rawTitle = event.originalTitle ?? event.title
    const key = subjectKeyOf(rawTitle)
    if (!key) continue
    const existing = byKey.get(key)
    if (existing) {
      existing.occurrences += 1
    } else {
      byKey.set(key, {
        rawTitle,
        feedColor: event.color,
        occurrences: 1,
      })
    }
  }
  for (const [storedKey, rule] of Object.entries(subjects)) {
    const key = storedKey as SubjectKey
    if (!byKey.has(key)) {
      byKey.set(key, {
        rawTitle: rule.rawTitle,
        feedColor: rule.customColor ?? CALENDAR_COLORS[0],
        occurrences: 0,
      })
    }
  }

  return [...byKey.entries()]
    .map(([key, info]): DistinctSubject => {
      const rule = subjects[key]
      const examRule = getSubjectExamOverride(examOverrides, key)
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
 * duplicates (`${calendarId}:${uid}:${start}`), sorted by start.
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
      const key = `${calendar.id}:${event.uid}:${event.start}`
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
      a.start.localeCompare(b.start) ||
      a.end.localeCompare(b.end) ||
      a.title.localeCompare(b.title),
  )
}
