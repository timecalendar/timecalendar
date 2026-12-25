import { EventType } from "modules/fetch/models/event.model"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import {
  CAPITALS,
  fold,
  linesOf,
  SMALLS,
  squeeze,
  unique,
} from "modules/fetch/readers/text"

/*
 * ADE, without any label. The description has one resource per line: a remark
 * on top, the groups ("BD 1A"), then the teachers ("DUPONT Marie"). The title
 * often ends with the initials of the teacher: "Gestion MD".
 */

const FIRST_NAME = `[${CAPITALS}][${SMALLS}]+(?:[ -][${CAPITALS}][${SMALLS}]+)?`
const TEACHER = new RegExp(
  `^[${CAPITALS}][${CAPITALS}'’-]+(?: [${CAPITALS}][${CAPITALS}'’-]+){0,3} ${FIRST_NAME}$`,
)
const GROUP = /(?:^| )\dA(?: |$)|^(?:master|licence|but) /i
const ROOM = /^(?:amphi \d+|plateau tv|salle \d+)$/i
/** "Cours à reporter - Blocage IUT". Not "Partiel reporté". */
const CANCELED = /^(?:cours )?annul[ée]|cours (?:annul[ée]|[àa] reporter)/i
const NOISE = /^\((?:updated|modifi|export)|^\d{10,}$/i

const readLines = (description: string) => {
  const teachers: string[] = []
  const groups: string[] = []
  const rooms: string[] = []
  const notes: string[] = []
  for (const line of linesOf(description)) {
    if (NOISE.test(line)) continue
    const isTeacher = TEACHER.test(line) && !GROUP.test(line)
    const list = isTeacher
      ? teachers
      : GROUP.test(line)
        ? groups
        : ROOM.test(line)
          ? rooms
          : notes
    list.push(line)
  }
  return { teachers, groups, rooms, notes }
}

/** "MD" or "DM" for "DUPONT Marie". */
const initialsOf = (teacher: string) => {
  const words = teacher.split(/[ -]/)
  const lettersOf = (isLast: boolean) =>
    words
      .filter((word) => (word === word.toUpperCase()) === isLast)
      .map((word) => word.charAt(0))
      .join("")
  const [first, last] = [lettersOf(false), lettersOf(true)]
  return `(?:${first}${last}|${last}${first})`
}

/** "Marie DUPONT", "M. DUPONT" */
const namesOf = (teacher: string) => {
  const first = new RegExp(` (${FIRST_NAME})$`).exec(teacher)?.[1] ?? ""
  const last = teacher.slice(0, -first.length - 1)
  return [`${first} ${last}`, `${first.charAt(0)}. ${last}`]
}

const withoutTeacher = (title: string, teacher: string) => {
  const name = namesOf(teacher).find((written) =>
    fold(title).endsWith(` ${fold(written)}`),
  )
  if (name) return title.slice(0, -name.length)
  const initials = initialsOf(teacher)
  return (
    title
      .replace(new RegExp(` - ${initials} - `), " - ")
      // The length of the class is next to the initials: "MD 3h", "4h MD".
      .replace(new RegExp(`(?: \\dh)? ${initials}(?: \\dh)?(?= \\d|$)`), "")
  )
}

/** "Histoire de l'album - Marie Dupont", "Séminaire avec Marie DUPONT" */
const GUEST = new RegExp(
  `(?:(?: - | TD )(?!Groupe |Salle |Option )(${FIRST_NAME} [${CAPITALS}][${SMALLS}]+)|(?: |^)(${FIRST_NAME} [${CAPITALS}][${CAPITALS}'’-]{2,}))(?: \\([^)]*\\))?$`,
)

const readTitle = (written: string, listed: string[], hasRoom: boolean) => {
  let title = written
  for (const teacher of listed) title = withoutTeacher(title, teacher)
  const guest = listed.length === 0 ? GUEST.exec(title) : null
  // "avec Marie DUPONT" stays: it says which of the seminars it is.
  if (guest?.[1]) title = title.slice(0, -guest[1].length)
  const room = / - (amphi \d+)$/i.exec(title)
  if (room && !hasRoom) title = title.slice(0, room.index)
  title = title
    .replace(/ (?:en )?\d{3}(?:-\d{3})?$/, hasRoom ? "" : "$&")
    .replace(/ (TD|TP)(?=\W*$)/, "")
    .replace(/(?:[\s-]| avec)+$/, "")
  return {
    title: squeeze(title) || written,
    teachers: guest ? [guest[1] ?? guest[2]] : listed,
    room: room?.[1].replace(/^a/, "A"),
  }
}

const isExam = (title: string, notes: string[]) =>
  /(?<![A-Za-z])(?:DST|partiel|examen)(?![a-z])/i.test(title) ||
  notes.some((note) => /^partiel$/i.test(note))

const readType = (written: string, exam: boolean) => {
  if (exam) return EventType.EXAM
  if (/ TD(?: |$)/.test(written)) return EventType.TD
  if (/ TP(?: |$)/.test(written)) return EventType.TP
  return /^projet /i.test(written) ? EventType.PROJECT : EventType.CLASS
}

export const iutbordeauxmontaigneReader: SchoolReader = (event) => {
  const written = squeeze(event.title)
  const lines = readLines(event.description)
  const rooms = unique(event.location.split(",").map(squeeze).filter(Boolean))
  const { title, teachers, room } = readTitle(
    written,
    lines.teachers,
    rooms.length > 0,
  )
  const labels: ReadingLabel[] = []
  if (/^soutenances?(?![a-z])/i.test(written)) labels.push("Soutenance")
  if (lines.notes.some((note) => /en visio(?![a-z])/i.test(note)))
    labels.push("À distance")
  // A second room in the lines is a change of room: the student sees both.
  const known = rooms.length > 0 ? rooms : unique([...lines.rooms, room ?? ""])
  return {
    title,
    location: known.filter(Boolean).join(", "),
    teachers,
    groups: lines.groups,
    type: readType(written, isExam(written, lines.notes)),
    labels,
    canceled: lines.notes.some((note) => CANCELED.test(note)),
    notes: [
      ...lines.notes.filter((note) => !/^partiel$/i.test(note)),
      ...(rooms.length > 0 ? lines.rooms : []),
    ],
  }
}
