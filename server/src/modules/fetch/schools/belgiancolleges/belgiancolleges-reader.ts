import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import {
  hyperplanningAnyCourseReader,
  isHyperplanning,
} from "modules/fetch/readers/hyperplanning"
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
} from "modules/fetch/readers/text"

/*
 * Small schools of Belgium. Each one has its own software, and the event says
 * which one it comes from.
 */

/**
 * Celcat cuts long lines in the middle of a letter with an accent, which gives
 * two broken signs. The letter is lost: it is é nearly always, à when alone.
 */
const repair = (text: string) =>
  text
    .replace(/(^|[ '’])\uFFFD\uFFFD(?= )/g, "$1à")
    .replace(/\uFFFD\uFFFD/g, "é")

/*
 * Celcat. Title: "Anatomie 1 TH; Anat 1 TH; 1KIN; ABCD1220-G01; DUPONT Marie":
 * names of the course, then its groups, then its teachers. The first line of
 * the description is a category for the planners.
 */

const GROUP =
  /^(?:[A-Z]{3,5}\d{4}-G[0-9A-Z]+|\d[A-Z]{2,5}(?: (?:G\d+[A-Z]?|[A-D]))?)$/
const CAPITAL_NAME = `[${CAPITALS}]['’${CAPITALS}-]*[${CAPITALS}]`
const FIRST_NAME = `[${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)?`
const STAFF = new RegExp(
  `^(?:${CAPITAL_NAME}(?: ${CAPITAL_NAME}){0,3}|${FIRST_NAME})(?: ${FIRST_NAME}){1,3}$`,
)
// "MARTIN P.(ABC)": a colleague of another school.
const STAFF_INITIAL = new RegExp(
  `^(${CAPITAL_NAME} [${CAPITALS}]\\.) ?\\([A-Z]+\\)$`,
)
const readStaff = (part: string): string[] => {
  if (STAFF.test(part)) return [part]
  const name = STAFF_INITIAL.exec(part)?.[1]
  return name ? [name] : []
}
const CATEGORY = /^(?:Mo84|XL|HE) [^\d\s]|^Kiné - délibérations/
const PLANNER_LINE =
  /^(?:IMP|MOY|RED)\+* x|^PassNum|surveillants|attendu\.e\.s$|^\d+ étudiant/
const SEATS = / ?\( ?\d+ (?:places|étu|étudiants)[^)]*\)/g

const EXAM_CATEGORY = /\bexamens?\b/i
const EXAM_PART = /^examens? (?:[ée]crit|oral|sur)\b/i
const EXAM_OF_SCHOOL = /^examens? [ée]crit Kiné$/i
const NOT_AN_EXAM = /consultation|pr[ée]paration|p[ée]riode|correction/i
const HYBRID = /comodal/i
const REMOTE_ROOM = /^Dist (?:As|S)ynchrone$/

const KINDS: [RegExp, EventType][] = [
  [/(?:^|\s)th(?:\s|$)|^théorie/i, EventType.CM],
  [/(?:^|\s)TP(?:\s|\d|$)/, EventType.TP],
  [/\sEX$|^exercices\s/i, EventType.TD],
]

const withoutKind = (part: string) =>
  part
    .replace(/^(?:TH|TP) ?- ?(?=\S)/, "")
    .replace(/^TH (?=\S)/, "")
    .replace(/(?: -)? (?:TH|Th|TP|EX)$/, "")

const key = (text: string) => fold(text).replace(/[^a-z0-9]/g, "")

/** The names of the course, each one once. */
const readNames = (parts: string[]): { title: string; others: string[] } => {
  const seen = new Set<string>()
  const names: string[] = []
  for (const part of parts) {
    const name = withoutKind(part)
    if (seen.has(key(name))) continue
    seen.add(key(name))
    names.push(name)
  }
  const [first = "", second, ...rest] = names
  if (second && first.startsWith("Département "))
    return { title: second, others: rest }
  if (second && first === "Tutorat") {
    const title = second.startsWith("Tutorat ")
      ? second
      : `${first} - ${second}`
    return { title, others: rest }
  }
  return { title: first, others: names.slice(1) }
}

const readCelcat = (event: FetcherCalendarEvent): Reading => {
  const parts = repair(event.title).split(";").map(squeeze).filter(Boolean)
  const firstGroup = parts.findIndex((part) => GROUP.test(part))
  const texts = firstGroup < 0 ? parts : parts.slice(0, firstGroup)
  const afterTexts = firstGroup < 0 ? [] : parts.slice(firstGroup)
  const groups = afterTexts.filter((part) => GROUP.test(part))
  const teachers = afterTexts.flatMap(readStaff)

  const lines = linesOf(repair(event.description))
  const categories = lines.filter((line) => CATEGORY.test(line))
  const isExam =
    (categories.some((line) => EXAM_CATEGORY.test(line)) ||
      texts.some((part) => EXAM_PART.test(part))) &&
    !texts.some((part) => NOT_AN_EXAM.test(part))
  const kind = texts
    .map((part) => KINDS.find(([pattern]) => pattern.test(part))?.[1])
    .find((type) => type !== undefined)

  const rooms = event.location.split(";").map(squeeze).filter(Boolean)
  const realRooms = rooms.filter(
    (room) => !HYBRID.test(room) && !REMOTE_ROOM.test(room),
  )
  const isHybrid = rooms.length > realRooms.length && realRooms.length > 0
  const labels: ReadingLabel[] = []
  if (rooms.some((room) => REMOTE_ROOM.test(room)) && !isHybrid)
    labels.push("À distance")
  if (isExam && texts.some((part) => /(?:^| )oral$/i.test(part)))
    labels.push("Oral")

  const { title, others } = readNames(texts)
  const isSaid = (part: string) => isExam && EXAM_OF_SCHOOL.test(part)
  const saysHybrid = others.some((part) => HYBRID.test(part))
  return {
    title,
    location: (realRooms.length > 0 ? realRooms : rooms).join(", "),
    teachers,
    type: isExam ? EventType.EXAM : kind,
    labels,
    groups,
    notes: [
      ...others.filter((part) => !isSaid(part)),
      ...(isHybrid && !saysHybrid ? ["Comodal"] : []),
      ...lines
        .filter((line) => !CATEGORY.test(line) && !PLANNER_LINE.test(line))
        .map((line) => line.replace(SEATS, "")),
    ],
  }
}

/*
 * The site of a university. Title: "TP: Chimie". Description: the code of the
 * course, "09h00 - 10h30", then "Dupont Marie & Martin Paul", then remarks.
 */

const HOURS = /^\d\dh\d\d - \d\dh\d\d$/
const PREFIX = /^(CM|TP|TD|EXAM|OTHER): (?=\S)/
const PREFIX_TYPES: Record<string, EventType | undefined> = {
  CM: EventType.CM,
  TP: EventType.TP,
  TD: EventType.TD,
  EXAM: EventType.EXAM,
}
const COURSE_CODE = /^[A-Z]{3,6}\d{4}/
const GROUP_IN_CODE = /(?:_gr|groupe|\((?:gr)?)(\d+)|-(k\d\d)\b/
const DAYS = /-(?:lu|ma|me|je|ve|sa)(?:\+(?:lu|ma|me|je|ve|sa))*$/
const TUTORIAL = /^TD ([A-Z][a-zé]+) ([A-Z]\d)$/
const NAME = new RegExp(
  `^(?:(?:[Dd]e|[Dd]u|[Vv]an|[Vv]on|[Dd]en|[Dd]er|[Ll]e|[Ll]a) |d['’])*[${CAPITALS}][${SMALLS}'’${CAPITALS}-]*[${SMALLS}](?: [${CAPITALS}][${SMALLS}'’${CAPITALS}-]*[${SMALLS}])+(?: [${CAPITALS}]\\.)*$`,
)
// Nobody in particular.
const NO_STAFF = /^Assistant\/Conseiller/
// "Dupont", "Dupont/Martin": who of the staff speaks that day, by surname.
const SURNAMES =
  /^(?!Annul|Report|D[ée]plac|Distanc)\p{Lu}\p{Ll}+(?:\/\p{Lu}\p{Ll}+)*$/u
const NOT_A_NAME = /^(?:Salle|Groupe|Nouveau|Cours|Séance|Local|Examen)\b/

const readUniversity = (
  event: FetcherCalendarEvent,
  lines: string[],
  hours: number,
): Reading => {
  const written = squeeze(event.title)
  const prefix = PREFIX.exec(written)
  let type = prefix ? PREFIX_TYPES[prefix[1]] : undefined
  let title = written.replace(PREFIX, "")
  const groups: string[] = []
  const notes: string[] = []

  const tutorial = TUTORIAL.exec(title)
  if (tutorial) {
    title = tutorial[1]
    groups.push(tutorial[2])
    type = EventType.TD
  } else if (title.endsWith("_TD")) {
    title = title.slice(0, -3)
    type = EventType.TD
  } else if (/[-_]MONITORATS?$/.test(title)) {
    title = title.replace(/[-_]MONITORATS?$/, "")
    notes.push("Monitorat")
  }
  title = title.replace(DAYS, "")
  if (type === EventType.EXAM) title = title.replace(/ examen$/, "")

  for (const line of lines.slice(0, hours)) {
    if (line === written) continue
    if (!COURSE_CODE.test(line)) {
      notes.push(line)
      continue
    }
    const group = GROUP_IN_CODE.exec(line)
    if (group) groups.push(group[1] ? `Groupe ${Number(group[1])}` : group[2])
    notes.push(`Code : ${line.replace(/=[A-Z]$/, "")}`)
  }

  const [staff = "", ...remarks] = lines.slice(hours + 1)
  const people = staff.split(" & ")
  const isStaff = people.every(
    (name) => NAME.test(name) && !NOT_A_NAME.test(name),
  )
  const kept = isStaff
    ? remarks.filter((line) => !SURNAMES.test(line))
    : [staff, ...remarks].filter((line) => line && !NO_STAFF.test(line))
  const isCanceled = kept.some((line) => /^cours annul[ée]/i.test(line))
  return {
    title,
    location: event.location.split(" | ").filter(Boolean).join(", "),
    teachers: isStaff ? people : [],
    type,
    labels: /en ligne/i.test(event.location) ? ["À distance"] : [],
    groups,
    ...(isCanceled ? { canceled: true } : {}),
    notes: [...kept, ...notes],
  }
}

/* Hyperplanning, with two habits of these schools. */

// Not before "P.O.O. 4", which would name nothing alone.
const UNIT_FIRST = /^UE ([A-Z]{2}\d{3}) +(?=.*\p{L}{3})/u
// The account of the planners: the word "horaire", cut like a name.
const PLANNER = "HOR Aire"

const readHyperplanning = (event: FetcherCalendarEvent): Reading => {
  const reading = hyperplanningAnyCourseReader(event)
  const unit = UNIT_FIRST.exec(reading.title ?? "")
  return {
    ...reading,
    teachers: reading.teachers?.filter((name) => name !== PLANNER),
    ...(unit && {
      title: reading.title?.slice(unit[0].length),
      notes: [...(reading.notes ?? []), `Code : ${unit[1]}`],
    }),
  }
}

export const belgiancollegesReader: SchoolReader = (event) => {
  if (isHyperplanning(event)) return readHyperplanning(event)
  const lines = linesOf(event.description)
  const hours = lines.findIndex((line) => HOURS.test(line))
  return hours >= 0 ? readUniversity(event, lines, hours) : readCelcat(event)
}
