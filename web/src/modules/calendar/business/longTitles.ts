import {
  normalizeSubjectKey,
  type SubjectKey,
} from "@timecalendar/client-core/subjects"

// A few schools put every group of a class in its title. A timetable and a
// subject keep the title whole, like the phone and the account do. The screens
// show it cut.
//
// The versions before cut it as well to save a subject. A row saved that way has
// the key of the cut title: `copyCutSubjects` copies it to the whole titles.

/**
 * Longest title kept, far above any real one: a timetable must stay well under
 * what the browser can save. It is also above what an account accepts (2,000
 * characters of one or two units), so a title that was cut is refused there
 * instead of becoming the title of another subject.
 */
export const MAX_TITLE_LENGTH = 4002

export const MAX_DISPLAYED_TITLE_LENGTH = 300

/** A title as the screens show it, and as the versions before saved it. */
export const cutTitle = (rawTitle: string) => {
  const title = rawTitle.trim()
  return title.length > MAX_DISPLAYED_TITLE_LENGTH
    ? `${title.slice(0, MAX_DISPLAYED_TITLE_LENGTH - 1)}…`
    : title
}

/** The key of the subject of a title, always from the whole one. */
export const subjectKeyOf = (rawTitle: string): SubjectKey =>
  normalizeSubjectKey(rawTitle)

/** The key of the subject of a class, whatever title the student gave it. */
export const subjectKeyOfEvent = (event: {
  title: string
  originalTitle?: string
}) => subjectKeyOf(event.originalTitle ?? event.title)

/**
 * The key that the versions before gave to a title they cut, which every title
 * with the same start shares. Null for a title that they did not cut.
 */
export const cutKeyOf = (rawTitle: string): SubjectKey | null =>
  rawTitle.trim().length > MAX_DISPLAYED_TITLE_LENGTH
    ? normalizeSubjectKey(cutTitle(rawTitle))
    : null
