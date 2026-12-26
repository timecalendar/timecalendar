import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import {
  Reading,
  ReadingLabel,
  SchoolReader,
} from "modules/fetch/readers/school-reader"
import { fold, linesOf, squeeze } from "modules/fetch/readers/text"

/*
 * The title is a kind and a name or a code, "CTD Mécanique". The description
 * holds "Professeur:a,b", "Groupe:x,y" and one line typed by hand.
 */

const TITLE = /^(Labo|CTD|CM|TP|TD|-)(?: +(.*))?$/
const FIELD = /^(Professeur|Groupe):(.*)$/
const STUDENT_NUMBER = /^\d{6,}$/
const EMPTY_NOTE = /^-$/

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
  Labo: EventType.TP,
}

// "Contrôle" alone or with a kind of class. "Contrôle par retour d'état" and
// "Contrôle-commande" are subjects.
const EXAM =
  /^(?:ds|eval|evaluations?|quizz?|orale?|oraux|rattrapages? de ds|examens?)\b|^controles?(?: (?:labo|continu|commun|ecrit|final)\b.*)?$|- (?:eval$|quizz?\b)|^1\/3 ?-? ?t$/
const NOT_AN_EXAM =
  /soutenance|prepa|(?<!p)revision|correction|consultation|commande/
const THIRD_TIME = /1\/3 ?-? ?t|tiers[- ]?temps/

// "DS d'analyse > SALLE VOIR NDS PAR MAIL"
const ROOM_BY_MAIL = /\s*>\s*((?:salles? voir|voir salles?) .+)$/i
const PREPARATION = /prepa|(?<!p)revision/

/** The feed keeps the quotes of its database: "l\'eau". */
const cleanQuotes = (text: string): string =>
  text.replace(/\u0092/g, "’").replace(/\\'/g, "'")

const listOf = (field: string): string[] =>
  field
    .split(",")
    .map(squeeze)
    .filter((value) => value && value !== "-")

const keyOf = (text: string): string => fold(text).replace(/[^a-z0-9]+/g, "")

const labelsOf = (kind: string, note: string, isExam: boolean) => {
  const labels: ReadingLabel[] = []
  if (kind === "CTD" && !isExam) labels.push("CM-TD")
  if (/soutenance/.test(note) && !PREPARATION.test(note))
    labels.push("Soutenance")
  if (/rattrapage/.test(note) && !PREPARATION.test(note))
    labels.push("Rattrapage")
  if (!isExam) return labels
  if (/^ora(?:l|ux)/.test(note)) labels.push("Oral")
  if (THIRD_TIME.test(note)) labels.push("Tiers temps")
  return labels
}

export const enibReader: SchoolReader = ({
  title,
  description,
}: FetcherCalendarEvent): Reading => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  for (const line of linesOf(cleanQuotes(description))) {
    const field = FIELD.exec(line)
    if (field?.[1] === "Professeur") teachers.push(...listOf(field[2]))
    else if (field) groups.push(...listOf(field[2]))
    else if (!EMPTY_NOTE.test(line)) {
      const room = ROOM_BY_MAIL.exec(line)
      notes.push(room ? line.slice(0, room.index) : line)
      if (room) notes.push(room[1])
    }
  }

  const [, kind = "", rawName = ""] =
    TITLE.exec(squeeze(cleanQuotes(title))) ?? []
  const name = squeeze(rawName.replace(/-$/, ""))
  const note = fold(notes[0] ?? "")
  const isExam = kind !== "" && EXAM.test(note) && !NOT_AN_EXAM.test(note)

  const hasNoName = kind !== "" && /^(?:salles|reunion|)$/.test(fold(name))
  const isCode = /^[a-z]{2,4}\d?$/.test(name)
  const typed = hasNoName ? (notes.shift() ?? name) : name
  // "APP" alone, for a meeting, does not say that it is one.
  const isShort = /^[A-Z]{2,4}$/.test(typed) && /^r[ée]union$/i.test(name)
  const cleanTitle = isShort ? `${name} ${typed}` : typed
  const groupKeys = groups.map(keyOf)
  return {
    title: (isCode ? cleanTitle.toUpperCase() : cleanTitle) || undefined,
    teachers,
    type: isExam
      ? EventType.EXAM
      : // "Labo Réunion" only asks for a computer room.
        kind === "Labo" && hasNoName
        ? EventType.CLASS
        : (TYPES[kind] ?? EventType.CLASS),
    labels: labelsOf(kind, note, isExam),
    groups: groups.filter((group) => !STUDENT_NUMBER.test(group)),
    // "S7Eang01" above the group "S7E-Ang01".
    notes: notes.filter((line) => !groupKeys.includes(keyOf(line))),
  }
}
