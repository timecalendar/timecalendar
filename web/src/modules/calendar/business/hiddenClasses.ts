import type { ClassCopy } from "@timecalendar/client-core/classes"
import type { SubjectKey } from "@timecalendar/client-core/subjects"
import type { HiddenSubject, SavedCalendar, WorkspaceEvent } from "../types"
import { buildUidFilter, type ClassMarks } from "./classMarks"
import { cutKeyOf, cutTitle, subjectKeyOf } from "./longTitles"
import type { DistinctSubject } from "./subjectOverrides"
import { mergeVisibleEvents } from "./workspaceEvents"

// What the student hid. The grid, the agenda, the search, the printed page and
// the list all come from here, so they cannot disagree.

/** Whether a class, as the school gives it, is hidden: itself or by its name. */
export function hiddenTest(
  subjects: readonly HiddenSubject[],
  { marked, marksOf }: ClassMarks,
) {
  const keys = new Set<SubjectKey>(subjects.map(({ key }) => key))
  const hiddenMarks = marked.filter(({ hidden }) => hidden === true)
  const hasHiddenMarks = hiddenMarks.length > 0
  if (keys.size === 0 && !hasHiddenMarks) return () => false
  const mayBeHidden = hasHiddenMarks ? buildUidFilter(hiddenMarks) : null
  const titleKeyCache = keys.size > 0 ? new Map<string, SubjectKey>() : null
  return (event: WorkspaceEvent) => {
    if (titleKeyCache) {
      const rawTitle = event.originalTitle ?? event.title
      let key = titleKeyCache.get(rawTitle)
      if (key === undefined) {
        key = subjectKeyOf(rawTitle)
        titleKeyCache.set(rawTitle, key)
      }
      if (keys.has(key)) return true
    }
    if (!hasHiddenMarks) return false
    if (mayBeHidden && !mayBeHidden(event.uid)) return false
    return marksOf(event)?.hidden === true
  }
}

/**
 * The classes hidden on their own, in every calendar, each one once. One that is
 * also hidden by its name is there too: showing the name again leaves it hidden.
 */
export function collectHiddenClasses(
  { marked }: ClassMarks,
  calendars: readonly SavedCalendar[],
): WorkspaceEvent[] {
  const hidden = marked.flatMap(({ hidden, events: [event] }) =>
    hidden === true ? [event] : [],
  )
  return mergeVisibleEvents(
    calendars.map((calendar) => ({ ...calendar, visible: true })),
    ({ id }) => hidden.filter(({ calendarId }) => calendarId === id),
  )
}

/** A mark that keeps the copy of a class that is no longer in the timetable. */
const copiesWith = (
  { notFound }: ClassMarks,
  isWanted: (mark: ClassMarks["notFound"][number]) => boolean,
): ClassCopy[] =>
  notFound
    .filter(isWanted)
    .map((mark) => mark.class)
    .sort((a, b) => a.start.localeCompare(b.start))

/** They hide nothing now, and are hidden again if the school brings them back. */
export const collectGoneClasses = (marks: ClassMarks) =>
  copiesWith(marks, ({ hidden }) => hidden === true)

/** The exams the student marked, did not hide, and that disappeared, until their date. */
export const collectGoneExams = (marks: ClassMarks, now: Date) =>
  copiesWith(
    marks,
    ({ exam, hidden, class: { start, end } }) =>
      exam === "forced" &&
      hidden !== true &&
      Date.parse(end ?? start) > now.getTime(),
  )

export type HiddenName = {
  key: SubjectKey
  title: string
  color?: string
  /** Its classes in the calendars that are shown. */
  sessions: number
}

/** The hidden names, as the student calls them, in alphabetical order. */
export function collectHiddenNames(
  hidden: readonly HiddenSubject[],
  subjects: readonly DistinctSubject[],
): HiddenName[] {
  const byKey = new Map(subjects.map((subject) => [subject.key, subject]))
  // A name saved under a cut title is listed as its whole titles.
  const replaced = new Set(
    [...subjects, ...hidden].map(({ rawTitle }) => cutKeyOf(rawTitle)),
  )
  return hidden
    .filter(({ key }) => byKey.has(key) || !replaced.has(key))
    .map(({ key, rawTitle }): HiddenName => {
      const subject = byKey.get(key)
      return subject
        ? {
            key,
            title: subject.displayTitle,
            color: subject.effectiveColor,
            sessions: subject.occurrences,
          }
        : { key, title: cutTitle(rawTitle), sessions: 0 }
    })
    .sort((a, b) => a.title.localeCompare(b.title, "fr"))
}

/** What the list of hidden events shows. */
export type HiddenClasses = {
  names: readonly HiddenName[]
  classes: readonly WorkspaceEvent[]
  gone: readonly ClassCopy[]
}
