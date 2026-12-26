import { EventType } from "modules/fetch/models/event.model"
import { readCapitalName } from "modules/fetch/readers/capital-name"
import { isStaffName } from "modules/fetch/readers/celcat"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import { fold, linesOf, squeeze, unique } from "modules/fetch/readers/text"

/*
 * ADE. The title is free text. The description holds the groups, then the
 * teachers ("DUPONT Marie"), and sometimes a remark, without any label.
 */

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}
const MIXED: [RegExp, ReadingLabel][] = [
  [/\bCM ?[/-] ?TD\b/, "CM-TD"],
  [/\bCM ?[/-] ?TP\b/, "CM-TP"],
  [/\bTD ?[/-] ?TP\b/, "TD-TP"],
]

// "TP : Psychomotricité" and "PV : Pratique" start with the name of a unit.
const UNIT = /^[A-Z]{2,3} : /
const TYPE_WORD = /(?:^|[^A-Za-zÀ-ÿ])(CM|TD|TP)(?![A-Za-zÀ-ÿ])|^(TP)(?=G\d)/g

// "R9.06-Physique TP SEE2", "EC5-2 Nutrition TD1", "R2.08-Statistiques CM MG".
// The capitals at the end are the initials of a teacher.
const TRAILING_TYPE =
  /(?:(?: SEE)? |[ -]+)(?:(CM|TD|TP)(?: ?\d)?(?: SEE ?\d?)?)(?: ([A-Z]{2}(?:-[A-Z]{2})?))?$/

const readType = (
  title: string,
): { type: EventType; labels: ReadingLabel[] } => {
  const name = title.replace(UNIT, "")
  const last = TRAILING_TYPE.exec(name)
  const mixed = MIXED.find(([pattern]) => pattern.test(name))
  if (mixed) return { type: EventType.CLASS, labels: [mixed[1]] }
  // "TP SEE2 CM": CM is somebody here.
  if (last) return { type: TYPES[last[1]], labels: [] }
  const types = unique(
    [...name.matchAll(TYPE_WORD)].map((match) => match[1] ?? match[2]),
  )
  if (types.length === 1) return { type: TYPES[types[0]], labels: [] }
  const isProject =
    types.length === 0 &&
    /\bsa[eé](?![a-zà-ÿ])|projets? tut|suivi de projet/i.test(name)
  return { type: isProject ? EventType.PROJECT : EventType.CLASS, labels: [] }
}

const NOT_AN_EXAM =
  /prepa|(?<!p)revision|correction|consultation|reservation|mi-parcours|suivi de|rattrapage ds|reunion|jury|info :|controle moteur|seance de travail/
const EXAM =
  /\bexamens?\b|\bds\b|\bqcm\b|\bcontroles? (?:\d|r\d|continu)|^controle\b|^oraux\b|\bgrand oral\b/
// "Evaluation environnementale des sols" is a course.
const TITLE_EVALUATION = /^[EÉ]VALUATION (?!D[EU])[A-Z]{3}| [EÉ]valuation$/
// A remark is about the class only when it is short.
const REMARK_EXAM =
  /^(?:attention[ ,!:-]*)?(?:(?:examens?|controles?(?: continus?)?|cc|ds|evaluation)(?: (?:cc ?\d?|ple|plo|ce jour|prevue|pendant cette seance|lors de cette seance|\(oral\)|comprehension \w+))?)$/

const isExam = (title: string, notes: string[]) => {
  const text = fold(title)
  if (NOT_AN_EXAM.test(text)) return false
  return (
    EXAM.test(text) ||
    TITLE_EVALUATION.test(title) ||
    notes.some((note) => REMARK_EXAM.test(squeeze(fold(note))))
  )
}

const GROUP =
  /^(?:(?:promo|groupes?|gpe|semestre|specialite|plo|ple|td|tp|l[123]|m[12]|but ?\d|mt2e|lea|c\d :) ?(?=[ \d-]|$)|(?:espagnol|allemand|anglais|droit)\b.*\b(?:gr|groupe|l[123]|lea)\b|[a-z]{2,4} site )/
const MAX_GROUP_LENGTH = 60

const isGroup = (line: string) =>
  line.length <= MAX_GROUP_LENGTH &&
  !/ sur /.test(line) &&
  (GROUP.test(fold(line)) || / - promo$/i.test(line))

/** Never a person, and no surname has these words. */
const PLACE_OR_EVENT = /\b(?:avec|entrepot|lettres|humanites)\b/

const readTeacher = (line: string): string | null => {
  const name = line.replace(/- /g, "-")
  if (PLACE_OR_EVENT.test(fold(name))) return null
  if (name === name.toUpperCase()) return readCapitalName(name)
  return isStaffName(name) ? name : null
}

const TITLE_GROUP = "(?:groupe|gpe|gr) ?(?:[A-Z]|\\d)(?:\\.\\d)?"
// "TD gr4 droit pénal", "(CM) Histoire", "CM - Procédure", "TP1 G2.1 EC4-4".
const LEADING_TYPE = new RegExp(
  `^(?:\\((?:CM|TD|TP)\\)|(?:CM|TD|TP)(?=[ G\\d])\\d?)(?: ?(${TITLE_GROUP}|G\\d\\.\\d)(?![\\wà-ÿ]))? *-? *(?=[A-Za-zÀ-ÿ].{3})(?!d[ue']|de )`,
  "i",
)
// "Anglais - Groupe 2", "Botanique TD Groupe A", "Droit pénal TD GR 1".
const TRAILING_GROUP = new RegExp(`[ -]+(${TITLE_GROUP})$`, "i")
const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1)

const readTitle = (written: string) => {
  const groups: string[] = []
  const notes: string[] = []
  let title = written.replace(/[ -]+DISTANCIEL$/, "")
  if (UNIT.test(title)) return { title, groups, notes }

  const lead = LEADING_TYPE.exec(title)
  if (lead) {
    title = title.slice(lead[0].length)
    const kind = lead[0].slice(0, 3).trim()
    if (lead[1]) groups.push(`${kind} ${lead[1]}`)
  }
  const group = TRAILING_GROUP.exec(title)
  if (group && group.index > 2) {
    title = title.slice(0, group.index)
    groups.push(group[1])
  }
  const end = /(?:\/|-) ?(?:TD|TP)$/.test(title)
    ? null
    : TRAILING_TYPE.exec(title)
  if (end && end.index > 2) {
    title = title.slice(0, end.index)
    const name = squeeze(end[0].replace(/^[ -]+(?:SEE )?/, ""))
    if (name !== end[1]) (end[2] ? notes : groups).push(name)
  }
  return {
    title: (lead ? capitalize(title) : title).replace(/[ _-]+$/, ""),
    groups,
    notes,
  }
}

const readLines = (description: string) => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  for (const line of linesOf(description)) {
    const teacher = isGroup(line) ? null : readTeacher(line)
    if (teacher) teachers.push(teacher)
    else if (SEMESTER.test(line)) notes.push(line)
    else if (isGroup(line)) groups.push(line)
    else if (fold(line) !== "distanciel") notes.push(line)
  }
  return { teachers, groups, notes }
}

// "TD2" when the description says "L3 ES - Groupe TD 2" as well.
const isSaidBy = (group: string, others: string[]) => {
  const id = /(?:\d(?:\.\d)?|\b[A-Z])$/i.exec(group)?.[0]
  if (!id) return false
  const name = id.toLowerCase().replace(".", "\\.")
  const pattern = new RegExp(
    `(?:td|tp|gr|gpe|groupe(?: anglais)?|see|\\bg) ?${name}(?![\\w.])`,
  )
  return others.some((other) => pattern.test(fold(other)))
}

// "R9.11 PPP TD SEE" is for everybody of the programme.
const PROGRAMME = /^(?:CM|TD|TP) SEE$/
const SEMESTER = /^semestre \d$/i

/** "EXAMEN Hydrologie (P.Dupont)" */
const TITLE_TEACHER = / \(([A-Z]\.) ?([A-ZÀ-Þ][a-zà-ÿ]{2,})\)$/

// "TP SEE2 GT": the group, then the initials of the teacher.
const INITIALS = /^((?:CM|TD|TP)\b.*) [A-Z-]{2,5}$/

/** "9999 SALLE DE COURS" gives "Salle 9999". */
const readRoom = (room: string) =>
  room.replace(/^([A-Z]?\d{3,4}[A-Z]?) +SALLE (?:DE COURS|TD)$/, "Salle $1")

const isRemote = (title: string, description: string) =>
  /\bdistanciel\b/i.test(title) || /^distanciel$/im.test(description)

export const univlittoralReader: SchoolReader = (event) => {
  const signed = squeeze(event.title)
  const signature = TITLE_TEACHER.exec(signed)
  const written = signature ? signed.slice(0, signature.index) : signed
  const lines = readLines(event.description)
  const { groups, notes } = lines
  const teachers =
    signature && lines.teachers.length === 0
      ? [`${signature[1]} ${signature[2]}`]
      : lines.teachers
  const exam = isExam(written, notes)
  const text = fold(written)
  const { type, labels } = readType(written)
  // What comes around the name of an exam says when and for whom it is.
  const isDefence = /^\W*(?:examen .*)?soutenances?\b/.test(text)
  const read =
    exam || isDefence
      ? { title: written, groups: [], notes: [] }
      : readTitle(written)

  // The initials are useful only when nobody is named.
  const withInitials =
    teachers.length > 0
      ? read.notes.flatMap((note) => INITIALS.exec(note)?.[1] ?? [])
      : []
  return {
    title: read.title,
    location: event.location
      .split(/,(?=\S)/)
      .map(readRoom)
      .join(", "),
    teachers,
    type: exam ? EventType.EXAM : isDefence ? EventType.CLASS : type,
    labels: [
      ...(exam ? [] : labels),
      ...(isRemote(written, event.description) ? ["À distance" as const] : []),
      ...(/autonomie/.test(text) ? ["En autonomie" as const] : []),
      ...(isDefence ? ["Soutenance" as const] : []),
      ...(exam && /\borau?[lx]\b/.test(text) ? ["Oral" as const] : []),
      ...(/^rattrapages?\b/.test(text) || (exam && /rattrapage/.test(text))
        ? ["Rattrapage" as const]
        : []),
      ...(exam && /1\/3 ?(?:tps|temps)|tiers.temps/.test(text)
        ? ["Tiers temps" as const]
        : []),
    ],
    groups: [
      ...[
        ...read.groups,
        ...withInitials.filter((group) => /\d/.test(group)),
      ].filter((group) => !PROGRAMME.test(group) && !isSaidBy(group, groups)),
      ...groups,
    ],
    canceled: /^\W*annule/.test(text),
    notes: [
      ...read.notes.filter(
        (note) => teachers.length === 0 || !INITIALS.test(note),
      ),
      ...notes,
    ],
  }
}
