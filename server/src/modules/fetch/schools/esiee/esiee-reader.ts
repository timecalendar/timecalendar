import { EventType } from "modules/fetch/models/event.model"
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
  unique,
} from "modules/fetch/readers/text"
import { esieeUnitsManager } from "modules/fetch/schools/esiee/esiee-units-manager"

/*
 * ADE, before ESIEE moved to the server of the university. The title is
 * "UNIT:KIND" ("3A-SH1:TD 4"), and a list of the school gives the name of some
 * units. The description is a list of lines without labels: teachers as
 * "LAST F.", groups, programmes, units, then words for the planners.
 */

// Kinds

interface Kind {
  type: EventType
  label?: ReadingLabel
}

/** What each kind starts with, once folded: the first that fits wins. */
const KINDS: [RegExp, Kind][] = [
  [/^t[dp]r?m?[ -]?eval/, { type: EventType.EXAM }],
  [/^t[dp]r?m?[ -]?oraux/, { type: EventType.EXAM, label: "Oral" }],
  [/^(?:cours|cm)\/td/, { type: EventType.CLASS, label: "CM-TD" }],
  [/^td\/tp/, { type: EventType.CLASS, label: "TD-TP" }],
  [/^(?:cours|cm)(?![a-bd-z])/, { type: EventType.CM }],
  [/^(?:[a-z]{3} )?td[rm]{0,2}(?![a-z])/, { type: EventType.TD }],
  [/^tps?(?![abd-z])/, { type: EventType.TP }],
  [/^pers(?![a-z])/, { type: EventType.CLASS, label: "En autonomie" }],
  [/^(?:ctrl|crtl|qcm|exam|eval|toeic blanc)/, { type: EventType.EXAM }],
  [/^ora(?:ux|l)(?![a-z])/, { type: EventType.EXAM, label: "Oral" }],
  [/^ratt final/, { type: EventType.EXAM, label: "Rattrapage" }],
  [/^ratt/, { type: EventType.CLASS, label: "Rattrapage" }],
  [/^(?:proj )?sout/, { type: EventType.CLASS, label: "Soutenance" }],
  [/^proj(?:et)?(?![a-z])/, { type: EventType.PROJECT }],
]

/** A kind that says all: the title does not need it. "TD 4", "TPC1.1" */
const WHOLE_KIND =
  /^(?:(?:COURS|CM)\/TD|TD\/TP|COURS|CM|TD[RM]{0,2}|TPS?|T[DP]R?[ -]?EVAL|PERS|CTRL|CRTL|QCM|EXAM|EVAL(?:UATION)?|ORAUX|ORAL|RATT(?:RAPAGE)?|SOUT(?:ENANCES?)?|PROJ(?:ET)?)(?: ?[A-Z]?\d{1,2}(?:[.-]\d{1,2})?[a-z]?)?$/i

/** "UNITES SEMESTRE 1:EVAL" and "E3FR:EVALUATION" ask what students think. */
const SURVEY = /^(?:unites|[eb]\d[a-z]*$)/

const kindOf = (name: string, mark: string): Kind | undefined => {
  const text = fold(mark)
  if (text.startsWith("eval") && SURVEY.test(fold(name))) return undefined
  return KINDS.find(([pattern]) => pattern.test(text))?.[1]
}

// Title

/** "3A-SH1:TD", "SFP-1206 :CTRL". The name of a unit can hold a colon too. */
const UNIT_AND_MARK = /^([^a-zà-ÿ:]+?) ?: ?(.+)$/
/** "Machine learning - TD", "5G-SC1 RATT" */
const NAME_AND_MARK = /^(.+)(?: - | ?: ?)(.+)$/
const CODE_AND_MARK = /^(\S+\d) ([A-Z]{2,}\S*)$/
const GROUP_END = /(?: - ?|(?<=TP))groupe ([A-Z\d])$/i

const readTitle = (original: string) => {
  // The list of names holds the apostrophe of old Windows files.
  const title = squeeze(original.replace(/\u0092/g, "'"))
  const group = GROUP_END.exec(title)?.[1]
  const whole = title.replace(GROUP_END, "")

  const unit = UNIT_AND_MARK.exec(whole)
  const [, start, mark] = unit ??
    NAME_AND_MARK.exec(whole) ??
    CODE_AND_MARK.exec(whole) ?? ["", whole, ""]
  const name = unit
    ? (esieeUnitsManager.getUnitNameByCode(start) ?? start)
    : start
  const kind = kindOf(name, mark)
  const isWhole = kind !== undefined && WHOLE_KIND.test(mark)

  return {
    title: isWhole || !mark ? name : unit ? `${name} - ${mark}` : whole,
    kind,
    groups: group ? [group] : [],
    // "TD" is the type of the class, "TD 4" says more.
    // "PERS2" is the second class without a teacher, and the label says so.
    notes:
      isWhole && /\d/.test(mark)
        ? [mark.replace(/^PERS ?(?=\d)/i, "Séance ")]
        : [],
  }
}

// Description

/** "DUPONT M.", "DE LA TOUR JM.", "D'ARC Je." */
const TEACHER = new RegExp(
  `^[${CAPITALS}][${CAPITALS}'’ -]+ [${CAPITALS}](?:[${CAPITALS}]{0,2}|[${SMALLS}])\\.$`,
)
/** "S-DUPONT M." watches an exam, "surveillant" stands for a missing name. */
const INVIGILATOR = /^(?:S-|surveillant$)/
/** Numbers of the export, services that book a room, names to come. */
const NOISE =
  /^(?:\d{12,13}|AURION|_.*|bde|resa|sout|dir|conférencier|conférences - réunions|listes?|listes diverses|\d.me année|ESIEE PARIS|Prof\d+-Pers|intervenant à préciser.*)$/i
/** "3A-SH1", "IGI-1202", "CC-4000S2" */
const UNIT = /^[A-Z\d]{1,4}-[A-Z]*\d[A-Z\d]*(?:-S\d)?$/
/** "E3E-E3S-E3T" beside "E3S" */
const PROGRAMMES = /^E\d[A-Z]+(?:-E\d[A-Z]+)+$/
/** Written "Liste E4", "E1Liste" and "E3S liste" */
const LISTED = /^listes? (\S.*)$|^(\S+?) ?listes?(?: \(langues\))?$/i
/** A star marks the groups of the second semester. */
const NUMBER = /^([1-9]\d?)\*?$/
const GROUP =
  /^(?:\d{1,2}(?:\.\d|[A-Za-z]{1,2}|stm\*?)|[A-Z]{1,4}|[A-Z][a-z]{1,2}\d{0,2}|[A-Za-z]{1,2}\d{1,2}[a-z]?|E\d[A-Z]+(?:-[a-z ]+)?|0\d|E\d [A-Z]+|\d{1,2} [A-Z])$/

/** 1, 2, 3, 5 → "1 à 3", "5" */
const joinNumbers = (numbers: number[]): string[] => {
  const sorted = unique(numbers).sort((a, b) => a - b)
  const runs: [number, number][] = []
  for (const number of sorted) {
    const last = runs[runs.length - 1]
    if (last?.[1] === number - 1) last[1] = number
    else runs.push([number, number])
  }
  return runs.flatMap(([from, to]) => {
    if (from === to) return [`${from}`]
    return to === from + 1 ? [`${from}`, `${to}`] : [`${from} à ${to}`]
  })
}

const readDescription = (description: string, title: string) => {
  const lines = unique(linesOf(description))
  const teachers: string[] = []
  const numbers: number[] = []
  const groups: string[] = []
  const notes: string[] = []
  let isInvigilated = false
  let canceled = false
  for (const line of lines) {
    const number = NUMBER.exec(line)
    const listed = LISTED.exec(line)
    if (line === "annulé") canceled = true
    else if (INVIGILATOR.test(line)) isInvigilated = true
    else if (NOISE.test(line)) continue
    else if (TEACHER.test(line)) teachers.push(line)
    else if (number) numbers.push(Number(number[1]))
    else if (listed) groups.push(`Liste ${listed[1] ?? listed[2]}`)
    else if (PROGRAMMES.test(line)) {
      if (!line.split("-").some((part) => lines.includes(part)))
        groups.push(line)
    } else if (UNIT.test(line)) {
      // Without a name, the title is the code already.
      if (!UNIT.test(title.split(" ")[0])) notes.push(`Module ${line}`)
    } else if (GROUP.test(line)) groups.push(line)
    else notes.push(line)
  }
  return {
    teachers,
    groups: [...joinNumbers(numbers), ...groups],
    notes,
    isInvigilated,
    canceled,
  }
}

// Place

/** "4307V+": what is in the room. */
const readLocation = (location: string) => {
  const rooms = location
    .split(",")
    .map((room) => squeeze(room).replace(/^(\d{4})V?\++$|^(\d{4})V$/, "$1$2"))
    .filter((room) => room && room !== "Salle à définir")
  // "4405-2" is a part of "4405".
  const isPart = (room: string) =>
    /^\d{4}-\d$/.test(room) && rooms.includes(room.slice(0, 4))
  return unique(rooms)
    .filter((room) => !isPart(room))
    .sort()
    .join(", ")
}

export const esieeReader: SchoolReader = (event): Reading => {
  const { title, kind, groups, notes } = readTitle(event.title)
  const about = readDescription(event.description, title)
  // Nobody watches a class: with invigilators, a test of English or a resit is
  // an exam.
  const isExam = about.isInvigilated && (!kind || kind.label === "Rattrapage")
  const labels: ReadingLabel[] = []
  if (kind?.label) labels.push(kind.label)
  if (event.location.includes("Classe virtuelle")) labels.push("À distance")
  return {
    title,
    location: readLocation(event.location),
    teachers: about.teachers,
    type: isExam ? EventType.EXAM : (kind?.type ?? EventType.CLASS),
    labels,
    groups: [...groups, ...about.groups],
    canceled: about.canceled,
    notes: [...notes, ...about.notes],
  }
}
