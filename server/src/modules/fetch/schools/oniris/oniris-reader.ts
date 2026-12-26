import { EventType } from "modules/fetch/models/event.model"
import {
  Reading,
  ReadingLabel,
  SchoolReader,
} from "modules/fetch/readers/school-reader"
import { CAPITALS, fold, SMALLS, squeeze } from "modules/fetch/readers/text"

/*
 * Celcat without the names of its fields. The order never changes: the topic of
 * the class, the teachers, then the groups.
 *
 *   title: 047 Elevage des ruminants; TD
 *   location: 503_salle-Chan
 *   Gestion des accouplements; Dupont Marie; VET2-classe 1; VET2-classe 2
 *
 *   Event id: 123456, Register id: 12345678
 */

const FOOTER = /\n*Event id: \d[\s\S]*$/
const GROUP =
  /^(?:(?:VET|IPA|ING|CPI) ?\d|M\d\b|L\d\b|Master \d|BTS\b|ASV\b|Option\b)/i
const NOBODY = /^(?:vacataire|\[personnel non designe\])$/
// The export breaks some accents: "Herv\uFFFD\uFFFD Dupont".
const PERSON = new RegExp(
  `^(?:de |du |la |le )*[${CAPITALS}${SMALLS}][${CAPITALS}${SMALLS}'’\uFFFD-]+(?: [${CAPITALS}${SMALLS}][${CAPITALS}${SMALLS}'’\uFFFD-]+){1,3}$`,
)
// A teacher without a card shows the name of the account: "marie.dupont".
const ACCOUNT = new RegExp(
  `^[${CAPITALS}${SMALLS}-]+\\.[${CAPITALS}${SMALLS}-]+$`,
)

const readTeacher = (part: string): string | null => {
  if (PERSON.test(part)) return part
  if (!ACCOUNT.test(part)) return null
  return part
    .split(".")
    .map((word) =>
      word.replace(
        /(^|-)(\S)/g,
        (_, dash: string, letter: string) => dash + letter.toUpperCase(),
      ),
    )
    .join(" ")
}

// "047 Elevage", "EC56/51 - Statistique"
const MODULE = /^((?:EC ?)?\d{2,4}(?:\/\d+)?)(?: ?- ?| )(?=\S{2})/

const EXAM_KIND = /^examen\b|^contr.{1,2}le intermediaire/
const EXAM_TOPIC = /^evaluation sommative\b| - evaluation$/
// A session without a group: "Session 2 EC99; Dupont Marie".
const SESSION = /^examen session \d/
// "Examen session 1 - VET2": the tag and the groups say the rest.
const EXAM_SESSION = /^examen (session \d)(?: - (\S+ ?\d))?$/
/** A topic that says no more than the module and the tag: "UE 099 Examen". */
const MODULE_EXAM = /^ue ?\d+ +examen$/

/** A topic that already says "EC99 et EC56-01" does not need the code again. */
const isCodeIn = (code: string, text: string) => {
  const [first, second] = code.replace(/^\D*0*/, "").split("/")
  return new RegExp(
    `(?:^|[a-z ])0*${first}${second ? `[-/]${second}` : ""}(?!\\d)`,
  ).test(text)
}

const readKind = (kind: string) => {
  const text = fold(kind)
  const types: [RegExp, EventType][] = [
    [EXAM_KIND, EventType.EXAM],
    [/^tp\/td\b/, EventType.CLASS],
    [/^cm\b/, EventType.CM],
    [/^td\b/, EventType.TD],
    [/^tp\b/, EventType.TP],
  ]
  const labels: ReadingLabel[] = [
    ...(/^tp\/td\b/.test(text) ? ["TD-TP" as const] : []),
    ...(/\bzoom\b|^e-learning|^visio/.test(text)
      ? ["À distance" as const]
      : []),
    ...(text.startsWith("travail personnel") ? ["En autonomie" as const] : []),
  ]
  return {
    type: types.find(([pattern]) => pattern.test(text))?.[1],
    labels,
    canceled: /\breporte/.test(text),
    isSaid:
      /^(?:cm|td|tp|tp\/td|examen|(?:cm|td) zoom|e-learning|travail personnel)$/.test(
        text,
      ),
  }
}

const CAMPUSES = new Map([
  ["Chan", "Chantrerie"],
  ["Ger", "Géraudière"],
])

const readRoom = (room: string) => {
  const site = /[-_ ]+(Chan|Ger)$/.exec(room)
  const name = squeeze(
    (site ? room.slice(0, site.index) : room)
      .replace(/^(\d{3,4}(?:-[a-z])?)_salle\b/, "Salle $1")
      .replace(/^(\d{3,4}(?:-[a-z])?)_(.+?)_?salle\b/, "Salle $1 ($2)")
      .replace(/_/g, " ")
      .replace(/-ét(?=\d)/, " - ét. ")
      .replace(/-bât(?=[A-Z])/, " - bât. ")
      .replace(/\( /g, "(")
      .replace(/ \)/g, ")"),
  )
  return { name, campus: site ? CAMPUSES.get(site[1]) : undefined }
}

const readLocation = (location: string): string => {
  const rooms = location.split(";").map(squeeze).filter(Boolean).map(readRoom)
  const campuses = new Set(rooms.map((room) => room.campus))
  const [campus] = campuses
  if (campuses.size === 1 && campus)
    return `${rooms.map((room) => room.name).join(", ")} - ${campus}`
  return rooms
    .map((room) => (room.campus ? `${room.name} - ${room.campus}` : room.name))
    .join(", ")
}

const readTitle = (parts: string[]) => {
  const names: string[] = []
  const codes: string[] = []
  for (const part of parts) {
    const code = MODULE.exec(part)
    const name = code ? part.slice(code[0].length) : part
    if (code) codes.push(/^\d+$/.test(code[1]) ? `UE ${code[1]}` : code[1])
    if (!names.some((other) => fold(other) === fold(name))) names.push(name)
  }
  return { title: names.join(" / "), codes }
}

export const onirisReader: SchoolReader = (event): Reading => {
  if (!FOOTER.test(event.description)) return {}
  const parts = event.description
    .replace(FOOTER, "")
    .split(";")
    .map(squeeze)
    .filter(Boolean)
  const start = parts.findIndex((part) => GROUP.test(part))
  const groups = start === -1 ? [] : parts.slice(start)
  const [topic, ...staff] = start === -1 ? parts : parts.slice(0, start)
  const titleParts = event.title.split(";").map(squeeze).filter(Boolean)
  const kindName = titleParts[titleParts.length - 1] ?? ""
  const hasStaff = start !== -1 || SESSION.test(fold(kindName))
  const isStaff = (part: string) => hasStaff && readTeacher(part) !== null

  const kind = readKind(kindName)
  const { title, codes } = readTitle(titleParts.slice(0, -1))
  const isBare = !title && kind.isSaid && topic !== undefined
  const isExam =
    kind.type === EventType.EXAM ||
    (topic !== undefined && EXAM_TOPIC.test(fold(topic)))
  const isTopicSaid = isBare || MODULE_EXAM.test(fold(topic ?? ""))
  const subject = isTopicSaid ? "" : fold(topic ?? "")
  const [, session = "", level = ""] = EXAM_SESSION.exec(fold(kindName)) ?? []
  const isLevelSaid =
    level === "" || groups.some((group) => fold(group).startsWith(level))
  const isKindKnown =
    kind.isSaid || (session !== "" && isLevelSaid && subject.includes(session))
  return {
    title: title || (isBare ? topic : kindName),
    location: readLocation(event.location),
    teachers: staff.filter(isStaff).flatMap((part) => readTeacher(part) ?? []),
    type: isExam ? EventType.EXAM : (kind.type ?? EventType.CLASS),
    labels: kind.labels,
    groups,
    canceled: kind.canceled,
    notes: [
      ...(topic === undefined || isTopicSaid ? [] : [topic]),
      ...(title && !isKindKnown
        ? [session && isLevelSaid ? session.replace("s", "S") : kindName]
        : []),
      ...staff.filter((part) => !isStaff(part) && !NOBODY.test(fold(part))),
      ...codes.filter((code) => !isCodeIn(code, subject)),
    ],
  }
}
