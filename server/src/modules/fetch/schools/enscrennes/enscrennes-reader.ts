import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import {
  Reading,
  ReadingLabel,
  SchoolReader,
} from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import { linesOf, squeeze, unique } from "modules/fetch/readers/text"

// A number of 13 digits is the time of an import, in milliseconds.
const NOISE =
  /^\(?(?:Updated|Modifi|Export)|^\d{13}$|^(?:&lt;|<).*(?:&gt;|>)$|^Pas d'[ée]quipement$|^Activit[ée] avec enseignant$|^Chariot de portables$/
// "_DUPONT Marie" is a student, invited one by one.
const STUDENT = /^_[^ ]+ /
const NOT_A_SURNAME =
  /^(?:UE|CTV|EPA|CPI|CITI|TC|EI|FISE|FISA|MSPC|FLE|TOEIC|PRD|TP|TD|CM|HSE|RMN|ENSCR?|MOD|QT|MASTER|FORUM|JURY)$/
const GROUP =
  /^(?:CP\d|\^?QT\(|(?:non-)?EI QT|FLE\d|Tutorat|CITI|Tronc commun|_(?:Bio|Form)|CPI ?\d|CPI$|Chem|El[èe]ves|Majeure|Groupe|Gr\b|S\.Gr|UEs?[ -]|@|EI ?\d|Alternants?|APP?\b|M[12]\b|Master|FIS[EA]|Fili[èe]re|MSPC|QuatrO|[A-Z]\d(?: ?\+ ?[A-Z]\d)*$|Anglais|Espagnol|Allemand|Option|Parcours|TP |TD )/i

/** Above this, the names are the students of a session, or a whole jury. */
const MAX_TEACHERS = 7

const readTeacher = (line: string) => {
  const name = splitName(line)
  if (!name || name.surnames.some((word) => NOT_A_SURNAME.test(word)))
    return null
  return [...name.surnames, ...name.firstNames].join(" ")
}

/** "CPI 2 (B2) [18]" ends with the number of students. */
const cleanGroup = (line: string) =>
  line
    .replace(/\s*(?:\[\d+\]|\*\d+\*|#\d+)$/, "")
    // "QT(5R) = ^EPA Num.": what the group is called in the timetable.
    .replace(/^\^?QT\(\w+\) = /, "")
    .replace(/^[@^_]+/, "")

const readPeople = (description: string) => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  for (const line of linesOf(description)) {
    if (NOISE.test(line)) continue
    const teacher = readTeacher(line)
    if (teacher) teachers.push(teacher)
    else if (
      line.length <= 80 &&
      GROUP.test(line) &&
      (!line.includes(":") || /^UE-[A-Z] /.test(line))
    )
      groups.push(cleanGroup(line))
    else if (!STUDENT.test(line)) notes.push(line)
  }
  const names = unique(teachers)
  return {
    teachers: names.length > MAX_TEACHERS ? [] : names,
    groups,
    notes,
  }
}

const ABOUT_AN_EXAM =
  /consultation|pr[ée]pa|prep\.|(?<!p)r[ée]vision|correction|pr[ée]sentation|r[ée]union|jury|^retour |bilan/i
const EXAM =
  /(?:^|[ (+])(?:(?:Ex\.|Exam(?:ens?)?|Partiels?|[ÉEée]val\.|Interro|2(?:i[èe]me|e|[èe]me)s? sessions?)(?![A-Za-zÀ-ÿ])|[ÉEée]valuation (?:des acquis|(?!des? |du |de l)))/i
/** "2ièmes sessions / 1er semestre": some weeks, and no exam in particular. */
const EXAM_PERIOD = /^2\S+ sessions?(?: ?\/ ?\S+ semestre)?$/i
const DEFENCE = /\bsout(?:\.|enances?\b)/i

const TYPES: [RegExp, EventType][] = [
  [/\((?:Cours|CM)(?: [^)]*)?\)/, EventType.CM],
  [/\((?:Gr )?TD ?\d*(?=[ )])|(?:^|- )TD\b/, EventType.TD],
  [/[([]TP[)\]]|(?:^|^UE S\d-\d )TP\b/, EventType.TP],
  [/^(?:Prep\. )?Projets?\b|\(Projets? /i, EventType.PROJECT],
]

const isExam = (title: string, location: string) =>
  !ABOUT_AN_EXAM.test(title) &&
  !DEFENCE.test(title) &&
  !(EXAM_PERIOD.test(title) && !location) &&
  EXAM.test(title)

const readType = (title: string, location: string): EventType => {
  if (isExam(title, location)) return EventType.EXAM
  if (DEFENCE.test(title))
    return /projets?\b|proj\./i.test(title)
      ? EventType.PROJECT
      : EventType.CLASS
  return TYPES.find(([words]) => words.test(title))?.[1] ?? EventType.CLASS
}

const LETTER_GROUP = / *\(([A-D]\d(?:\+[A-D]\d)*)\)$/
const NUMBER_GROUP =
  / (?:\((?:(?:TD|TP) )?Gr(?:oupe)?\.? ?(?:TD)?([A-Z\d](?:-[A-Z\d])?)\)|(?:[-/] ?)?Gr(?:oupe)?\.? ?([A-Z\d](?:-[A-Z\d])?))$/i
const TYPE_AT_THE_END = / *(?:\((?:Cours|CM|TD|TP)\)|\[TP\]|- TD)$/

/** "Biologie [MD]" is the class of DUPONT Marie. */
const isSignedBy = (letters: string, teacher: string) => {
  const name = splitName(teacher)
  if (!name) return false
  const initials = [...name.firstNames, ...name.surnames]
    .flatMap((word) => word.split("-"))
    .map((word) => word.charAt(0))
  return letters === initials.join("")
}

/** What the title says around the name of the course. */
const readTitle = (title: string, type: EventType, teachers: string[]) => {
  // Stars, "_" and "." only put the title first in a list.
  let name = squeeze(title.replace(/^[*_.\s]+/, "").replace(/[*'\s]+$/, ""))
  const sign = / *\[([A-Z]{2,3})\]$/.exec(name)
  if (sign && teachers.some((teacher) => isSignedBy(sign[1], teacher)))
    name = name.slice(0, sign.index)
  const group = LETTER_GROUP.exec(name) ?? NUMBER_GROUP.exec(name)
  if (group) name = name.slice(0, group.index)
  if (type !== EventType.EXAM) name = name.replace(TYPE_AT_THE_END, "")
  // "/ MM": the room is the "salle multimédia".
  name = name.replace(/(?: *\/)? MM$/, "")

  const unit = type === EventType.EXAM ? null : /^UE S\d-\d (?=\S)/.exec(name)
  if (unit) name = name.slice(unit[0].length)
  if (type === EventType.TP || type === EventType.TD)
    name = name.replace(/^T[DP](?: |-(?!Projet))(?=[A-ZÀ-Þ][^ ]{2})/, "")

  return /[a-zà-ÿ]{3}|[A-ZÀ-Þ]{2}/.test(name)
    ? {
        name,
        group: group && (group[1] ?? group[2]),
        notes: unit ? [squeeze(unit[0])] : [],
      }
    : { name: squeeze(title), group: null, notes: [] }
}

const isIn = (line: string, group: string) =>
  group.length > 1
    ? line.includes(group)
    : new RegExp(`(?:TP|TD|Gr\\.?|Groupe) ?${group}\\b`, "i").test(line)

/** "Gr3-B" in the title is often "S.Gr. TP 3-B / EI1" in the description. */
const addGroup = (groups: string[], group: string) =>
  group.split("+").every((part) => groups.some((line) => isIn(line, part)))
    ? groups
    : [/^[A-D]\d/.test(group) ? group : `Groupe ${group}`, ...groups]

const readLocation = (location: string) =>
  unique(
    location
      .split(/,(?! )/)
      .map((room) => squeeze(room).replace("Multimédia", "multimédia")),
  )
    .filter(
      (room) => room && !/^(?:une seule salle|activité sans salle)/i.test(room),
    )
    .join(", ")

const readLabels = ({ title, location }: FetcherCalendarEvent) => {
  const labels: ReadingLabel[] = []
  if (/distanciel/i.test(location) || /\[Dist\b/i.test(title))
    labels.push("À distance")
  if (DEFENCE.test(title)) labels.push("Soutenance")
  if (/rattrapp?ages?/i.test(title)) labels.push("Rattrapage")
  if (/\(autonomie\)/i.test(title)) labels.push("En autonomie")
  if (/tiers[- ]temps/i.test(title)) labels.push("Tiers temps")
  return labels
}

export const enscrennesReader: SchoolReader = (event): Reading => {
  const bare = event.title.replace(/^[*_.\s]+/, "")
  const type = readType(bare, event.location)
  const people = readPeople(event.description)
  const { name, group, notes } = readTitle(event.title, type, people.teachers)
  return {
    title: name,
    location: readLocation(event.location),
    teachers: people.teachers,
    type,
    labels: readLabels(event),
    groups: group ? addGroup(people.groups, group) : people.groups,
    notes: [...notes, ...people.notes],
  }
}
