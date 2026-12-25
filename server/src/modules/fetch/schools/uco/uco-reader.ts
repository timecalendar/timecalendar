import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import {
  CAPITALS,
  fold,
  linesOf,
  SMALLS,
  squeeze,
} from "modules/fetch/readers/text"

/*
 * Three campuses share one ADE. The description is a list without labels:
 * groups, teachers, equipment. Titles are "TD4 - Name - L1 AAN2 - Bloc 5",
 * "Name - TD - GA" or only the name.
 */

/** "DUPONT Marie", "De LARMOR Marie (F)": the note says who employs them. */
const PERSON = new RegExp(
  `^((?:[Dd]e |Le |Mc|Mac|[Vv]an |[DO]['’ ])?[${CAPITALS}][${CAPITALS}'’-]+` +
    `(?: [${CAPITALS}'’-]+)* [${CAPITALS}][${SMALLS}]+` +
    `(?:[ -][${CAPITALS}]?[${SMALLS}]+)*)\\*?(?: ?\\([^)]*\\))?$`,
)
const NOT_A_SURNAME =
  /^(?:SALLES?|AMPHI|CENTRE|MAISON|CLUB|COMITE|STADE|PISCINE|GROUPES?|OPTION|TOEFL|TOEIC|CAMBRIDGE|EXAMENS?|ORAUX|ORAL|DS|CC|CT|TP|TD|CM|DU|LP|PSY|SDE|SE|LEA|BIO|ECO|DROIT|SHS|SVS|SIC|STAPS|HIS|LLCER?|MPT|MCI|CVT|PIX|BNSSA|INFO|INFOS|PC|ESS|ICO|IRCOM|UCO|IFEPSA|RENTREE|REUNION|BRETON|ESPAGNOL|ANGLAIS|CERTIFICAT|UP|HANDI|PRESENCE|FORMATION|RESERVATION|RESERVE)(?![A-ZÀ-Þ'’-])/

/** "M. DUPONT" and "DUPONT M." */
const INITIAL = new RegExp(
  `^[${CAPITALS}]\\. ?[${CAPITALS}][${CAPITALS}'’-]{2,}$|^[${CAPITALS}][${CAPITALS}'’-]{2,} [${CAPITALS}]\\.$`,
)
/** "Marie DUPONT", only where a person is sure to stand. */
const GIVEN_FIRST = new RegExp(
  `^[${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)*(?: [${CAPITALS}'’-]{2,})+$`,
)

const readPerson = (line: string): string | null => {
  if (INITIAL.test(line)) return line
  const name = line
    // The club comes first: "CLUB - DUPONT Marie (CLUB)".
    .replace(/^[A-Z]{3,5} - (?=\S+ \S)/, "")
    .replace(/([A-ZÀ-Þ])- (?=[A-ZÀ-Þ]{2})/, "$1-")
  return NOT_A_SURNAME.test(name) ? null : (PERSON.exec(name)?.[1] ?? null)
}

/**
 * "CLUB (DUPONT Marie/MARTIN Paul) (F)": a company and the people it sends.
 * The last letter says who pays.
 */
const readCompany = (line: string) => {
  const name = line.replace(/ ?\([A-Z]\)$/, "")
  const [, company, inside] = /^([^()]{3,}) \(([^()]+)\)$/.exec(name) ?? []
  const people = (inside ?? "").split("/").map(squeeze)
  return people.every((one) => PERSON.test(one) || GIVEN_FIRST.test(one))
    ? { company, people }
    : { company: name, people: [] }
}

const GROUP =
  /^(?:(?:PIX - )?(?:L[123]|M[12])(?![A-Za-z0-9])|(?:Bio|Eco|Psy|PSY|PSYCHO|LEA|SDE|SE|Droit|Sc Educ|Science [Pp]o|Info ?_?[Cc]om|HIS|LLCER?|MPT|ProfEcoles|SIC|sic|STAPS|LP)(?=[ _\d-])|LPAP|(?:MPT|CVT|BRETON|Admissibles)$|MCI \(|DU[ _]|TP .* - L[123]|Groupe \d|Certificat |BNSSA |Etudiants |S[HV]S - |Option [A-Z]{2}$|S\d [A-Z]|TOEFL )/
const NOISE =
  /^(?:PC \+ vid[ée]oproj|Vid[ée]oproj|Camescope|Divers(?: brest)?|zz .*|max \d+|R[ée]servation (?:.* )?confirm[ée]e .*|\W*\d*)$/i
const EXAM_LINE = /^(?:Examen|EXAMEN|DS|CC|Contr[oô]le continu|ORAUX)$/

/** "Bio_3" and "Bio3" are one group. */
const readGroup = (line: string) =>
  squeeze(line.replace(/_/g, " "))
    .replace(/^(Bio|Eco|Psy|LEA|SDE|Droit) (?=\d)/, "$1")
    .replace(/ -$/, "")

const KIND = /(?:^|[^A-Za-zÀ-ÿ])(CM|TD|TP)\d{0,2}[a-z]?(?![A-Za-zÀ-ÿ0-9])/
const KIND_TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}

const AROUND_AN_EXAM =
  /corr(?:ection|ig[ée])|pr[ée]pa|(?<!p)r[ée]vision|retour|co-?eval|r[ée]sultat|tirage au sort|essai|simulation|surveillance|[ée]valuations? des |appr[ée]ciation|r[ée]union/i
const EXAM_WORD =
  /(?:^|[^a-zà-ÿ])(?:exam(?:en)?s?|partiels?|galops?|devoir blanc|qcm|[ée]preuves? (?:orale|[ée]crite|pratique|th[ée]orique|QCM)s?|BNSSA Epreuve|1\/3 temps|contr[oô]le continu|session (?:de )?remplacement|certification PIX)(?![a-zà-ÿ])|(?:2nde?|2de|2[èe]me|2e|seconde?) ?chance|rattrapages? exam/i
// CT is the final exam here and CC the others. "CC/TD" is a class.
const EXAM_CAPITALS =
  /(?:^|[^A-Za-zÀ-ÿ0-9])C[TC]\d?(?![A-Za-zÀ-ÿ0-9])(?! ?\/ ?TD)/
const ORAL =
  /^Ora(?:l|ux)(?! \d - admissibles)(?! cambridge$) |Oral (?:final|interm|seconde chance)|Oraux (?:SHS|interm)|^T[DP]\d* Oral\b/i
/** A student speaks about a work or a training period: not an exam. */
const DEFENCE = /soutenance|ora(?:l|ux)(?![a-zà-ÿ]).*\bstage\b/i
const GRADED_LEAD =
  /^(?:(?:TD|TP|Atelier)(?: ?\d+)?(?: - )?)? ?(?:EVAL|Eval\/certif|[EÉ]valuation)(?: (?:orale|pratique|p[ée]da|2nde chance))?(?: \d)? ?- /i

/** "TP EVAL Trail", but not the course "Evaluation et pratique physique". */
const GRADED_CLASS =
  /^T[DP] ?\d* (?:EVAL|[EÉ]valuation)(?! (?:et|des?) |[a-z])/i
// These last the whole day: "Examens - Semestre 2 - Session 1 - Ecrit".
const EXAM_WEEK = /^Examens - (?:Semestre|Session) \d/
const NO_COURSE =
  /(?<![a-z])(?:eval(?:uations?)?|exam(?:en)?s?|c[ct]\d?|ecrite?s?|ora(?:l|ux)|pratique|seconde|2nde?|2eme|2e|2de|chance|session|initiale|remplacement|tous|groupes?|semestre|bloc|option|kine|sante|apas|aan|mapst|peps|eds|apt|[a-h]{3,8})(?![a-z])/g

/** "Evaluation - Bloc 8 - L1 ABCD" does not say what the test is about. */
const isNameless = (title: string) =>
  !/UE ?\d/.test(title) &&
  !/[a-z]{3}/.test(
    fold(title)
      .replace(/[ld]1l2/g, "")
      .replace(NO_COURSE, " "),
  )

const isExam = (
  { start, end }: FetcherCalendarEvent,
  title: string,
  lines: string[],
): boolean => {
  if (EXAM_WEEK.test(title) || DEFENCE.test(title)) return false
  const hours = (end.getTime() - start.getTime()) / 3_600_000
  if (isNameless(title) && hours > 6) return false
  if (GRADED_LEAD.test(title) || GRADED_CLASS.test(title))
    return !/correction|co-?eval/i.test(title)
  if (AROUND_AN_EXAM.test(title)) return false
  return (
    lines.some((line) => EXAM_LINE.test(line)) ||
    EXAM_WORD.test(title) ||
    EXAM_CAPITALS.test(title) ||
    ORAL.test(title)
  )
}

const readType = (
  event: FetcherCalendarEvent,
  title: string,
  lines: string[],
): EventType => {
  if (isExam(event, title, lines)) return EventType.EXAM
  const kind = KIND.exec(title)
  if (kind) return KIND_TYPES[kind[1]]
  return /^projets? tut/i.test(title) ? EventType.PROJECT : EventType.CLASS
}

const TENTATIVE = /^Pr[ée]v(?:isionnel|sionnel)(?: ?- ?| )/i
const CANCELED = /^\((?:cours )?annul[ée]e?\) ?/i
const COURSE_CODE = /^(?:LST ?\d{4}|[A-Z]{3}-S\dUE\d+) (?=\S{3})/
const LEAD = /^((?:CM|TD|TP|Atelier) ?\d{0,2}) ?- ?(?!\d)(?=\S{3})/
const BLOC = /[ -]*\b(bloc \d+(?:[/-]\d+)?)$/i

const FORMATION = /^(?:L[123]|M[12]|PEPS\d?|APAS\d?|EDS\d?|MS\d?|PE)$/
const GROUP_TOKEN =
  /^(?:L[123]|M[12]|L1L2|[A-H]{1,8}\d?|(?:AAN|AF|APT|MAPST|APAS|EDS|MS|PEPS|PE)\d?[A-H]{0,2}|G?\d[A-H]?|Trail|BNSSA|SSA|Sant[ée]|[Oo]ption|[Kk]in[ée]|[Gg](?:rou)?pe|[Gg]r|et|-+)$/

/** Splits "Histoire - L2 PEPS3/PE" before the names of its groups. */
const splitGroups = (title: string): [string, string] => {
  const tokens = [...title.matchAll(/[^\s/-]+|-+/g)]
  let start = title.length
  for (const token of tokens.reverse()) {
    if (!GROUP_TOKEN.test(token[0])) break
    const isYear = /^(?:L[123]|M[12]|L1L2)$/.test(token[0])
    const isAfterDash = title.slice(0, token.index).endsWith("- ")
    if (FORMATION.test(token[0]) && (isYear || isAfterDash)) start = token.index
  }
  const name = title.slice(0, start).replace(/[ /-]+$/, "")
  return name ? [name, title.slice(start)] : [title, ""]
}

// " - TD - GA", " TD2a", " - CM - ABC" (initials of the teacher), " TP B".
const TAIL =
  /(?: - (G[A-D]\d?))?(?: ?-)? ?\b((?:CM|TD|TP)(?:\/TP)?(?: ?\d[a-z]?)?)\*?((?: [A-D]\d?)?(?: ?- ?(?:G(?:[A-D]?\d)?|EdS|[A-Z]{2,3}|S\d))*| G\d)(?: ?\([A-Z]{2,3}\d?\))*$/

/** "Méthodologie - L3 APAS - M DUPONT", the teacher being "DUPONT Marie". */
const NAME_AT_THE_END = new RegExp(
  ` - ([${CAPITALS}])\\.? ([${CAPITALS}][${CAPITALS} '’-]+)$`,
)
const withoutTeacher = (text: string, teachers: string[]) => {
  const [end, initial, surname] = NAME_AT_THE_END.exec(text) ?? []
  const isTeacher =
    end && teachers.some((name) => name.startsWith(`${surname} ${initial}`))
  return isTeacher ? text.slice(0, -end.length) : text
}

const initialsOf = (teacher: string) =>
  fold(teacher)
    .split(/[ -]/)
    .map((word) => word[0])
    .sort()
    .join("")

interface Title {
  name: string
  /** What the title said about the class, beside its name. */
  notes: string[]
}

const readTitle = (
  title: string,
  groups: string[],
  teachers: string[],
): Title => {
  const notes: string[] = []
  const known = fold(groups.join(" "))
  const words = new Set(known.split(/[\s-]+/))
  const initials = new Set(teachers.map(initialsOf))
  const isKnown = (token: string) => {
    const word = fold(token)
    return (
      /^(?:et|groupe|gpe)$/.test(word) ||
      words.has(word) ||
      words.has(word.replace(/^g/, "")) ||
      // "L3 EDS G6/8"
      words.has(`g${word}`) ||
      word.split(/(?=\d)/).every((part) => words.has(part)) ||
      initials.has([...word].sort().join("")) ||
      (/^[a-h]+$/.test(word) && [...word].every((x) => words.has(x))) ||
      (word.length > 2 && known.replace(/ /g, "").includes(word))
    )
  }
  const keepUnknown = (text: string) => {
    const tokens = text.split(/[\s/-]+/).filter(Boolean)
    const isWritten = known.replace(/[ -]/g, "").includes(fold(tokens.join("")))
    if (!isWritten && !tokens.every(isKnown))
      notes.push(text.replace(/^[ -]+/, ""))
  }

  let name = title.replace(/^[%*+¨]{2} ?/, "")
  name = name.replace(COURSE_CODE, "")
  const bloc = BLOC.exec(name)
  if (bloc && bloc.index > 0) name = name.slice(0, bloc.index)
  name = withoutTeacher(name, teachers)
  const lead = GRADED_LEAD.exec(name) ?? LEAD.exec(name)
  if (lead) {
    name = name.slice(lead[0].length)
    if (/\d|[a-z]{3}|EVAL/i.test(lead[0]))
      notes.push(lead[0].replace(/[ -]+$/, ""))
  }
  if (lead || bloc) {
    const [course, tail] = splitGroups(name)
    name = course
    if (tail) keepUnknown(tail)
  }
  name = name.replace(/^(?:CM|TD|TP) (?=[A-ZÀ-Þ][a-zà-ÿ]{2})/, "")
  if (!lead && !bloc) {
    const tail = TAIL.exec(name)
    if (tail && tail.index > 2) {
      const [, group = "", kind, rest] = tail
      name = name.slice(0, tail.index)
      if (/\d/.test(kind)) notes.push(kind)
      notes.push(
        ...`${group} ${rest}`
          .split(/[\s-]+/)
          .filter((token) => token && !isKnown(token)),
      )
    }
  }
  if (bloc) notes.push(bloc[1])
  name = name.replace(/^[ -]+|[ -]+$/g, "")
  return name.length > 2 && !isNameless(name)
    ? { name, notes }
    : { name: title, notes: [] }
}

const NO_ROOM = /^(?:-|B-Pas de salle|Sans salle)$/

/** Rooms are joined by a comma alone, and an address has a comma and a space. */
const readLocation = (location: string) =>
  location
    .split(/,(?! )/)
    .filter((room) => !NO_ROOM.test(room.trim()))
    .map((room) =>
      squeeze(room.replace(/_/g, " "))
        .replace(/^(?:SP-|BS-(?=Campus))/, "")
        .replace(/ \d+ postes?(?=\))/, ""),
    )
    // The same rooms come in another order from one day to the next.
    .sort()
    .join(", ")

const readLabels = (title: string, location: string): ReadingLabel[] => [
  ...(/visio|virtuelle|distanciel|teams/i.test(location)
    ? ["À distance" as const]
    : []),
  ...(/soutenance/i.test(title) ? ["Soutenance" as const] : []),
  ...(/(?<![a-zà-ÿ])ora(?:l|ux) .*\bstage\b/i.test(title)
    ? ["Oral" as const]
    : []),
  ...(/(?:2nde?|2de|2[èe]me|2e|seconde?) ?chance|rattrapage/i.test(title)
    ? ["Rattrapage" as const]
    : []),
  ...(/1\/3 temps/i.test(title) ? ["Tiers temps" as const] : []),
]

// "DUPONT Marie - Oral final - Stage", "Dupont Marie - Soutenance finale...".
const STUDENT_FIRST =
  /^[^\d]{4,40}?[ -]+(?=(?:Ora(?:l|ux) (?:interm|final)|2nde chance Oral|Soutenance (?:interm|final)).*\bstage\b)/i
const STUDENT_LAST = /^((?:T[DP] )?(?:Oral|Soutenance) .*) - ([^-]+(?:-\S+)?)$/
const ONE_STUDENT = /remplacement|chance|bless[ée]s|soutenance|^oral |- oral /i

/** Everybody can read the timetable: the student of an oral has no name. */
const hideStudent = (title: string) => {
  const [, exam, student] = STUDENT_LAST.exec(title) ?? []
  if (student && PERSON.test(student)) return exam
  const first = STUDENT_FIRST.exec(title)?.[0]
  // "L3 MS - Oral final" is about a group, and "TD - Oral" about a class.
  return first && !/\d/.test(first) && /\S \S/.test(first)
    ? title.slice(first.length)
    : title
}

const readPeople = (title: string, lines: string[]) => {
  const groups: string[] = []
  const names: string[] = []
  const notes: string[] = []
  for (const line of lines) {
    const name = readPerson(line)
    if (name) names.push(name)
    else if (GROUP.test(line)) groups.push(readGroup(line))
    else if (!NOISE.test(line) && !EXAM_LINE.test(line)) {
      const { company, people } = readCompany(line)
      names.push(...people)
      notes.push(company)
    }
  }
  // The title of an oral names the student.
  const others = names.filter((name) => !fold(title).includes(fold(name)))
  if (groups.length > 0) return { groups, teachers: others, notes }
  // Orals, resits and meetings have no group: the names are those of the
  // students or of the staff, and nothing tells them from the teachers. One
  // student alone is nobody's business.
  const isOneStudent = hideStudent(title) !== title
  const isAlone = names.length < 4 && ONE_STUDENT.test(title) && !isOneStudent
  // The surname has another spelling in the title, now and then.
  const words = fold(title).split(/[^a-z]+/)
  const isStudent = (name: string) =>
    isOneStudent &&
    fold(name)
      .split(" ")
      .some((word) => word.length > 2 && words.includes(word))
  return {
    groups,
    teachers: [],
    notes: [
      ...(isAlone ? [] : others.filter((name) => !isStudent(name))),
      ...notes.filter((note) => !isStudent(note)),
    ],
  }
}

export const ucoReader: SchoolReader = (event) => {
  const { title, location, description } = event
  const lines = linesOf(description)
  const written = squeeze(title)
  const course = written.replace(CANCELED, "").replace(TENTATIVE, "")
  const { groups, teachers, notes } = readPeople(written, lines)
  const { name, notes: titleNotes } = readTitle(
    hideStudent(course),
    groups,
    teachers,
  )

  return {
    title: name,
    location: readLocation(location),
    teachers,
    type: readType(event, course, lines),
    labels: readLabels(course, location),
    groups,
    canceled: CANCELED.test(written),
    notes: [
      ...(TENTATIVE.test(written) ? ["Prévisionnel"] : []),
      ...titleNotes.map(squeeze).filter(Boolean),
      ...notes,
    ],
  }
}
