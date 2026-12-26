import { EventType } from "modules/fetch/models/event.model"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import { fold, linesOf, squeeze, unique } from "modules/fetch/readers/text"

/*
 * ADE behind a gateway: one resource per line, in no order. The name of the
 * session is the only free text, and the title is often a code, "TD_UE 5_Q4".
 */

/** "Quart 4 [IA1-FISE-Q4]", "+ IA1-FISE Promo entière". */
const GROUP = /^(.+?) ?\[[^\]]+\]$/
const WHOLE_CLASS = /^\+ ?(.*Promo entière)$/
/** "+IA1-UE5 - UE 5 Entreprise agricole (S6)", "D4-I - Dominante 4". */
const RESOURCE = /^\+?(?:(?:[A-Z0-9&.()]+-)+[A-Z0-9&.()]+|IA\d|IS\d) - (.+)$/
/** "+D1-I - UE-1-D1 - ECUE-1.2(D1)" names nothing. */
const HAS_WORDS = /[a-zà-ÿ]{4}/
const PROGRAMME = /^(?:Ingénieur|Option|Dominante|Master|Mastère|Parcours)\b/
/** "TD Concept Aliment" has the shape of a name. */
const NOT_A_NAME = /^(?:CM|TD|TP|UE) /
const SEMESTER = / ?\(S\d(?: ?- ?S\d)?\)$/

const EXAM_TITLE =
  /^(?:partiels?|ds|qcm)\b|\bexam(?:ens?)?\b|^evaluation(?: ecrite)?$/
const EXAM_SESSION = /^examens?\b/
/** A language test that every student sits, a mock one too. */
const LANGUAGE_TEST =
  /^(?:toeic|cambridge|linguaskill)\b|^test (?:lv\d|niveau|positionnement)\b/
const NOT_AN_EXAM = /prepa|(?<!p)revision|correction|consultation|inscription/
const KINDS: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}
const LANGUAGE = /\blv\d\b|\b(?:espagnol|portugais|italien|allemand|anglais)\b/

const kindOf = (text: string): EventType | undefined =>
  KINDS[/(?:^|[_ (-])(CM|TD|TP)\d{0,2}(?=$|[_ :().-])/.exec(text)?.[1] ?? ""]

/** A title made of codes only: "CM_UE 4_FISE", "TD_LV1_Q3/G3", "TP UE6". */
const CODE_WORDS =
  /^(?:CM|TD|TP|UE|ECUE|LV|EXAMEN|RATTRAPAGE|FIS[AE]|IA|IS|GROUPE|AUTONOMIE|AUTOFORMATION|Q|G|S|D|SIP|BEA|ARN|[A-H])?$/
const isCode = (title: string): boolean =>
  /(?:UE|LV)[ _]?[A-Z\d]/.test(title) &&
  title.split(/[^A-Za-zÀ-ÿ]+/).every((word) => CODE_WORDS.test(word))

/** A longer list is the students, or every teacher of the unit. */
const MANY = 4
const MANY_IN_CLASS = 8
/** Its list is always the students who must come. */
const HELP_CLASS = /soutien|prepa/

const readTeachers = (
  names: string[],
  title: string,
  isTaught: boolean,
): string[] => {
  const text = fold(title)
  const most = isTaught && !HELP_CLASS.test(text) ? MANY_IN_CLASS : MANY
  const named = names.filter((name) =>
    (splitName(name)?.surnames ?? []).some(
      (surname) => surname.length > 3 && text.includes(fold(surname)),
    ),
  )
  // "LV2 ESP Marie Dupont": whoever else is listed is a student.
  return named.length === 0 && names.length <= most ? names : named
}

const isUnit = (unit: string): boolean => unit.startsWith("UE")

const nameOfUnit = (unit: string): string =>
  fold(unit.replace(/^UE \S+(?: :)? /, ""))

/** "UE 1 Agricultures du monde" and "UE E Agricultures du monde" are one. */
const isSameUnit = (unit: string, other: string): boolean =>
  isUnit(unit) && isUnit(other) && nameOfUnit(unit) === nameOfUnit(other)
const isOtherUnit = (unit: string, shown: string): boolean =>
  isUnit(unit) && isUnit(shown) && !isSameUnit(unit, shown)

/** The most precise name: "ECUE 3.3 ...", then "UE 3 ...", then the others. */
const readUnit = (units: string[]): string =>
  units.find((unit) => unit.startsWith("ECUE")) ??
  units.find(isUnit) ??
  units[0] ??
  ""

export const institutagromontpellierReader: SchoolReader = ({
  title,
  location,
  description,
}) => {
  const groups: string[] = []
  const units: string[] = []
  const names: string[] = []
  const remarks: string[] = []
  for (const line of linesOf(description)) {
    const group = (WHOLE_CLASS.exec(line) ?? GROUP.exec(line))?.[1]
    const resource = RESOURCE.exec(line)?.[1]
    if (group) groups.push(group)
    else if (resource) {
      if (HAS_WORDS.test(resource) && !PROGRAMME.test(resource))
        units.push(
          resource.replace(SEMESTER, "").replace(/^((?:EC)?UE)(?=\d)/, "$1 "),
        )
    } else if (splitName(line) && !NOT_A_NAME.test(line)) names.push(line)
    else if (!line.startsWith("+")) remarks.push(line)
  }

  const [session = ""] = remarks
  const unit = readUnit(units)
  const name = isCode(title) && unit ? unit : title
  const spaced = fold(title.replace(/_/g, " "))
  const about = `${spaced}\n${fold(session)}`
  const isExam =
    (EXAM_TITLE.test(spaced) ||
      LANGUAGE_TEST.test(spaced) ||
      EXAM_SESSION.test(fold(session))) &&
    !NOT_AN_EXAM.test(about)
  const written = kindOf(title) ?? kindOf(session)
  const type = isExam
    ? EventType.EXAM
    : (written ?? (LANGUAGE.test(spaced) ? EventType.TD : EventType.CLASS))
  const isAlone = /autonomie|autoformation|travail personnel/.test(about)
  const labels: ReadingLabel[] = [
    ...(isAlone ? ["En autonomie" as const] : []),
    ...(/\bsoutenances?\b|^oral defense$/.test(spaced)
      ? ["Soutenance" as const]
      : []),
    ...(/\brattrapage\b/.test(spaced) ? ["Rattrapage" as const] : []),
  ]

  return {
    title: name,
    location: location.split(",").map(squeeze).join(", "),
    teachers: unique(
      readTeachers(names, title, !isExam && written !== undefined),
    ),
    type,
    labels,
    groups,
    // One class for two years: "UE 4 : Eau" and "UE 4 : Sols".
    notes: unique([
      ...remarks,
      unit,
      ...units.filter(
        (other, index) =>
          isOtherUnit(other, unit) &&
          !units.slice(0, index).some((one) => isSameUnit(one, other)),
      ),
    ]).filter((note) => note && fold(note) !== fold(name)),
  }
}
