import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import {
  Reading,
  ReadingLabel,
  SchoolReader,
} from "modules/fetch/readers/school-reader"
import {
  CAPITALS,
  fold,
  linesOf,
  SMALLS,
  squeeze,
  unique,
} from "modules/fetch/readers/text"

/*
 * ADE writes the description without labels: often a stamp of 13 digits, then
 * the groups ("1A_TC_5", "CyPI 2A_15a_Alim", "FoodPack"), then the teachers.
 * Only a teacher mixes capitals and small letters: "DUPONT Marie".
 */

const STAMP = /^\d{13}$/

const TEACHER = new RegExp(
  `^(?:[${CAPITALS}][${CAPITALS}'’-]+ )+` +
    `[${CAPITALS}][${SMALLS}'’]+(?:[ -][${CAPITALS}]?[${SMALLS}'’]+){0,3}$`,
)
// A programme, a kind of class or a kind of place can have the same shape.
const NOT_A_TEACHER =
  /^(?:FISE|FISA|SUFFICIENT|NUTRISENSAS|IAE|UE|TD|TP|CM|CC|CT|BTS|LV|TOEIC|GROUPE|MODULE|OPTION|PROJET|SALLE|AMPHI|COURS|EXAMENS?|VISITE|STAGE|TRAVAIL|RDV|VISIO|INTERVENTION|INTERVENANT|MANAGEMENT|CONF[EÉ]RENCE|ATELIER|ACCUEIL|S[EÉ]MINAIRE|PR[EÉ]SENTATION|ENIL[A-Z]*)(?![\p{L}])/u

const readTeacher = (line: string): string | null => {
  const name = squeeze(line.replace(/"/g, " "))
  return TEACHER.test(name) && !NOT_A_TEACHER.test(name) ? name : null
}

/*
 * The teachers of the masters and of the guests are only in the title, alone
 * between two dashes or at the start of the brackets: "UE4 Mod2 (L) - M. Dupont
 * & P. MARTIN", "MARTIN P. - Emballage", "Oenotourisme (M. Dupont, a wine shop)".
 */
const INITIALS_NAME = new RegExp(
  `^(?:[${CAPITALS}][${CAPITALS}${SMALLS}]?\\. ?){1,3}` +
    `(?:(?:de|De|Van|Le|La) )?[${CAPITALS}][${CAPITALS}${SMALLS}'’-]{2,}$` +
    `|^[${CAPITALS}][${CAPITALS}'-]{3,} [${CAPITALS}]\\.?$`,
)
const FULL_NAME = new RegExp(
  `^[${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)? [${CAPITALS}][${CAPITALS}-]{3,}$`,
)
const BETWEEN_PIECES = /\s+-\s*|\s*-\s+|\s+\/\s+|\s*\([LTP]\)\s*/
const BETWEEN_PEOPLE = / ?& ?| ?\+ ?|, /

/** "MARTIN P. - Emballage" is "Emballage". */
const withoutTeachers = (title: string, teachers: string[]) =>
  teachers.reduce((name, teacher) => {
    if (name.startsWith(`${teacher} - `)) return name.slice(teacher.length + 3)
    if (name.includes(` - ${teacher} - `))
      return name.replace(` - ${teacher} - `, " - ")
    const rest = name.slice(0, -teacher.length)
    if (name.endsWith(teacher) && /-\s?$/.test(rest)) return rest
    return name.replace(`(${teacher})`, "")
  }, title)

// "Anglais (Marie Dupont)": elsewhere the brackets also name a company.
const LANGUAGE_TEACHER = new RegExp(
  `^(?:Anglais|Espagnol|Allemand) \\(([${CAPITALS}][${SMALLS}]+ [${CAPITALS}][${SMALLS}]+)\\)$`,
)

const readTeachersOfTitle = (title: string): string[] => {
  const text = title.replace(/ ?(?<!\p{L})Room .*$/u, "")
  const isPerson = (part: string) =>
    INITIALS_NAME.test(part) ||
    (FULL_NAME.test(part) && !NOT_A_TEACHER.test(part.toUpperCase()))
  const inPieces = text.split(BETWEEN_PIECES).flatMap((piece, index) => {
    // "Élevage - Marie DUPONT (INRAE)"
    const name = index > 0 ? piece.replace(/ ?\([^()]+\)\s*$/, "") : piece
    const people = name.trim().split(BETWEEN_PEOPLE)
    const isKnown = (part: string) =>
      INITIALS_NAME.test(part) || (index > 0 && isPerson(part))
    return people.every(isKnown) ? people : []
  })
  const inside = /\(([^()]+)\)/.exec(text)?.[1].split(BETWEEN_PEOPLE) ?? []
  const ofLanguage = LANGUAGE_TEACHER.exec(title)?.[1]
  return unique([
    ...inPieces,
    ...inside.map(squeeze).filter(isPerson),
    ...(ofLanguage && !NOT_A_TEACHER.test(ofLanguage.toUpperCase())
      ? [ofLanguage]
      : []),
  ])
}

const NAMED_GROUP =
  /^(?:[1-5]A(?:$|[ _])|M[12] |CyPI |Apprentis |Etrangers |Etr S\d|FIS[AE] |Dominantes |IAE |Tronc Commun$)|^[\w&' ]+ GROUPE \d$/
// The name of an option is one word with two capitals: "IDE", "FoodPack".
const OPTION = /^(?=\S*[A-Z]\S*[A-Z])[A-Z][\w&'éè]{1,11}$/
const NOT_AN_OPTION =
  /^(?:annul|report|exam|eval|visio|distanciel|teams|zoom|amphi|salle|oral|c[cmt]\d*$|t[dp]\d*$|toeic)/

const isGroup = (line: string) =>
  NAMED_GROUP.test(line) ||
  (OPTION.test(line) && !NOT_AN_OPTION.test(fold(line)))

const readLines = (description: string) => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  for (const line of linesOf(description)) {
    if (STAMP.test(line)) continue
    const teacher = readTeacher(line)
    if (teacher) teachers.push(teacher)
    else if (isGroup(line)) groups.push(line)
    else notes.push(line)
  }
  return { teachers, groups: unique(groups), notes: unique(notes) }
}

// "Contrôle de Gestion", "Evaluation Sensorielle" and "Alimentation et
// Evaluation des Risques" are courses.
const EXAM =
  /^(?:cc|ct)\d?(?: |-|$)|^evaluations? (?:\de? ?(?:eme )?session )?s\d|^controle module|^session 2 |- session 2$|- evaluation(?= -| \(|$)|^tests? (?:anglais|lv\d)|(?<![a-z])(?:final|conti[a-z]*us) +assess?e?ments?(?![a-z])|(?<![a-z])(?:exam(?:en)?s?|partiels?|qcm|epreuves?)(?![a-z])/
const DEFENCE = /soutenance|(?:oral|project.*) defen[sc]es?(?![a-z])/
const NOT_AN_EXAM =
  /soutenance|defen[sc]es?(?![a-z])|prepa|(?<!p)revision|correction|reunion|consignes|consultation|how to|24 heures/

// "Evaluations S5": a slot, or the banner of a whole week of tests.
const EXAM_SLOT = /^(?:evaluations? .*s\d(?: a[ag])?|exams?)$/
const HOUR = 3_600_000

const isExam = ({ title, start, end }: FetcherCalendarEvent) => {
  const text = fold(title)
  if (!EXAM.test(text) || NOT_AN_EXAM.test(text)) return false
  const isShort = end.getTime() - start.getTime() <= 6 * HOUR
  return !EXAM_SLOT.test(text) || isShort
}
// "Soutenance - Marie DUPONT - 105": the student is nobody else's business.
const STUDENT = new RegExp(
  `([Ss]outenance(?: m[ée]moire)?)(?: -)? [${CAPITALS}][${SMALLS}-]+ [${CAPITALS}][${CAPITALS}-]+(?![${SMALLS}])`,
)

// "Pr C FoodPack", "UE7 - Projet d'ingénieur - Marketing".
const PROJECT =
  /^(?:ue ?\d+ - |m\d+ ?- )?(?:projets?|project|pr c)(?![a-z])|(?<![a-z])projets? c$/
const NOT_A_PROJECT = /projets? professionnel|project management/

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
  // The masters taught in English: lecture, tutorial, practical.
  L: EventType.CM,
  T: EventType.TD,
  P: EventType.TP,
}
const TYPE = /(?<![\p{L}\p{N}])(?:(CM|TD|TP)\d*(?![\p{L}\p{N}])|\(([LTP])\))/gu

const readType = (title: string, isTest: boolean): EventType => {
  if (isTest) return EventType.EXAM
  const types = unique(
    [...title.matchAll(TYPE)].map((match) => TYPES[match[1] ?? match[2]]),
  )
  if (types.length > 0) return types.length === 1 ? types[0] : EventType.CLASS
  const text = fold(title)
  return PROJECT.test(text) && !NOT_A_PROJECT.test(text)
    ? EventType.PROJECT
    : EventType.CLASS
}

// Three letters in a row or a code that the students know, "BBM-104".
const NAME = /\p{L}{3}|[A-Z]{2,4}-\d{3}/u
const CODE_IN_FRONT =
  /^(?:UE ?\d{1,2}|\d\.\d\.?)(?:\s*[-:]+\s*|\s+)(?=\p{L}{2})/u
const NOT_A_NAME =
  /^(?:(?:mod(?:ule?)?|modu|unit|practical)(?![a-z])|projects?$)/i
const TYPE_IN_TITLE =
  /(?:^| )(?<!(?:[Rr]oom|[Ss]alle) )(?:CM|TD|TP)\d*(?= |$)| ?\([LTP]\)/
const HOURS = / [1-9]h(?:30)?(?= |$)/
// "TP BIF-101 gr 16b", "TP BEE-102 AGa".
const GROUP_AT_THE_END = / +(?:gr )?(?:\d{2}[a-d]|A[AG][a-d])$/
const ABSENT = /\s*-\s*Sauf (?:\p{Lu}\. ?\p{Lu}[\p{L}-]+(?: \+ )?)+$/u

const trimEnds = (text: string) =>
  squeeze(text.replace(/^[\s:-]+|[\s:*-]+$/g, ""))

const readTitle = (
  title: string,
  isTyped: boolean,
  groups: string[],
  teachers: string[],
) => {
  const removed: string[] = []
  const cut = (text: string, piece: RegExp): string => {
    const found = piece.exec(text)
    if (!found) return text
    const rest = trimEnds(text.replace(piece, " "))
    if (!NAME.test(rest) || NOT_A_NAME.test(rest)) return text
    removed.push(trimEnds(found[0]).replace(/\.$/, ""))
    return rest
  }
  const isKnown = (piece: string) => {
    const label = piece.replace(/^gr /, "")
    return (
      // "8.2" is the number of the module in the programme.
      /^(?:(?:CM|TD|TP)|\([LTP]\)|\dh(?:30)?|\d\.\d)$/.test(label) ||
      groups.some((group) => group.includes(`_${label}`))
    )
  }

  let name = cut(trimEnds(title) || title, ABSENT)
  const nameAlone = (text: string) => {
    const alone = trimEnds(withoutTeachers(text, teachers))
    const isNamed =
      /^Unit \d+ Mod/.test(alone) ||
      (NAME.test(alone) && !NOT_A_NAME.test(alone))
    return isNamed ? alone : text
  }
  name = nameAlone(name)
  name = cut(name, CODE_IN_FRONT)
  if (isTyped) {
    name = cut(name, TYPE_IN_TITLE)
    name = cut(name, HOURS)
    name = cut(name, GROUP_AT_THE_END)
    // "UE 3 Mod 2 - S. Dupont (L)"
    name = nameAlone(name)
  }
  return { name, removed: removed.filter((piece) => !isKnown(piece)) }
}

/** The school writes the same rooms in an order that changes. */
const readLocation = (location: string) =>
  unique(location.split(",").map(squeeze).filter(Boolean)).sort().join(", ")

// "UE4 Mod3 (L) - Room EPC02", when the event has no room.
const ROOM_AT_THE_END =
  /(?:\s*-\s*Bui?l?ding [A-Z][a-z]+)?\s*-?\s*(?:\bRoom (EPC ?\d{2,3})|- (EPC ?\d{2,3}))$/

const CANCELED =
  /^annul[ée]e?s?(?![a-zà-ÿ])[\s!:-]*|[\s!:(-]*\bannul[ée]e?s?[\s!)]*$/i

const readLabels = (title: string): ReadingLabel[] => {
  const labels: ReadingLabel[] = []
  const text = fold(title)
  if (
    /\((?:en |a )?(?:distanciel|distance|visio)\)|- a distance|- ?visio\b/.test(
      text,
    )
  )
    labels.push("À distance")
  if (
    /autonom(?:ie|y|ous work)|travail (?:perso|individuel)|personn?al work|personnal work/.test(
      text,
    )
  )
    labels.push("En autonomie")
  if (DEFENCE.test(text)) labels.push("Soutenance")
  if (/rattrapage|2 ?e(?:me)? session|session 2/.test(text))
    labels.push("Rattrapage")
  return labels
}

export const institutagrodijonReader: SchoolReader = (
  event: FetcherCalendarEvent,
): Reading => {
  const { teachers, groups, notes } = readLines(event.description)
  const isCanceled = CANCELED.test(event.title)
  const wholeTitle = squeeze(
    event.title.replace(CANCELED, " ").replace(STUDENT, "$1"),
  )
  const location = readLocation(event.location)
  const room = location ? null : ROOM_AT_THE_END.exec(wholeTitle)
  const title = room ? wholeTitle.slice(0, room.index) : wholeTitle
  const isDefence = DEFENCE.test(fold(title))
  const type = readType(title, isExam({ ...event, title }))
  const isTyped =
    type === EventType.CM || type === EventType.TD || type === EventType.TP
  const inTitle =
    teachers.length || isDefence
      ? []
      : readTeachersOfTitle(title.replace(ABSENT, ""))
  const { name, removed } = readTitle(title, isTyped, groups, inTitle)
  return {
    title: name,
    location: room ? (room[1] ?? room[2]) : location,
    teachers: [...teachers, ...inTitle],
    type,
    labels: readLabels(title),
    groups,
    ...(isCanceled ? { canceled: true } : {}),
    notes: [...removed, ...notes],
  }
}
