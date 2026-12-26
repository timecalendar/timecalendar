import { EventType } from "modules/fetch/models/event.model"
import {
  hyperplanningReader,
  isHyperplanning,
} from "modules/fetch/readers/hyperplanning"
import {
  Reading,
  ReadingLabel,
  SchoolReader,
} from "modules/fetch/readers/school-reader"
import { fold, linesOf, squeeze } from "modules/fetch/readers/text"

/*
 * Two tools. Law and economics are on Hyperplanning. The others write
 * "Course CM n°2 (group, group)" as the title, and as the description the same
 * course again, or a remark: a link, a room, a name.
 */

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}

const CIVILITY = /^(?:M|Mme|Mlle|Mr|Dr)\.? (?=.{2})/

// "Z9-999 (mixte info 32 postes)", "Informatique Z2-999 18+1 postes".
const SEATS = / (?:\([^()]*\d+ postes\)|\d+(?:\+\d+)? postes)/g
// "2026 EXAMEN", "Concours blanc 3": some planners leave the type empty.
const EXAM_NOTE = /^20\d\d (?:examens?|controle continu)\b|^concours blanc\b/
// "Examen - IAE - M1 - 58 étu - Résa AP": how many seats, who books the room.
const FOR_THE_PLANNER = / ?- ?\d+ étu(?=$| -)| ?- Résa AP$/g
const LEADING_TYPE = /^(CM|TD)(?: +|(?=\p{Lu}\p{Ll}))/u

/** The tool holds "TD Dt Civil (Cts Spéciaux" without its last bracket. */
const closeBracket = (title: string): string =>
  title.lastIndexOf("(") > title.lastIndexOf(")") ? `${title})` : title

const readHyperplanning: SchoolReader = (event) => {
  const reading = hyperplanningReader(event)
  const { title = "", teachers, groups = [], notes = [] } = reading
  if (!teachers) return reading

  const kind = LEADING_TYPE.exec(title)
  const isExam =
    reading.type === EventType.EXAM ||
    notes.some((note) => EXAM_NOTE.test(fold(note)))
  const type = reading.type ?? (kind ? TYPES[kind[1]] : undefined)
  return {
    ...reading,
    title: closeBracket(
      title.slice(kind?.[0].length ?? 0).replace(FOR_THE_PLANNER, ""),
    ),
    location: reading.location?.replace(SEATS, ""),
    teachers: teachers.map((name) => name.replace(CIVILITY, "")),
    type: isExam ? EventType.EXAM : type,
    // "1TEST" is a group that the planners try things with, and the options
    // hold the other names of the course: "UE Finance de marchés".
    groups: groups
      .filter((group) => !/^\d?TEST\b|^(?:UE|CM) (?!gr)[^\d]{4}/i.test(group))
      .map((group) => group.replace(/ NE PAS SUPPRIMER$/, "")),
    notes: notes.filter(
      (note) => !notes.some((other) => other !== note && other.includes(note)),
    ),
  }
}

/** "Course (one (two))" gives "Course" and "one (two)". */
const splitLastBracket = (text: string): [string, string] => {
  if (!text.endsWith(")")) return [text, ""]
  let depth = 0
  for (let index = text.length - 1; index > 0; index--) {
    if (text[index] === ")") depth++
    if (text[index] === "(") depth--
    if (depth === 0)
      return [text.slice(0, index).trim(), text.slice(index + 1, -1)]
  }
  return [text, ""]
}

// "Droit pénal sans TD" is the name of a course.
const TYPE_WORD =
  /(?<! (?:à|avec|sans))(?:^|[^A-Za-zÀ-ÿ])(CM|TD|TP)(?![A-Za-zÀ-ÿ])/
const TRAILING_TYPE =
  /(?<=.{2})(?<! (?:à|avec|sans))[ -]+((?:CM|TD|TP)(?: ?(?:n° ?)?\d+)?)$/
const TRAILING_GROUP = /-(Gpe [A-Z]?\d?)$/

const NOT_AN_EXAM =
  /(?<!p)revision|prepa|accompagnement|presentation|annales|correction|consultation|pour le controle/
const EXAM = /^\W*examens?\b|\bcontrole continu\b| - cc - | - qcm$/

const CANCELED = /^(?:cours |td |cm |seance )?annulee?s?\b/
const REMOTE =
  /^(?:(?:le )?cours (?:se fera )?en )?(?:zoom|visio|distanciel|asynchrone)\b/
const MEETING_LINK =
  /https?:\/\/\S*(?:zoom\.us|teams\.microsoft|rendez-vous\.renater)/
const REMOTE_ROOM = /^distanciel|\bvirt(?:uelle)?\b/

// "avec Marie DUPONT", "Intervenante Marie Dupont", alone on its line.
const TEACHER =
  /^(?:avec|intervenante?|enseignante?) :? ?(\p{Lu}[\p{L}-]+(?: \p{Lu}[\p{L}'’-]+){1,3})$/iu

const readTeacher = (line: string): string | null => {
  const name = TEACHER.exec(line)?.[1] ?? null
  return name && name.split(" ").every((word) => /^\p{Lu}/u.test(word))
    ? name
    : null
}

/** "Batiment : Pessac\nSalle : Amphi 1" gives "Amphi 1 (Pessac)". */
const readRoom = (location: string): string => {
  const [, building, room] =
    /^B[aâ]timent : (.*)\nSalle : (.*)$/.exec(location) ?? []
  return room
    ? `${room} (${building.replace(/_/g, " ")})`
    : squeeze(location.replace(/\*+$/, ""))
}

const letters = (text: string) => fold(text).replace(/[^a-z0-9]/g, "")

const readCourse: SchoolReader = (event): Reading => {
  const written = squeeze(event.title.replace(/\\"/g, '"'))
  const [course, bracket] = splitLastBracket(written)
  const isCourseSaid = (line: string) =>
    letters(line).endsWith(letters(course)) ||
    letters(line) === letters(written)

  const lines = linesOf(event.description.replace(/\\"/g, '"')).filter(
    (line) => !isCourseSaid(line),
  )
  const teachers: string[] = []
  const notes: string[] = []
  for (const line of lines) {
    const teacher = readTeacher(line)
    if (teacher) teachers.push(teacher)
    else notes.push(line)
  }

  const text = fold(course)
  const isDefence = /\bsoutenances?\b/.test(text)
  const isExam = EXAM.test(text) && !NOT_AN_EXAM.test(text) && !isDefence
  const type = TYPES[TYPE_WORD.exec(course)?.[1] ?? ""] ?? EventType.CLASS
  const group = TRAILING_GROUP.exec(course)
  const kind = isExam ? null : TRAILING_TYPE.exec(course)
  const title = course.slice(0, (group ?? kind)?.index ?? course.length)
  const location = readRoom(event.location)
  const isRemote =
    REMOTE_ROOM.test(fold(location)) ||
    notes.some((note) => REMOTE.test(fold(note))) ||
    (location === "" && MEETING_LINK.test(notes[0] ?? ""))
  const labels: ReadingLabel[] = [
    ...(isRemote ? ["À distance" as const] : []),
    ...(/\bautonomie\b|\bautoformation\b/.test(text)
      ? ["En autonomie" as const]
      : []),
    ...(isDefence && !NOT_AN_EXAM.test(text) ? ["Soutenance" as const] : []),
  ]

  return {
    title,
    location,
    teachers,
    type: isExam ? EventType.EXAM : type,
    labels,
    groups: bracket
      .split(/, ?/)
      .concat(group?.[1] ?? "")
      .filter(Boolean),
    canceled: notes.some((note) => CANCELED.test(fold(note))),
    // "CM n°3": the number of the class.
    notes: [...(kind && /\d/.test(kind[1]) ? [kind[1]] : []), ...notes],
  }
}

export const univbordeauxReader: SchoolReader = (event) =>
  isHyperplanning(event) ? readHyperplanning(event) : readCourse(event)
