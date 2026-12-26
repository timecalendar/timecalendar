import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { Reading, SchoolReader } from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import { fold, linesOf, squeeze } from "modules/fetch/readers/text"

/*
 * Zeus gives a title and rooms, and no group. The description is empty, or
 * holds a remark, a link or the name of a teacher.
 */

const EXAM =
  /\b(?:examens?|exams?|midterms?|partiels?|qcm|controle de cours)\b|^toeic (?:off|blanc)/
const NOT_AN_EXAM = /pas d.examen|(?<!p)revision|prepa|correction|consultation/
/** "EXAMENS", "EXAMEN 3 SUP" and "MIDTERMS" also cover whole weeks. */
const EXAM_WITHOUT_COURSE =
  /^(?:final )?(?:examens?|exams?|midterms?|partiels?|qcm)(?: s?\d| sup| spe)*$/
const MAX_EXAM_HOURS = 6

const RETAKE = /\bratt(?:s|rapages?)?\b/
const EXTRA_TIME = /\btiers[- ]temps$/

// A talk, a workshop or a tutorial says nothing of the type: the title keeps it.
const TYPES: [RegExp, EventType][] = [
  [/^cm\b|\bcours magistra/, EventType.CM],
  [/^td\b/, EventType.TD],
  [/^tp\b/, EventType.TP],
  [/^projet\b/, EventType.PROJECT],
]

export const epitaReader: SchoolReader = ({
  title,
  location,
  description,
  start,
  end,
}: FetcherCalendarEvent): Reading => {
  const text = fold(squeeze(title))
  const rooms = location
    .split(",")
    .map(squeeze)
    .filter((room) => room && room !== "0")
    .join(", ")
  const hours = (end.getTime() - start.getTime()) / 3_600_000
  const isExam =
    EXAM.test(text) &&
    !NOT_AN_EXAM.test(text) &&
    (!EXAM_WITHOUT_COURSE.test(text) || hours <= MAX_EXAM_HOURS)
  const lines = linesOf(description)
  const teachers = lines.filter((line) => splitName(line))
  const type = TYPES.find(([pattern]) => pattern.test(text))?.[1]
  return {
    location: rooms,
    type: isExam ? EventType.EXAM : (type ?? EventType.CLASS),
    labels: [
      ...(/^soutenances?\b/.test(text) ? ["Soutenance" as const] : []),
      ...(RETAKE.test(text) ? ["Rattrapage" as const] : []),
      ...(EXTRA_TIME.test(text) ? ["Tiers temps" as const] : []),
    ],
    ...(teachers.length > 0
      ? { teachers, notes: lines.filter((line) => !teachers.includes(line)) }
      : {}),
  }
}
