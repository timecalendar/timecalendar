import type { SavedClass } from "@timecalendar/client-core/classes"
import {
  emptyExamOverrides,
  type ExamOverridesSet,
} from "@timecalendar/client-core/exams"
import type { SubjectKey } from "@timecalendar/client-core/subjects"

import {
  displayIdOf,
  type StudentClass,
} from "@/features/event-checklists/data/timetable"

import type { MarkRows, PlacedMarks } from "./match"
import { emptyHiddenEvents, type HiddenEventsSet } from "./types"

/** What the student hid whose class is not in the timetable. Nothing is hidden by it. */
export interface LostHide {
  key: string
  /** The class as it was. Null when only its id was kept. */
  savedClass: SavedClass | null
}

/** An exam the student marked whose class is not in the timetable. */
export interface LostExam {
  key: string
  /** The class as it was. A mark known by its id alone has no date, and is not here. */
  savedClass: SavedClass & { start: string }
}

/** The marks of the student today. Every screen reads this one answer. */
export interface MarkBook {
  hidden: HiddenEventsSet
  exams: ExamOverridesSet
  /** The list of the hidden classes, for the screen that shows them again. */
  hiddenSubjects: readonly { key: SubjectKey; title: string }[]
  hiddenClasses: readonly StudentClass[]
  lostHides: readonly LostHide[]
  /** Passed ones too: the screen that lists them knows the time. */
  lostExams: readonly LostExam[]
}

export const emptyMarkBook = (): MarkBook => ({
  hidden: emptyHiddenEvents(),
  exams: emptyExamOverrides(),
  hiddenSubjects: [],
  hiddenClasses: [],
  lostHides: [],
  lostExams: [],
})

const byStart = (a?: string | null, b?: string | null): number =>
  (a ?? "") < (b ?? "") ? -1 : (a ?? "") > (b ?? "") ? 1 : 0

/** `placed` is not needed when no class is marked and no subject is hidden. */
export function buildMarkBook(
  { subjects, events }: MarkRows,
  placed: PlacedMarks | null,
): MarkBook {
  const book = emptyMarkBook()
  const { hidden, exams } = book

  const hiddenKeys = new Map<string, string>()
  for (const { normalizedKey, rawTitle, hidden, exam } of subjects.values()) {
    if (hidden) hiddenKeys.set(normalizedKey, rawTitle)
    if (exam === "forced") exams.forcedSubjects.push(normalizedKey)
    if (exam === "dismissed") exams.dismissedSubjects.push(normalizedKey)
  }
  for (const [uid, exam] of events) {
    if (exam === "forced") exams.forcedUids.push(uid)
    if (exam === "dismissed") exams.dismissedUids.push(uid)
  }

  const names = new Set(hiddenKeys.values())
  if (placed && hiddenKeys.size > 0)
    // A subject is hidden under every spelling of its title.
    for (const { title } of placed.timetable.classes.values())
      if (hiddenKeys.has(placed.timetable.index.keyOf(title)))
        names.add(title.trim())
  hidden.namedHiddenEvents.push(...names)

  const hiddenClasses: StudentClass[] = []
  for (const marked of placed?.matched.marked ?? []) {
    const first = marked.events[0]
    const uid = displayIdOf(first)
    if (marked.hidden) {
      hidden.uidHiddenEvents.push(uid)
      hiddenClasses.push({ ...first, uid })
    }
    if (marked.exam === "forced") exams.forcedUids.push(uid)
    if (marked.exam === "dismissed") exams.dismissedUids.push(uid)
  }

  const notFound = placed?.matched.notFound ?? []
  return {
    ...book,
    hiddenSubjects: [...hiddenKeys].map(([key, title]) => ({
      key: key as SubjectKey,
      title,
    })),
    hiddenClasses: hiddenClasses.sort((a, b) => byStart(a.start, b.start)),
    lostHides: notFound
      .flatMap(({ key, hidden, class: savedClass }) =>
        hidden ? [{ key, savedClass: savedClass ?? null }] : [],
      )
      .sort((a, b) => byStart(a.savedClass?.start, b.savedClass?.start)),
    lostExams: notFound
      .flatMap(({ key, exam, hidden, class: savedClass }) =>
        exam === "forced" && !hidden && savedClass?.start
          ? [{ key, savedClass: { ...savedClass, start: savedClass.start } }]
          : [],
      )
      .sort((a, b) => byStart(a.savedClass.start, b.savedClass.start)),
  }
}
