import { EventType } from "modules/fetch/models/event.model"
import { isStaffName } from "modules/fetch/readers/celcat"
import { htmlLines } from "modules/fetch/readers/html-to-text"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import {
  fold,
  linesOf,
  squeeze,
  unique,
  wordsOf,
} from "modules/fetch/readers/text"

/*
 * Aimaira serves several schools with one address. The title has three parts,
 * "Course | Kind | SURNAME First, SURNAME First", and two may be empty.
 */

const CANCELED = /^\(annulée?\)\s*/i
/**
 * Year, semester, option and programme: "S05 - ", "S07_", "ING2_S08_GB2 - ",
 * "ING3_S09_A4 ", "S04_CC_", "3.S2.", "B2_GI_", "B3EIR-", "26-27 - ".
 */
const PREFIX =
  /^(?:- |\d\d-\d\d - |(?:ING\d?_)?S\d\d(?:_[A-Z]{1,4}\d?(?=_| - )|_[A-Z]\d(?= )){0,2}[ _#-]+(?=\S{3}|\p{Lu}\p{Ll} )|(?:\d\.S\d)?\.(?=\p{L})|B\d(?:_[A-Z]{2})?_(?=\S{3})|B\d[A-Z]{3}- ?)/u
/** "GI/TNC_", alone or after the semester. */
const PROGRAMME = /^[A-Z]{2,3}\/[A-Z]{2,3}_/
const TRAILING_GROUP = / (Gr\.? ?\d{1,2})$/

const KINDS: [RegExp, EventType][] = [
  [/^(?:examen|partiel|evaluation)/, EventType.EXAM],
  [/\/t[dp]$/, EventType.CLASS],
  [/^(?:cours magistra|cm\b)/, EventType.CM],
  [/^(?:travaux dirig|td\b)/, EventType.TD],
  [/^(?:travaux prat|tp\b)/, EventType.TP],
  [/^projet/, EventType.PROJECT],
]
const LABELS: Record<string, ReadingLabel> = {
  "cm/td": "CM-TD",
  "td/tp": "TD-TP",
  autonomie: "En autonomie",
  "en ligne": "À distance",
  distanciel: "À distance",
  "e-learning": "À distance",
}
const TITLE_EXAM = /^(?:partiels?|examens?)\b/
/** "PARTIELS" over a whole day is a period, not a test. */
const MAX_EXAM_HOURS = 6
/** "EXAMEN DE TP": the kind says more than the exam tag. */
const PLAIN_EXAM = /^(?:examens?|evaluations?)(?: oral)?$/
/** The description of a class says that this one is a test. */
const NOTE_EXAM =
  /^(?:partiel\b.*|examen(?: (?:ecrit|oral|u\d+).*)?|evaluation orale)$/
const NOTE_DEFENCE = /^soutenances?(?! (?:entrainement|blanche))\b/
/** Who gets extra time is private. */
const EXTRA_TIME_PEOPLE = /tiers[- ]temps ?: ?\p{Lu}.*$/iu
const REMOTE_PLACE = /^(?:en ligne|webinaire)/i

/** "A307 (écran mobile)", "B3 écran fixe + TB", "A119 (réservée ELEC)". */
const EQUIPMENT =
  / \((?:écran|réservée|smartboard)[^)]*\)| (?:- )?écran (?:fixe|mobile)| \+ TB$| TB$/g
/** People from outside: "ACME Organisme", "INTERVENANTS Multiples". */
const COMPANY =
  /\b(?:organisme|societe|multiples|plateforme|online|coach|autonomie)\b/

/** "DUPONTMarie": a list of students that lost its spaces. */
const LOST_SPACE = /^([\p{Lu}' -]{2,})(\p{Lu}\p{Ll}[\p{L} '-]*)$/u

/** Who sits a remedial test is private. */
const withoutStudents = (notes: string[]): string[] => {
  const spaced = notes.map((note) => note.replace(LOST_SPACE, "$1 $2"))
  return spaced.some((note) => /\brattrapage/.test(fold(note)))
    ? spaced.filter((note) => !isStaffName(squeeze(note)))
    : spaced
}

/** Stands for the speaker who is not known yet. */
const PLACEHOLDER = "DUMBLEDORE Albus"

const isPerson = (name: string): boolean =>
  name !== PLACEHOLDER &&
  isStaffName(name) &&
  splitName(name) !== null &&
  !COMPANY.test(fold(name))

/** "&eacute;" in descriptions written with a rich text editor. */
const ACCENTS: Record<string, string> = {
  acute: "\u0301",
  grave: "\u0300",
  circ: "\u0302",
  uml: "\u0308",
  cedil: "\u0327",
}
const richTextLines = (html: string): string[] =>
  htmlLines(html.replace(/<\/td>/g, " </td>")).map((line) =>
    line
      .replace(
        /&([a-zA-Z])(acute|grave|circ|uml|cedil);/g,
        (_, letter: string, accent: string) => letter + ACCENTS[accent],
      )
      .normalize("NFC"),
  )

const wordKey = (text: string) => wordsOf(text).sort().join(" ")

const readRooms = (location: string): string =>
  unique(
    location
      .split(",")
      .map((room) => squeeze(room.replace(EQUIPMENT, "").replace(/_/g, " "))),
  )
    .filter(Boolean)
    .sort()
    .join(", ")

export const aimairaReader: SchoolReader = ({
  title,
  location,
  description,
  start,
  end,
}) => {
  const parts = title.split(/ \|(?: |$)/).map(squeeze)
  const [rawCourse, kind, people] =
    parts.length > 2
      ? [parts[0], parts[parts.length - 2], parts[parts.length - 1]]
      : [parts[1] === location ? parts[0] : title, "", ""]
  // "Marie DUPONT Founder | ACME Studio |  | "
  const middle = parts.slice(1, -2)
  const course = rawCourse.replace(CANCELED, "").replace(/\s*\|$/, "")
  const wholeName = squeeze(
    course.replace(PREFIX, "").replace(PROGRAMME, "").replace(/_/g, " "),
  )
  const group = TRAILING_GROUP.exec(wholeName)
  const name = group ? wholeName.slice(0, group.index) : wholeName
  const foldedName = fold(name)
  const foldedKind = fold(kind)
  const notes = (
    description.includes("</")
      ? richTextLines(description)
      : linesOf(description)
  ).map((note) => note.replace(/\\(?=[,;])/g, ""))
  const firstNote = fold(notes[0] ?? "")
  const isDefence =
    NOTE_DEFENCE.test(firstNote) ||
    foldedKind.startsWith("soutenance") ||
    foldedName.startsWith("soutenance")
  const hours = (end.getTime() - start.getTime()) / 3_600_000
  const isExam =
    !isDefence &&
    (KINDS[0][0].test(foldedKind) ||
      (TITLE_EXAM.test(foldedName) && hours <= MAX_EXAM_HOURS) ||
      NOTE_EXAM.test(firstNote))
  const kindType = KINDS.find(([pattern]) => pattern.test(foldedKind))?.[1]
  const type = kindType === EventType.EXAM ? undefined : kindType
  const label = LABELS[foldedKind]
  const isRemote = REMOTE_PLACE.test(location) && label !== "À distance"
  const isAlone = people
    .split(",")
    .some((person) => /^autonomie\b/i.test(person))
  const teachers = people
    .split(",")
    .map((person) =>
      squeeze(person.replace(/\([^)]*\)/g, " ")).replace(/ -(?=\p{Lu})/gu, "-"),
    )
    .filter(isPerson)
  const teacherKeys = new Set(teachers.map(wordKey))
  const campus = /^cours magistral (\S+)$/i.exec(kind)?.[1]

  return {
    title: name || kind || "Sans titre",
    location: readRooms(location),
    teachers,
    type: isExam ? EventType.EXAM : (type ?? EventType.CLASS),
    labels: [
      ...(label ? [label] : []),
      ...(isRemote ? ["À distance" as const] : []),
      ...(isAlone ? ["En autonomie" as const] : []),
      ...(isDefence ? ["Soutenance" as const] : []),
      ...(isExam && /\boral$/.test(foldedKind) ? ["Oral" as const] : []),
      ...(/^(?:session de )?rattrapage/.test(foldedName)
        ? ["Rattrapage" as const]
        : []),
    ],
    groups: group ? [group[1]] : [],
    canceled: CANCELED.test(rawCourse),
    notes: [
      ...middle,
      ...(campus ? [campus] : []),
      ...(isExam && kindType === EventType.EXAM && !PLAIN_EXAM.test(foldedKind)
        ? [kind]
        : []),
      ...withoutStudents(notes)
        .filter(
          (note) => !/^examen$/i.test(note) && !teacherKeys.has(wordKey(note)),
        )
        .map((note) => note.replace(EXTRA_TIME_PEOPLE, "")),
    ].filter(Boolean),
  }
}
