import { EventType } from "modules/fetch/models/event.model"
import { readCapitalName } from "modules/fetch/readers/capital-name"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import { fold, linesOf, squeeze } from "modules/fetch/readers/text"

/*
 * ADE at Toulouse Capitole. The kind stands before or after the course, and the
 * description holds the groups, the teacher and some remarks:
 *
 *   title: UE Droit des musées-CM
 *   ABCDE1GC01
 *   DUPONT MARIE
 *   Accès par la cour
 */

// "CM Finances", "MAT Latin", "UE17 Droit", "UE 07 - Droit"
const PREFIX =
  /^(CM|TD|TP|CT|EXAMENS?|ORAUX|UE ?\d{1,2}|UE|MAT)(?: ?-)? (?:UE )?(?=\S{2})/
const SUFFIX = / ?- ?(CM|TD|TP|oral|Oral)$/
/** Which students come is worth keeping in the title. */
const LECTURE_ONLY = / - CM (?:avec|sans) TD$/
const GROUP_PREFIX = /^(GP\d(?:\+\d)*) *: */
const GROUP_SUFFIX = / (?:- ?)?(G\d(?:, G\d)*)$/

const TYPES = new Map([
  ["CM", EventType.CM],
  ["TD", EventType.TD],
  ["TP", EventType.TP],
  ["CT", EventType.EXAM],
  ["EXAMEN", EventType.EXAM],
  ["EXAMENS", EventType.EXAM],
  ["ORAUX", EventType.EXAM],
])

const GROUP_CODE = /^(?=[A-Z]*\d)[A-Z0-9]{5,12}$/
const GROUP_NAME = /^(?:[LM]\d[A-Z]*|LP) [A-Z]/
const isGroup = (line: string): boolean =>
  GROUP_CODE.test(line) || GROUP_NAME.test(line)

/** The car park is the one of the teachers. */
const NOISE = /^non determine$|^acces parking\b/
const WRAPPED_CARD = /(\bvotre carte)\s*\n\s*([eé]tudiante)/
const LONGER_THAN_A_CLASS = 4 * 60 * 60 * 1000
const REMOTE = /\bvisioconference\b/

export const univtoulouse1Reader: SchoolReader = (event) => {
  let title = squeeze(event.title.replace(/^\*+/, ""))
  const take = (pattern: RegExp): string | null => {
    const found = pattern.exec(title)
    if (found) title = squeeze(title.replace(pattern, ""))
    return found?.[1] ?? null
  }
  const groupBefore = take(GROUP_PREFIX)
  const prefix = take(PREFIX)
  const suffix = take(SUFFIX)
  const groupAfter = take(GROUP_SUFFIX)

  const lines = linesOf(event.description.replace(WRAPPED_CARD, "$1 $2"))
  const names = lines.filter((line) => !isGroup(line) && readCapitalName(line))
  const others = lines.filter(
    (line) =>
      !isGroup(line) && !names.includes(line) && !NOISE.test(fold(line)),
  )
  const isUnknown = lines.some((line) => fold(line) === "non determine")
  // "Matière-oral" is a course with an oral exam: its classes are short.
  const isOralExam =
    /\boral(?: ?-? ?G\d.*)?$/i.test(event.title) &&
    event.end.getTime() - event.start.getTime() >= LONGER_THAN_A_CLASS

  // The contact of the programme, and the invigilators of an exam, stand before
  // the teacher. The contact is alone when the teacher is not known, as in most
  // exams. An oral exam and a class in several rooms have a teacher per room.
  const isContactAlone =
    isUnknown || (names.length === 1 && prefix?.startsWith("EXAMEN"))
  const isShared =
    isOralExam || prefix === "ORAUX" || event.location.includes(",")
  const teachers = isContactAlone ? [] : isShared ? names : names.slice(-1)

  const isExam =
    TYPES.get(prefix ?? "") === EventType.EXAM ||
    /^PARTIEL\b|^Concours blanc\b/i.test(title) ||
    isOralExam ||
    others.some((line) => /\bepreuve\b/.test(fold(line)))
  const labels: ReadingLabel[] = [
    ...(prefix === "ORAUX" || isOralExam ? ["Oral" as const] : []),
    ...(/^Rattrapage\b/i.test(title) ? ["Rattrapage" as const] : []),
    ...(others.some((line) => REMOTE.test(fold(line)))
      ? ["À distance" as const]
      : []),
  ]
  return {
    title,
    location: event.location.split(",").map(squeeze).join(", "),
    teachers,
    type: isExam
      ? EventType.EXAM
      : (TYPES.get(prefix ?? "") ??
        TYPES.get(suffix ?? "") ??
        (LECTURE_ONLY.test(title) ? EventType.CM : EventType.CLASS)),
    labels,
    groups: [
      ...(groupBefore ? [groupBefore] : []),
      ...(groupAfter ? [groupAfter] : []),
      ...lines.filter(isGroup),
    ],
    notes: [
      ...(prefix && /\d/.test(prefix) ? [prefix] : []),
      ...(suffix && /oral/i.test(suffix) && !isOralExam
        ? ["Matière à l'oral"]
        : []),
      ...others,
    ],
  }
}
