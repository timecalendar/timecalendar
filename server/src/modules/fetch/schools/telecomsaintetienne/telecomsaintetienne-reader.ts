import { EventType } from "modules/fetch/models/event.model"
import { readCapitalName } from "modules/fetch/readers/capital-name"
import { SchoolReader } from "modules/fetch/readers/school-reader"
import {
  CAPITALS,
  fold,
  SMALLS,
  squeeze,
  unique,
} from "modules/fetch/readers/text"

/** "TD OPTIQUE GEOMETRIQUE (S5)_TDA2 — IPSI1_A2, NR1_A2 [ÉVALUATION]". */
const TITLE =
  /^(CM|TD|TP) (.*?) ?_ ?(?:CM|TD|TP)[A-Z0-9]*(?: — ([^[]*))?( ?\[ÉVALUATION\])?$/
const SEMESTER = / ?\((?:S?\d{1,2})\)$/
const EXAM = /\[evaluation\]$|^(?:evaluations?|epreuves?|examens?|partiels?)\b/
const EXTRA_TIME = /^(?:1\/3 ?(?:tps|temps)|tiers temps)\b/i
const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}

/** "IEID1_COMMUN_A2", next to the names. */
const GROUP = /^[A-Z]+\d(?:_[A-Z0-9]+)*$/
/** "PROF1 PROF" stands for a teacher who is not known yet. */
const UNKNOWN = /^PROF\d? /
const COURSE_CODE = /_(?:CM|TD|TP)[A-Z0-9]*$/

const PERSON = `[${CAPITALS}][${CAPITALS}${SMALLS}'’-]+`
/**
 * A test or a class for one student has the name of the student in its title:
 * "Epreuve de substitution - Prénom Nom", "... concerne uniquement NOM PRENOM".
 */
const ONE_STUDENT = new RegExp(
  `^((?:[EÉeé]preuve|[EÉeé]valuation|[Rr]attrap|[Ss]outenance|[Tt]iers).*?)` +
    `(?: ?[-:] ?(?:concerne )?(?:uniquement )?(?:pour )?| (?:concerne|pour) (?:uniquement )?)` +
    `${PERSON}(?: ${PERSON}){1,3}$`,
)

export const telecomsaintetienneReader: SchoolReader = ({
  title,
  location,
  description,
}) => {
  const [, kind = "", course = title, titleGroups = ""] =
    TITLE.exec(title) ?? []
  const parts = description
    .replace(/ — évaluation\s*$/, "")
    .split(",")
    .map(squeeze)
    .filter(Boolean)
  const isName = (part: string) =>
    !UNKNOWN.test(part) && readCapitalName(part) !== null
  const isExtraTime = EXTRA_TIME.test(title)
  const isExam =
    isExtraTime ||
    EXAM.test(fold(title)) ||
    / — évaluation\s*$/.test(description)
  const shared = ONE_STUDENT.exec(squeeze(course))?.[1]
  const name = (shared ?? course).replace(SEMESTER, "")

  return {
    // Some titles end with a bracket that never opened.
    title: name.includes("(") ? name : name.replace(/\)$/, ""),
    location: unique(location.replace(/_/g, " ").split(", ")).join(", "),
    teachers: parts.filter(isName),
    type: isExam ? EventType.EXAM : (TYPES[kind] ?? EventType.CLASS),
    labels: [
      ...(isExtraTime ? ["Tiers temps" as const] : []),
      ...(/^soutenance/i.test(title) ? ["Soutenance" as const] : []),
    ],
    groups: [
      ...titleGroups.split(",").map(squeeze).filter(Boolean),
      ...parts.filter((part) => GROUP.test(part)),
    ],
    notes: [
      ...(shared ? ["Concerne uniquement l'étudiant convoqué"] : []),
      ...parts
        .filter(
          (part) => !isName(part) && !GROUP.test(part) && !UNKNOWN.test(part),
        )
        .map((part) => part.replace(COURSE_CODE, "").replace(SEMESTER, "")),
    ],
  }
}
