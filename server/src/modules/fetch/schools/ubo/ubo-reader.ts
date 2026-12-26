import {
  readBrestAccess,
  readBrestRooms,
  readBrestTeacher,
  readBrestTitle,
} from "modules/fetch/readers/brest"
import { SchoolReader } from "modules/fetch/readers/school-reader"
import { fold, linesOf, wordsOf } from "modules/fetch/readers/text"

/*
 * ADE writes one resource per line, groups and teachers in no order. The rooms
 * are joined with "," and no space: ", " is inside the name of one room.
 */

const NOISE =
  /^(?:\d{13}|ordinateur \d+|[-=x.\s]*|IDEM|0\d - (?:PINSPE|PEMF|Biatoss)|m[êe]me enseignant|(?:.* - )?enseignant(?:\(e\))? ?(?:non encore d[ée]fini|[àa] d[ée](?:finir|terminer))|Prof Inconnu.*|[àa] d[ée]finir|Enseignant STAPS|-+ CONFIRME -+|A Voir)$/i
const GROUP =
  /^\+? ?(?:groupes?|gr|grp|gpe|td|tp|cm|tdu|parcours|majeure|portail|option|sp[ée]|etudiants?|tremplin|promo|du|diu|bs|lp|pe|pass|pr[ée]pa|tronc|commun|erasmus|licence|master|stage|elect|info|l\.?as)(?![a-zà-ÿ])/i
// "TIIL-A - Technologies de l'Information", "HISTOIRE-GEO M1", "MPMEI 3 Eco".
const ACRONYM = /^[A-Z0-9][A-Z0-9/&-]+(?: - .*| [A-Z0-9].*)?$/
const NOTE_LIKE =
  /[?!:]$|.{25}\.$|\d ?h(?:\d\d)?(?![a-zà-ÿ])|\d{6}|https?:|^salle |(?<![a-zà-ÿ])(?:voir|rdv|s[ée]ance|rattrapage|annul|confirmer|[ée]valuation|visite|examen)/i

const isGroup = (line: string) =>
  line.length <= 90 &&
  !NOTE_LIKE.test(line) &&
  ((/\d/.test(line) && line.length <= 60) ||
    GROUP.test(line) ||
    ACRONYM.test(line))

const LINK_WORD = /^(?:et|de|des|du|la|le|les|l|d)$/

/** "Régimes des obligations", "Fonctions biol." and "Fonct. biol." */
const repeatsTitle = (line: string, title: string): boolean => {
  const mainWords = (text: string) =>
    wordsOf(text).filter((word) => !LINK_WORD.test(word))
  const written = mainWords(title)
  const words = mainWords(line)
  return (
    words.length > 1 &&
    words.every((word, index) => {
      const other = written[index] ?? ""
      return (
        Math.min(word.length, other.length) > 2 &&
        (word.startsWith(other) || other.startsWith(word))
      )
    })
  )
}

export const uboReader: SchoolReader = (event) => {
  const teachers: string[] = []
  const groups: string[] = []
  const left: string[] = []
  for (const line of linesOf(event.description)) {
    if (NOISE.test(line)) continue
    const teacher = readBrestTeacher(line)
    // "DUPONT Marie 1" is not a group, and maybe not a person.
    const isNumbered = readBrestTeacher(line.replace(/ \d+$/, "")) !== null
    if (teacher) teachers.push(teacher)
    else if (!isNumbered && isGroup(line)) groups.push(line)
    else left.push(line.replace(/^-+ | -+$/g, ""))
  }

  const rooms = event.location.split(/,(?! )/)
  const reading = readBrestTitle(event, groups, rooms)
  return {
    title: reading.title,
    location: readBrestRooms(rooms).join(", "),
    teachers,
    type: reading.type,
    labels: reading.labels,
    canceled: reading.canceled,
    groups: [...groups, ...reading.groups],
    notes: [
      ...reading.notes,
      ...readBrestAccess(rooms),
      ...left.filter(
        (line) =>
          fold(line) !== fold(reading.title) &&
          !repeatsTitle(line, reading.title),
      ),
    ],
  }
}
