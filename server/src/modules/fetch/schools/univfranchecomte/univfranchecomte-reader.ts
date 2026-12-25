import { EventType } from "modules/fetch/models/event.model"
import { readCapitalName } from "modules/fetch/readers/capital-name"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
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
 * ADE. The description, in this order: remarks, groups, teachers in capitals
 * ("DUPONT MARIE"), then the type of the class on the last line.
 */

const TYPE_LINES = new Map<string, EventType>([
  ["cm", EventType.CM],
  ["td", EventType.TD],
  ["td*", EventType.TD],
  ["ed", EventType.TD],
  ["tp", EventType.TP],
  ["tp1", EventType.TP],
  ["tp2", EventType.TP],
  ["sae", EventType.PROJECT],
  ["examen", EventType.EXAM],
  ["cc", EventType.EXAM],
  ["soutenance", EventType.CLASS],
  ["autre", EventType.CLASS],
  ["divers", EventType.CLASS],
  ["stage", EventType.CLASS],
  ["reunion", EventType.CLASS],
  ["ue", EventType.CLASS],
])
const TYPE_WORDS = new Map<string, EventType>([
  ["CM", EventType.CM],
  ["TD", EventType.TD],
  ["TP", EventType.TP],
])

// Capital lines whose first word names a diploma, a group or a subject.
const NOT_A_NAME =
  /^(?:TD|TP|CM|DU|DIU|UE|EC|ED|BBCP|LP|CR|BE|ORL|CAL|SAE|SVT|PREPARATION|REMEDIATION|FORMATION|SORTIE|NUTRITION|RELATIONS|MATH|MEEF|PEMF)\b/
const FIRST_THEN_SURNAME = new RegExp(
  `^([${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)? [${CAPITALS}](?:[${CAPITALS}'’-]{3,}|[${CAPITALS}]{2}(?= - Amphi ))(?: [${CAPITALS}][${CAPITALS}'’-]{2,})?)(?: - (.+))?$`,
)
const INITIAL_THEN_SURNAME = new RegExp(
  `^([${CAPITALS}]\\. ?[${CAPITALS}][${CAPITALS}'’-]{2,}) - (.+)$`,
)
const WITH_CIVILITY = new RegExp(
  `^(?:Mme|Madame|M\\.|Mr|Monsieur) ([${CAPITALS}][${CAPITALS}'’-]{2,})$`,
)
const NOT_A_FIRST_NAME =
  /^(?:Groupe|Parcours|Option|Semestre|Examen|Salle|Amphi|Licence|Master|Commun|Promo|Forum|Sortie|Point|Stage|Projet|Cours|Tutorat|Prépa|Préparation|Module|Partie|Séance|Bloc|Contrôle|Commission|Conférence|Journée|Droit|Lp|Méca)\b/

// Teachers who are only in the title: "Forages - DUPONT Marie TD".
const TEACHER_LAST = new RegExp(
  `[${SMALLS}] - ([${CAPITALS}][${CAPITALS}'’-]{3,} [${CAPITALS}][${SMALLS}]{2,}(?:-[${CAPITALS}][${SMALLS}]+)?)(?= (?:CM|TD|TP)$|$)`,
)

const NOISE =
  /^(?:ed$|formateur non encore defini|ne pas placer|moodle$|chariot \d|\W+$)/
const GROUP =
  /^(?:(?:TD|TP|CM) ?\d+$|(?:TD|TP|CM) \d+ .{1,60}$|(?:TD|CM) mutualis|(?:TD|TP|CM|DS)_\w+$|(?:S|P|M|L|PR|LAS|LA|LD|LE|PH|D|IPA|CCO|MEE|MITE|INITIAUX)[ _-]?\d+\w*$|L[ADE]\d\b|LAS\b|M[12] |L[123] |[SP]\d(?:[A-Z]|-[A-Z]\d)|S\d (?:FI|Alt)|BUT |MMI \d|L[pP] |D[UI]U? [A-ZÉ]|CMI |Master |L(?:icence|ICENCE) \d|S(?:EMESTRE|emestre) \d|M[ée]ca|BE[-\d]|SVT|BBCP$|BE$|L3EM |CS3 |Parcours \w+(?: \w+)?$|Groupe \w+(?: \w+)?$|Gr ?CM|GC-CD_|REMEDIATION G|PREPARATION (?:AUX )?CONCOURS|BBCP |LAS\d? |Licence |TD PASS$|TD Enseignement|CM-S\w\d$|\dème année|Commun |liee3|ESE TP|DUAL$|DUEL$|IEJ$|\dADT |.* - (?:[Pp]romotion|Groupe \w+)$)/

const EXAM_LINE =
  /^(?:controle continu|evaluation|devoir sur table|examen|examen td|cc bloc)\b(?! de)/
/** "DS_S3_Alt": the students of the semester 3 who sit the test. */
const TEST_GROUP = /^DS(?:_(S\d)(?:_([A-Za-z]+))?)?$/
const EXAM_TITLE =
  /(?:^|[^a-z])cc[fi](?![a-z])|^examens?\b(?! blanc)|[-|:] ?examens?\b|\bexamens?(?: \d\w*(?: et \d\w*)*| ese)?(?: \(.*\))?$|\b(?:seconde|2nde|2nd|2°) chance\b|- (?:evaluation|controle)\b|-controle$| td\d controle$|^controle continu\b|(?<!,)(?<! et) evaluation$|[a-z] ds$|^dst$|^1\/3 tps examens?\b|\bepreuves? +(?:sur table|complementaires?)\b|\b(?:toeic|oraux) blancs?\b|\boral \d+ ?min|^cc ?-|- cc\d?\b|^devoirs? (?:sur )?table|\bdevoir (?:sur )?(?:table|num)/
const EXAM_CODE = /(?:^|[A-Za-zÀ-ÿ] )CC(?: |$)|\(CC\)|\bCONTROLE\b/
const NOT_AN_EXAM =
  /consultation|correction|(?<!p)revision|(?<!examen .*)preparation|reponses|reunion|^periode|\bmarge\b|^alternance$|^reservation|formation transversale|controle (?:de gestion|coercitif|qualite)/
const SECOND_CHANCE = /\b(?:seconde|2nde|2nd|2°) chance\b/
const THIRD_OF_TIME = /(?:^|[^+] ?)\b1\/3 ?t|\(tiers temps\)|1\/3 ue/
const REMOTE =
  /\bdistanciel|\ben visio\b|\(visio\)|^visio\b|visio distancielle|autonomie_distance/

const SEATS = / ?\((?:\d+ places|\d{2,4})\)/g
const FOR_THE_PLANNER = / ?"doublon[^"]*"/g

const ROOM = /^(?:Amphi|Salle) [^ ,]{1,12}$/
const ROOM_CODE = /^R\d{3}(?:-\w+)? \| +(?=\S)/
const PROMOTIONS = /^(?:(?:P|CCO|D|MAI|IPA)\d\/?)+ ?- ?(?=UE )/
const KIND_AND_GROUP = /^(?:(?:CM|TD|TP) P\d[A-Z]\d? ?-? ?|(?:CM|TD|TP)-)(?=\S)/
const EXAM_FIRST =
  /^(?:EXAMEN|CC Seconde chance|SECONDE CHANCE|CC) ?[-:] ?(?=\S)/
const EXAM_LAST =
  / ?- ?(?:(?:Examens?|Evaluation|CC\d?|Contr[oô]le)(?: - [EÉ]margements?)?|Distanciel|Visio [Dd]istancielle)$/
// "TP2", or "TP SB" with the initials of the teacher.
const KIND_LAST =
  /(?: - ?| -|(?<!-) )((?:CM|TD|TP)(?:-?\d+(?:-\w)?)?)(?: (?:- )?[A-Z]{2,3})?$/
const CODE =
  /^(?:\d?UE ?\d[\d.]*(?:EC\d)?|EC\d|ELC\d|MAT?\d?|M[O0]?\d|S\d{1,2}|[A-Z]\d[A-Z]{3}\d[A-Z]\w)$/
const FIRST_CODE = /^(?:\d?UE ?\d|ELC\d|Y\d[A-Z]{3}\d)/
const INITIALS = /^[A-Z]{2,3} (?=UE\d)/
/** "Sémiologie - UFR LETTRES (mutualisé CCO1)": who gives the class. */
const FACULTY = / - (UFR [A-Z]{3,8})(?= \(|$)/

const readName = (line: string): string | null => {
  if (NOT_A_NAME.test(line)) return null
  if (splitName(line)) return line
  return readCapitalName(line)
}

// A name of a course, not the name of a group: "CCO1", "MAI2".
const WORDS = new RegExp(`[${SMALLS}]{3}|[${CAPITALS}]{4}`)
const hasWords = (text: string) => WORDS.test(text)

/** "TD 01" and "TD01" are one group. */
const sameGroupsOnce = (groups: string[]): string[] => {
  const known = groups.map((group) => group.replace(/ /g, ""))
  return groups.filter((_, index) => known.indexOf(known[index]) === index)
}

/** Takes the name of a teacher out of the title: it has its own place. */
const withoutTeacher = (title: string, teacher: string): string => {
  const words = teacher.split(" ")
  const [surname] = words
  const last = words[words.length - 1]
  const spellings = [
    teacher,
    [last, ...words.slice(0, -1)].join(" "),
    `${last.charAt(0)}. ${words.slice(0, -1).join(" ")}`,
    `${surname} ${last.charAt(0)}.`,
  ].map(fold)
  const text = fold(title)
  if (text.length !== title.length) return title
  for (const spelling of spellings) {
    const start = text.indexOf(spelling)
    const end = start + spelling.length
    const isWhole =
      start >= 0 &&
      !/[a-z0-9]/.test(text.charAt(start - 1)) &&
      !/[a-z0-9]/.test(text.charAt(end)) &&
      // "J. DUPONT + P. MARTIN": one name less would leave a lonely "+".
      !/^ ?\+/.test(text.slice(end, end + 2)) &&
      !text.slice(0, start).endsWith("+ ")
    if (isWhole)
      return squeeze(`${title.slice(0, start)} ${title.slice(end)}`)
        .replace(/ ?\( ?\)/, "")
        .replace(/^(?:\(PEMF\) ?)?(?:[-:] ?)?/, "")
        .replace(/ ?[-:]$/, "")
        .replace(/ - - /, " - ")
  }
  return title
}

/** Splits "UE2.3.4 Sémiologie" or "UE 81 : EC1-Nutrition" after the codes. */
const splitCodes = (title: string): [string, string] => {
  const initials = INITIALS.exec(title)?.[0] ?? ""
  const start = title.slice(initials.length)
  if (!FIRST_CODE.test(start)) return ["", title]
  // "UE 81" is one code, "EC1-Nutrition" a code and a name.
  const text = start
    .replace(/^(\d?UE) (?=\d)/, "$1")
    .replace(/^(\S*\d) ?- ?/, "$1 - ")
    .replace(/\b(EC\d)-(?=\S)/, "$1 - ")
  const words = text.split(" ")
  const isCode = (word: string) => CODE.test(word) || TYPE_WORDS.has(word)
  const end = words.findIndex((word) => !isCode(word) && !/^[-:]$/.test(word))
  const name = words.slice(end).join(" ")
  const codes = words.slice(0, end).filter((word) => CODE.test(word))
  return end > 0 && hasWords(name)
    ? [initials + codes.join(" "), name]
    : ["", title]
}

const readLocation = (location: string): string =>
  unique(
    location
      .replace(SEATS, "")
      .replace(FOR_THE_PLANNER, "")
      .split(",")
      .map((room) => squeeze(room).replace(/^\* /, "")),
  )
    .filter((room) => room && room !== "Salle fictive")
    .join(", ")

export const univfranchecomteReader: SchoolReader = (event) => {
  const lines = linesOf(event.description)
  const lastLine = lines.length > 0 ? fold(lines[lines.length - 1]) : ""
  let type = TYPE_LINES.get(lastLine)
  if (type !== undefined) lines.pop()

  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  const kinds = new Set<EventType>()
  let hasExamLine = false
  for (const line of lines) {
    const group = line.replace(/ ?\*+$/, "")
    const kind = TYPE_WORDS.get(group)
    // "DUPONT-MARTIN. MARIE"
    const names = line
      .replace(/^([A-Z-]{6,})\. (?=[A-Z]{3})/, "$1 ")
      .split(" / ")
    const firstLast = FIRST_THEN_SURNAME.exec(line)
    const initial = INITIAL_THEN_SURNAME.exec(line)
    const civility = WITH_CIVILITY.exec(line)
    const test = TEST_GROUP.exec(line)
    if (NOISE.test(fold(line))) continue
    if (test) {
      hasExamLine = true
      if (test[1]) groups.push(squeeze(`${test[1]} ${test[2] ?? ""}`))
      continue
    }
    if (kind) kinds.add(kind)
    else if (names.every(readName)) teachers.push(...names)
    else if (GROUP.test(group) && group.length <= 90) groups.push(group)
    else if (firstLast && !NOT_A_FIRST_NAME.test(line)) {
      teachers.push(firstLast[1])
      // "Marie DUPONT - P6": a code that nothing explains.
      if (firstLast[2] && !/^P\d$/.test(firstLast[2])) notes.push(firstLast[2])
    } else if (initial) {
      teachers.push(initial[1])
      notes.push(initial[2])
    } else if (civility) teachers.push(civility[1])
    else {
      if (EXAM_LINE.test(fold(line))) hasExamLine = true
      notes.push(line)
    }
  }

  let title = squeeze(event.title).replace(/ ?\*+$/, "")
  // Tutors, who are not in ADE, are in the title: "Droit pénal (DUPONT Marie)".
  title = squeeze(
    title.replace(/\(([^()]{5,40})\)/g, (whole: string, inner: string) => {
      const isName =
        !!readName(inner) ||
        (FIRST_THEN_SURNAME.test(inner) && !NOT_A_FIRST_NAME.test(inner))
      if (!isName) return whole
      if (!teachers.some((name) => fold(name) === fold(inner)))
        teachers.push(inner)
      return " "
    }),
  ).replace(/ :$/, "")
  const last = TEACHER_LAST.exec(title)?.[1]
  if (
    last &&
    !EXAM_TITLE.test(fold(last)) &&
    splitName(last) &&
    !teachers.some((name) => fold(name) === fold(last))
  )
    teachers.push(last)
  for (const teacher of teachers) title = withoutTeacher(title, teacher)

  const text = fold(title)
  const labels: ReadingLabel[] = []
  const isDefence =
    lastLine === "soutenance" ||
    (/\bsoutenances?\b/.test(text) && !NOT_AN_EXAM.test(text))
  const isExam =
    !isDefence &&
    !NOT_AN_EXAM.test(text) &&
    (type === EventType.EXAM ||
      hasExamLine ||
      EXAM_TITLE.test(text) ||
      EXAM_CODE.test(title))
  if (isExam) type = EventType.EXAM
  else if (type === EventType.EXAM) type = EventType.CLASS
  if (isDefence) {
    labels.push("Soutenance")
    const isKind =
      type === EventType.CM || type === EventType.TD || type === EventType.TP
    if (!isKind && /\bprojets?\b|^sae\b/.test(text)) type = EventType.PROJECT
  }
  if (/\brattrapages?\b/.test(text) || (isExam && SECOND_CHANCE.test(text)))
    labels.push("Rattrapage")
  if (isExam) {
    if (/\b(?:oral|oraux)\b/.test(text)) labels.push("Oral")
    if (THIRD_OF_TIME.test(text)) labels.push("Tiers temps")
  }
  if (type === undefined || type === EventType.CLASS) {
    for (const word of title.match(/\b(?:CM|TD|TP)(?=\d|\b)/g) ?? []) {
      const kind = TYPE_WORDS.get(word)
      if (kind) kinds.add(kind)
    }
    const [kind] = kinds
    if (kinds.size === 1) type = kind
    else if (/^sae\b/.test(text)) type = EventType.PROJECT
  }
  if (REMOTE.test(text) || /^Moodle\b/.test(event.location))
    labels.push("À distance")
  if (
    /\ben autonomie\b|\bautonomie encadree\b|[ _]autonomie[_ ]|\(autonomie\)/.test(
      text,
    )
  )
    labels.push("En autonomie")

  const removed: string[] = []
  const strip = (part: RegExp, note = "") => {
    const match = part.exec(title)
    if (!match) return
    const rest = squeeze(
      match.index === 0
        ? title.slice(match[0].length)
        : title.slice(0, match.index),
    )
    if (!hasWords(rest)) return
    title = rest
    const said = match[1] ?? match[0]
    if (note === "keep" && !groups.includes(said) && !TYPE_WORDS.has(said))
      notes.push(said)
    if (note === "code") removed.push(said.replace(/[ |-]+$/, ""))
  }
  if (isExam && !/\/ .*\bCC[FI]/.test(title)) strip(EXAM_FIRST)
  strip(ROOM_CODE, "code")
  strip(PROMOTIONS)
  strip(KIND_AND_GROUP)
  if (isExam || isDefence || labels.includes("À distance")) strip(EXAM_LAST)
  strip(KIND_LAST, "keep")
  const [codes, name] = splitCodes(title)
  if (codes) removed.push(codes)
  title = name
    .replace(/^UE (?=[A-ZÀ-Ý][a-zà-ÿ])/, "")
    .replace(/ - +EC (?=\S)/, " - ")
  const faculty = FACULTY.exec(title)?.[1]
  if (faculty) {
    title = title.replace(FACULTY, "")
    notes.push(faculty)
  }

  // "Marie DUPONT - Amphi PETIT", when the class has no other room.
  const location = readLocation(event.location)
  const room = location ? undefined : notes.find((note) => ROOM.test(note))
  return {
    title,
    location: room ?? location,
    teachers,
    type,
    labels,
    groups: sameGroupsOnce(groups),
    notes: [
      ...unique(notes).filter(
        (note) => note !== room && fold(note) !== fold(title),
      ),
      ...(removed.length > 0 ? [`Code : ${removed.join(" ")}`] : []),
    ],
  }
}
