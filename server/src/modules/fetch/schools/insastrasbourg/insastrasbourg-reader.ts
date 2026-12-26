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
 * ADE writes the description in this order, one item per line: an internal
 * number, the groups with their size, the teachers, then the names of the
 * course and the years, mixed. People after the name of the course are mostly
 * students added one by one.
 */

const INTERNAL_NUMBER = /^\d{13}$/
/** "GM4-GrA1 (10)". The size can be empty or "--". */
const SIZE = /\s*\((\d*|-+)\)$/
/** "AI2 - Parcours G (5) GrA1": the size of the group before it was cut. */
const INNER_SIZE = / \(\d+\)(?= )/
const YEAR =
  /^(?:(?:FIP|FISA)-?)?(?:STH1L[AB]|AI?\d|I\d|G\d|GCE?\d|GE\d|GM\d|GT\d|GT2E\d|MIQ\d|MIK\d|MECA\d|PL\d|A\dE|HMONP)$/
const GROUP_START =
  /^(?:FIP-|FISA-|STH1|AI?\d[ -]|G-?\d |GT-?\d |G[CEM]\d |GT2E\d|MIQ\d |PL\d |Syra)/
const GROUP_WORD = /(?:^| |-)(?:Gr\.?[A-D\d]|Parcours|Anglais$|Allemand$)/
const MASTER = /^MASTER /
const SEMESTER = /^S\d$/

const NAME = new RegExp(
  `^(?:Mc)?(?:[${CAPITALS}][${CAPITALS}'’-]*\\.? )+[${CAPITALS}][${SMALLS}'’.-][${CAPITALS}${SMALLS}'’.-]*(?: [${CAPITALS}][${SMALLS}'’.-][${CAPITALS}${SMALLS}'’.-]*)*$`,
)
/** "CFAI - DUPONT Marie" teaches, the services and the student clubs do not. */
const NOT_TEACHING =
  /^(?:Service|Direct|Secr[ée]tariat|Agent|DSIN|BD[A-Z]\b|Club|Ass\.|AEP\b)/i
/** Above this, it is a meeting. */
const MAX_TEACHERS = 12

const isName = (line: string) => NAME.test(line)

const readTeacher = (line: string): string | null => {
  if (isName(line)) return line
  const at = line.lastIndexOf(" - ")
  const name = at > 0 ? line.slice(at + 3) : ""
  return isName(name) && !NOT_TEACHING.test(line) ? name : null
}

/** A person, whatever the role: "BDE 2025 - DUPONT Marie (présidente)". */
const hasName = (line: string) =>
  line
    .replace(/\s*\([^()]*\)$/, "")
    .split(" - ")
    .some(isName)

const MEETING = /^(?:CONSEILS|REUNIONS|JURYS|COMMISSIONS|BDE$|Activités Clubs)/
const ADMIN =
  /^(?:Accueil|Activités|Electifs|Département|BDE$|CONSEILS|REUNIONS|JOURNEES|JURYS|COMMISSIONS|(?:SEMINAIRES|CONFERENCES|PRESENTATIONS)$|SOUTENANCES$|FORMATIONS$|MANIFESTATIONS|Syracuse$)/i
const ELECTIVE = /^Electifs ./
/** A company or another school, before its speakers: "Sté DUPONT". */
const GUEST = /^(?:Sté|ENSAS) /

/** The options that follow the course: "(sauf S)", "(S+DIE)". */
const OPTION = / *\((?:sauf [^)]*|[ISPA](?:\+[A-Z]+)*)\)$/

const readDescription = (description: string) => {
  const lines = linesOf(description).filter(
    (line) => !INTERNAL_NUMBER.test(line),
  )
  const firstName = lines.findIndex(hasName)
  const groups: string[] = []
  const years: string[] = []
  const teachers: string[] = []
  const courses: string[] = []
  const guests: string[] = []
  let isTeacherListOver = false

  for (const [index, line] of lines.entries()) {
    const size = SIZE.exec(line)
    const name = size ? line.slice(0, size.index) : line
    const isGroup = size
      ? courses.length === 0 || GROUP_START.test(`${name} `)
      : GROUP_START.test(line) &&
        !YEAR.test(line) &&
        (index < firstName || GROUP_WORD.test(line))
    if (isGroup) {
      if (size?.[1] !== "0") groups.push(name.replace(INNER_SIZE, ""))
    } else if (YEAR.test(line)) {
      years.push(line)
      isTeacherListOver ||= teachers.length > 0
    } else if (SEMESTER.test(line)) continue
    else if (GUEST.test(line)) guests.push(line)
    else if (hasName(line)) {
      const teacher =
        courses.length === 0 && !isTeacherListOver ? readTeacher(line) : null
      if (teacher) teachers.push(teacher)
    } else if (!MASTER.test(line)) courses.push(line.replace(OPTION, ""))
  }
  return {
    // "Syracuse" or "Parcours A" comes next to the classes, not instead of them.
    groups: groups.some((group) => /\d/.test(group))
      ? groups
      : [...groups, ...unique(years)],
    teachers: unique(teachers),
    courses: unique(courses),
    guests,
  }
}

// TD and TP win, because "C" (a lecture) and "P" (hours on a project) are also
// the marks of options: "TP Gr2 P".
const TD_OR_TP = /[ )](TD|TP)(?=$|[ (_-]|n°)/
const LECTURE_OR_PROJECT =
  /[ )](?:(Cours)(?=$| ?n°| ?\d| ?\()|(Projet)(?=$| Gr)|(C|P)(?=$|[ (_-]|n°))/

const readKind = (title: string) => {
  const small = TD_OR_TP.exec(title)
  if (small)
    return {
      type: small[1] === "TD" ? EventType.TD : EventType.TP,
      word: small[1],
      start: small.index,
      end: small.index + small[0].length,
    }
  const other = LECTURE_OR_PROJECT.exec(title)
  if (!other) return null
  const isProject = other[2] !== undefined || other[3] === "P"
  return {
    type: isProject ? EventType.PROJECT : EventType.CM,
    word: isProject ? "Projet" : "Cours",
    start: other.index,
    end: other.index + other[0].length,
  }
}

const DEFENCE = /(?<!\bet |[a-zà-ÿ])soutenances?(?![a-zà-ÿ])/i
const EXAM =
  /(?:c[ôo]ntr[ôoö]le|examen|[ée]preuves?)(?![a-zà-ÿ])|(?:^|[ -])[ée]valuation$|(?:TD|-) [ée]valuation|TEST$|- devoir$/i
const AROUND_AN_EXAM =
  /correction|pr[ée]paratoire|pr[ée]paration|autonomie|bilan [ée]val|(?<!p)r[ée]visions|consultation|contr[ôo]le (?:qualit|de gestion|commande)/i
const PROJECT_TITLE = /^(?:Projet |PRT|PFE|TIPE)/

const YEARS =
  "(?:(?:FIP|FISA)?(?:STH1[AB]?|AI?\\d|I\\d|G\\d|GCE\\d|G[CEMT]-?\\d|GT2E\\d|MIQ\\d|MIK\\d|MECA\\d|PL\\d)S?)"
const YEAR_LIST = `\\(?${YEARS}(?: ?[+/] ?${YEARS})*\\)?`
const GROUP =
  "(?:G[Rr](?:oupe)?s?\\.? ?|Gp)(?:[A-D]\\d*|\\d+)(?: ?\\+ ?(?:G[Rr])?(?:[A-D]\\d*|\\d+))*"
const HALF_GROUP = "\\(?[A-D]\\d(?: ?\\+ ?[A-D]?\\d)*\\)?"
const SESSION = /^\(?(?:n° ?)?(\d+)(?:[+/ ]+\d+)*'?\)?$/
const PIECE = new RegExp(
  `^[ ,+-]*(?:P?(?:ATE| [PIS]|\\(sauf S\\)) ?)?(\\(\\d+(?: ?[+/] ?\\d+)*'?\\)|n° ?\\d+|${GROUP}|${HALF_GROUP}|${YEAR_LIST})(?=$|[ ,+(-])`,
)
const TAIL = new RegExp(
  `(?: +(?:- *)?|-)(\\(\\d+(?:/\\d+)?\\)|n° ?\\d+|${GROUP}|${YEAR_LIST})$`,
)

const trimMarks = (text: string) =>
  text.replace(/^[ ,–_-]+/, "").replace(/[ ,–_(-]+$/, "")

/** Takes "(9)", "Gr5+6" or "GM4" off the end of a title. */
const cutTail = (title: string) => {
  const pieces: string[] = []
  let rest = title
  for (let turn = 0; turn < 4; turn++) {
    const tail = TAIL.exec(rest)
    if (!tail || tail.index < 3) break
    pieces.push(tail[1])
    rest = trimMarks(rest.slice(0, tail.index))
  }
  return { rest, pieces }
}

/** Takes the same marks off the text behind "TD". */
const cutHead = (text: string) => {
  const pieces: string[] = []
  let rest = text
  for (let turn = 0; turn < 6; turn++) {
    const piece = PIECE.exec(rest)
    if (!piece) break
    pieces.push(piece[1])
    rest = rest.slice(piece[0].length)
  }
  return { rest: trimMarks(rest), pieces }
}

const YEAR_START = new RegExp(`^(?:FIP|FISA)?-?${YEARS}`)
const isGroupKnown = (piece: string, groups: string[]) => {
  const marks = piece
    .replace(/G[Rr](?:oupe)?s?|Gp/g, " ")
    .match(/[A-D]\d*|\d+/g)
  // The 2 of "GT2" is not the one of "Gr2".
  const ends = groups.map((group) => group.replace(YEAR_START, ""))
  return (marks ?? []).every((mark) => ends.some((end) => end.includes(mark)))
}

const IS_YEAR_LIST = new RegExp(`^${YEAR_LIST}$`)
const lostGroups = (pieces: string[], groups: string[]) =>
  pieces.filter(
    (piece) =>
      !SESSION.test(piece) &&
      // In "GC5 ATE", "A1+A2" are two halves, not two years.
      (!IS_YEAR_LIST.test(piece) ||
        (/^A\d/.test(piece) &&
          groups.some((group) => group.endsWith(" ATE")))) &&
      !isGroupKnown(piece, groups),
  )

/** "Epreuve de substitution (DUPONT Marie)": the name is the one of a student. */
const withoutNames = (remark: string) =>
  remark
    .split(" - ")
    .map((part) =>
      squeeze(
        part.replace(/\(([^()]*)\)/g, (all, inside: string) =>
          isName(inside) ? "" : all,
        ),
      ),
    )
    .filter((part) => part && !isName(part) && !/^[A-ZÀ-Þ]{4,}$/.test(part))
    .join(" - ")

const THIRD_TIME = /\(?(?:1\/3|tiers?)[ -]*(?:temps|emps)\)?|- 1\/3$/i
const withoutThirdTime = (title: string) =>
  trimMarks(title.replace(THIRD_TIME, " ")).replace(/ +- +- +/, " - ")
const SAYS_NOTHING =
  /^(?:contr[ôo]le|soutenances?|[ée]valuation|devoir|(?:en )?autonomie|\W*)\)?$/i

/** Null for what only repeats the type or the group: "S (15)", "DI +Gr2". */
const cleanRemark = (remark: string) => {
  const text = trimMarks(
    squeeze(
      withoutNames(remark)
        .replace(THIRD_TIME, " ")
        .replace(/ *\(\d+'?\)$/, "")
        .replace(/^\+|[ -]+autonomie$/gi, ""),
    ),
  )
  const says = /[a-zà-ÿ]{3}|[A-ZÀ-Þ]{4}/.test(text) && !SAYS_NOTHING.test(text)
  return says && !/^\(?sauf /.test(text) ? text : null
}

/** "Projet S6 - Gr4 - Autonomie": a label says it. */
const ALONE = /^(.{4,}?)[ -]+(?:travail en )?autonomie$/i
const ACRONYM = /^(?:[A-Z]\.?){2,6} ?\d?$/

const readTitle = (title: string, courses: string[], mark: RegExp | null) => {
  const remarks: string[] = []
  let name = title
  const exam = mark?.exec(name) ?? null
  if (exam) {
    const before = trimMarks(name.slice(0, exam.index))
    if (before.length > 3 && !/^(?:Projet|.* et)$/.test(before)) {
      remarks.push(name.slice(exam.index))
      name = before
    }
  }

  const kind = readKind(name)
  const after = kind
    ? cutHead(name.slice(kind.end))
    : { rest: "", pieces: [] as string[] }
  if (after.rest) remarks.push(after.rest)
  const isElective = /^E-(?=[A-ZÀ-Þ])/.test(name)
  const before = trimMarks(kind ? name.slice(0, kind.start) : name).replace(
    ALONE,
    "$1",
  )
  const names = courses.filter((line) => !ADMIN.test(line))
  const cut =
    kind || names.length > 0 || isElective || exam
      ? cutTail(before)
      : { rest: before, pieces: [] as string[] }
  const short = cut.rest.replace(/^(?:E|SP)-(?=[A-ZÀ-Þ])/, "")
  const isCode =
    ACRONYM.test(short) && names.length === 1 && /[a-zà-ÿ]{4}/.test(names[0])
  return {
    title: isCode ? names[0] : short,
    kind,
    remarks,
    pieces: [...after.pieces, ...cut.pieces],
  }
}

const readSessions = (pieces: string[], word: string | undefined) =>
  pieces
    .filter((piece) => SESSION.test(piece))
    .map((piece) =>
      piece.startsWith("n°") && word
        ? `${word} n°${piece.slice(2).trim()}`
        : `Séance ${piece.replace(/[()']/g, "")}`,
    )

const readLocation = (location: string) =>
  location
    .split(",")
    .map((room) =>
      // "Z - " is outside the school: "(67)" is there a département.
      room.startsWith("Z - ")
        ? room.slice(4)
        : room
            .replace(/ *\(\d[^)]*\)/, "")
            .replace(/ VP(?:\+Visio)?(?= |$)| Visio$/, ""),
    )
    .map(squeeze)
    .filter(Boolean)
    .join(", ")

// "CM" is a sick leave here (congé maladie), never a lecture:
// "CM_$_XX_du 01 au 05/01_Algèbre_GC1".
const SICK_LEAVE = /^(?:CM|Cong[ée])_\$_/
const SICK_LEAVE_LINE = /^Cong[ée] maladie$/m

/** "GT2E2 G2" and "GC2 A2", at the end. */
const HALF_YEAR = new RegExp(`[ -]+(${YEARS} (?:G|P|[A-D])\\d)$`)

/** A day off for one person. */
const DAY_OFF = /^Convenance personnelle/i

/**
 * The class does not take place. The person and the reason are private, so a
 * title must always remain: without one, the app shows the one of the school.
 */
const readSickLeave = (title: string, description: string): Reading => {
  const name = title.replace(/_\$_/g, "_").split("_").slice(3).join(" - ")
  const half = HALF_YEAR.exec(name)
  const { groups } = readDescription(description)
  const {
    title: text,
    kind,
    pieces,
  } = readTitle(half ? name.slice(0, half.index) : name, [], null)
  const { rest, pieces: more } = cutTail(text)
  const course = trimMarks(rest)
  const lost = lostGroups([...pieces, ...more], groups)
  return {
    title: /[a-zà-ÿ]{3}/i.test(course)
      ? course
      : trimMarks(`Cours annulé - ${course}`),
    teachers: [],
    type: kind?.type ?? EventType.CLASS,
    // "GM3 GrA1" is one group.
    groups: half
      ? [half[1]]
      : groups.length === 1 && lost.length === 1
        ? [`${groups[0]} ${lost[0]}`]
        : [...groups, ...lost],
    canceled: true,
    notes: [],
  }
}

/** In a room of the school, "E-learning" is done together, with a teacher. */
const readLabels = (
  title: string,
  location: string,
  isExam: boolean,
): ReadingLabel[] => [
  ...(/(?:^|[ (-])(?:visio|distanciel)/i.test(title) ||
  (/(?:^|[ (-])e-learning/i.test(title) && !location.trim())
    ? ["À distance" as const]
    : []),
  ...(/autonomie/i.test(title) ? ["En autonomie" as const] : []),
  ...(DEFENCE.test(title) ? ["Soutenance" as const] : []),
  ...(isExam && THIRD_TIME.test(title) ? ["Tiers temps" as const] : []),
]

/** "LV1 Anglais S1 STH1A", "Infrastructures linéaires 2 P ATE". */
const YEAR_OR_OPTION = new RegExp(` (?:${YEARS}|(?:P )?ATE)$`)

/** "LV-1 Anglais S2 (13h30-15h30)" and "LV1 Anglais S2" are the same name. */
const nameKey = (name: string) =>
  fold(name.replace(YEAR_OR_OPTION, " "))
    .replace(/\(\d+h[^)]*\)/g, "")
    .replace(/s\b/g, "")
    .replace(/[^a-z0-9]+/g, "")

const readClass = ({
  title: rawTitle,
  location,
  description,
}: FetcherCalendarEvent): Reading => {
  const title = squeeze(
    rawTitle.replace(/‐/g, "-").replace(/ ?(?:_\$_|_) ?/g, " - "),
  )
  const { groups, teachers, courses, guests } = readDescription(description)
  const isExam = EXAM.test(title) && !AROUND_AN_EXAM.test(title)
  const isDefence = DEFENCE.test(title)
  const mark = isExam ? EXAM : isDefence ? DEFENCE : null
  const read = readTitle(title, courses, mark)
  const isMeeting =
    teachers.length > MAX_TEACHERS ||
    courses.some((line) => MEETING.test(line)) ||
    (groups.length === 0 && courses.every((line) => ADMIN.test(line)))

  const said = new Set([nameKey(read.title)])
  const names = courses.filter((line) => {
    const key = nameKey(line)
    if (said.has(key)) return false
    said.add(key)
    return !ADMIN.test(line) || ELECTIVE.test(line)
  })
  const notes = [
    ...readSessions(read.pieces, read.kind?.word),
    ...read.remarks.map(cleanRemark).filter((remark) => remark !== null),
    ...names,
    ...guests,
    ...(isMeeting && teachers.length > 0 && teachers.length <= MAX_TEACHERS
      ? [`Participants : ${teachers.join(", ")}`]
      : []),
  ]
  const isProject = PROJECT_TITLE.test(title) || read.kind?.word === "Projet"
  const usual = isProject ? EventType.PROJECT : EventType.CLASS
  const type = isExam
    ? EventType.EXAM
    : isDefence
      ? usual
      : (read.kind?.type ?? usual)

  return {
    // A test that has no other name: "AP2 - Contrôle (tiers temps) - Algèbre".
    title: isExam ? withoutThirdTime(read.title) : read.title,
    location: readLocation(location),
    teachers: isMeeting ? [] : teachers,
    type,
    labels: readLabels(title, location, isExam),
    groups: [...groups, ...lostGroups(read.pieces, groups)],
    notes: unique(notes),
  }
}

export const insastrasbourgReader: SchoolReader = (event) => {
  if (SICK_LEAVE.test(event.title) || SICK_LEAVE_LINE.test(event.description))
    return readSickLeave(event.title, event.description)
  if (DAY_OFF.test(event.title)) return { teachers: [], notes: [] }
  return readClass(event)
}
