import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { Reading, SchoolReader } from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import { fold, linesOf } from "modules/fetch/readers/text"

/*
 * ADE: the title is a code, "ITI31-ALGO-TD-02", and no line gives the name of
 * the course. The description holds groups, student numbers and teachers.
 */

const NOISE = /^\d{10,}$/
// The line is also left on whole series of ordinary TD and TP.
const EXAM_LINE = /^examens?$/i
const MOCK_EXAM_LINE = /^examens? blancs?$/i
const NUMBERED_CLASS = /-(?:CM|TDM?|TP|TUT)-\d/
const GROUP = /^(?:[A-Z0-9]+(?:[-_ .][A-Za-z0-9]+)*|M(?:aster)?-IC.*)$/
const NOT_A_PERSON =
  /^(?:salle|amphi|groupe|option|cours|tp|td|cm|projet|semaine)\b/i

const KINDS = /-(CTD|CM|TDM|TD|TP|TUT|PROJET|PROJ)(?=$|[- _(])/g
const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TDM: EventType.TD,
  TUT: EventType.TD,
  TP: EventType.TP,
  PROJ: EventType.PROJECT,
  PROJET: EventType.PROJECT,
}

const EXAM =
  /(?:^|[^a-z])(?:examens?|exams?|eval|partiels?|controle continu|ds)(?=$|[^a-z])/
const AROUND_AN_EXAM = /(?<!p)revision|correction|prepa/
const DEFENCE = /soutenance/
const AROUND_A_DEFENCE = /reservation|repas|prepa/
// TT alone is "transferts thermiques": only minutes make it extra time.
const THIRD_TIME = /tiers[- ]?temps|-tt-?\d+ ?mn/

const PERSON = "[A-Z]{1,2}\\.? ?\\p{Lu}[\\p{L}-]+"
/** "INDIV-pour A. Dupont et P. Martin": the students who come. */
const STUDENTS = new RegExp(
  `[\\s-]+pour (?!M\\. ?\\S+$)${PERSON}(?:(?:, | et )${PERSON})*[\\s,]*(?=\\)|$)`,
  "u",
)
const RESIT = /^(?:session (?:de remplacement|2)|examens? de remplacement)\b/i
/** "pour Marie Dupont", "toeic Marie DUPONT" or "SPC Marie" in a resit. */
const ONE_STUDENT =
  / pour \p{Lu}\p{Ll}+(?: \p{Lu}[\p{L}-]+)?|(?: \p{Lu}\p{Ll}+ \p{Lu}{3,}|(?<= \p{Lu}{2,}) \p{Lu}\p{Ll}+)$/u

/** The other students still have to know that it is not for all of them. */
const withoutStudents = (title: string) =>
  title.replace(
    RESIT.test(title) ? ONE_STUDENT : STUDENTS,
    " pour certains étudiants",
  )

export const insarouenReader: SchoolReader = ({
  title,
  description,
}: FetcherCalendarEvent): Reading => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  let isExam = false
  for (const line of linesOf(description)) {
    if (NOISE.test(line)) continue
    if (EXAM_LINE.test(line)) isExam = !NUMBERED_CLASS.test(title)
    else if (MOCK_EXAM_LINE.test(line)) {
      isExam = true
      notes.push(line)
    } else if (splitName(line) && !NOT_A_PERSON.test(line)) teachers.push(line)
    else if (GROUP.test(line)) groups.push(line)
    else notes.push(line)
  }

  const text = fold(title)
  const cleanTitle = withoutStudents(title)
  const isThirdTime = THIRD_TIME.test(text) || (isExam && text.endsWith("-tt"))
  isExam ||= isThirdTime || (EXAM.test(text) && !AROUND_AN_EXAM.test(text))
  const isDefence = DEFENCE.test(text) && !AROUND_A_DEFENCE.test(text)
  const kind = [...title.matchAll(KINDS)].pop()?.[1] ?? ""
  return {
    title: cleanTitle === title ? undefined : cleanTitle,
    teachers,
    type: isExam ? EventType.EXAM : (TYPES[kind] ?? EventType.CLASS),
    labels: [
      ...(kind === "CTD" && !isExam ? ["CM-TD" as const] : []),
      ...(isThirdTime ? ["Tiers temps" as const] : []),
      ...(isDefence ? ["Soutenance" as const] : []),
      ...(!isExam && /^rattrapage\b/.test(text) ? ["Rattrapage" as const] : []),
    ],
    groups,
    notes,
  }
}
