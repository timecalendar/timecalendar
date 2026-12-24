import {
  normalizeSubjectKey,
  type SubjectKey,
} from "@timecalendar/client-core/subjects"

// A few schools put every group of a class in its title. A timetable keeps the
// title whole, because the shared rules look for an exam in all of it. The
// screens show it cut, and what a student changes is saved under the cut title.

/**
 * Longest title kept, far above any real one: a timetable must stay well under
 * what the browser can save.
 */
export const MAX_TITLE_LENGTH = 2000

export const MAX_DISPLAYED_TITLE_LENGTH = 300

/** A title as the screens show it and as a subject saves it. */
export const cutTitle = (rawTitle: string) => {
  const title = rawTitle.trim()
  return title.length > MAX_DISPLAYED_TITLE_LENGTH
    ? `${title.slice(0, MAX_DISPLAYED_TITLE_LENGTH - 1)}…`
    : title
}

/**
 * The key of the subject of a title, whole or cut. Never use
 * `normalizeSubjectKey` alone to find what a student saved: subjects have always
 * been saved under the cut title, and a second key would hide them.
 */
export const subjectKeyOf = (rawTitle: string): SubjectKey =>
  normalizeSubjectKey(cutTitle(rawTitle))

/** The key of the subject of a class, whatever title the student gave it. */
export const subjectKeyOfEvent = (event: {
  title: string
  originalTitle?: string
}) => subjectKeyOf(event.originalTitle ?? event.title)
