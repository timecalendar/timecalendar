import { EventType } from "modules/fetch/models/event.model"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import {
  fold,
  linesOf,
  squeeze,
  unique,
  wordsOf,
} from "modules/fetch/readers/text"

/*
 * Alcuin serves several engineering schools with one address. They share the
 * description, with labelled lists, and write the title in two ways:
 * - "TD Groupe 6 - Anglais 1", "Eval : CT - Session 1 : Acoustique"
 * - "Thermodynamique - FR - TD Gr 03 (35) - S4", S4 being the fourth class
 */

const LIST = /^(Ressources|Formateurs|Groupes) :$/
const KIND_FIRST =
  /^(CM|TD|TP|Projet|Eval : (?:CT|CC|PJ|TP))\b([^-:]*)- *(?:(?:(Session \d)|Cours) *[-:] *)?(\S.*)$/
/** "Projet Urbain - Projet GCE" starts with a name, not with a group. */
const PROJECT_NAME = /^(?!groupes?\b)\p{L}{3}/iu
const KIND_LATER =
  /^(CM|TD|TP|Projet|CI|RENF|Exam(?:en)?|Partiel|Contrôle Interm\.?)(?![\p{L}\d])/u
const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
  Projet: EventType.PROJECT,
}
/** "AMPHI 2 - Eval : CT - …": the room of a test comes first. */
const ROOM_FIRST = /^([A-Z][A-Z\d ]*) - (?=Eval :)/
/** "Eval :Session 1 : Acoustique", without the kind of test. */
const BARE_TEST = /^Eval :(Session \d) : (?=\S)/
const SESSION = /^S(\d+)$/
/** Events that come once: their "S1" says nothing. */
const ONCE = /^evenement\b/
/** How many students the class expects: "TD Gr 03 (35)". */
const HEADCOUNT = / \(\d{2,4}\)/
const GROUP = /^(?:Gr|Voie) \S/
/** The code of the course for one year. */
const CODE = /^[A-Z]+-P\d{4}$/
/** "Cours de Langues Italien LC0508", after "Italien". */
const LANGUAGE_CLASS = /^Cours de Langues /
/** "TP Gr 04 salle MF.010 -Eiffel", without a room of its own. */
const ROOM_LATER = / salle (.+)$/
const LANGUAGES: Record<string, string> = {
  FR: "En français",
  EN: "En anglais",
}
const REMOTE = /\((?:distanciel|en visio)\)| distanciel$|\bvia teams\b/i
/** Words that only say that a group follows. */
const GROUP_WORDS = new Set(
  "cm td tp projet exam examen gr groupe groupes gpe voie voies fr en".split(
    " ",
  ),
)

const TESTS: Record<string, string> = {
  CT: "Contrôle terminal",
  CC: "Contrôle continu",
  PJ: "Projet",
  TP: "TP",
}

const NOBODY =
  /\d|\b(?:intervenants?|vacataires?|formateurs?|enseignants?|autonomie|surveillants?|equipe|definir|confirmer|societe)\b/
const NAME = /^\p{L}[\p{L}'’.-]*(?: \p{L}[\p{L}'’.-]*){1,5}$/u

const capitalize = (name: string): string =>
  name.replace(/(?<![\p{L}'’])\p{Ll}/gu, (letter) => letter.toUpperCase())

/** "TD04" and "TD Gr 4" say the same: td, 4. */
const tokensOf = (text: string): string[] =>
  wordsOf(text.replace(/(?<=\p{L})(?=\d)|(?<=\d)(?=\p{L})/gu, " ")).map(
    (word) => word.replace(/^0+(?=\d)/, ""),
  )

const readTitle = (
  title: string,
  groups: string[],
): { course: string; kind: string; details: string[] } => {
  const room = ROOM_FIRST.exec(title)
  if (room) {
    const rest = readTitle(title.slice(room[0].length), groups)
    return { ...rest, details: [room[1], ...rest.details] }
  }
  const bare = BARE_TEST.exec(title)
  if (bare) {
    const course = title.slice(bare[0].length)
    return { course, kind: "Eval", details: [bare[1]] }
  }

  const said = new Set(groups.flatMap(tokensOf))
  const isNew = (text: string): boolean =>
    tokensOf(text).some((word) => !said.has(word) && !GROUP_WORDS.has(word))

  const first = KIND_FIRST.exec(title)
  if (first) {
    const [, kind, start, session = "", rest] = first
    const group = squeeze(start)
    if (kind === "Projet" && PROJECT_NAME.test(group))
      return { course: `Projet ${group}`, kind, details: [squeeze(rest)] }
    const test = kind.startsWith("Eval") ? [TESTS[kind.slice(7)], session] : []
    return {
      course: squeeze(rest),
      kind,
      details: [...test, ...(isNew(group) ? [group] : [])].filter(Boolean),
    }
  }

  const known = new Set(groups.map(fold))
  const parts = title.split(" - ").map(squeeze)
  const course: string[] = []
  const details: string[] = []
  let kind = ""
  let session = ""
  for (const [index, written] of parts.entries()) {
    const part = written.replace(HEADCOUNT, "")
    const found = index > 0 ? KIND_LATER.exec(part)?.[1] : undefined
    if (GROUP.test(part) && parts.length > 1) {
      if (isNew(part)) details.push(part)
    } else if (index === 0) {
      if (/^exam$/i.test(part) && parts.length > 1) kind = "Exam"
      else course.push(written)
    } else if (found) {
      kind = found
      if (isNew(part.replace(ROOM_LATER, ""))) details.push(part)
      else if (!GROUP_WORDS.has(fold(found))) details.push(found)
    } else if (SESSION.test(part)) session = `Séance ${part.slice(1)}`
    else if (LANGUAGES[part]) details.push(LANGUAGES[part])
    else if (part !== written) {
      if (isNew(part)) details.push(part)
    } else if (
      !known.has(fold(part)) &&
      !CODE.test(part) &&
      !LANGUAGE_CLASS.test(part)
    )
      course.push(part)
  }
  const isOnce = EXAM_KIND.test(kind) || ONCE.test(fold(title))
  if (session && !isOnce) details.push(session)
  return { course: course.join(" - "), kind, details }
}

/** "LC.441 - LC.443; LC.441; LC.443": the rooms, then each room again. */
const readRooms = (location: string): string => {
  const rooms = unique(location.split(";").map(squeeze)).filter(Boolean)
  return rooms
    .filter((room) => {
      const [, last] = room.split(" - ")
      return !last || !rooms.includes(last)
    })
    .join(" / ")
}

const EXAM_KIND = /^(?:Eval|Exam|Partiel|Contrôle)/
const EXAM_COURSE = / - evaluation$/
const DEFENCE = /^soutenances?\b|(?<!prepa(?:ration)?) [-(]?\s?soutenances?\)?$/

export const alcuinReader: SchoolReader = ({
  title,
  location,
  description,
}) => {
  const lists: Record<string, string[]> = {
    Ressources: [],
    Formateurs: [],
    Groupes: [],
  }
  const notes: string[] = []
  let list = notes
  for (const line of linesOf(description)) {
    const label = LIST.exec(line)?.[1]
    if (label) list = lists[label]
    else if (line.startsWith("- ")) list.push(line.slice(2))
    else notes.push(line)
  }
  const { course, kind, details } = readTitle(title, lists.Groupes)
  const isDefence = DEFENCE.test(fold(course))
  const labels: ReadingLabel[] = []
  if (isDefence) labels.push("Soutenance")
  if (REMOTE.test(title)) labels.push("À distance")
  const rooms = readRooms(location)
  const room = rooms
    ? undefined
    : ROOM_LATER.exec(title.replace(/ - S\d+$/, ""))

  return {
    title: course,
    // A room holds a comma: "Amphi Janet, Breguet".
    location: rooms || (room?.[1].replace(" -", ", ") ?? ""),
    teachers: lists.Formateurs.filter(
      (person) => NAME.test(person) && !NOBODY.test(fold(person)),
    ).map(capitalize),
    type:
      !isDefence && (EXAM_KIND.test(kind) || EXAM_COURSE.test(fold(course)))
        ? EventType.EXAM
        : (!isDefence && TYPES[kind]) || EventType.CLASS,
    labels,
    groups: lists.Groupes,
    notes: [...details, ...notes],
  }
}
