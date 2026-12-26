import { EventType } from "modules/fetch/models/event.model"
import { unescapeHtml } from "modules/fetch/readers/html-to-text"
import { SchoolReader } from "modules/fetch/readers/school-reader"
import {
  CAPITALS,
  fold,
  linesOf,
  squeeze,
  unique,
} from "modules/fetch/readers/text"

/*
 * NetYpareo, the timetable of many training centres for apprentices. The title
 * is "Anglais 5 - M. DUPONT - Mme MARTIN", and the first line of the
 * description holds the groups, glued: "BUT 3 GMP 26-27BUT 3 QLIO 26-27".
 */

const PERSON = new RegExp(
  `^(?:M\\.|Mme|Mlle) [${CAPITALS}][${CAPITALS}'’. -]*[${CAPITALS}]$`,
)
const CIVILITY = /^(?:M\.|Mme|Mlle) \S/
const NOBODY =
  /\b(?:autonomie|vacataires?|intervenants?|formateurs?|confirmer|definir|societe|ecole|coach|surveillants?)\b/

const NOT_GROUPS = /^(?:Personnels|Commentaires|Travail à faire|A faire)\b/
/** "Commentaires : validé le 3 mai 2026" is about a day off. */
const NOISE = /^Commentaires : validé |^Personnels :|^A faire$/
const HOMEWORK = "Travail à faire :"
/** "A faire ( documents à télécharger : sujet.pdf )", below the homework. */
const DOCUMENTS = /^A faire \( ?documents à télécharger : (.+?) ?\)$/

/** Where a group starts just after another one. */
const GLUE =
  /(?<=(?<!\d)\d\d-\d\d)(?=[A-Z])|(?<=_\d\d)(?=[A-Z]{2})|(?<=[^\s-])(?=FIP [A-Z]|TPM |TPFP |TITRE PRO |(?:BAC|BTS) [A-Z]+ LH |\d\d-\d{4} |BUT ?[A-Z\d]|MAN_?\d)/
/** One centre writes "E - " in front of every group. */
const PREFIXED = /^E ?-/
const PREFIXED_GLUE = /(?<=[^\s-])(?=E ?- *\p{L})|(?<=\d\d-\d\d)(?=[A-Z])/u
const PREFIX = /^[A-Z] ?[-_] */
/** "BUT 3 GMP 26-27", and "MAN3-26-2 G1" where the year is cut. */
const YEAR = /[ _-]+(?<!\d)\d\d-\d\d?(?= |$)/
/** Some groups go on with the employer and the name of the apprentice. */
const NAMED_GROUP =
  /\b(?:(?:TPM|TPFP) OR?MOC(?: \d{4})?|(?:BAC|BTS) [A-Z]+ LH \d{4}|TITRE PRO [A-Z]+|(?:CQP|POE) \p{Lu}\p{Ll}+)/u
const HOLDS_NAMES =
  /^(?:\d\d-\d{4} )?(?:TPM|TPFP|TITRE PRO|CQP|POE|(?:BAC|BTS) [A-Z]+ LH) [A-Z\d]/

const CODE =
  /^(?:RES ?\d{3}[A-Za-z]?|SAE ?\d{3}[A-Za-z]?(?: \(\d{3}\))?|MAN\d{3}|US[A-Z]{2}(?:[A-Z\d]{2,4}\.\d\d|\d[A-Z])|I[A-Z]{3}[A-Z]?\d[A-Z]\d|I[A-Z]{2} ?P?\d\d(?:-[A-Z])? s\d ECUE ?\d+)(?: *[-:] *| +)(?=\S)/
/** "PF-NI41-M3-IngSys - Ingénierie des systèmes": path, short name, name. */
const PATH = /^PF-NI\d\d-M\d-(?:[A-Z][\w.]*(?: \d)? ?- ?(?=\p{L}{2}))?/u
/** "RH - Congés/Absence/Maladie", in the timetable of the staff. */
const STAFF = /^RH - /
const SICK = /\/maladie\b/i

/** A slot of exams that names no course: "Partiels", "Examens 01". */
const EXAM_SLOT = /^(?:examens?|partiels?)[ \d]*$/
const LONGEST_EXAM = 6 * 60 * 60 * 1000
const EXAM =
  /^(?:examens?|partiels?|evaluation (?:preformative|voltaire))\b(?! surveill)/
const SAE = /^SA[EÉ] ?(\d{3}[A-Za-z]?)/
const PROJECT = /^(?:SA[EÉ]|(?:mini )?projets?)\b(?! personnel)/i
/** "Projet machine Spé TP" is the name of a speciality. */
const KINDS = /(?<!sp[ée] |[\p{L}\d])T[DP](?![\p{L}\d])/giu
const REMOTE = /\b(?:a distance|distanciel)\b/
const ALONE =
  /^autonomie\b|[(-] ?autonomie\)?$|^travail (?:individuel|autodirige)/

const readGroup = (group: string): string => {
  const name = squeeze(group)
  if (HOLDS_NAMES.test(name)) return NAMED_GROUP.exec(name)?.[0] ?? ""
  return squeeze(name.replace(PREFIX, "").replace(YEAR, " ")).replace(
    /[ _-]+$/,
    "",
  )
}

const compact = (text: string): string => text.replace(/\s+/g, "")

/** One centre writes the same group "SON 3" and "SON3". */
const readGroups = (line: string): string[] => {
  const groups = line
    .split(PREFIXED.test(line) ? PREFIXED_GLUE : GLUE)
    .map(readGroup)
    .filter(Boolean)
  const keys = groups.map(compact)
  return groups.filter((_, index) => keys.indexOf(keys[index]) === index)
}

/** The groups come first, or after the comments when they hold names. */
const findGroupLine = (lines: string[]): string => {
  if (lines.length > 0 && !NOT_GROUPS.test(lines[0])) return lines[0]
  return lines.find((line) => HOLDS_NAMES.test(line)) ?? ""
}

/** Without a teacher, the title of some centres ends with the groups. */
const withoutGroups = (parts: string[], groupLine: string): string[] => {
  const groups = compact(groupLine)
  let end = parts.length
  while (end > 1 && groups.includes(compact(parts[end - 1]))) end--
  return parts.slice(0, end)
}

const readRoom = (room: string): string =>
  squeeze(room.replace(/ *\(\d+\)$/, ""))

const readNotes = (lines: string[]): string[] => {
  const notes = lines
    .filter((line) => !NOISE.test(line))
    .map((line) => line.replace(DOCUMENTS, "Documents à télécharger : $1"))
  return notes[notes.length - 1] === HOMEWORK ? notes.slice(0, -1) : notes
}

export const ypareoReader: SchoolReader = ({
  title,
  location,
  description,
  start,
  end: finish,
}) => {
  const parts = title.split(" - ")
  let end = parts.length
  while (end > 1 && CIVILITY.test(parts[end - 1].trim())) end--
  const people = parts.slice(end).map(squeeze)
  const lines = linesOf(unescapeHtml(description))
  const groupLine = findGroupLine(lines)
  const course = parts
    .slice(0, end)
    .filter((part, index) => index === 0 || !HOLDS_NAMES.test(part.trim()))
  const name = squeeze(
    (people.length === 0 && groupLine
      ? withoutGroups(course, groupLine)
      : course
    ).join(" - "),
  )
  const cleanName = name
    .replace(CODE, "")
    .replace(PATH, "")
    .replace(STAFF, "")
    .replace(SICK, "")
  const words = fold(cleanName)
  const rooms = unique(location.split(", ").map(readRoom).filter(Boolean))
  const kinds = unique(cleanName.match(KINDS) ?? [])
  const sae = SAE.exec(name)?.[1]

  const readType = (): EventType => {
    if (EXAM_SLOT.test(words)) {
      const isShort = finish.getTime() - start.getTime() <= LONGEST_EXAM
      return isShort ? EventType.EXAM : EventType.CLASS
    }
    if (EXAM.test(words)) return EventType.EXAM
    if (kinds.length === 1)
      return kinds[0].toUpperCase() === "TD" ? EventType.TD : EventType.TP
    return sae || PROJECT.test(cleanName) ? EventType.PROJECT : EventType.CLASS
  }

  return {
    title: cleanName,
    location: rooms.join(", "),
    teachers: people.filter(
      (person) => PERSON.test(person) && !NOBODY.test(fold(person)),
    ),
    type: readType(),
    labels: [
      ...(kinds.length === 2 ? ["TD-TP" as const] : []),
      ...(rooms.length > 0 && rooms.every((room) => REMOTE.test(fold(room)))
        ? ["À distance" as const]
        : []),
      ...(people.some((person) => person.endsWith("_AUTONOMIE")) ||
      ALONE.test(words)
        ? ["En autonomie" as const]
        : []),
      ...(words.startsWith("soutenance") ? ["Soutenance" as const] : []),
      ...(words.startsWith("rattrapage") ? ["Rattrapage" as const] : []),
    ],
    groups: readGroups(groupLine),
    notes: [
      ...(sae ? [`SAE ${sae}`] : []),
      ...readNotes(lines.filter((line) => line !== groupLine)),
    ],
  }
}
