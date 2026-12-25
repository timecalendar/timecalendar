import { EventType } from "modules/fetch/models/event.model"
import { readCapitalName } from "modules/fetch/readers/capital-name"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import {
  fold,
  linesOf,
  squeeze,
  unique,
  wordsOf,
} from "modules/fetch/readers/text"

/*
 * ADE. A title is "GC-GC3-Subject-TD-Grp2" (programme, year, subject cut at 25
 * characters, type, group) or free text. The description mixes, one per line,
 * the same modules again ("[Porté]" when they are shared), codes of groups,
 * remarks between # and teachers in capitals.
 */

const MODULE =
  /^(.+?)\s*-\s*(CMTD|CTD|CM|TD|TP)(?![a-zà-ÿ])((?: (?:Sciences|PHARMA|Info|Langue|Labo)[^-]*| [^-a-z]*)?)(?:-\s*(.*))?$/
const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}
// The room that the type asks for, not a group.
const KIND_OF_ROOM = /^\s*(?:Sciences|PHARMA|Info|Langue|Labo LG)(?: \d+)?\s*$/

// "2IA3" and "GBA3" are the class of the student, "GC" only its programme.
const YEAR =
  /^(?!(?:LV|DS|CC|CT|TD|TP|UE|EC|S|R)\d)((?=\d*[A-Za-z])[A-Za-z0-9]{1,6}\d)-+(?=\S{3})/
const PROGRAMME = /^(?!(?:SAE|DS|CT|TD|TP|LV)-)(?:[A-Z0-9]{2,4})?-+(?=\S)/

// "APP 9 - DP-R1.01 - Maths" is for the apprentices of the third year.
const APPRENTICES = /^(APP \d) ?- ?(?=[A-Z]{2}-)/

// The school cuts the longer names.
const CUT_LENGTH = 24

interface Module {
  subject: string
  isCut: boolean
  type: string
  year: string[]
  group: string[]
  /** "Boxe" in "Culture-TD-Grp4-Boxe". */
  topic: string
}

const TOPIC = /^((?:Grp|Gpe|G) ?\S+)-([A-Z][a-zà-ÿ]{3,}.*)$/

const readModule = (text: string): Module | null => {
  const match = MODULE.exec(text)
  if (!match) return null
  const [, full, type, kind, end = ""] = match
  const apprentices = APPRENTICES.exec(full)
  const head = full.replace(APPRENTICES, "")
  const withoutProgramme = YEAR.test(head)
    ? head
    : head.replace(PROGRAMME, "").replace(/^-+/, "")
  const year = YEAR.exec(withoutProgramme)
  const subject = squeeze(
    (year ? withoutProgramme.slice(year[0].length) : withoutProgramme)
      .replace(/_/g, " ")
      .replace(/ (?:CM|TD|TP)$/, ""),
  )
  const topic = TOPIC.exec(end)
  const group = squeeze(
    [KIND_OF_ROOM.test(kind) ? "" : kind, topic ? topic[1] : end].join(" "),
  )
  return {
    subject,
    isCut: full.length >= CUT_LENGTH,
    type,
    year: [apprentices?.[1] ?? "", year?.[1] ?? ""].filter(Boolean),
    group: group ? [`${type === "CTD" ? "TD" : type} ${group}`] : [],
    topic: topic ? topic[2] : "",
  }
}

/** "9ZZTMP", "EPS9ZZZ9" or "R5" say nothing without their class. */
const isCode = (subject: string) =>
  /^(?=.*\d)[A-Z0-9_-]+$/.test(subject) ||
  !/[a-zà-ÿ]{3}|[A-ZÀ-Þ]{4}/.test(subject)

/** Dots are lost in the description, and other signs with them. */
const letters = (text: string) => fold(text).replace(/[^a-z0-9]/g, "")

const TITLE_EXAM =
  /(?:^|^[\w.& ]{2,12} ?- ?)(?:DS ?\d?|CC ?\d?|CT)(?=[ :+]|$)(?! ?-)/
const TITLE_EXAM_WORD =
  /\b(?:examens?|exam|partiels?|galops?|controles? (?:continus?|terminal|terminaux)|ds \d)\b/
const NOT_AN_EXAM =
  /\bpas de|retour|correction|(?<!p)revision|redaction|rappel|consultation|reunion|enseignements|inscription|prepa(?:ration)?s? (?:a |au |aux |de |des |d.)?(?:l.|la |le |les )?(?:exam|ds|cc|ct|soutenance|oral|partiel|controle|ecrit)/
const REMARK_EXAM =
  /^(?:(?:examens?|exam)(?: (?:cc|ct|final|terminal|session \d|ecrit|oral))?|tablettes? moodle examen|controles? (?:continus?|terminal)|cc(?: ?n?°? ?\d)?|ct|ds ?\d?|evaluations?|oraux)$/

const BARE_CODE = /^E\d$/

// The tag of the class says it already.
const ONLY_EXAM = /^\W*(?:examens?|exam|evaluations?)\W*$/

const isExamTitle = (title: string) =>
  !NOT_AN_EXAM.test(fold(title)) &&
  (TITLE_EXAM.test(title) || TITLE_EXAM_WORD.test(fold(title)))

const isExamRemark = (note: string) =>
  REMARK_EXAM.test(squeeze(fold(note).replace(/[!.:*]+/g, " ")))

const CANCELED = /^\W*(?:cours )?annulee?s?\b/
const ONLY_CANCELED = /^\W*(?:cours )?annulee?s?\W*$/

const typesIn = (text: string) =>
  unique(
    [
      ...text.matchAll(/(?:^|[^A-Za-zÀ-ÿ])(CM|TD|TP)(?=\d|[^A-Za-zÀ-ÿ]|$)/g),
    ].map((match) => match[1]),
  )

const readType = (
  title: string,
  module: Module | null,
  hints: string[],
): { type: EventType; labels: ReadingLabel[] } => {
  if (module && /^C.?TD$/.test(module.type))
    return { type: EventType.CLASS, labels: ["CM-TD"] }
  const written = module ? [module.type] : typesIn(title)
  const types = written.length > 0 ? written : unique(hints)
  if (types.length === 1)
    return { type: TYPES[types[0]] ?? EventType.CLASS, labels: [] }
  const isProject = types.length === 0 && /\b(?:sa[eé]|projets?)\b/i.test(title)
  return { type: isProject ? EventType.PROJECT : EventType.CLASS, labels: [] }
}

// Remarks in capitals look like names. No name of a person has these words.
const ORDINARY_WORDS = new Set(
  (
    "LES DES UNE AUX SES NOS CE CES PETITS CAHIER CHARGES AVIONS RETOUR SUIVI ENJEUX INTER MONDE ANGLO COMPRENDRE POLITIQUE FORMATION PRESENTATION " +
    "PROCESS OUTILS LIEU CONCERNE ASSURE LABO MUSCU BALL ARTS QUALITE TEDS TABLETTE TABLETTES MOODLE TIERS TEMPS POLE STAPS MASTERS DIU SPORT SCIENCES PROMOTION VACANCES " +
    "FERIE JOUR CAMPUS FETE CREATION ACTIVITE ENTREPRENEURIAT PORTFOLIO PORTEFOLIO RENTREE CONFERENCE ATELIER DISTANCE GRP GPE TOUTE FI FA MME MR"
  ).split(" "),
)
const STAFF_CODE = / X\d{1,3}$/
const LETTERS_NAME = /^\p{L}[\p{L}'’-]+(?: \p{L}[\p{L}'’-]+){1,4}$/u
const NOBODY = /\b(?:enseignant|attente|intervenant|vacataire)/i

/** "DUPONT (MARTIN) MARIE X12": a name at birth, and the code of a teacher. */
const readTeacher = (line: string): string | null => {
  const name = squeeze(
    line.replace(STAFF_CODE, "").replace(/\([^)]*\)|\/[ \d]*/g, " "),
  )
  if (STAFF_CODE.test(line) && LETTERS_NAME.test(name) && !NOBODY.test(name))
    return name.replace(/(?<!\p{L})\p{Ll}/gu, (first) => first.toUpperCase())
  if (name.split(/[ '’-]/).some((word) => ORDINARY_WORDS.has(word))) return null
  return readCapitalName(name)
}

// "E Dupont", in a remark.
const INITIAL_NAME = /^[A-Z]\.? [A-ZÀ-Þ][a-zà-ÿ]{2,}$/

// A longer list is the students of a workshop or of a first day.
const MAX_TEACHERS = 9
// So is a list of this size, for a meeting without a course.
const MAX_TEACHERS_WITHOUT_COURSE = 6
const MIN_STUDENTS = 5

/** Students come in alphabetical order, and their teacher after them. */
const isClassList = (names: string[]) =>
  names.length > MIN_STUDENTS &&
  names.slice(1, -1).every((name, index) => fold(names[index]) < fold(name))

/** The people of a list who teach, and the ones who do not. */
const readPeople = (names: string[], hasCourse: boolean) => {
  const isCrowd =
    names.length > MAX_TEACHERS ||
    (!hasCourse && names.length > MAX_TEACHERS_WITHOUT_COURSE)
  if (isCrowd) return { teachers: [], students: names }
  if (isClassList(names))
    return { teachers: names.slice(-1), students: names.slice(0, -1) }
  return { teachers: names, students: [] }
}

const includesAll = (text: string, words: string[]) => {
  const own = wordsOf(text)
  return words.every((word) => own.includes(word))
}

const speaksOf = (note: string, students: string[]) => {
  const words = students.flatMap(wordsOf).filter((word) => word.length > 3)
  const found = wordsOf(note).filter((word) => words.includes(word))
  return found.length > 1
}

// "9QZZHS-TD-2", "3ZZTDP - LV2 ANGLAIS", "LEA_M2ZZZ _S3", "M1 ZZA Initiale", "S3 TD02", "BUT2".
const GROUP =
  /^(?:Z--|LEA_|(?=\S*\d)[A-Z0-9]{4,}-\S*$|[A-Z0-9]{5,}-(?:CM|TD|TP)|\d[A-Z]{4,6} - LV\d|(?:L[123]|M[12]|BUT ?\d|S\d|Master \d)(?= |$)|(?:groupe|gpe|grp) )/i
const MAX_GROUP_LENGTH = 40
const NAMES_A_CLASS = /(?:^| )(?:CM|TD|TP) +\p{L}{4}/u

const isGroup = (line: string) =>
  GROUP.test(line) &&
  !NAMES_A_CLASS.test(line) &&
  line.length <= MAX_GROUP_LENGTH

const readGroup = (line: string) =>
  squeeze(
    line
      .replace(/^Z-+|-+$/g, "")
      .replace(/_/g, " ")
      .replace(/(?<=-T[DP]) (?:Sciences|PHARMA|Info|Langue|Labo)(?=-)/, ""),
  )

/** "9ZZTMP-TD-2" is the group "TD Grp2" with the code of its programme. */
const isSameGroup = (code: string, group: string): boolean => {
  const [programme, type, number] = code.split(/-(CM|TD|TP)-/)
  return (
    !programme.includes(" ") &&
    number !== undefined &&
    letters(`${type} ${number}`) === letters(group.replace(/ (?:Grp|Gpe)/, " "))
  )
}

const ROOM_KIND = /^(?:Salle|Amphi|Labo langues|Conseils)/i
const NOT_A_ROOM = /fictive|affecter|enseignant absent/i

/** "IAE - Salle TD - 207" gives "Salle TD 207 (IAE)". */
const readRoom = (location: string): string => {
  const [building, kind, ...rest] = location
    .split(/(?<! ) - (?! )/)
    .map(squeeze)
  const room = rest.join(" - ")
  if (NOT_A_ROOM.test(location)) return ""
  if (!room) return squeeze(location)
  if (/^distanciel$/i.test(room)) return room
  const isBare =
    /^amphi/i.test(kind) ||
    room.length < 3 ||
    /^[\d-]+[A-Z]?$/.test(room) ||
    !/\d/.test(room)
  const kindName = kind.replace(/^Salle(?=T)/, "Salle ").replace(/_/g, " ")
  const name = room.startsWith("cours ")
    ? `Salle de ${room}`
    : isBare && ROOM_KIND.test(kind) && !/\b(?:amphi|salle)\b/i.test(room)
      ? `${kindName} ${room}`
      : room
  return building.length < 2 && room.startsWith(building)
    ? name
    : `${name} (${building})`
}

const readRooms = (location: string) =>
  unique(location.split(/,(?=\S)/).map(readRoom))
    .filter(Boolean)
    .join(", ")

const REMOTE =
  /^\W*(?:cours |td |cm )?(?:a distance|(?:en )?(?:distanciel|visio(?:conference)?|vsio|viso|zoom)|(?:en )?asynchrone)\b(?! si\b)/
const ONLY_REMOTE =
  /^\W*(?:cours |td |cm )?(?:a distance|(?:en )?(?:distanciel|visio(?:conference)?|vsio|viso))\W*$/

// "AT" is the sick leave of the teacher. The other remarks are for the staff.
const NOT_FOR_STUDENTS =
  /^\W*at\W*$|\babsente? (?:pour )?maladie|\bsurv?eill?ance (?:demande|ok)|enseignant en attente|^z--imposer/

// "R1 01 TD Fondamentaux mkt": a cut copy of the module, with its type.
const CODED =
  /^((?:(?:R|RES|SAE|PE|EC)\d* )?(?:\d+ ){0,3})(CM|TD|TP) (?=\p{L}{3})/u
const LEADING_CODE = /^(?=\S*\d)[A-Z0-9]+ (?:\d+[ -]){0,3}(?=\p{L}{4})/u
const CUT_END = /(?: ?\([^)]*| ?:)$/

const readRemarks = (line: string) =>
  line
    .split("#")
    .map(squeeze)
    .filter((remark) => /[\p{L}\d]/u.test(remark))

const readLines = (description: string, title: string) => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  const hints: string[] = []
  const modules: Module[] = []
  const own = letters(title)

  for (const raw of unique(linesOf(description))) {
    const line = raw.replace(/ \[Porté\]$/, "")
    if (NOT_FOR_STUDENTS.test(fold(line))) continue
    const module = line.startsWith("#") ? null : readModule(line)
    const coded = CODED.exec(line)
    if (module && !(isCode(module.subject) && GROUP.test(line)))
      modules.push(module)
    else if (raw !== line || letters(line) === own) continue
    else if (/^(?:CM|TD|TP)$/.test(line)) hints.push(line)
    else if (line.startsWith("#")) notes.push(...readRemarks(line))
    else if (coded) {
      hints.push(coded[2])
      notes.push(line.slice(coded[1].length))
    } else {
      const teacher = readTeacher(line)
      if (teacher) teachers.push(teacher)
      else if (isGroup(line)) groups.push(readGroup(line))
      else notes.push(...readRemarks(line))
    }
  }
  const people = readPeople(teachers, modules.length > 0)
  const signatures = notes.filter((note) => INITIAL_NAME.test(note))
  const unlisted = signatures.filter(
    (signature) =>
      !teachers.some((name) => includesAll(name, wordsOf(signature).slice(1))),
  )
  return {
    teachers: [...people.teachers, ...unlisted],
    groups,
    notes: notes.filter(
      (note) =>
        !signatures.includes(note) &&
        !people.teachers.some((name) => includesAll(name, wordsOf(note))) &&
        !speaksOf(note, people.students),
    ),
    hints,
    modules,
  }
}

/** The groups of the title win over the ones of the shared modules. */
const readGroups = (own: Module | null, modules: Module[]): string[] => {
  const ownGroup = own?.group ?? []
  const groups = unique(modules.flatMap((module) => module.group))
  const isKnown = ownGroup.length === 0 || groups.includes(ownGroup[0])
  return [
    ...(own?.year ?? []),
    ...ownGroup,
    ...modules.flatMap((module) => module.year),
    ...(isKnown ? groups : []),
  ]
}

/** "Mathématiques" repeats "Maths", and "Maitriser les sav" is cut. */
const repeats = (text: string, title: string): boolean => {
  const words = wordsOf(text).filter((word) => /^[a-z]{3,}$/.test(word))
  const shown = wordsOf(title)
  return (
    words.length > 0 &&
    words.every((word) =>
      shown.some((other) => {
        const size = Math.min(word.length, other.length, 4)
        return size > 2 && word.slice(0, size) === other.slice(0, size)
      }),
    )
  )
}

const LEADING_TYPE = /^(?:CM|TD|TP) - (?=\S{3})/

const readTitle = (title: string, own: Module | null, modules: Module[]) => {
  if (!own) return title.replace(LEADING_TYPE, "")
  const named = isCode(own.subject)
    ? modules.find(
        ({ subject }) =>
          !isCode(subject) && letters(subject).startsWith(letters(own.subject)),
      )
    : own
  const subject = (named ?? own).subject
  return own.topic ? `${subject} - ${own.topic}` : subject
}

/** A cut name that says half of the title again brings nothing. */
const isCutCopy = ({ subject, isCut }: Module, title: string) => {
  const words = wordsOf(subject).filter((word) => word.length > 3)
  const same = words.filter((word) => repeats(word, title))
  return isCut && same.length > 0 && same.length * 2 >= words.length
}

/** The names of the course that the title does not say. */
const readOtherNames = (modules: Module[], title: string): string[] => {
  const names = unique(
    modules
      .filter((module) => !isCode(module.subject) && !isCutCopy(module, title))
      .map(({ subject }) =>
        subject
          .replace(CODED, "")
          .replace(LEADING_CODE, "")
          .replace(CUT_END, ""),
      ),
  )
  return names.filter(
    (name) =>
      !repeats(name, title) &&
      !names.some((other) => other !== name && other.startsWith(name)),
  )
}

const cleanNote = (note: string, teachers: string[]): string => {
  // "Droit public-Mme DUPONT Marie"
  const signed = /^(.{4,}?)[ -]+(?:Mr|Mme|M\.) (\S.*)$/.exec(note)
  const isKnown =
    signed &&
    teachers.some((teacher) => letters(teacher) === letters(signed[2]))
  return isKnown ? signed[1] : note
}

export const univlilleReader: SchoolReader = (event) => {
  const own = readModule(event.title)
  const lines = readLines(event.description, event.title)
  const title = readTitle(event.title, own, lines.modules)
  const { type, labels } = readType(event.title, own, [
    ...lines.hints,
    ...lines.modules.map((module) => module.type.slice(-2)),
  ])
  const isDefence = /^(?!.*(?:pr[eé]pa|r[eé]daction)).*soutenance/i.test(
    event.title,
  )
  const isExam = isExamTitle(event.title) || lines.notes.some(isExamRemark)
  const canceled = lines.notes.some((note) => CANCELED.test(fold(note)))
  const location = readRooms(event.location)
  const isAway =
    /^distanciel$/i.test(location) ||
    lines.notes.some((note) => REMOTE.test(fold(note)))
  const groups = readGroups(own, lines.modules)
  const codes = lines.groups.filter(
    (code) => !groups.some((group) => isSameGroup(code, group)),
  )
  const shown = `${event.title} ${title}`
  const notes = lines.notes
    .map((note) => cleanNote(note, lines.teachers))
    .filter((note) => {
      const text = fold(note)
      return !(
        ONLY_REMOTE.test(text) ||
        ONLY_CANCELED.test(text) ||
        ONLY_EXAM.test(text) ||
        BARE_CODE.test(note) ||
        (!/\d/.test(note) && repeats(note, shown))
      )
    })

  return {
    title,
    location,
    teachers: lines.teachers,
    type: isExam ? EventType.EXAM : isDefence ? EventType.CLASS : type,
    labels: [
      ...labels,
      ...(isAway ? ["À distance" as const] : []),
      ...(isDefence ? ["Soutenance" as const] : []),
    ],
    groups: unique([...groups, ...codes]),
    canceled,
    notes: [...(own ? [] : readOtherNames(lines.modules, shown)), ...notes],
  }
}
