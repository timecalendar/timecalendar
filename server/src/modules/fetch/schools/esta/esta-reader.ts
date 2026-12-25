import { EventType } from "modules/fetch/models/event.model"
import { SchoolReader } from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import { fold, squeeze, unique } from "modules/fetch/readers/text"

/*
 * The title is "B3S9 G1 - Course - Room - TD", the description "Course -
 * remark - SURNAME First, SURNAME First - Room". A room holds dashes too
 * ("Salle 6 - ACME"): the location says where it starts.
 */

const KIND = /^([^]*) - (TD|CM|TP|THE|Examens?|Soutenances?|Evénement|Réunion)$/
const TYPES: Record<string, EventType> = {
  TD: EventType.TD,
  CM: EventType.CM,
  TP: EventType.TP,
  Examen: EventType.EXAM,
  Examens: EventType.EXAM,
}
/** A kind that has no type nor label of its own, unlike the code "THE". */
const MEETING = "Réunion"
/** A test, even when the kind of the event does not say it. */
const EXAM = /^placement test\b| - (?:partiel|examen final)$/
const RESITS = /^rattrapages?\b/
/** A slot this long is a whole week of tests, not one of them. */
const LONGEST_EXAM = 6 * 60 * 60 * 1000

const withoutRoom = (text: string, room: string): string => {
  const line = text.replace(/ {2,}/g, " ").replace(/ - - /g, " - ").trim()
  return room && line.endsWith(` - ${room}`)
    ? line.slice(0, -room.length - 3).trim()
    : line
}

export const estaReader: SchoolReader = ({
  title,
  location,
  description,
  start,
  end: finish,
}) => {
  const room = location.trim()
  const [, rest = title, kind = ""] = KIND.exec(title) ?? []
  const full = withoutRoom(rest, room)
  const parts = withoutRoom(description, room).split(" - ")
  const people = parts[parts.length - 1].split(",").map(squeeze)
  const hasPeople =
    parts.length > 1 && people.every((person) => splitName(person) !== null)
  if (hasPeople) parts.pop()

  // The course is what the end of the title and the description share.
  let end = parts.length
  while (end > 0 && !full.endsWith(parts.slice(0, end).join(" - "))) end--
  const course = parts.slice(0, end).join(" - ")
  const groups = course ? full.slice(0, -course.length) : ""
  const name = course || full
  const words = fold(name)

  const readType = (): EventType => {
    if (EXAM.test(words)) return EventType.EXAM
    const isLong = finish.getTime() - start.getTime() > LONGEST_EXAM
    const isResit = RESITS.test(words)
    if (TYPES[kind] === EventType.EXAM && (isLong || isResit))
      return EventType.CLASS
    return TYPES[kind] ?? EventType.CLASS
  }

  return {
    title: name,
    location: unique(room.split(",").map(squeeze)).join(", "),
    teachers: hasPeople ? people : [],
    type: readType(),
    labels: [
      ...(kind.startsWith("Soutenance") ? ["Soutenance" as const] : []),
      ...(RESITS.test(words) ? ["Rattrapage" as const] : []),
      ...(/\ben autonomie\b/i.test(title + description)
        ? ["En autonomie" as const]
        : []),
    ],
    groups: groups
      .split(" - ")
      .map((group) => squeeze(group.replace(/ -\s*$/, "")))
      .filter(Boolean),
    notes: [
      ...(kind === MEETING ? [kind] : []),
      ...parts
        .slice(end)
        .flatMap((part) => part.split("\n"))
        .map((line) => squeeze(line).replace(/^"?(?:\* )?|"$/g, "")),
    ],
  }
}
