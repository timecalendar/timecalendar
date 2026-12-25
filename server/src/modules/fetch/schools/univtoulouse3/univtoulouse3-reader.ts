import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import {
  CategoryReading,
  isStaffName,
  readCategory,
  readStaff,
} from "modules/fetch/readers/celcat"
import { Reading, SchoolReader } from "modules/fetch/readers/school-reader"
import {
  CAPITALS,
  fold,
  linesOf,
  SMALLS,
  squeeze,
  unique,
} from "modules/fetch/readers/text"

/*
 * Three exports of Celcat live side by side: the faculty of sciences, the
 * institute of technology, and the older export of the same institute, that
 * breaks accents ("Mati\uFFFDre") and loses some spaces.
 */

const EVENT_ID = /^Event id: \d+/
// What the planners tell each other.
const PLANNING = /^(?:probleme disponibilite|manque \d|aucune salle|ok \w+ \d)/

const notesOf = (lines: string[]) =>
  lines.filter(
    (line) => line && !EVENT_ID.test(line) && !PLANNING.test(fold(line)),
  )

// The export replaces an accent by one or two \uFFFD. The words of a timetable
// tell which one it was, and "é" is the most common by far.
const ACCENTS: [RegExp, string][] = [
  [/(?<=contr|pentec)\uFFFD+(?=l|t)/gi, "ô"],
  [/(?<=enqu|\bfen)\uFFFD+(?=te)|\uFFFD+(?=tre\b)/gi, "ê"],
  [/(?<=\b(?:apr|pr|acc|succ|proc))\uFFFD+(?=s\b)/gi, "è"],
  [/(?<=[a-zé\uFFFD\d])\uFFFD+(?=(?:me|re)s?\b)/gi, "è"],
  [/(?<=\b[bp])\uFFFD+(?=timent|ques)/gi, "â"],
  [/(?<=\bno)\uFFFD+(?=l\b)/gi, "ë"],
  [/(?<=\bco)\uFFFD+(?=ts?\b)/gi, "û"],
  [/(?<=\s)\uFFFD+(?=\s)/g, "à"],
  [/(?<![\p{L}\uFFFD])\uFFFD+(?=[A-Z])|(?<=[A-Z]{2})\uFFFD+/gu, "É"],
  [/\uFFFD+/g, "é"],
]

const mend = (text: string) =>
  text.includes("\uFFFD")
    ? ACCENTS.reduce(
        (mended, [broken, accent]) => mended.replace(broken, accent),
        text,
      )
    : text

const AUTONOMY = /[_\s-]+(?:AUTONOM|Auton(?:omie)?)(?=_|$)/

/** "GC-S1_BC2_R1.08_TOPO1" gives "R1.08 TOPO1": the rest files the course. */
const cleanName = (name: string) =>
  squeeze(
    mend(name)
      .replace(/^GC-(?:S\d_)?/, "")
      .replace(/^TC-(?=\S{3})/i, "")
      .replace(/(^|_)(?:BC\d|TRA)_/, "$1")
      .replace(AUTONOMY, "")
      .replace(/(?<=\bSAE\d)_(?=\d)/, ".")
      .replace(/_/g, " "),
  )

/** The tag of the class already says it. */
const REPEATS_TAG =
  /^(?:projets? tutores?|enseignement a distance|controle (?:a distance|de rattrapage)|partiels?)$/

const detailOf = ({ detail }: CategoryReading, title: string) =>
  detail &&
  fold(detail) !== fold(title) &&
  !REPEATS_TAG.test(fold(mend(detail)))
    ? [mend(detail)]
    : []

/** On a test, "Tiers-temps" alone says who this room is for. */
const isExtraTime = (note: string) => /^tiers[ -]?temps$/i.test(note)

const labelsOf = (category: CategoryReading, name: string, notes: string[]) =>
  unique([
    ...category.labels,
    ...(AUTONOMY.test(name.replace(/-T[DP](?=_|$)/g, ""))
      ? ["En autonomie" as const]
      : []),
    ...(notes.some(isExtraTime) ? ["Tiers temps" as const] : []),
  ])

const withoutLabels = (notes: string[]) =>
  notes.filter((note) => !isExtraTime(note)).map(mend)

const parts = (text: string) => text.split(";").map(squeeze).filter(Boolean)

/** "FSI / Amphi (U2); U6-316" gives "Amphi (U2), U6-316". */
const readRooms = (location: string) =>
  unique(parts(location).map((room) => room.replace(/^FSI \/ /, ""))).join(", ")

const MODULE = /^[A-Z0-9]{6,10} - (.+)$/
// "ABC1AD1D", but also "M2 CHIMIE PARC VERTE".
const GROUP = /^(?:[LM][1-3] .+|(?=[A-Z0-9_-]*\d)[A-Z0-9_-]{4,})$/

/** "KABC1AD1 - Zoologie 1; TD", then "DUPONT Marie; ABC1AD1D". */
const readFaculty = (event: FetcherCalendarEvent): Reading => {
  const titles = parts(event.title)
  const last = titles[titles.length - 1] ?? ""
  const kind = MODULE.test(last) ? "" : last
  const names = unique(
    (kind ? titles.slice(0, -1) : titles).map((name) =>
      mend(MODULE.exec(name)?.[1] ?? name),
    ),
  )
  const [people = "", ...others] = event.description.split("\n").map(squeeze)
  const isIdOnly = EVENT_ID.test(people)
  const resources = isIdOnly ? [] : parts(people)
  const groups = resources.filter((resource) => GROUP.test(resource))
  const rest = resources.filter((resource) => !GROUP.test(resource))
  const category = readCategory(kind)
  const title = names.join(" / ") || kind

  return {
    title,
    location: readRooms(event.location),
    teachers: rest.filter(isStaffName),
    type: category.type,
    labels: category.labels,
    canceled: category.canceled,
    groups,
    notes: [
      ...detailOf(category, title),
      ...rest.filter((resource) => !isStaffName(resource)),
      ...notesOf(others).map(mend),
    ],
  }
}

const FIELD =
  /^(Cat.{1,2}gorie|Mati.{1,2}re|Personnel|Tuteur|Groupe|Salle|Remarques|Description)\s*:(.*)$/

const FIELD_KEYS: Record<string, string> = {
  C: "category",
  M: "subject",
  P: "staff",
  T: "staff",
  G: "group",
  S: "room",
}

const readFields = (description: string) => {
  const fields = new Map<string, string>()
  const notes: string[] = []
  for (const line of linesOf(description)) {
    const field = FIELD.exec(line)
    const key = field && FIELD_KEYS[field[1][0]]
    if (key) fields.set(key, squeeze(field[2]))
    else notes.push(field ? squeeze(field[2]) : line)
  }
  return {
    category: fields.get("category"),
    subject: fields.get("subject") ?? "",
    staff: fields.get("staff") ?? "",
    group: fields.get("group") ?? "",
    room: fields.get("room") ?? "",
    notes: notesOf(notes),
  }
}

const TYPE_WORD = "(?:TD/TP|TD|TP|CM|Cours)"
const LEADING_TYPE = new RegExp(`^${TYPE_WORD}\\s*[-:]?\\s+(?=\\S{3})`)
const TRAILING_TYPE = /(\S{3})[\s-]+(TD|TP|CM)$/

const withoutType = (name: string) =>
  cleanName(name.replace(LEADING_TYPE, "").replace(TRAILING_TYPE, "$1"))

/** "Examen; TP Optique" is the test of the practical class. */
const withoutTypeOf = (type: EventType) => (name: string) =>
  type === EventType.EXAM && name.startsWith("TP ")
    ? cleanName(name)
    : withoutType(name)

/** "GC-S1_SAE1.05_DOS-TP": the only type of a class filed as a meeting. */
const typeInName = (name: string): EventType =>
  readCategory(TRAILING_TYPE.exec(name)?.[2] ?? "").type

/** "TD; Subject; Second subject; Room A; Room B" */
const readInstitute = (
  event: FetcherCalendarEvent,
  fields: ReturnType<typeof readFields>,
): Reading => {
  const kind = fields.category ?? ""
  const rooms = parts(fields.room)
  const titles = parts(event.title)
  const names = titles.slice(titles[0] === kind ? 1 : 0)
  const subjects = names.slice(0, Math.max(0, names.length - rooms.length))
  const named = subjects.filter((name) => fold(name) !== "examen")
  const category = readCategory(kind)
  const title =
    unique(
      (named.length > 0 ? named : subjects).map(withoutTypeOf(category.type)),
    ).join(", ") || kind

  return {
    title,
    location: readRooms(event.location),
    teachers: readStaff(fields.staff, /;/),
    type: category.type,
    labels: labelsOf(category, names.join("_"), fields.notes),
    canceled: category.canceled,
    groups: parts(fields.group),
    notes: [...detailOf(category, title), ...withoutLabels(fields.notes)],
  }
}

/** "DUPONTMarie" and "SalleExamen": the old export joins two lines. */
const LOST_SPACE = new RegExp(
  `([${CAPITALS}]{2})([${CAPITALS}][${SMALLS}\uFFFD])`,
  "g",
)

const withoutSpaces = (text: string) => text.replace(/\s/g, "")

/** The subject as the title writes it, with all its spaces. */
const readOldSubject = (title: string, subject: string) => {
  const rest = title.slice(title.indexOf(" - ") + 3)
  const wanted = withoutSpaces(subject)
  if (!withoutSpaces(rest).startsWith(wanted)) return subject
  let end = 0
  for (let seen = 0; seen < wanted.length; end += 1)
    if (rest[end].trim()) seen += 1
  return rest.slice(0, end)
}

// Ordinary classes are filed under these two as well.
const UNSURE_KIND = /^(?:r.{1,2}union|cong.{1,2}s)$/
const NAMES_OF_KINDS: [RegExp, string][] = [
  [/^cong/, "Congés"],
  [/^f.{1,2}ri/, "Férié"],
  [/^r.{1,2}servation/, "Réservation"],
  [/^r.{1,2}union/, "Réunion"],
]

const nameOfKind = (kind: string) =>
  NAMES_OF_KINDS.find(([pattern]) => pattern.test(fold(kind)))?.[1] ?? kind

/** "TD - Subject, GROUP", then the same in labelled lines. */
const readOldInstitute = (
  event: FetcherCalendarEvent,
  fields: ReturnType<typeof readFields>,
): Reading => {
  const kind = squeeze(event.title.split(/\s-/)[0])
  const name = fields.subject ? readOldSubject(event.title, fields.subject) : ""
  const isUnsure = name !== "" && UNSURE_KIND.test(fold(kind))
  const category = readCategory(isUnsure ? "" : nameOfKind(kind))
  const title = withoutType(name) || nameOfKind(kind)

  return {
    title,
    teachers: readStaff(fields.staff.replace(LOST_SPACE, "$1 $2"), /,/),
    type: isUnsure ? typeInName(name) : category.type,
    labels: labelsOf(category, name, fields.notes),
    canceled: category.canceled,
    groups: fields.group.split(","),
    notes: [
      ...(isUnsure && /^r/i.test(kind) ? [nameOfKind(kind)] : []),
      ...detailOf(category, title),
      ...withoutLabels(fields.notes),
    ],
  }
}

const OLD_FIELD = /^(?:Mati.{1,2}re|Personnel|Groupe|Remarques)\s*:/m
const OLD_TITLE = /^[^;]{2,30} -(?: |$)/

export const univtoulouse3Reader: SchoolReader = (event) => {
  const fields = readFields(event.description)
  if (fields.category !== undefined) return readInstitute(event, fields)
  const isOld =
    OLD_TITLE.test(event.title) &&
    !MODULE.test(parts(event.title)[0] ?? "") &&
    (!event.description.trim() || OLD_FIELD.test(event.description))
  return isOld ? readOldInstitute(event, fields) : readFaculty(event)
}
