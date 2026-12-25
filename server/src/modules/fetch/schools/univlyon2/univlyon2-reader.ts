import { EventType } from "modules/fetch/models/event.model"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import {
  CAPITALS,
  fold,
  linesOf,
  SMALLS,
  squeeze,
  unique,
} from "modules/fetch/readers/text"

/*
 * ADE writes the title "Droit constitutionnel - TD003". The description holds
 * remarks, then one line like the title for each course that shares the class,
 * a word for the activity ("Examen"), and the teachers in capitals at the end.
 */

const COURSE = /^(\S.*?) - ([A-Z]{2,3})\s?(\d{2,3}(?:-\d{1,3})*|)$/

// Also ME (mémoire), ST (stage), FD, SP and JE, which are only classes.
const COURSE_KINDS = new Set("CM TD TP PR QCM ME ST FD SP JE".split(" "))
const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
  PR: EventType.PROJECT,
  QCM: EventType.EXAM,
}

interface Course {
  name: string
  kind: string
  number: string
}

const readCourse = (line: string): Course | null => {
  const match = COURSE.exec(line)
  if (!match || !COURSE_KINDS.has(match[2])) return null
  return { name: match[1], kind: match[2], number: match[3] }
}

/** "3MTF01 - RE001" is a whole year of a degree, in the codes of the office. */
const PROMOTION = /^[0-9A-Z]{4,8} - RE\d{3}$/

const ACTIVITY =
  /^(?:Atelier|Examen|Réunion|Formation|Rencontres - Tables rondes|Soutenance|Contrôle (?:continu - CC|terminal - CT))$/
// The type and the labels say the other ones.
const ACTIVITY_TO_SHOW =
  /^(?:Atelier|Réunion|Formation|Rencontres - Tables rondes)$/
const EXAM_LINE =
  /^(?:examen\b|controle (?:continu|terminal)(?: - c[ct])?$|devoir sur table|cc fin de semestre|evaluation finale|esame finale|oraux$)/
const EXAM_TITLE = /^cc - |\bcc obligatoire\b|\bexamen\b/
// Judged by a jury, without a test to sit, even above a line "Examen".
const DEFENCE = /soutenance/
const AROUND_AN_EXAM =
  /prepa|correction|(?<!p)revision|consultation|remise|copies|sujet/

const NAME = new RegExp(
  `^[${CAPITALS}][${CAPITALS}'’.-]*(?: [${CAPITALS}][${CAPITALS}'’.-]*){1,5}$`,
)
// SALLE is left out: it can be a family name.
const NOT_A_NAME =
  /(?:^| )(?:examens?|oraux|oral|cours|groupes?|ratt|rattrapage|fermeture|campus|bdr|visio|annul\S*|report\S*|confirmer|definir|preciser|soutenances?|licence|master|tt|td|tp|cm|cc|amphi|seance|devoir|projets?|atelier|reunion|semaine|enseignants?|intervenants?|vacataires?|autonomie)(?: |$)/

// "Marie DUPONT" above the course, when nobody is below it.
const NAME_ABOVE = new RegExp(
  `^[${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)? [${CAPITALS}][${CAPITALS}'’-]+$`,
)

const isTeacher = (line: string) =>
  NAME.test(line) && !NOT_A_NAME.test(fold(line))

/** The names at the end, under a course, a year or an activity. */
const splitTeachers = (lines: string[]) => {
  let start = lines.length
  while (start > 0 && isTeacher(lines[start - 1])) start--
  const above = lines[start - 1]
  const isUnderACourse =
    above !== undefined &&
    (COURSE.test(above) || ACTIVITY.test(above) || PROMOTION.test(above))
  if (isUnderACourse && start < lines.length)
    return { teachers: lines.slice(start), others: lines.slice(0, start) }
  const [first = "", next = ""] = lines
  return NAME_ABOVE.test(first) &&
    !NOT_A_NAME.test(fold(first)) &&
    COURSE.test(next)
    ? { teachers: [first], others: lines.slice(1) }
    : { teachers: [], others: lines }
}

// Four versions of one sports class: with a mark, without, as a bonus, or for
// the students of the IEP.
const SPORT_VERSION = / (?:NN|NO|BO|IEP(?:\/IUT)?)$/
const LEVEL = / ?\[niveau visé ([ABC]\d(?:\.\d)?)\](?: prérequis ([ABC]\d))?/
const ROOM_FIRST = /^([A-Z]\.?\d{3}) (?=[A-Z])/

const withoutVersion = (name: string) =>
  name.replace(SPORT_VERSION, "").replace(LEVEL, "")

/** "Niveau visé B2, prérequis B1" */
const readLevel = (name: string): string | null => {
  const level = LEVEL.exec(name)
  return (
    level &&
    `Niveau visé ${level[1]}${level[2] ? `, prérequis ${level[2]}` : ""}`
  )
}

/** Another course of the same class, with its level written like the first. */
const nameOfOther = (name: string): string => {
  const level = readLevel(name)
  return level
    ? `${name.replace(LEVEL, "")}, ${level.replace("Niveau", "niveau")}`
    : name
}

const readTitle = (title: string, courses: Course[]) => {
  const notes: string[] = []
  let name =
    readCourse(title)?.name ??
    title.replace(
      / - (?:CM|TD|TP)\d{3}(?:(?:-\d{1,3})+| - (?:EXAMEN|SOUTENANCES?))$/,
      "",
    )
  name = name.replace(/^CC - (?=\S{3})/, "")

  const room = ROOM_FIRST.exec(name)
  if (room && courses.some((course) => room.input.endsWith(` ${course.name}`)))
    name = name.slice(room[0].length)

  const sport = name.replace(SPORT_VERSION, "")
  const isShared = courses.some(
    (course) =>
      course.name !== name && course.name.replace(SPORT_VERSION, "") === sport,
  )
  if (isShared) name = sport

  const level = readLevel(name)
  if (level) {
    name = name.replace(LEVEL, "")
    notes.push(level)
  }
  return { name, notes, room: room?.[1] }
}

const ONLINE = /^(?:(?:cours|séance) )?(?:en )?visio/i
const NO_ROOM_YET = "- Demande de salle -"

const sameText = (text: string) => fold(text).replace(/[^a-z0-9]/g, "")

const withoutPlurals = (text: string) => sameText(text.replace(/s\b/g, ""))

/** "EO - Grec débutant 1" is the course "Grec débutants 1". */
const isOneOf = (name: string, title: string) => {
  const other = withoutVersion(name).replace(/^EO - /, "")
  const [a, b] = [sameText(other), sameText(title)]
  return (
    a.includes(b) ||
    b.includes(a) ||
    withoutPlurals(other) === withoutPlurals(title)
  )
}

export const univlyon2Reader: SchoolReader = (event) => {
  const title = squeeze(event.title)
  const { teachers, others } = splitTeachers(linesOf(event.description))

  const courses: Course[] = []
  const groups: string[] = []
  const remarks: string[] = []
  let isExam = EXAM_TITLE.test(fold(title)) && !AROUND_AN_EXAM.test(fold(title))
  for (const line of others) {
    if (EXAM_LINE.test(fold(line))) isExam = true
    const course = readCourse(line)
    if (PROMOTION.test(line)) continue
    if (course) {
      courses.push(course)
      if (course.number) groups.push(course.kind + course.number)
    } else if (line.startsWith("Contrôle ")) remarks.push(line.slice(0, -5))
    else if (
      line !== title &&
      (!ACTIVITY.test(line) || ACTIVITY_TO_SHOW.test(line))
    )
      remarks.push(line)
  }

  const titleCourse = readCourse(title)
  const kind = (titleCourse ?? courses[0])?.kind ?? ""
  const { name, notes, room } = readTitle(title, courses)
  const rooms = event.location
    .split(",")
    .map(squeeze)
    .filter((place) => place && place !== NO_ROOM_YET)
    .sort()
  const roomInTitle =
    room &&
    name !== titleCourse?.name &&
    !rooms.some((place) => sameText(place) === sameText(room))
      ? [`Salle ${room}`]
      : []

  const text = [title, ...others].join("\n")
  const isDefence = DEFENCE.test(fold(text)) && !/prepa/.test(fold(text))
  if (isDefence) isExam = false
  if (kind === "QCM") notes.push("QCM")
  const labels: ReadingLabel[] = []
  if (
    rooms.some((place) => /^(?:MOODLE|TEAMS|ZOOM)$/.test(place)) ||
    remarks.some((line) => ONLINE.test(line) && !/confirmer/i.test(line))
  )
    labels.push("À distance")
  if (remarks.some((line) => /^ratt/i.test(line))) labels.push("Rattrapage")
  if (isDefence) labels.push("Soutenance")
  if (isExam && remarks.some((line) => /^CC\b.* \(?TT\)?$/.test(line)))
    labels.push("Tiers temps")
  if (isExam && /^oraux$/im.test(text)) labels.push("Oral")
  if (/\b(?:en autonomie|travail autonome)\b|- autonomie$/i.test(title))
    labels.push("En autonomie")

  return {
    title: name,
    location: rooms.join(", "),
    // A "Formation" lists the people who attend it.
    teachers:
      others.includes("Formation") && teachers.length > 3 ? [] : teachers,
    type: isExam ? EventType.EXAM : (TYPES[kind] ?? EventType.CLASS),
    labels,
    groups,
    notes: unique([
      ...remarks,
      ...roomInTitle,
      ...notes,
      ...courses
        .map((course) => course.name)
        .filter((other) => !isOneOf(other, name))
        .map(nameOfOther),
    ]),
  }
}
