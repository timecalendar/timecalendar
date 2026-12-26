import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { Reading, SchoolReader } from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import { fold, linesOf, squeeze } from "modules/fetch/readers/text"

/*
 * ADE: the title is "Course_KIND_group", with "_" for spaces. The description
 * holds groups, teachers, and notes of the people who plan the rooms.
 */

const PLANNER =
  /^\D{0,5}\d{5,}$|^(?:PV|GLG)$|r[ée]serv|\br[ée]sa\b|n° ?\d{5}|\bplanning\b|en attente|conflit|^prof\b/i
const KIND_LINE = /^- ?(CM|TD|TP) ?-$/
const GROUP = /^(?:ROB|MTX|MAIN|AGRAL|EISE|EI|ST|GM|EI2I)\d/
const CIVILITY_NAME = /^(?:M|Mme)\. [A-ZÀ-Þ][A-Za-zÀ-ÿ' -]+$/
const NOT_A_PERSON =
  /^(?:salle|amphi|groupe|cours|tp|td|cm|semaine|polytech)\b/i

const KIND =
  /(?<![A-Za-z0-9])(CM-TD|CMTD|CM-TP|TP-Projet|CM|TD|TP|CC|Projet|PROJET)\d{0,2}(?![A-Za-z])/g
const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
  "TP-Projet": EventType.TP,
  Projet: EventType.PROJECT,
  PROJET: EventType.PROJECT,
}
const EXAM =
  /\bnote\b|toeic blanc|\beval(?:uation)?$|^examens?\b|\bpartiel\b|\bexamen$/
const EXAM_NOTE = /^(?:tp|td) note\b/
const NOT_AN_EXAM =
  /soutenance|prepa|(?<!p)revision|correction|consultation|reserve/

const lastKind = (text: string): string | undefined =>
  [...text.matchAll(KIND)].pop()?.[1]

const TRAILING_KIND =
  /\s*(?<![A-Za-z0-9-])(?:CM-TD|CMTD|CM-TP|TP-Projet|CM|TD|TP|CC)\d{0,2}(?: (?:[A-D]\d?|\d|G\d|Gr\d|Promo|FIS[AE]|noté))*(?: Partie [\w-]+)?\.?$/
// "TNS Gr1 & Gr2" keeps its groups.
const TRAILING_GROUP = /(?<!&) (?:Gr|G|T)\d$/
/** "Projet industriel_Auton_G1": a class without a teacher. */
const ALONE = / (?:en )?auton(?:omie)?(?= G\d$|$)/i
/** "non_encadré_MTX", for the same classes. */
const ALONE_NOTE = /^non_encadr[ée]_[A-Z]+$/
const GROUP_IN_TITLE = /\b(?:Gr?\d|T\d|(?:TD|TP)(?:\d| (?:[A-D]\d?|\d)))\b/
// "CM1", "Partie 2": which class of the course it is.
const NUMBER_IN_TITLE = /\b(?:CM\d|Partie [\w-]+)/g
// The option of the apprentices, that their group already names.
const OPTION = /^\(APPR ([A-Z]+)\) | APPR ([A-Z]+)$/

/** "Gr1" is "G1". */
const shorten = (group: string): string => group.replace(/\bGr(?=\d)/g, "G")

const cleanTitle = (title: string): string => {
  const name = title
    .replace(ALONE, "")
    .replace(TRAILING_KIND, "")
    .replace(TRAILING_KIND, "")
    .replace(TRAILING_GROUP, "")
  return name.length > 2 && !/^(?:Type|Salles?)\b/.test(name) ? name : title
}

const withoutOption = (name: string, groups: string[]): string => {
  const match = OPTION.exec(name)
  const option = match?.[1] ?? match?.[2]
  return option && groups.some((group) => group.split(" ").includes(option))
    ? name.replace(OPTION, "")
    : name
}

/** "Type CC en amphi" stands for a room that nobody has chosen yet. */
const readLocation = (location: string): string => {
  const rooms = location.replace(/\*+/g, "").split(",").map(squeeze)
  return rooms.filter((room) => !room.startsWith("Type ")).join(", ")
}

export const polytechsorbonneReader: SchoolReader = ({
  title,
  location,
  description,
}: FetcherCalendarEvent): Reading => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  let kindLine: string | undefined
  let isAlone = false
  for (const line of linesOf(description)) {
    const kind = KIND_LINE.exec(line)
    if (kind) kindLine = kind[1]
    else if (ALONE_NOTE.test(line)) isAlone = true
    else if (PLANNER.test(line)) continue
    else if (
      CIVILITY_NAME.test(line) ||
      (splitName(line) && !NOT_A_PERSON.test(line))
    )
      teachers.push(line.replace(/^(?:M|Mme)\. /, ""))
    else if (GROUP.test(line)) groups.push(line.replace(/_/g, " "))
    else notes.push(line)
  }

  const text = squeeze(
    title
      .replace(/_/g, " ")
      .replace(/^\*|\*$/g, "")
      // The "_" of "d_exploitation" is an apostrophe.
      .replace(/ ([dl]) (?=[aeiouyéèê])/g, " $1'"),
  )
  const withoutExtra = text.replace(/\(\+ ?CC\)/, " ")
  const kind = lastKind(withoutExtra) ?? kindLine
  const isExam =
    ((kind === "CC" || EXAM.test(fold(withoutExtra))) &&
      !NOT_AN_EXAM.test(fold(withoutExtra))) ||
    notes.some((note) => EXAM_NOTE.test(fold(note)))
  const isDefence = /soutenance/i.test(text)
  const written = TYPES[kind ?? ""] ?? EventType.CLASS
  const isOnlyGroup = isDefence && written !== EventType.PROJECT
  const type = isExam ? EventType.EXAM : isOnlyGroup ? EventType.CLASS : written
  const name = cleanTitle(text)
  const end = text.slice(name.length)
  const group = GROUP_IN_TITLE.exec(end)?.[0]
  if (group && !groups.some((other) => shorten(other).includes(shorten(group))))
    groups.push(group)
  const isRemote = /distanciel|à distance/i.test(
    [title, location, ...notes].join(" "),
  )
  return {
    title: withoutOption(name, groups),
    location: readLocation(location),
    teachers,
    type,
    labels: [
      ...(kind === "CM-TD" || kind === "CMTD" ? ["CM-TD" as const] : []),
      ...(kind === "CM-TP" ? ["CM-TP" as const] : []),
      ...(isDefence ? ["Soutenance" as const] : []),
      ...(isRemote ? ["À distance" as const] : []),
      ...(isAlone || ALONE.test(text) || /autonomie/i.test(text)
        ? ["En autonomie" as const]
        : []),
    ],
    groups,
    notes: [
      ...(text.endsWith(" noté") ? [text] : []),
      ...(end.match(NUMBER_IN_TITLE) ?? []),
      ...notes,
    ],
  }
}
