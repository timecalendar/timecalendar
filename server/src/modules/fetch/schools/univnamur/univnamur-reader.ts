import { EventType } from "modules/fetch/models/event.model"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import {
  CAPITALS,
  fold,
  linesOf,
  SMALLS,
  squeeze,
} from "modules/fetch/readers/text"

/*
 * ADE. The description holds, in no fixed order and without a label: groups,
 * "SVET B112 Cytologie", "Dupont Marie" and the number of an old export.
 */

const NOISE = /^(?:\d{13}|\.)$/
const COURSE = /^([A-Z]{4,5}) ?([A-Z]?\d{3})\b[\s-]*(.*)$/
const GROUP =
  /^(?:Modules?|BLOC|Bloc|Groupes?|GROUPES?|MASTER|Master|Option|Ma avec|Autres activités)(?: |\d|$)|^\d ?(?:BLOC|MA)\b|^[A-Z]- ?\dB |^MA ?\d|^BA ?\d|^Biologie (?:humaine|des organismes|Module)\b/

const PARTICLES =
  /^(?:de|du|di|da|la|le|den|der|van|von|vander|ter|ten|el|ben|d')$/i
const NAME_WORD = new RegExp(
  `^(?:[${CAPITALS}]['’])?[${CAPITALS}][${CAPITALS}${SMALLS}'’]*[${SMALLS}](?:-[${CAPITALS}][${SMALLS}]+)*$`,
)
const INITIAL = new RegExp(`^[${CAPITALS}]\\.$`)
const CAPITAL_SURNAME = new RegExp(`^[${CAPITALS}'’-]{3,}$`)
// "Dupont Marie" and "Biologie Animale" have the same shape.
const NOT_A_NAME = new Set(
  (
    "biologie chimie physique histologie anatomie cours module groupe autres salle auditoire bloc master examen option labo laboratoire travaux travail " +
    "sciences science medecine pharmacie veterinaire biomedicale biomed droit histoire philosophie philo economie gestion informatique langues lettres art arts " +
    "anglais neerlandais allemand espagnol latin statistiques seance partie introduction projet stage seminaire seminaires visite theorie exercices tutorat memoire " +
    "premiere deuxieme annee bachelier quadrimestre campus batiment bureau departement service faculte universite namur ecole etudiants enseignant enseignants analyse question reponse questions reponses " +
    "general generale generaux animal animale animaux humain humaine clinique clinical trials data management research propriete intellectuelle pathologie nutrition clinique cliniques"
  ).split(" "),
)
const SUBJECT_ENDING =
  /(?:logie|graphie|metrie|nomie|therapie|tion|tions|isme|tiques?|niques?|miques?|siques?)$/

const isSubjectWord = (word: string, index: number) => {
  const text = fold(word)
  // A first name can end as a subject does: Dominique, Monique, Véronique.
  return NOT_A_NAME.has(text) || (index === 0 && SUBJECT_ENDING.test(text))
}

/** "Dupont Marie", "De Dupont Marie", "Martin T.", "DUPONT Marie". */
const isName = (line: string) => {
  const words = line.split(" ")
  if (words.length > 5 || words.some(isSubjectWord)) return false
  const own = words.filter((word) => !PARTICLES.test(word))
  return (
    own.length >= 2 &&
    (NAME_WORD.test(own[0]) || CAPITAL_SURNAME.test(own[0])) &&
    own.slice(1).every((word) => NAME_WORD.test(word) || INITIAL.test(word)) &&
    !PARTICLES.test(words[words.length - 1])
  )
}

const REMARK =
  /correction|pr[ée]paration|(?<!p)r[ée]vision|consultation|Q&A|Q\/R|examen clinique/i
const EXAM =
  /(?:^|[^A-Za-zÀ-ÿ])(?:examens?|interros?|interrogations?|mock exam)(?![A-Za-zÀ-ÿ])/i
// In small letters, "test" is a word of a course.
const TEST = /(?:^| )TEST(?: |$)/
const KIND = /^(TP[ /-]TD|TD[ /-]TP|TP|TD)s?(?: (\d))?(?: - | )(?=[^a-z])/

const ROOM = /\s(?:en )?([A-Z]{1,2}\d{2}(?:-[A-Z]?\d{1,2})?)$/
// "(VT groupe MP)", "groupe VT - MO", "(groupe VT 5)", "groupe 3".
const GROUP_IN_TITLE =
  /\s(?:\(?(?:VT )?groupe (?:VT(?: - | ?))?([A-Z]{2}|\d{1,2})\)?|\((?:VT ?(\d{1,2}))\)|(?:(Bio \d) - )?VT ?(\d{1,2}))$/

const PEOPLE_CODE = /^([A-Z]{5}) ?([A-Z]?\d{3}) ?- (.+)$/
const LEADING_CODE =
  /^([A-Z]{4,5} ?[A-Z]?\d{3}(?:\/\d{3})?(?: Q\d)?)(?: | - |- )(?=[^- ]\S{3})/
const ANY_CODE = /\b[A-Z]{4,5} ?[A-Z]?\d{3}\b/

const words = (text: string) => fold(text).split(/[^a-z]+/)

const saysTheSame = (a: string, b: string) => {
  const known = new Set(words(b))
  return words(a).some((word) => word.length > 3 && known.has(word))
}

interface Course {
  code: string
  name: string
}

/** "ABCDM116 - Marie Dupont": the code of the course, then its teacher. */
const readCodeTitle = (title: string, courses: Course[], people: string[]) => {
  const match = PEOPLE_CODE.exec(title)
  if (!match) return null
  const code = match[1] + match[2]
  const course = courses.find((item) => item.code === code)?.name
  const rest = match[3]
  if (people.some((name) => saysTheSame(rest, name)))
    return { title: course || title, code, teachers: [] }
  if (isName(rest) && !(course && saysTheSame(rest, course)))
    return { title: course || title, code, teachers: [rest] }
  if (!course) return null
  if (!saysTheSame(rest, course))
    return { title: `${course} - ${rest}`, code, teachers: [] }
  const known = new Set(words(course))
  const isShorter = words(rest).every((word) => known.has(word))
  return { title: isShorter ? course : rest, code, teachers: [] }
}

const readLocation = (location: string) =>
  location
    .split(",")
    .map((room) =>
      squeeze(room)
        .replace(/^\./, "")
        .replace(/ ?- ?\d+ ?pl\.?$/, "")
        .replace(/ \(\d+ (?:places|pl)\b[^)]*\)$/, ""),
    )
    .filter(Boolean)
    .join(", ")

export const univnamurReader: SchoolReader = ({
  title,
  location,
  description,
}) => {
  const groups: string[] = []
  const teachers: string[] = []
  const courses: Course[] = []
  const lines: string[] = []
  for (const line of linesOf(description)) {
    if (NOISE.test(line)) continue
    const course = COURSE.exec(line)
    if (course) courses.push({ code: course[1] + course[2], name: course[3] })
    else if (GROUP.test(line)) groups.push(line)
    else if (isName(line)) teachers.push(line)
    else lines.push(line)
  }

  const notes: string[] = []
  const text = squeeze(title).replace(/^[-. ]+(?=\S{3})/, "")
  const isExam = (EXAM.test(text) || TEST.test(text)) && !REMARK.test(text)
  const labels: ReadingLabel[] = []
  let room = readLocation(location)
  let type: EventType | undefined
  let cleanTitle = text

  const named = readCodeTitle(text, courses, teachers)
  if (named) {
    cleanTitle = named.title
    teachers.push(...named.teachers)
  } else if (isExam) {
    if (/^examens? oral\b/i.test(text)) labels.push("Oral")
    cleanTitle = text
      .replace(/^EXAMENS?(?: ECRIT| ORAL)? - /, "")
      .replace(/ \(EXAMEN\)$/, "")
  } else {
    const kind = KIND.exec(text)
    if (kind) {
      const isMixed = kind[1].length > 2
      if (isMixed) labels.push("TD-TP")
      type = isMixed
        ? EventType.CLASS
        : kind[1] === "TP"
          ? EventType.TP
          : EventType.TD
      if (kind[2]) notes.push(`${kind[1]} ${kind[2]}`)
      cleanTitle = text.slice(kind[0].length)
    }
    const group = GROUP_IN_TITLE.exec(cleanTitle)
    if (group && group.index >= 4) {
      const isVet = /VT ?\d/.test(group[0])
      const vet = group[2] ?? group[4] ?? (isVet ? group[1] : undefined)
      if (group[3]) groups.push(group[3])
      // "MH" and "VT MH" are two groups.
      const program = group[0].includes("VT") ? "VT " : ""
      groups.push(vet ? `VT ${vet}` : `Groupe ${program}${group[1]}`)
      cleanTitle = cleanTitle.slice(0, group.index)
    }
  }
  if (isExam) type = EventType.EXAM

  const inTitle = ROOM.exec(cleanTitle)
  const isNewRoom = !room && !!inTitle && /^M\d/.test(inTitle[1])
  if (
    inTitle &&
    inTitle.index >= 3 &&
    (isNewRoom || room.includes(inTitle[1]))
  ) {
    room = room || inTitle[1]
    cleanTitle = cleanTitle.slice(0, inTitle.index)
  }

  const code = LEADING_CODE.exec(cleanTitle)
  if (code && !named && !ANY_CODE.test(cleanTitle.slice(code[0].length))) {
    notes.push(`Code : ${code[1]}`)
    cleanTitle = cleanTitle.slice(code[0].length)
  } else if (named && cleanTitle !== text) notes.push(`Code : ${named.code}`)

  // The full name of the course, when the title only has a short one.
  const fullNames = courses
    .map((course) => course.name)
    .filter((name) => name && !fold(cleanTitle).includes(fold(name)))
  if (/^E-learning$/.test(room) || /\bTeams\b|en ligne/i.test(text))
    labels.push("À distance")
  return {
    title: cleanTitle,
    location: room,
    teachers,
    type,
    labels,
    groups,
    notes: [...notes, ...lines, ...fullNames],
  }
}
