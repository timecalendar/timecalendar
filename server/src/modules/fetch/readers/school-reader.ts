import { Logger } from "@nestjs/common"
import eventTags from "modules/fetch/data/tags"
import {
  EventTag,
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { EventTransformPipe } from "modules/fetch/pipes/event-transform-pipe"
import {
  fold,
  isPrivateNote,
  squeeze,
  unique,
  wordsOf,
} from "modules/fetch/readers/text"

/** What a label adds to a class, beside its type. */
export type ReadingLabel =
  | "CM-TD"
  | "CM-TP"
  | "TD-TP"
  | "À distance"
  | "En autonomie"
  | "Soutenance"
  | "Oral"
  | "Rattrapage"
  | "Tiers temps"

/**
 * What one school writes in one event, put in its place. A field left out keeps
 * what the school wrote.
 */
export interface Reading {
  /** The name of the class, without its type, group, room or teacher. */
  title?: string
  location?: string
  teachers?: string[]
  type?: EventType
  labels?: ReadingLabel[]
  groups?: string[]
  canceled?: boolean
  /** What is left of the description once the rest has been read. */
  notes?: string[]
}

/**
 * Reads the events of one school. One school, one set of rules: no rule for one
 * faculty or one programme only, because a student of another one would get it
 * too. When a line is doubtful, leave it in the notes: a missing teacher is
 * better than a room shown as a teacher.
 */
export type SchoolReader = (event: FetcherCalendarEvent) => Reading

const LABEL_ICONS: Partial<Record<ReadingLabel, string>> = {
  "À distance": "link",
  Soutenance: "file-signature",
  Oral: "file-signature",
  Rattrapage: "file-signature",
  "Tiers temps": "clock",
}

const TYPE_TAGS: Partial<Record<EventType, EventTag>> = {
  [EventType.CM]: eventTags.cm,
  [EventType.TD]: eventTags.td,
  [EventType.TP]: eventTags.tp,
  [EventType.TP2]: eventTags.tp,
  [EventType.PROJECT]: eventTags.project,
  [EventType.EXAM]: eventTags.exam,
}

const labelTag = (name: ReadingLabel): EventTag => ({
  name,
  color: eventTags.cm.color,
  icon: LABEL_ICONS[name] ?? "school",
})

const MAX_TEACHER_LENGTH = 60

/** Not "Salle": it is also the surname of real teachers. */
const PLACE_OR_GROUP =
  /^(?:amphi|amphith[eé][aâ]tre|labo|laboratoire|b[aâ]timent|groupe|promo)(?!\p{L})/iu

/** Whatever the rules of a school say, this is never a person. */
const canBeTeacher = (name: string): boolean =>
  name.length > 1 &&
  name.length <= MAX_TEACHER_LENGTH &&
  !/\d/.test(name) &&
  !PLACE_OR_GROUP.test(name)

/**
 * "Correction du partiel" is about an exam, and in "TD Examen clinique" the one
 * who is examined is the patient. Not "Examen Physique", nor "Examen Clinique de
 * l'agir": these are the exams of a course.
 */
const NOT_A_TEST = [
  /^\W*(?:(?:cm|td|tp)\W+)?correct(?:ion|if)s?(?![a-z])/,
  /\bexamens? neurologique/,
  /\bexamens? (?:clinique |physique )?(?:du|de la|des|de l.?) ?(?:patiente?s?|malades?|femmes? enceintes?|nouveau.nes?|nourrissons?|enfants?|seins?)(?![a-z])/,
  /\b(?:interrogatoire|signes|specificites|semiologie|initiation|approche|formation|td|tp|cm)\b.*\bexamens? (?:clinique|neuro[- ]?pedia)/,
  /\b(?:interrogatoire|signes)\b.*\bexamens? physique/,
]

const KIND_WORDS: [RegExp, EventType][] = [
  [/\bcm\b/, EventType.CM],
  [/\btd\b/, EventType.TD],
  [/\btp\b/, EventType.TP],
]

const typeWithoutTest = (title: string): EventType => {
  const kinds = KIND_WORDS.filter(([word]) => word.test(title))
  return kinds.length === 1 ? kinds[0][1] : EventType.CLASS
}

// Words that do not name a class by themselves.
const EMPTY_WORDS = new Set(
  "cours ctd cm td tp exam examen examens controle partiel temps tps session semestre groupe groupes gr salle pas le la les des du de un une et ou pour avec autre autres".split(
    " ",
  ),
)

/** "CM", "S10" or "Groupe 2" is what is left when the rules cut too much. */
const namesSomething = (title: string): boolean =>
  /^(?:\p{L}\.){2,}$/u.test(title) ||
  wordsOf(title).some(
    (word) => !EMPTY_WORDS.has(word) && !/^(?:s?\d+|[a-z])$/.test(word),
  )

/** What tells two exams of the same subject apart. */
const EXAM_DETAIL =
  /(?<!\p{L})(?:session \d|\d(?:[eè]re|[eè]me|nde|e) session|mi[- ]semestre|oral|[eé]crit|pratique|formative|(?:examen|partiel|ds|cc|test|[eé]preuve) blanc|final|rattrapage)(?!\p{L})|\(?\+? ?(?<![\d/])1\/3(?![\d/])[- ]?(?:de )?(?:temps|tps|tiers)?\)?/giu

/** Details that a label already says. */
const LABEL_DETAILS: Partial<Record<ReadingLabel, RegExp>> = {
  Oral: /^oral$/i,
  "Tiers temps": /1\/3/,
  Rattrapage: /session 2|(?:2[eè]me|2nde|2e) session|rattrapage/i,
}

const lostExamDetails = (
  title: string,
  shown: string,
  labels: ReadingLabel[],
): string[] => {
  const words = new Set(wordsOf(shown))
  return unique(title.match(EXAM_DETAIL) ?? [])
    .map((detail) => detail.replace(/[()+]/g, "").trim())
    .filter((detail) => wordsOf(detail).some((word) => !words.has(word)))
    .filter(
      (detail) => !labels.some((label) => LABEL_DETAILS[label]?.test(detail)),
    )
}

/** "Algèbre CM" says nothing more under the class "Algèbre" with its CM tag. */
const withoutType = (words: string[], foldedType: string): string =>
  words.filter((word) => word !== foldedType).join(" ")

const describe = (
  groups: string[],
  notes: string[],
  shown: { title: string; location: string; teachers: string[] },
  type: EventType,
): string => {
  const foldedType = fold(type)
  const shownTitleWords = wordsOf(shown.title)
  const said = new Set<string>([
    withoutType(shownTitleWords, foldedType),
    withoutType(wordsOf(shown.location), foldedType),
  ])
  for (let i = 0; i < shown.teachers.length; i++) {
    said.add(withoutType(wordsOf(shown.teachers[i]), foldedType))
  }
  for (let i = 0; i < groups.length; i++) {
    said.add(withoutType(wordsOf(groups[i]), foldedType))
  }
  const titleWords = new Set([...shownTitleWords, foldedType, "examen"])

  const seen = new Set<string>()
  const useful: string[] = []
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i]
    const noteWords = wordsOf(note)
    const dedupKey = noteWords.join(" ") || note
    if (seen.has(dedupKey)) continue
    seen.add(dedupKey)

    if (noteWords.length === 0) {
      // A note in another alphabet has no word that we can compare.
      if (/\p{L}/u.test(note)) useful.push(note)
      continue
    }
    const words = withoutType(noteWords, foldedType)
    if (
      words !== "" &&
      !/^\d{1,4}$/.test(note.trim()) &&
      !said.has(words) &&
      !noteWords.every((word) => titleWords.has(word))
    ) {
      useful.push(note)
    }
  }

  if (groups.length === 0) return useful.join("\n")
  const groupLine = `${groups.length > 1 ? "Groupes" : "Groupe"} : ${groups.join(", ")}`
  return useful.length === 0 ? groupLine : `${groupLine}\n${useful.join("\n")}`
}

const logger = new Logger("SchoolReader")

const readSafely = (
  reader: SchoolReader,
  event: FetcherCalendarEvent,
): Reading | undefined => {
  try {
    return reader(event)
  } catch (error) {
    // One strange event must not take the whole timetable away.
    logger.error("A school reader failed on an event", error)
    return undefined
  }
}

/** A description that no rule read, without the notes about a person. */
export const withoutPrivateLines = (description: string): string => {
  const lines = description.split("\n")
  return lines.some(isPrivateNote)
    ? lines.filter((line) => !isPrivateNote(line)).join("\n")
    : description
}

/** "Examen - DUPONT malade": a reader can add a note to the name of a class. */
const isPrivateTitle = (title: string): boolean =>
  title.split(" - ").some(isPrivateNote)

const isEmptyReading = (reading: Reading): boolean => {
  for (const key in reading) {
    if (Object.prototype.hasOwnProperty.call(reading, key)) return false
  }
  return true
}

const applyReading = (
  event: FetcherCalendarEvent,
  safeReading: Reading | undefined,
): FetcherCalendarEvent => {
  // Not an event of the school: a personal calendar stays as it is.
  if (safeReading !== undefined && isEmptyReading(safeReading)) {
    const typeTag = TYPE_TAGS[event.type]
    return typeTag ? { ...event, tags: [...event.tags, typeTag] } : event
  }
  const reading = safeReading ?? {}

  const readTitle = reading.title ? squeeze(reading.title) : ""
  const saysPrivateNote =
    readTitle !== "" &&
    isPrivateTitle(readTitle) &&
    !isPrivateTitle(event.title)
  const title =
    readTitle !== "" && namesSomething(readTitle) && !saysPrivateNote
      ? readTitle
      : event.title
  const location =
    reading.location === undefined ? event.location : squeeze(reading.location)
  const isRenamed = title !== event.title || location !== event.location

  let type: EventType
  if (reading.type === EventType.EXAM) {
    const writtenTitle = fold(event.title)
    type = NOT_A_TEST.some((about) => about.test(writtenTitle))
      ? typeWithoutTest(writtenTitle)
      : EventType.EXAM
  } else {
    type = reading.type ?? event.type
  }
  const typeTag = TYPE_TAGS[type]
  const labels =
    reading.labels && reading.labels.length > 0
      ? unique(reading.labels).map(labelTag)
      : []

  const teachers = reading.teachers
    ? unique(reading.teachers.map(squeeze)).filter(canBeTeacher)
    : event.teachers

  const groups: string[] = []
  if (reading.groups && reading.groups.length > 0) {
    const titleWords = wordsOf(title).join(" ")
    const seenGroups = new Set<string>()
    for (let i = 0; i < reading.groups.length; i++) {
      const squeezed = squeeze(reading.groups[i])
      if (!squeezed) continue
      const groupWords = wordsOf(squeezed).join(" ")
      const key = groupWords || squeezed
      if (seenGroups.has(key)) continue
      seenGroups.add(key)
      if (groupWords !== titleWords) groups.push(squeezed)
    }
  }

  const notes = reading.notes?.filter((note) => !isPrivateNote(note))
  const examDetails =
    type === EventType.EXAM && notes
      ? lostExamDetails(
          event.title,
          [title, ...teachers, ...notes, ...groups].join(" "),
          reading.labels ?? [],
        )
      : []

  return {
    ...event,
    title,
    location,
    type,
    teachers,
    tags:
      typeTag || labels.length > 0
        ? [...event.tags, ...(typeTag ? [typeTag] : []), ...labels]
        : [...event.tags],
    description: notes
      ? describe(
          groups,
          examDetails.length > 0 ? [...examDetails, ...notes] : notes,
          { title, location, teachers },
          type,
        )
      : withoutPrivateLines(event.description),
    fields: reading.canceled
      ? { ...event.fields, canceled: true }
      : event.fields,
    ...(isRenamed
      ? { source: { title: event.title, location: event.location } }
      : {}),
  }
}

/** Puts what a reader found in the event, the same way for every school. */
export const readWith =
  (reader: SchoolReader): EventTransformPipe =>
  (event) =>
    applyReading(event, readSafely(reader, event))
