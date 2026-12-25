import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { readCategory, readStaff } from "modules/fetch/readers/celcat"
import {
  Reading,
  ReadingLabel,
  SchoolReader,
} from "modules/fetch/readers/school-reader"
import {
  fold,
  linesOf,
  squeeze,
  unique,
  wordsOf,
} from "modules/fetch/readers/text"

/*
 * The calendar feed of Celcat, with English labels:
 *
 *   Staff: DUPONT Marie; MARTIN Paul
 *   Group: M1 CHIMIE; M1 PHYSIQUE
 *   Department: UFR SCIENCES
 *   Event category: [TD]
 *   Module: Anglais 1
 *   Notes: GRP 2
 *   Room: SALLE 12; SALLE 13
 *
 * The notes run over many lines, and the order of the fields changes from one
 * school to another.
 */

const FIELD =
  /^(Staff|Group|Department|Event category|Module|Notes|Room|Site|Custom \d|Event id) ?: ?(.*)$/

const readFields = (description: string): Map<string, string> => {
  const fields = new Map<string, string>()
  let last = ""
  for (const line of description.split("\n")) {
    const field = FIELD.exec(line)
    if (field && !fields.has(field[1])) {
      last = field[1]
      fields.set(last, field[2])
    } else if (last) {
      fields.set(last, `${fields.get(last)}\n${line}`)
    }
  }
  return fields
}

// The feed breaks some accents in the description, but not in the title, which
// repeats the same values.
const mend = (value: string, titleParts: string[]): string => {
  if (!value.includes("\uFFFD")) return value
  const pieces = value.split(/\uFFFD+/)
  const last = pieces[pieces.length - 1]
  const whole = titleParts.find(
    (part) =>
      Math.abs(part.length - value.length) <= pieces.length &&
      part.startsWith(pieces[0]) &&
      part.endsWith(last) &&
      pieces.every((piece) => part.includes(piece)),
  )
  return whole ?? value
}

const splitField = (value: string, titleParts: string[]): string[] =>
  value
    .split(";")
    .map((part) => mend(squeeze(part), titleParts))
    .filter(Boolean)

const MAX_EXAM_HOURS = 6
const BARE_KIND = /^(?:cm|td|tp|cours|cm ?\/ ?t[dp])$/
// "TD - Reporté", "TP - 100%", "TD en distanciel": the kind comes first.
const KIND_SUFFIX =
  / (?:bénévole|en distanciel|- (?:annulé|reporté|rattrapé|100 ?%))$/i
const MOVED = /\breport/
const CAUGHT_UP = /\brattrap/

const EXAM_LINE = [
  /^(?:cc|ct|ds|dst) ?\d?$/,
  /^partiels?$/,
  /\bcc$/,
  /^(?:1ere |2e |2eme )?evaluation(?: n ?° ?\d+| de cours| quiz\b.*| d'expression\b.*| de la comprehension\b.*| \(cc\)| - .*)?$/,
  /^(?:final )?exam(?:en)?(?: terminal| partiel| - .*)?$/,
  /controles? (?:continus?|terminal)(?! (?:le|du|au) )/,
  /^interro(?:gation)?\b/,
  /^test d'evaluation\b/,
]
const NOT_AN_EXAM = /preparation|(?<!p)revision|correction|remise|participation/
const isExamLine = (line: string): boolean =>
  !NOT_AN_EXAM.test(line) && EXAM_LINE.some((pattern) => pattern.test(line))

const MIXED_LINE = /^(?:cm ?\/? ?td|td ?\/ ?cm)$/
const REMOTE_LINE =
  /^(?:(?:cours|cm|td|tp) )?(?:en )?(?:distanciel|visio)\b(?!.*\b\d{1,2}\/\d)|distanciel synchrone/
const ONLY_REMOTE = /^(?:(?:cours|cm|td|tp) )?(?:en )?(?:distanciel|visio)$/
const ALONE_LINE = /^travail en autonomie$/
const GROUP_LINE =
  /^(?:grp|gr|groupe) ?(?:\d{1,2}|[a-h])(?:, ?(?:\d{1,2}|[a-h]))*$/

/** What the planners write to each other. */
const PLANNER_LINES = [
  /^(?:ns|grp|a deplacer|mis en td|pas de modification)$/,
  /^\d+ (?:salles|personnes)$/,
  /^(?:copies|brouillons)\b/,
  /^besoin d/,
  /^amphi (?:ou salle avec|a reserver)\b/,
  /^groupe .* a ajouter au creneau$/,
  /^(?:cm|td) allant avec le /,
  /^(?:volume horaire|verifier salle|qui interv|pb salle|mail de) /,
  /^salle .*\?\?$/,
  /^\(?vu avec /,
]
/** "AMPHI 4 - NE PAS CHANGER": the room stays. */
const KEEP_AS_IS =
  /(?:^|(?: ?[:-])? )ne pas (?:modifier|changer)(?: l[ae]s? (?:salles?|cr[ée]neau))?$/i
/** The feed glues the address of an icon to the text. */
const ICON = /https?:\/\/\S+\/icon\/\S+$/

const cleanNote = (note: string): string =>
  squeeze(note.replace(ICON, "").replace(KEEP_AS_IS, ""))

// A remark that cannot name the class: a room, a group, a guest, a date.
const NOT_A_NAME =
  /^(?:iut|salle|amphi|bat|selon)\b|\bgr(?:p|oupe)?s? ?\d|^m\d\b|intervenant|distanciel|visio|https?:|^\W*\d|^(?:td|tp|cm|cours)\b|deplac|pas chang|obligatoire/

/** The course, without the kind of class that the category already says. */
const readModule = (module: string): string =>
  module
    .replace(/^- /, "")
    .replace(/ ?\((?:CM|TD|TP)(?:\/(?:CM|TD|TP))*\)$/, "")
    .replace(/ cm td$/, "")
    .replace(/^(?:CM|TD|TP) (?=\S{3})/, "")

// "JR999 Anglais 1", "AN9999 - Anglais". "PH9999" alone is the title.
const CODE = /^(?!UE|EC)[A-Z]{2,4}\d{2,4}[A-Z]? (?:- )?(?=\D{3})/

const readRoom = (room: string): string =>
  squeeze(
    room
      .replace(/_(?=[A-Za-zÀ-ÿ]{4})|(?<=[A-Za-zÀ-ÿ]{3})_/g, " ")
      .replace(/ - Salle de cours(?: - \d+ max)?$/i, "")
      .replace(/ - \d+ max$/i, ""),
  )

const readGroup = (group: string): string =>
  squeeze(
    group
      .replace(/ ?\([A-Z0-9]{4,}(?:\/\d*\)?)?$/, "")
      .replace(/^Liste groupes? /, ""),
  )

// "DUPONT Marie pierre": only the first of two first names has its capital.
const capitalize = (staff: string): string =>
  staff.replace(
    / ([a-zà-ÿ])([a-zà-ÿ]{2,})(?=;|$)/g,
    (_, first: string, rest: string) => ` ${first.toUpperCase()}${rest}`,
  )

/** "TD 1 (2A PACK)" and "2A PACK TD1" have the same words. */
const groupWords = (group: string): string[] =>
  wordsOf(fold(group).replace(/\b(td|tp|cm) (?=\d|[a-h]\b)/g, "$1"))

const TITLES = /^\W*(?:intervenante?s?|mr?|mme|dr|pr)\b[ .:]*/

/** The notes often repeat the group, the room or the teacher. */
const isRepeated = (
  note: string,
  groups: string[],
  location: string,
  teachers: string[],
): boolean => {
  const line = fold(note)
  if (/^(?:gre?pe?|groupe|td|tp|cm) ?\S/.test(line)) {
    const words = groupWords(line.replace(/^(?:gre?pe?|grpe|groupe) /, ""))
    return groups.some((group) => {
      const said = new Set(groupWords(group))
      return words.every((word) => said.has(word))
    })
  }
  const room = wordsOf(line).filter((word) => !/^(?:salle|info)$/.test(word))
  if (room.some((word) => /\d/.test(word))) {
    const said = new Set(wordsOf(location))
    return room.every((word) => said.has(word))
  }
  const person = wordsOf(line.replace(TITLES, "").replace(TITLES, ""))
  return (
    person.some((word) => word.length > 2) &&
    teachers.some((teacher) => {
      const names = wordsOf(teacher)
      return person.every((word) =>
        names.some((name) =>
          word.length === 1 ? name.startsWith(word) : name === word,
        ),
      )
    })
  )
}

const readNotes = (notes: string[]) => {
  const labels: ReadingLabel[] = []
  const groups: string[] = []
  const others: string[] = []
  for (const note of notes) {
    const line = fold(note)
    if (REMOTE_LINE.test(line)) labels.push("À distance")
    if (MIXED_LINE.test(line)) labels.push("CM-TD")
    else if (ALONE_LINE.test(line)) labels.push("En autonomie")
    else if (GROUP_LINE.test(line)) groups.push(note)
    else if (!ONLY_REMOTE.test(line)) others.push(note)
  }
  return { labels, groups, others }
}

const isCelcatSheet = (event: FetcherCalendarEvent): boolean =>
  /^Event category: /m.test(event.description) ||
  /^Event id: \d/m.test(event.description)

const readSheet = (event: FetcherCalendarEvent): Reading => {
  const titleParts = event.title.split(";").map(squeeze).filter(Boolean)
  const fields = readFields(event.description)
  const read = (name: string) => fields.get(name) ?? ""

  const category = mend(squeeze(read("Event category")), titleParts).replace(
    /[[\]]/g,
    "",
  )
  const kind = fold(category)
  const plain = category.replace(KIND_SUFFIX, "")
  const { type, labels, canceled } = readCategory(category)
  const { detail } = readCategory(plain)
  const isBare = BARE_KIND.test(fold(plain))
  const notes = readNotes(
    linesOf(read("Notes"))
      .map(cleanNote)
      .filter(
        (note) =>
          note && !PLANNER_LINES.some((pattern) => pattern.test(fold(note))),
      ),
  )
  const isOral = kind === "oral"
  const hasExamKind = type === EventType.EXAM || kind === "dst"
  const isMixed = notes.labels.includes("CM-TD")

  const modules = splitField(read("Module"), titleParts).map(readModule)
  const names = modules.filter(
    (module, index) =>
      modules.findIndex(
        (other) =>
          fold(other).replace(/\W/g, "") === fold(module).replace(/\W/g, ""),
      ) === index,
  )
  const named = isBare
    ? notes.others.find((note) => {
        const line = fold(note)
        return line.length > 5 && !NOT_A_NAME.test(line) && !isExamLine(line)
      })
    : undefined
  const fallback = plain || (titleParts[0] ?? "")
  const title =
    names.length > 0
      ? names
          .map((name) => name.replace(CODE, "").replace(/[ ,]+$/, ""))
          .join(" / ")
      : (named ?? fallback)
  const location = splitField(event.location || read("Room"), titleParts)
    .map(readRoom)
    .join(", ")
  // A whole day of exams without a course is a period.
  const hours = (event.end.getTime() - event.start.getTime()) / 3_600_000
  const isPeriod = names.length === 0 && hours > MAX_EXAM_HOURS
  const isExam =
    isOral ||
    (hasExamKind && !isPeriod) ||
    (isBare && notes.others.some((note) => isExamLine(fold(note))))
  const classType = isMixed || hasExamKind ? EventType.CLASS : type
  const teachers = readStaff(
    capitalize(read("Staff").replace(/\n/g, " ")),
    /; ?/,
  )
  const groups = unique([
    ...splitField(read("Group"), titleParts)
      .filter((group) => !/non d.{1,3}sign/.test(fold(group)))
      .map(readGroup),
    ...notes.groups,
  ])

  const isSaid = (pattern: RegExp) =>
    notes.others.some((note) => pattern.test(fold(note)))
  const remarks = [
    ...(MOVED.test(kind) && !isSaid(/report|deplac/) ? ["Reporté"] : []),
    ...(CAUGHT_UP.test(kind) && !isSaid(/rattrap/) ? ["Rattrapé"] : []),
    ...(detail && title !== plain && !MOVED.test(kind) && !CAUGHT_UP.test(kind)
      ? [detail]
      : []),
  ]
  return {
    title: title.charAt(0).toUpperCase() + title.slice(1),
    location,
    teachers,
    type: isExam ? EventType.EXAM : classType,
    labels: [
      ...labels,
      ...notes.labels.filter((label) => !isExam || label !== "CM-TD"),
      ...(isOral ? ["Oral" as const] : []),
      ...(fold(title).startsWith("rattrapage") ? ["Rattrapage" as const] : []),
    ],
    groups,
    canceled: canceled || MOVED.test(kind),
    notes: [
      ...remarks,
      ...notes.others.filter(
        (note) =>
          (names.length > 0 || note !== named) &&
          !(isExam && /^(?:cm|td|tp)$/i.test(note)) &&
          !isRepeated(note, groups, location, teachers),
      ),
    ],
  }
}

export const celcatSheetReader: SchoolReader = (event) =>
  isCelcatSheet(event) ? readSheet(event) : {}
