import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { Reading, SchoolReader } from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import { fold, squeeze } from "modules/fetch/readers/text"

/*
 * ADE: "[code:KIND] Name/English name", "(remark)", then groups, as a path
 * "GEN:4:S1::X:TD::G1 (…)" or a code "GEN-4-S1-GR-CM", and teachers.
 */

const HEAD = /^\[([^\]]*)\] ?(.*)$/
const REMARK = /^\((.*)\)$/
const PATH = /^[A-Z0-9]+:[^:]*:S\d::.*?::(.*?)(?: \([^()]*\))?$/
const GROUP = /^(?:[A-Z0-9]+(?:[-+_][A-Z0-9]+)+|AI\d)$/
/** The staff of a course, or a path without a group. */
const NOISE =
  /^(?:#\d+|liste_ ?enseignants.*|equipe [a-z]+(?:-[a-z0-9]+)+|\S+-cmp-\S+|[a-z]+:\d:s\d::[^:]+:[a-z]+)$/i
const LINK = /^https?:\S+/
const AGENDA = /^\(Agenda\) /
/** "GEN:4:S1::PSF:CM::GEN-4-S1-GR-CM - Quizz" gives "Quizz". */
const REMARK_OF_PATH = /::\S*(?: #\d+)? *(?:- +| -)(\S.*)$/
/** "GCU:3:S1::GEOL:TP::3GCU3a#geol" gives "geol", not the initials "#MR". */
const TOPIC_OF_PATH = /::[^:#]*#([a-zA-Z]{3,})$/
/** "TP_XY1_VERRE:EDT" says what the class of a "Créneau TP" is about. */
const TOPIC_OF_SLOT = /^TP[ _]([A-Z0-9_ ]+):EDT$/
/** "Travail_Projet:EDT": words instead of a code. */
const WORDS_OF_CODE = /^(?=.*\p{Ll}{4})([^:]*):(?:EDT|TD)$/u
/** "Accueil, DUPONT MAR.": who wrote the remark, and gives the class. */
const SIGNATURE = /(?:^|, ?)([A-Z]{3,}) [A-Z]{3}\.(?= ?,|$)/g
/** "Mathématiques S1 AB1+CD1" */
const TRACKS = / ([A-Z]{2}\d(?:\+[A-Z]{2}\d)+)$/

const isName = (line: string): boolean =>
  splitName(
    line.replace(
      / M'([A-Z])/,
      (_, letter: string) => ` M${letter.toLowerCase()}`,
    ),
  ) !== null

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
  PR: EventType.PROJECT,
  EV: EventType.EXAM,
}
const EXAM_REMARK =
  /^(?:examen\b|contr.le terminal|quizz?$|oral$|oraux$|ie$|ds$)/
const EXAM_CODE = /^ds[_-]|_(?:ds|ie):/
const EXAM_TITLE = /\b(?:evaluation|examens?|partiels?|ds|ie)\b(?! de s)/
// "Sessions de rattrapage" is a banner over a whole week.
const NOT_AN_EXAM =
  /soutenance|soutien|(?<!p)revision|correction|prepa|consultation|des enseignements|^sessions? de rattrapage|^evaluations? de substitution/

// More names than that is a personal slot, and the names are students.
const MAX_TEACHERS = 6

const LANGUAGES: Record<string, string> = {
  ALL: "Allemand",
  ANG: "Anglais",
  ESP: "Espagnol",
  ITA: "Italien",
  JAP: "Japonais",
  CHI: "Chinois",
  POR: "Portugais",
  PORT: "Portugais",
  RUS: "Russe",
  ARA: "Arabe",
  FLE: "Français langue étrangère",
}

/** "Langue : Anglais" or "Composition ITA" names a language. */
const nameOf = (label: string): string => {
  const name = squeeze(
    label
      .split("/")[0]
      .replace(/^Langue ?: ?/, "")
      // "RT21Réseaux" has the code of the course glued to its name.
      .replace(/^[A-Z]{2}\d{2}(?=[A-Z]\p{Ll})/u, "")
      .replace(TRACKS, ""),
  )
  const language = /^(?:Composition |CMP-)(?:APP--)?([A-Z]{3,4})\b/.exec(name)
  return (language && LANGUAGES[language[1]]) ?? name
}

const SHORT_CODE = /^[A-Z0-9]{2,6}[ _-](?:CM|TD|TP|PR|EV) ?\d{0,2}$/

/** A path or a code says less than the name of the course. */
const readTitle = (title: string, name: string): string | undefined =>
  name.length > 2 && (title.includes("::") || SHORT_CODE.test(title))
    ? name
    : undefined

const readType = (
  title: string,
  code: string,
  remarks: string[],
): EventType => {
  const inTitle = /::[^:]+:([A-Z]+)::/.exec(title)?.[1] ?? ""
  const type =
    TYPES[code.split(":").pop() ?? ""] ?? TYPES[inTitle] ?? EventType.CLASS
  const isPath = title.includes("::")
  const isExam =
    EXAM_CODE.test(fold(code)) ||
    remarks.some((remark) => EXAM_REMARK.test(fold(remark))) ||
    (!isPath && EXAM_TITLE.test(fold(title)) && !NOT_AN_EXAM.test(fold(title)))
  return isExam ? EventType.EXAM : type
}

export const insalyonReader: SchoolReader = ({
  title,
  location,
  description,
}: FetcherCalendarEvent): Reading => {
  const lines = description.split("\n").map(squeeze)
  const head = HEAD.exec(lines[0])
  if (!head) return {}
  const [, code, label] = head

  const hasRemark = REMARK.test(lines[1] ?? "")
  const remarks = [
    REMARK_OF_PATH.exec(title)?.[1] ?? "",
    TOPIC_OF_PATH.exec(title)?.[1] ?? "",
    TOPIC_OF_SLOT.exec(code)?.[1].replace(/_/g, " ") ?? "",
    hasRemark ? squeeze(lines[1].slice(1, -1).replace(/\*+/g, " ")) : "",
  ].filter((remark) => /[a-z]/i.test(remark))
  const slotWords = squeeze(
    WORDS_OF_CODE.exec(code)?.[1].replace(/_/g, " ") ?? "",
  )
  const names: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  for (const line of lines.slice(hasRemark ? 2 : 1)) {
    const path = PATH.exec(line)
    const name = line.replace(AGENDA, "").replace(/^D (?=[A-Z]{3})/, "D'")
    if (!line || NOISE.test(line)) continue
    if (path) groups.push(path[1])
    else if (AGENDA.test(line) || isName(name)) names.push(name)
    else if (GROUP.test(line)) groups.push(line)
    else notes.push(line)
  }

  const surnames = names.map((name) => name.split(" ")[0])
  const withoutSignature = (remark: string) =>
    remark
      .replace(SIGNATURE, (signature, surname: string) =>
        surnames.includes(surname) ? "" : signature,
      )
      .replace(/^[ ,]+|[ ,]+$/g, "")

  const cleanTitle = readTitle(title, nameOf(label))
  const type = readType(title, code, remarks)
  const about = fold([title, ...remarks].join(" "))
  const isExam = type === EventType.EXAM
  return {
    title: cleanTitle,
    location: location.replace(/,(?=\S)/g, ", "),
    teachers: new Set(names).size > MAX_TEACHERS ? [] : names,
    type,
    canceled: remarks.some((remark) => fold(remark) === "ferie"),
    labels: [
      ...(/soutenance/.test(about) ? ["Soutenance" as const] : []),
      ...(isExam && /\b(?:oral|oraux)$/.test(about) ? ["Oral" as const] : []),
    ],
    groups: [...groups, ...(TRACKS.exec(label)?.slice(1) ?? [])],
    notes: [
      ...(cleanTitle && !title.includes("::") ? [title] : []),
      ...remarks.map(withoutSignature),
      slotWords,
      ...notes,
      ...(LINK.exec(label) ?? []),
    ].filter(Boolean),
  }
}
