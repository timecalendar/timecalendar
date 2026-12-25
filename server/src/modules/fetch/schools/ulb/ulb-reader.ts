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
  linesOf,
  SMALLS,
  squeeze,
  unique,
} from "modules/fetch/readers/text"

/*
 * TimeEdit serves many schools from cloud.timeedit.net, and each one chooses
 * what its events say. The uid tells the school:
 * "<reservation>-<school>-0@timeedit.com".
 */
const SCHOOL = /^\d+-(-?\d+)-\d+@timeedit\.com$/

const NOISE =
  /^ID \d+$|^\.$|^View this schedule: |^https?:\/\/(?:cloud\.timeedit|(?:link|use)\.mazemap)|^\d\d:\d\d - \d\d:\d\d$|^\d\d[/-]\d\d[/-]\d{4} \d\d:\d\d - \d\d[/-]\d\d[/-]\d{4} \d\d:\d\d$/

const usefulLines = (description: string) =>
  linesOf(description).filter((line) => !NOISE.test(line))

/** The groups are left out when there are none, the notes are always known. */
const withGroups = (reading: Reading, groups: string[]): Reading =>
  groups.length ? { ...reading, groups: unique(groups) } : reading

/*
 * The ULB: "CHIMI1051, Info: a remark, Travaux pratiques, B1-KINE", then the
 * name of the course on the first line of the description.
 */
const ULB_CODE = /^[A-Z]{4}[A-Z]?\d{3,4}[A-Z]?$/
const ULB_FACULTY = /^Infofac_[A-Za-z]+$/
const ULB_GROUP =
  /^(?:[BM][A-Z]?\d?-[A-Z][A-Z0-9:.-]*|[A-Z]{1,3}-[A-Z]-?[A-Z]+(?::\d)?|[A-Z]{6}:\d)(?: - .+)?$/
const ULB_EXAM =
  /^(?:Examen(?: (?:écrit|oral|pratique|en ligne))?|Test\/interrogation|Interrogation)$/
const ULB_TYPES: Record<string, EventType> = {
  Théorie: EventType.CM,
  Exercices: EventType.TD,
  "Travaux pratiques": EventType.TP,
  Projet: EventType.PROJECT,
}

const TEACHER_LABEL = /^Enseignant: /
const NOT_A_SURNAME =
  /^(?:SALLE|INFO|EXAMEN|TEST|COURS|SEANCE|PARTIE|LABO|TP|TD|GROUPE|BULLES?|BATIMENT|AUDITOIRE|CAMPUS|ATELIER)$/

/** "Marie Dupont", in the line below "Enseignant: ". */
const FIRST_LAST_NAME = new RegExp(
  `^(?!Séance|Partie|Salle|Cours|Groupe|Examen|Anglais)[${CAPITALS}][${SMALLS}-]{2,} [${CAPITALS}][${SMALLS}'’-]{2,}$`,
)

const isName = (text: string) => {
  const name = splitName(text)
  return !!name && !name.surnames.some((word) => NOT_A_SURNAME.test(word))
}

/** "salle de gym, niveau 1 : mme Dupont : cours à 10h15". */
const NAME_AFTER_ROOM = new RegExp(
  `: (mr|mme) ((?:(?:de|del|du|van) )*[${CAPITALS}][^:,\\d]*?)(?= : |$)`,
)

const WRITTEN_ROOM = /^local ?: ?([A-Z]+\d[\w.]*)$/

const readNameAfterRoom = (line: string) => {
  const match = NAME_AFTER_ROOM.exec(line)
  return match ? [`${match[1] === "mr" ? "M." : "Mme"} ${match[2]}`] : []
}

const readUlb = ({
  title,
  location,
  description,
}: FetcherCalendarEvent): Reading => {
  const codes: string[] = []
  const groups: string[] = []
  const teachers: string[] = []
  const remarks: string[] = []
  const others: string[] = []
  let type: EventType | undefined
  let isOral = false

  for (const part of title.split(", ").map(squeeze)) {
    if (!part || part === "-" || ULB_FACULTY.test(part)) continue
    if (ULB_CODE.test(part)) codes.push(part)
    else if (ULB_EXAM.test(part)) {
      type = EventType.EXAM
      isOral = part === "Examen oral"
    } else if (ULB_TYPES[part]) type = type ?? ULB_TYPES[part]
    else if (part.startsWith("Info: ")) remarks.push(part.slice(6).trim())
    else if (TEACHER_LABEL.test(part))
      teachers.push(part.replace(TEACHER_LABEL, ""))
    else if (ULB_GROUP.test(part)) groups.push(part)
    else others.push(part)
  }

  let course = ""
  const lines: string[] = []
  usefulLines(description).forEach((line, index, all) => {
    const parts = line.split(", ")
    if (TEACHER_LABEL.test(line))
      teachers.push(...parts.map((part) => part.replace(TEACHER_LABEL, "")))
    else if (line.startsWith("Info: ")) remarks.push(line.slice(6).trim())
    else if (index === 0 && codes.length) course = line
    else if (parts.every(isName)) teachers.push(...parts)
    else if (
      TEACHER_LABEL.test(all[index - 1] ?? "") &&
      parts.every((part) => isName(part) || FIRST_LAST_NAME.test(part))
    )
      teachers.push(...parts)
    else {
      teachers.push(...readNameAfterRoom(line))
      lines.push(line.replace(/^: /, ""))
    }
  })

  // "Info: local : L1.115A", for an event without a room.
  const written = remarks.flatMap((line) => WRITTEN_ROOM.exec(line) ?? [])
  const isRoomWritten = !location && written.length === 2
  const cleanTitle = course || (codes.length ? codes.join(", ") : remarks[0])
  return withGroups(
    {
      title: cleanTitle || others[0],
      location: isRoomWritten
        ? written[1]
        : location.replace(/(^|, )Salle: /g, "$1"),
      teachers,
      type,
      labels: isOral ? ["Oral"] : [],
      notes: [
        ...others,
        ...remarks,
        ...lines,
        ...(course ? codes.map((code) => `Code : ${code}`) : []),
      ].filter(
        (note) =>
          note !== (cleanTitle || others[0]) &&
          !(isRoomWritten && note === written[0]),
      ),
    },
    groups,
  )
}

/*
 * A business school: the location is the name of the course, and "Activity,
 * Room, Room" is the title, or the description under the code of a section.
 */
const BUSINESS_ROOM =
  /^(?:TLN_)?(?:Salle|Amphi|Auditorium|À distance|Labo|Studio|Gymnase)/i
const BUSINESS_ACTIVITY =
  /^(?:Cours|Examen|Soutenance|Conférence|Séminaire|Projet|Atelier|Réunion|Rattrapage|Tutorat|Workshop|Action pédagogique|Evènement)/
const BUSINESS_EXAM = /^(?:Exam(?:en)?|Rattrapage Prof Autonome)(?: |$)/i
const NOT_A_COURSE =
  /^(?:Evènement|Événement|Action) |^(?:Conférence|Présentation|Réunion)$/
// What the campus sorts its events by.
const EVENT_KIND = /^(?:Evènement (?:Emargeable|Programme)|Réunion|Cours)$/
const SECTION = /^Section_(\d+)_/

const readBusinessSchool = ({
  title,
  location,
  description,
}: FetcherCalendarEvent): Reading => {
  const split = (text: string) =>
    text
      .split(/, |\n/)
      .map((part) => part.trim())
      .filter(Boolean)
  const lines = usefulLines(description)
  const sections = title.split(", ").map((part) => SECTION.exec(part))
  const isSection = sections.every(Boolean)
  const titleParts = split(title)
  const isActivity =
    BUSINESS_ACTIVITY.test(titleParts[0] ?? "") &&
    titleParts.slice(1).every((part) => BUSINESS_ROOM.test(part))
  const parts = [...(isActivity ? titleParts : []), ...lines.flatMap(split)]
  const course = unique(linesOf(location)).join(", ")
  if (!course || !parts.some((part) => BUSINESS_ACTIVITY.test(part)))
    return { notes: lines }

  const rooms = parts.filter((part) => BUSINESS_ROOM.test(part))
  const activity = parts.find((part) => BUSINESS_ACTIVITY.test(part)) ?? ""
  const ownTitle = isSection || isActivity ? "" : linesOf(title).join(", ")
  const cleanTitle = NOT_A_COURSE.test(course) ? ownTitle || activity : course
  const labels: ReadingLabel[] = []
  if (/^Soutenance/i.test(activity) || /^Soutenance/i.test(ownTitle))
    labels.push("Soutenance")
  if (rooms.some((room) => /^À distance/i.test(room))) labels.push("À distance")
  return withGroups(
    {
      title: cleanTitle,
      location: rooms.map((room) => room.replace(/^TLN_/, "TLN ")).join(", "),
      type:
        BUSINESS_EXAM.test(activity) || BUSINESS_EXAM.test(ownTitle)
          ? EventType.EXAM
          : EventType.CLASS,
      labels,
      notes: [
        ...parts.filter((part) => !rooms.includes(part)),
        ownTitle,
      ].filter((note) => note && note !== cleanTitle && !EVENT_KIND.test(note)),
    },
    sections.flatMap((section) => (section ? [`Section ${section[1]}`] : [])),
  )
}

/*
 * A private school: "Course, M. DUPONT Paul, [C] Course-1 | Groupe 01, Face à
 * face pédagogique (FAFP)". The name in the brackets is never cut.
 */
const PRIVATE_KIND =
  /^(?:Face à face pédagogique \(FAFP\)|E-learning|Blended learning|Evénement pédagogique)$/

const readPrivateSchool = ({
  title,
  location,
  description,
}: FetcherCalendarEvent): Reading => {
  // The right quote, written in the old Windows alphabet.
  const text = title.replace(/\u0092/g, "’")
  const teachers: string[] = []
  const groups: string[] = []
  const course: string[] = []
  const notes: string[] = []
  let isAfterCourse = false
  for (const part of text.split(", ")) {
    if (/^(?:M\.|Mme) \S/.test(part)) teachers.push(part)
    else if (/^\[[A-Z-]+\] /.test(part)) {
      const group = part.split(" | ")[1]
      if (group) groups.push(group)
    } else if (/^MCG\d|^Groupe \d/.test(part)) groups.push(part)
    else if (PRIVATE_KIND.test(part)) {
      if (part.endsWith("learning")) notes.push(part)
    } else {
      if (!isAfterCourse) course.push(part)
      else if (!/-\d+$/.test(part)) notes.push(part)
      continue
    }
    isAfterCourse = true
  }
  const short = course.join(", ")
  const full = /\[[A-Z-]+\] (.+?)-\d+(?:, | \| |$)/.exec(text)?.[1] ?? ""
  const cleanTitle = full.startsWith(short) ? full : short
  const isExam =
    /^[EÉ]valuation certifiante/.test(cleanTitle) &&
    !/(?<!p)r[ée]vision/i.test(notes.join(" "))
  return withGroups(
    {
      title: cleanTitle || undefined,
      location: linesOf(location).join(", "),
      teachers,
      type: isExam ? EventType.EXAM : undefined,
      labels: isExam && /oral/i.test(cleanTitle) ? ["Oral"] : [],
      notes: [...notes, ...usefulLines(description)],
    },
    groups,
  )
}

const GHENT = "-1179705713"

/* The other schools, most of them in the Netherlands and in Sweden. */
const OTHER_TYPES: [RegExp, EventType][] = [
  [
    /(?:^|, )(?:(?:re-|(?:resit )?written )?examination)\b|(?:^|, )exam\b|(?:schriftelijke|mondelinge) evaluatie|\btentamen\b|\btentti\b|\bresit\b/i,
    EventType.EXAM,
  ],
  [/(?:^|, )(?:lecture|hoorcollege|föreläsning)\b/i, EventType.CM],
  [/(?:^|, )(?:tutorial|werkcollege|instruction|exercise)\b/i, EventType.TD],
  [/(?:^|, )(?:practical|practicum|laboratory)\b/i, EventType.TP],
]
/** What the type says already. */
const TYPE_WORD = /^(?:Lecture|Tutorial|Written examination)$/
const OTHER_TEACHER = /^(?:Lecturer|Docent|Teacher|Staff): /
const OTHER_GROUP = /^(?:Studentset|Studentenset): /

// "Catalysis. 6CPT20", and "I002504A. Applied Ecology GR01".
const NAME_THEN_CODE = /^(.+)\. (\d[A-Z]{1,4}\d{1,3})$/
const CODE_THEN_NAME = /^([A-Z]\d{6}[A-Z])\. (.+)$/
const GROUP_AT_END = / GR\d{1,2}$/

const readNamedCourses = (parts: string[]) => {
  const names: string[] = []
  const codes: string[] = []
  const groups: string[] = []
  const others: string[] = []
  for (const part of parts) {
    const before = NAME_THEN_CODE.exec(part)
    const after = CODE_THEN_NAME.exec(part)
    const name = before?.[1] ?? after?.[2]
    if (!name) {
      // The end of the name of the course before, that holds a comma.
      const isEndOfName =
        names.length && !others.length && GROUP_AT_END.test(part)
      if (isEndOfName) names.push(part.replace(GROUP_AT_END, ""))
      else others.push(part)
      if (isEndOfName) groups.push((GROUP_AT_END.exec(part)?.[0] ?? "").trim())
      continue
    }
    const group = GROUP_AT_END.exec(name)
    if (group) groups.push(group[0].trim())
    names.push(squeeze(name.replace(GROUP_AT_END, "")))
    codes.push(before?.[2] ?? after?.[1] ?? "")
  }
  return { names: unique(names), codes, groups, others }
}

/*
 * A Swedish school puts everything in the title: "Lecture, B999 Lärosal. House.
 * Town, AB1234. Optics, TABCD. Master Programme in Optics, Marie Dupont".
 */
const SWEDISH_COURSE = /^[A-Z]{2,4}\d[A-Z\d]{2,4}\. (.+)$/
const SWEDISH_PROGRAMME = /^T[A-Z]{4}\. (.*Programme.*)$/
const SWEDISH_ROOM = /^([^.]+)\. ([^.]+)\. [^.]+$/
const FIRST_LAST = new RegExp(
  `^[${CAPITALS}][${SMALLS}'’-]+(?: (?:van|de|der|den|[${CAPITALS}][${CAPITALS}${SMALLS}'’-]+)){1,3}$`,
)

const readSwedish = (parts: string[]) => {
  const find = (pattern: RegExp) =>
    parts.flatMap((part) => pattern.exec(part)?.slice(1).join(" - ") ?? [])
  const courses = find(SWEDISH_COURSE)
  const groups = find(SWEDISH_PROGRAMME)
  if (!courses.length || !groups.length) return null
  const isKnown = (part: string) =>
    [SWEDISH_COURSE, SWEDISH_PROGRAMME, SWEDISH_ROOM].some((pattern) =>
      pattern.test(part),
    )
  const last = parts.findIndex((part) => SWEDISH_PROGRAMME.test(part))
  const isTeacher = (part: string, index: number) =>
    index > last && !isKnown(part) && FIRST_LAST.test(part)
  return {
    title: unique(courses).join(", "),
    location: find(SWEDISH_ROOM)
      .map((room) => room.replace(/ - Internet$/, ""))
      .join(", "),
    teachers: parts.filter(isTeacher),
    groups,
    notes: parts.filter(
      (part, index) =>
        !isKnown(part) && !isTeacher(part, index) && !TYPE_WORD.test(part),
    ),
  }
}

/** Ghent writes the teachers alone, one on each line: "Marie Dupont". */
const readBareNames = (uid: string, lines: string[]) =>
  SCHOOL.exec(uid)?.[1] === GHENT
    ? lines.filter((line) => FIRST_LAST.test(line))
    : []

const readOther = ({
  uid,
  title,
  location,
  description,
}: FetcherCalendarEvent): Reading => {
  const text = linesOf(title.replace(/View this schedule: \S+/, "")).join(", ")
  const parts = unique(text.split(", "))
  const teachers: string[] = []
  const groups: string[] = []
  const courses: string[] = []
  const notes: string[] = []
  for (const line of usefulLines(description)) {
    const course = /^Course: (.+)\. Course: \w+$/.exec(line)
    if (course) courses.push(course[1])
    else if (OTHER_TEACHER.test(line))
      teachers.push(line.replace(OTHER_TEACHER, ""))
    else if (OTHER_GROUP.test(line)) groups.push(line.replace(OTHER_GROUP, ""))
    else notes.push(line)
  }
  const named = readNamedCourses(parts)
  const swedish = readSwedish(parts)
  const bareNames = readBareNames(uid, notes)
  const name = named.names.join(", ") || unique(courses).join(", ")
  const others = named.names.length ? named.others : name ? parts : []
  const type = OTHER_TYPES.find(([words]) => words.test(text))?.[1]
  if (swedish)
    return {
      ...swedish,
      type,
      location: swedish.location || linesOf(location).join(", "),
      teachers: [...teachers, ...swedish.teachers],
      notes: [...swedish.notes, ...notes],
    }
  return withGroups(
    {
      title: name || parts.join(", "),
      location: linesOf(location).join(", "),
      teachers: [...teachers, ...bareNames],
      type,
      notes: [
        ...others.filter((part) => !TYPE_WORD.test(part)),
        ...notes.filter((note) => !bareNames.includes(note)),
        ...named.codes.map((code) => `Code : ${code}`),
      ],
    },
    [...groups, ...named.groups],
  )
}

const FORMATS: Record<string, (event: FetcherCalendarEvent) => Reading> = {
  "1537855481": readUlb,
  "1729848895": readBusinessSchool,
  "1664364252": readPrivateSchool,
}

export const ulbReader: SchoolReader = (event) => {
  const school = SCHOOL.exec(event.uid)?.[1]
  return school ? (FORMATS[school] ?? readOther)(event) : {}
}
