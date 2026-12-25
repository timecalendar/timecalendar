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
import {
  CAPITALS,
  fold,
  linesOf,
  SMALLS,
  squeeze,
  unique,
} from "modules/fetch/readers/text"

/*
 * ADE prints one resource per line: the groups, the teachers as "DUPONT Marie",
 * and the full name of the course with its code, "Génétique des populations -
 * ABCD1EF2". The title holds the same name cut at 24 characters.
 */

const NOT_IN_A_WORD = `(?<![${CAPITALS}${SMALLS}0-9])`
const END_OF_WORD = `(?![${CAPITALS}${SMALLS}])`

const COURSE = /^(.*?)\s*-\s*[A-Z]{4}\d[A-Z]{2}\d$/
const NOISE = /^(?:KANGOO|Cours|CM)$/
// "NE PAS CHANGER SALLE DEVOIR", "DS ne pas changer de salle"
const FOR_THE_PLANNER =
  /,? ?\bne pas changer (?:(?:de|la) )?salles?\b,?(?: merci$)? ?/i
/** What an exam is called, and says nothing more. */
const EXAM_ONLY = /^(?:devoir|eval(?:uation)?|examen)$/i

const NOT_A_NAME = new RegExp(
  "^(?:EXAM(?:EN)?S?|EVALS?|DS|CC|CT|DUI|DU|LP|CM|TD|TP|MME|CONFERENCES?|DEVOIRS?|" +
    "SORTIES?|ORAUX|ORAL|CONTROLES?|LICENCE|MASTER|SALLES?|AMPHI|COURS|" +
    "GROUPES?|TESTS?|REUNION|RATTRAPAGE|PROJETS?|STAGES?|ATTENTION|VISITE|LEAP|LYCEE|" +
    `JOURNEE|SEMINAIRE|SAE|ATELIER|SOUTENANCES?|DEUST|NE|LV\\d?)${END_OF_WORD}`,
)

const INTERVENANT = new RegExp(
  `^Intervenant : ([${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)?) ([${CAPITALS}'’ -]{3,})$`,
)
const readTeacher = (line: string): string | null => {
  const name = line
    .replace(/\s+-{3,}.*$/, "")
    .replace(/, /g, " ")
    // "Intervenant : Marie DUPONT"
    .replace(INTERVENANT, "$2 $1")
  return !NOT_A_NAME.test(name) && splitName(name) ? name : null
}

const GROUP = new RegExp(
  "(?:^|-) ?G[rR]\\.? |^(?:TD|TP|CM|GROUPE|GR|GNI|GI|GP) ?\\d|" +
    "^[A-Z]{2,6}\\d[A-Z]?\\d?(?: \\(\\d\\))?$|" +
    "^(?:STA|LSH|LP|LPro|DU|DEUST|SJE|IEJ|SEE|LV2)\\b|^[LM][123]\\b|" +
    "- ?(?:CM|TD|TP)\\d*(?: [A-Z]+)?$|^(?:Master|Licence|LICENCE|MASTER) |" +
    "^\\dème année|^CM TC\\d$|^(?:CM|TD|TP)(?: [^-]+)? - MLT\\d|" +
    "\\bLAS(?:\\d\\d)?$|^Darwin \\w|^(?:[A-Z]+ - )?BUT \\d|- CM Promotion\\b",
)
/** What a group line says before the course: "STA - L3", "L2 Droit AS". */
const PROGRAMME =
  /^(?:STA|LSH|SEE|SJE|IEJ)$|^[LM][123]\b|^(?:Master|MASTER|Licence|LICENCE|LP|LPro|DU|DEUST)\b|^\dème année/

/** "M1 BEE - Génétique - Gr. TD1" is the group "M1 BEE TD1". */
const readGroup = (text: string): string => {
  // "STA - L2 - LV Anglais - GR TDA -TD"
  // "L1 Physique - Mécanique - Gr. CM1 -"
  const line = text.replace(/(?<=\bTD[A-Z\d]) ?-TD$| -$/, "")
  const parts = line.split(/ ?- /)
  const number = /^G[rR]\.? (?:TD- )?(.+)$/.exec(parts[parts.length - 1])
  if (!number) return line
  // "Anglais L3DR- Gr. TD2"
  const short = /^\S+ ([LM][123][A-Z]+)$/.exec(parts[0])
  if (short && parts.length === 2) return `${short[1]} ${number[1]}`
  const course = parts.findIndex((part) => !PROGRAMME.test(part))
  return [parts.slice(0, course).join(" - "), number[1]]
    .filter(Boolean)
    .join(" ")
}

const compact = (group: string): string =>
  group.replace(/\b(TD|TP) (?=\d)/g, "$1")

/** "TD2" is in "TD 2 TC 1" and in "M1 BEE TD2". */
const isIn = (group: string, other: string): boolean =>
  ` ${compact(other)} `.includes(` ${compact(group)} `)

/** "TD1" beside "M1 BEE TD1", and the only group of a lecture, say nothing. */
const cleanGroups = (groups: string[]): string[] =>
  unique(groups).filter(
    (group) =>
      !/^CM ?\d?$/.test(group) &&
      !groups.some(
        (other) =>
          other.endsWith(` ${group}`) ||
          (other !== group &&
            /^(?:TD|TP) ?\d+$/.test(group) &&
            isIn(group, other)),
      ),
  )

// "Introduction à la microbiologie@"
const MARKER = /@(?= |$)/

const readDescription = (description: string) => {
  const courses: string[] = []
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  for (const text of linesOf(description)) {
    // "Cours L3 Physique": the programme.
    const line = text
      .replace(/^Cours (?=[LM]\d )/, "")
      .replace(MARKER, "")
      // "REUNION - L3 -- EM TD2": who comes to a meeting or an exam.
      .replace(/^REUNION - (?=L\d)(L\d(?= -- ))?(?: --)?/, "$1")
    if (NOISE.test(line)) continue
    const course = COURSE.exec(line)
    const teacher = readTeacher(line)
    if (course) courses.push(course[1])
    else if (teacher) teachers.push(teacher)
    else if (GROUP.test(line)) groups.push(readGroup(line))
    else notes.push(line.replace(/^[- ]+(.*?)[- ]*$/, "$1"))
  }
  return {
    courses: unique(courses).filter(Boolean),
    teachers,
    groups: cleanGroups(groups),
    notes,
  }
}

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}
const MIXED: Record<string, ReadingLabel> = {
  "CM,TD": "CM-TD",
  "CM,TP": "CM-TP",
  "TD,TP": "TD-TP",
}
const TYPE_WORD = new RegExp(
  `(?<![${CAPITALS}${SMALLS}])(?:CM|TD|TP)(?=\\d{0,2}${END_OF_WORD})`,
  "g",
)
// "EXAM1 (avec TD)" tells who comes.
const WHO_COMES = /\(?\b(?:avec|sans|et|AVEC|SANS)(?: et sans)? TD\b\)?/g

const EXAM = new RegExp(
  `${NOT_IN_A_WORD}(?:partiels?|devoirs?|interro(?:gation)?(?! BDD)|` +
    `QCM|oraux|contr[oô]les? continus?|[ée]preuves?|rattrapages? evals?)${END_OF_WORD}|- oral$|` +
    "- tests? (?!(?:de )?(?:niveau|positionnement))|- seconde chance$",
  "i",
)
const EXAM_CODE = new RegExp(
  `${NOT_IN_A_WORD}(?:E?C[CT] ?\\d?|DS ?\\d?)(?![${CAPITALS}${SMALLS}0-9])`,
)
const EXAM_PAPER = new RegExp(
  `${NOT_IN_A_WORD}exam(?:en)?s? ?\\d?${END_OF_WORD}`,
  "i",
)
const NOT_AN_EXAM =
  /distribution|correction|pr[ée]p(?:a|aration)?(?![a-z])|(?<!p)r[ée]vision|chaque s[ée]ance|r[ée]union/i
const EXAM_NOTE = new RegExp(
  "^(?:ne pas changer (?:(?:de|la) )?salle )?(?:CC|DS|devoirs?|eval(?:uation)?|" +
    `(?:suite )?examen|oraux|partiel|contr[oô]le (?:continu|terminal))${END_OF_WORD}`,
  "i",
)

const DEFENCE = /soutenance/i

const isExam = (title: string, notes: string[]) =>
  (EXAM_PAPER.test(title) && !/distribution|r[ée]union/i.test(title)) ||
  (!DEFENCE.test(title) &&
    ((!NOT_AN_EXAM.test(title) &&
      (EXAM.test(title) || EXAM_CODE.test(title))) ||
      notes.some((note) => EXAM_NOTE.test(note) && !NOT_AN_EXAM.test(note))))

const examLabels = (title: string): ReadingLabel[] => [
  ...(/\b(?:oral|oraux)(?![a-z])/i.test(title) && !/sans TD oral/.test(title)
    ? ["Oral" as const]
    : []),
  ...(/(?:seconde|2nde) chance|session 2/i.test(title)
    ? ["Rattrapage" as const]
    : []),
  // "Tiers temps inclus": the exam is for everybody.
  ...(/^1\/3 ?t(?:em)?ps|- 1\/3 temps -|tiers[ -]temps "?en salle/i.test(title)
    ? ["Tiers temps" as const]
    : []),
]

const readType = (
  title: string,
  notes: string[],
): { type: EventType; labels: ReadingLabel[] } => {
  const isDefence = DEFENCE.test(title)
  const labels: ReadingLabel[] = [
    ...(isDefence ? ["Soutenance" as const] : []),
    ...(/rattrapage/i.test(title) ? ["Rattrapage" as const] : []),
  ]
  if (isExam(title, notes))
    return {
      type: EventType.EXAM,
      labels: unique([...labels, ...examLabels(title)]),
    }
  const types = unique(
    title.replace(WHO_COMES, "").match(TYPE_WORD) ?? [],
  ).sort()
  const mixed = MIXED[types.join()]
  const other =
    isDefence && /projets?\b/i.test(title) ? EventType.PROJECT : EventType.CLASS
  return {
    type: types.length === 1 ? TYPES[types[0]] : other,
    labels: mixed ? [...labels, mixed] : labels,
  }
}

const isRemote = (text: string) =>
  /distanciel|[aà] distance|en ligne\)|cours en visio|^visio conf[ée]rence$/i.test(
    text,
  )

const labelsOfPlace = (
  title: string,
  location: string,
  notes: string[],
): ReadingLabel[] => [
  ...([title, location, ...notes].some(isRemote)
    ? ["À distance" as const]
    : []),
  ...(/\bautonomie\b/i.test(title) ? ["En autonomie" as const] : []),
]

// "Génétique - TD1 - N2", "Anglais - ABCD1EF2 - TP3 (1h30)", "Droit CM"
const TITLE = new RegExp(
  "^(.{3,}?)(?: ?- ?| )(CM|TD|TP)((?: ?\\d{1,2})?(?: ?[+_-] ?(?:TD|TP)?\\d)*)" +
    `(?![${CAPITALS}${SMALLS}0-9/])(.*)$`,
)
// "Droit pénal sans TD", "PIX - Groupe TD 1"
const NOT_A_SUFFIX = /(?:\b(?:sans|avec|et|groupe)|\+)$/i
// "Escalade - TD1 / APAS TD2": two groups, better left as it is.
const TYPE_AGAIN = /\b(?:CM|TD|TP)\d?\b|^ ?\//
const CODE_IN_TITLE = /\s*-\s*[A-Z]{4}\d[A-Z]{2}\d(?=\s|$)/
const DURATION = /\(\d+(?:[.,]\d+)?h?\)|\(\d?\d ?h ?\d*\)|(?<=\) )\dh\d\d$/g

const SMALL_WORD = /^(?:des|les|pour|avec|dans|sur|aux)$/

const wordsOf = (text: string): string[] =>
  fold(text)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

/** The end of a title is often the first name of a teacher, "- Johan". */
const isTeacher = (text: string, teachers: string[]): boolean => {
  const names = wordsOf(teachers.join(" "))
  const words = wordsOf(text).filter((word) => !/^(?:m|mme|mr)$/.test(word))
  return (
    words.some((word) => word.length > 2) &&
    words.every(
      (word) =>
        names.includes(word) ||
        (word.length === 1 && names.some((name) => name.startsWith(word))),
    )
  )
}

/**
 * "Repro & Dvlpmt animal" is short for "Reproduction et développement animal":
 * each word starts with the same letter, most of them with the same two.
 */
const isShortFor = (title: string, course: string): boolean => {
  const names = wordsOf(course)
  const words = wordsOf(title).filter(
    (word) => (word.length > 2 || /\d/.test(word)) && !SMALL_WORD.test(word),
  )
  const startsAlike = (word: string, length: number) =>
    names.some((name) =>
      /\d/.test(word) ? name === word : name.startsWith(word.slice(0, length)),
    )
  const far = words.filter((word) => !startsAlike(word, 1))
  const close = words.filter((word) => startsAlike(word, 2))
  return far.length === 0 && close.length * 2 > words.length
}

const cleanCourse = (course: string): string =>
  course
    // A long dash that the school lost.
    .replace(/ \? /g, " : ")
    .replace(/\s+(?:CM|TD|TP)(?:\+(?:CM|TD|TP))?$/, "")
    // "Sciences de l'intervention en APAS (APAS)"
    .replace(/(?<= ([A-Z]{3,})) \(\1\)$/, "")
    .replace(/-$/, "")

/**
 * "Approfondismt natation et surveillance" beside the title "Approfondissement
 * natation et surveillance": the same name, spelled in another way. A title
 * with shorter words needs the full name in the notes.
 */
const isSameCourse = (course: string, title: string): boolean => {
  const names = wordsOf(title)
  const words = wordsOf(course).filter(
    (word) => word.length > 2 || /\d/.test(word),
  )
  return (
    words.length > 2 &&
    words.every((word) =>
      names.some((name) =>
        /\d/.test(word)
          ? name === word
          : name.startsWith(word.slice(0, 5)) && name.length >= word.length,
      ),
    )
  )
}

const isSaid = (text: string, title: string): boolean =>
  wordsOf(title).join(" ").includes(wordsOf(text).join(" "))

const readTitle = (
  title: string,
  courses: string[],
  teachers: string[],
  exam: boolean,
): { title: string; group: string | null } => {
  const parts = TITLE.exec(title.replace(CODE_IN_TITLE, ""))
  if (!parts || NOT_A_SUFFIX.test(parts[1]) || TYPE_AGAIN.test(parts[4]))
    return { title, group: null }
  const [, name, type, number, end] = parts
  // "Droit pénal TD - TD1"
  const group = `${type}${number.trim()}`.replace(/^T[DP] ?- ?(?=T[DP])/, "")
  const words = squeeze(end.replace(DURATION, " ").replace(/^[\s-]+/, ""))
  // "L2 - Marie"
  const [, start, last] = /^(.+) - ([^-]+)$/.exec(words) ?? []
  const rest = last && isTeacher(last, teachers) ? start : words
  if (exam && rest) return { title, group: null }
  const course = courses.length === 1 ? cleanCourse(courses[0]) : ""
  const isCut = !exam && course !== "" && isShortFor(name, course)
  return {
    title: [
      isCut ? course : name.replace(/[\s:-]+$/, ""),
      ...(rest && !isTeacher(rest.replace(/^\((.*)\)$/, "$1"), teachers)
        ? [rest]
        : []),
    ].join(/^\([^)]*\)$/.test(rest) ? " " : " - "),
    group: number && type !== "CM" ? group : null,
  }
}

const readLocation = (location: string): string =>
  location
    // "(cours : 38, HP)", "(info : 15)": seats and equipment
    .replace(/\s*\((?:cours|info|int\.)\s*:[^)]*\)/g, "")
    .replace(/\s*\(\d+ ordis[^)]*\)/g, "")
    .replace(/,(?! )/g, ", ")

export const univperpignanReader: SchoolReader = ({
  title: raw,
  location,
  description,
}: FetcherCalendarEvent): Reading => {
  const title = squeeze(raw.replace(MARKER, ""))
  const { courses, teachers, groups, notes } = readDescription(description)
  const { type, labels } = readType(title, notes)
  const name = readTitle(title, courses, teachers, type === EventType.EXAM)
  // "Anglais - TD1_TD2" lists two groups.
  const isKnown = (name.group ?? "")
    .split("_")
    .every((group) =>
      groups.some((line) => isIn(group, line) || line.endsWith(group)),
    )
  return {
    title: name.title,
    location: readLocation(location),
    teachers,
    type,
    labels: [...labels, ...labelsOfPlace(title, location, notes)],
    groups: name.group && !isKnown ? [...groups, name.group] : groups,
    notes: unique([
      ...courses
        .map(cleanCourse)
        .filter(
          (line) =>
            !isSaid(line, name.title) && !isSameCourse(line, name.title),
        ),
      ...notes
        .map((note) => squeeze(note.replace(FOR_THE_PLANNER, " ")))
        .filter(
          (note) => note && !(type === EventType.EXAM && EXAM_ONLY.test(note)),
        ),
    ]),
  }
}
