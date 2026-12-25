import { EventType } from "modules/fetch/models/event.model"
import { readCapitalName } from "modules/fetch/readers/capital-name"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import { fold, linesOf, squeeze, wordsOf } from "modules/fetch/readers/text"

/*
 * ADE. A code of group per line, then the subject, then the teachers:
 *
 *   title: Droit des contrats Gr03
 *   2ABCDE12 Gr03
 *   Droit des contrats
 *   DUPONT MARIE
 *   MARTIN_Paul
 */

// "2ABCDE12 Gr01 B", "2ABCDE09 Labo Gr15A", "L2ABCD-Events-Gr20",
// "A5ABCDGr Evènements", "MSO M1 ABCD", "2ème année Filière Droit"
const GROUP_CODE =
  /^(?=\D?\d)[A-Z0-9]{5,9} ?-?(?:Labo )?(?:Gr|TC\d|Events-|Affichage$)/
const GROUP_NAME =
  /^(?:(?:MIDO|MSO|TC-S\d|LSO\d) [A-Z0-9 ]+|LSO\d|L\d (?:DL|Apprentissage)|\dème année .+)$/
const isGroup = (line: string): boolean =>
  GROUP_CODE.test(line) || GROUP_NAME.test(line)

// What a teacher asks of the office that plans the rooms.
const REQUEST =
  /\bmerci\b|\belèves\b|\b\d+ étudiants\b|^bonjour\b|^\d+h à la suite|\bADE\b/i

const EXAM_PREFIX =
  /^(?:(?:EX|Ex|PA)(?: DAUPHINE)? ?[:.-] ?|EX |EXAMEN |Contrôle continu ?: |CC\d? ?:? )(?=\S)/
const EXAM_SUFFIX = / (?:- EXAMEN|EX CC)$/
const DEFENCE = /^Soutenances? : /
const THIRD_TIME = /[ -]+(?:1\/3|Tiers) temps$/i
const REMOTE = / (?:\(ONLINE\)|- DIST|(?:EN )?DISTANCIEL)$/
const APPRENTICES = / ?\(app\)$/

const KIND_SUFFIX = / (CM|TD|TP|(?:COURS )?AMPHI|Cours|GROUPE)$/
const TYPES = new Map([
  ["CM", EventType.CM],
  ["COURS AMPHI", EventType.CM],
  ["AMPHI", EventType.CM],
  ["TD", EventType.TD],
  ["TP", EventType.TP],
])
// "Gr01", "GrB", "Gr 9 et 15", "GROUPE 1 PUIS 2"
const GROUP_SUFFIX =
  / (?:Gr ?\d{1,2}(?: et \d{1,2})?|Gr[A-H]|GROUPE \d(?: PUIS \d)?)$/

/** "HEG" under "Histoire de l'entreprise et de la gestion". */
const isInitialsOf = (code: string, title: string): boolean =>
  /^[A-Z]{2,6}$/.test(code) &&
  wordsOf(title)
    .filter((word) => word.length > 3)
    .map((word) => word[0])
    .join("") === code.toLowerCase()

const readRoom = (room: string): string =>
  squeeze(room.replace(/ \((?:bruit|\d+ places)\)$/, ""))

const readTeacher = (line: string): string | null => {
  const name = squeeze(line.replace(/_/g, " "))
  return splitName(name) ? name : readCapitalName(name)
}

export const univdauphineReader: SchoolReader = (event) => {
  let title = squeeze(event.title)
  const take = (pattern: RegExp): string | null => {
    const found = pattern.exec(title)
    if (!found || found[0].length === title.length) return null
    title = squeeze(title.replace(pattern, ""))
    return squeeze(found[1] ?? found[0])
  }

  const isThirdTime = take(THIRD_TIME) !== null
  const isRemote = take(REMOTE) !== null || /^DISTANCIEL$/i.test(event.location)
  const test = take(EXAM_PREFIX) ?? take(EXAM_SUFFIX)
  const isDefence =
    test !== null && (take(DEFENCE) !== null || /^Soutenances?\b/.test(title))
  const isExam = test !== null && !isDefence
  const isApprentices = take(APPRENTICES) !== null
  const room = / (Amphi \d+)$/.exec(title)?.[1]
  if (room && event.location.includes(room)) take(/ Amphi \d+$/)
  const group = take(GROUP_SUFFIX)
  const kind = take(KIND_SUFFIX)

  const lines = linesOf(event.description)
  const groups = lines.filter(isGroup)
  const teachers = lines.flatMap((line) =>
    isGroup(line) ? [] : (readTeacher(line) ?? []),
  )
  const said = fold(event.title)
  const others = lines.filter(
    (line) =>
      !isGroup(line) &&
      !readTeacher(line) &&
      !REQUEST.test(line) &&
      !/^options?$/i.test(line) &&
      !isInitialsOf(line, title) &&
      !said.includes(fold(line)),
  )

  const labels: ReadingLabel[] = [
    ...(isDefence ? ["Soutenance" as const] : []),
    ...(isThirdTime ? ["Tiers temps" as const] : []),
    ...(isRemote ? ["À distance" as const] : []),
  ]
  return {
    title,
    location: event.location.split(",").map(readRoom).join(", "),
    teachers,
    type: isExam ? EventType.EXAM : (TYPES.get(kind ?? "") ?? EventType.CLASS),
    labels,
    groups:
      group && !groups.some((code) => code.endsWith(` ${group}`))
        ? [group, ...groups]
        : groups,
    notes: [
      ...(test && /^CC\d/.test(test) ? [test.slice(0, 3)] : []),
      ...(isApprentices ? ["Apprentissage"] : []),
      ...others,
    ],
  }
}
