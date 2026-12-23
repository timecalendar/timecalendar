import {
  normalizeSubjectKey,
  type SubjectKey,
} from "@timecalendar/client-core/subjects"
import type { WorkspaceEvent, WorkspaceState } from "../types"

type TitledEvent = Pick<
  WorkspaceEvent,
  "title" | "originalTitle" | "subjectKey"
>

/** The title the school gave the course, whatever the student renamed it to. */
export const feedTitleOf = (
  event: Pick<TitledEvent, "title" | "originalTitle">,
) => event.originalTitle ?? event.title

/** The key of the event's subject; "" for an untitled course. */
export const subjectKeyOf = (event: TitledEvent): SubjectKey =>
  event.subjectKey ?? normalizeSubjectKey(feedTitleOf(event))

// Titles used to be cut to this length, ellipsis included, before their key was
// computed.
const CUT_TITLE_LENGTH = 300

/**
 * The key `rawTitle`'s subject has in this workspace: its own key, or the key
 * of the title once cut when that is the one the student saved something under.
 */
export function subjectKeyIn(
  {
    subjects,
    examOverrides,
  }: Pick<WorkspaceState, "subjects" | "examOverrides">,
  rawTitle: string,
): SubjectKey {
  const key = normalizeSubjectKey(rawTitle)
  const title = rawTitle.trim()
  if (title.length <= CUT_TITLE_LENGTH) return key
  const isSaved = (candidate: SubjectKey) =>
    Object.hasOwn(subjects, candidate) ||
    examOverrides.forcedSubjects.includes(candidate) ||
    examOverrides.dismissedSubjects.includes(candidate)
  if (isSaved(key)) return key
  const cutKey = normalizeSubjectKey(`${title.slice(0, CUT_TITLE_LENGTH - 1)}…`)
  return isSaved(cutKey) ? cutKey : key
}
