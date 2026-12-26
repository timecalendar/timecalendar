import { EventType } from "modules/fetch/models/event.model"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import {
  CAPITALS,
  fold,
  linesOf,
  SMALLS,
  squeeze,
  unique,
} from "modules/fetch/readers/text"

/*
 * ADE. The type of the class is in the title, with the group and the code of
 * the course: "TD 3 EMME: Anglais", "CM UE 712 Réseaux", "Thermodynamique - CM".
 * The description mixes groups, equipment and teachers ("DUPONT Marie").
 */

// "LP Contrôle", "NPA Promo": capitals then small letters, and not a name.
const NOT_A_SURNAME =
  /^(?:CM|TD|TP|TPL|BUT|LP|LAS|EPI|FC|ALT|ISN|ECINE|CMI|GC|GEA|IM|NPA|TC|UE|UEL|PRJ|SAE|DS|EXAMEN|SEMESTRE|GROUPE|PROMO|PARCOURS|OPTION|STAGE|MASTER|LICENCE|SALLE|CHARIOT|VISIO|ATELIER|AMPHI)\b/
const NOT_A_FIRST_NAME = / (?:Promo|Promotion|Groupe|Fr|Ang)$/

const NOISE =
  /^(?:ext$|projets etudiants$|soutenances$|evenements$|rentrees$|conferences$|apprentissage$|activites \d|evaluation des enseignements$|planning par groupes$|reunions? \/ divers$|\d{4} - |enseignant \d|chariot \d|cours hors maquette$|(?:ue )?[\d. ]+$|\W+$)/
// Messages between planners, with the absences of the teachers.
const FOR_THE_PLANNER =
  /@|^initialement |\bmail\b|\babsente?\b|annulation|surveille$|^bonjour|^merci/
const QUOTED_MAIL = /@.*ecrit ?:$/

const COURSE_LINE = new RegExp(
  `^(?:CM|TD|TPL?) (?:UE ?\\d+ EC\\d |(?:(?:UE ?|M\\.IS )?\\d[\\d.]* )?[${CAPITALS}][${SMALLS}]{2})`,
)
const GROUP_LINE =
  /^(?:\d?(?:TD|TP)\d|(?:CM|TD|TP)\b|\d[A-Z]\b|L[A-M]\d$|LPTD\d|\d\.\d+-[A-Z]\w?$|groupe |Groupe |\d ?(?:Grpe|[-.] (?:f\. )?\dA)|Grpe |Gr\d|S\d |3A-S|Sem \d|SEMESTRE \d|M[12][ -]|L[123] |BUT |LP |LAS |EPI - |FC |CMI \d|ALT |ISN |ECINE |Promo|Archis$|Ingés|\.FIS[EA]$|\S+ Promo$)/

const EXAM =
  /(?:^|[^a-z])(?:d\.s|ds\d?|exam|examens?|partiels?|cc\d?|epreuves?|rattrapages? ?(?:m\d )?tiers|controle continu)(?![a-z])|[:-] ?(?:oral|oraux)\b|^(?:oral|oraux)\b|^sae ?[\d.]+ oraux\b|\boral tp\b|^(?:colles?|controles?) de remplacement|^toeic(?: \w+)?$|^session toeic|- test(?: de \w+)?$|\(td evalue\)/
const TEST_LAST = /[a-z] TEST$| travail Test$/
const NOT_AN_EXAM =
  /\bpas de ds\b|apres exam|expression orale|(?<!p)revision|consultation|correction|preparation|reunion|^presentation|rattrapages? (?:de )?(?:cm|td|tp)\b|soutenance/
const THIRD_OF_TIME = /(?:^|[^+])\b1\/3 ?t/
const REMOTE = /\ba distance\b|\bdistanciel|\bvisio/

const CANCELLED =
  /(?:^|[^A-Za-zÀ-ÿ])(?:S[ÉE]ANCE )?ANNUL[ÉE]E?S?(?![A-Za-zÀ-ÿ])/

const TYPES: [RegExp, EventType][] = [
  [/(?:^|[^A-Za-zÀ-ÿ])TPL?\d*(?![A-Za-zÀ-ÿ])/, EventType.TP],
  [/(?:^|[^A-Za-zÀ-ÿ])TD\d*(?![A-Za-zÀ-ÿ])/, EventType.TD],
  [/(?:^|[^A-Za-zÀ-ÿ])CM\d*(?![A-Za-zÀ-ÿ])/, EventType.CM],
  [
    /^(?:PRJ|SA[EÉ]|'?Projet|SEMAINE PROJETS?|JOURNEES PROJETS)\b/,
    EventType.PROJECT,
  ],
]

// What stands before the name of the course.
const GROUP_FIRST =
  /^(?:3A )?((?:groupe )?(?:CM|TD|TP)\d*(?: (?:\([^)]{1,25}\)|[A-Z\d&]{1,6}|Fr|Ang|groupe))*) ?: ?(?=\S)/
const MIXED_GROUP_FIRST =
  /^(?:[A-Z]{4,} )?(groupe \d (?:CM\/td|TD\/cm)) ?: ?(?=\S)/
const EXAM_FIRST =
  /^(?!.*\bmn\b)((?:WRITTEN EXAM|EXAM(?:EN)?|Examen|PARTIEL|DS|D\.S|CC|Epreuve Supplémentaire)\d?(?:[ _]?(?:ECRIT|pratique|écrit|FINAL|final|\d ?[Hh](?:\d\d)?|\d|\(1\/3 temps\)))*(?: ?(?:(?:groupe )?CM|\(?E(?:MME|mme)|M3|Francophone|TD groupe)[^:]{0,20}(?=:))?) ?(?:[:_-]+ ?)?(?=\S)/
const TYPE_FIRST = new RegExp(
  `^((?:CM|TD|TPL?|PRJ|EI|BE)\\d*)(?: ?: ?| )(?=UE ?\\d|M\\.IS|\\d{3}\\.\\d|CAO |(?!Groupe)[${CAPITALS}][${SMALLS}]{2})`,
)
const CODE_FIRST =
  /^(UE ?\d{3}\w?(?: EC\d)?|M\.IS\.? ?\d{3,4}|\d{3}\.\d(?= ?[A-ZÉ])|R\d\.(?:\d\d|AL)|ME ?\d{3}(?= - ))\.?(?: ?- ?| |(?=[A-ZÉ]))(?=\S)/
const TYPE_AFTER_CODE = /^(?:CM|TD|TP|Examen|EXAMEN|ORAUX) (?=\S)/
const SAE_TYPE = /^(SA[EÉ] ?\d\.\d) (?:CM|TD|TP|ORAUX) (?=\S)/
const LAST =
  /(?: ?- | )((?:CM|TD|TP)(?:\d)?(?: G\d[A-Z](?:\.\d)?)?|EXAMEN(?: FINAL)?|Examen final|TEST|Test(?: de novembre)?)$/
const EXAM_WORD = /^(?:examen|exam|partiel|ds|cc|test)(?![\da])/
const THIRD_LAST = /(?: ?\(\+ ?1\/3 ?(?:tps|temps)\)| 1\/3 temps)$/
const INITIALS_LAST = /(?: - | )([A-Z][A-Za-z]{1,3})$/

const WORDS = new RegExp(`[${SMALLS}]{3}|[${CAPITALS}]{4}`)
const compact = (text: string) =>
  fold(text)
    .replace(/groupe|gr\b/g, "")
    .replace(/[^a-z0-9]/g, "")

/** The initials that the planners write for "DUPONT-MARTIN Marie Anne". */
const initialsOf = (teacher: string): string[] => {
  const name = splitName(teacher)
  if (!name) return []
  const first = (words: string[]) =>
    words
      .join("-")
      .split(/[-'’]/)
      .map((word) => word.charAt(0))
      .join("")
  const firstNames = first(name.firstNames)
  const surnames = first(name.surnames)
  return [
    firstNames + surnames,
    surnames + firstNames,
    firstNames + surnames.charAt(0),
    firstNames.charAt(0) + name.surnames.join("").slice(0, 2),
  ].map(fold)
}

const isTeacher = (line: string): boolean =>
  !NOT_A_SURNAME.test(line) &&
  !NOT_A_FIRST_NAME.test(line) &&
  splitName(line) !== null

const readLocation = (location: string): string =>
  unique(
    location.split(",").map((room) =>
      squeeze(room)
        .replace(/ ?\(\d+ ?pl\)/, "")
        .replace(/(?: -)? ?\((?:TP & )?Info(?: - \w+)?\)$/, "")
        .replace(/ - [Ss]alle de cours$/, "")
        .replace(/^INP_(?=INP_)/, "")
        .replace("_", " - "),
    ),
  )
    .filter(Boolean)
    .join(", ")

export const univlorraineReader: SchoolReader = (event) => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  let isMail = false
  for (const line of unique(linesOf(event.description))) {
    const text = fold(line)
    if (QUOTED_MAIL.test(text)) isMail = true
    if (isTeacher(line)) teachers.push(line)
    else if (NOISE.test(text) || FOR_THE_PLANNER.test(text)) continue
    // A course of the same teachers in ADE, not the class of this event.
    else if (COURSE_LINE.test(line)) continue
    else if (GROUP_LINE.test(line))
      groups.push(
        line.replace(/\bT[ .]P\b/, "TP").replace(/ ?\(?fermé\)?$/, ""),
      )
    else if (!isMail) notes.push(line)
  }

  let title = squeeze(event.title).replace(/^['.*](?=\S)|\*$/g, "")
  const canceled = CANCELLED.test(title)
  if (canceled) title = squeeze(title.replace(CANCELLED, " "))

  const text = fold(title)
  const isExam =
    !NOT_AN_EXAM.test(text) && (EXAM.test(text) || TEST_LAST.test(title))
  const labels: ReadingLabel[] = []
  const isMixed = MIXED_GROUP_FIRST.test(title)
  // "Course en cours, pas de DS, pas de TP"
  const isBanner = /\bpas de (?:ds|tp)\b/.test(text)
  let type =
    isMixed || isBanner
      ? undefined
      : TYPES.find(([word]) => word.test(title))?.[1]
  if (isMixed) labels.push("CM-TD")
  const isDefence = /\bsoutenances?\b/.test(text)
  if (isDefence) {
    type = /\bprojets?\b/.test(text) ? EventType.PROJECT : undefined
    labels.push("Soutenance")
  }
  if (/\brattrapages?\b/.test(text)) labels.push("Rattrapage")
  if (isExam) {
    type = EventType.EXAM
    if (/\b(?:oral|oraux)\b/.test(text)) labels.push("Oral")
    if (THIRD_OF_TIME.test(text)) labels.push("Tiers temps")
  }
  if (REMOTE.test(text) || REMOTE.test(fold(event.location)))
    labels.push("À distance")
  if (/\ben autonomie\b/.test(text)) labels.push("En autonomie")

  const codes: string[] = []
  const strip = (part: RegExp, kind: "code" | "group" | "word") => {
    const match = part.exec(title)
    if (!match) return
    const rest = squeeze(title.replace(part, ""))
    if (!WORDS.test(rest)) return
    title = rest
    const said = squeeze(match[1] ?? "")
    if (kind === "code") codes.push(said)
    // The group is lost when ADE does not have it: "TD1", "DS 2 1h30". So is
    // what the exam is: "Examen écrit".
    const words = compact(said)
    const group = words
      .replace(EXAM_WORD, "")
      .replace(/^(?:cm|td|tp)(?=\w{3})/, "")
    const isKnown =
      !group ||
      !(EXAM_WORD.test(words) || /exam|epreuve|\d|\(/.test(fold(said))) ||
      /^\S+ \(1\/3 temps\)$/.test(said) ||
      groups.some((known) => compact(known).includes(group))
    if (kind === "group" && !isKnown) notes.push(said)
  }
  strip(/^En direct à distance_/, "word")
  strip(THIRD_LAST, "word")
  // "D.S Chimie n°2": the number says which exam it is.
  if (isExam && !/\d$/.test(title)) strip(EXAM_FIRST, "group")
  strip(GROUP_FIRST, "group")
  strip(MIXED_GROUP_FIRST, "group")
  strip(TYPE_FIRST, "group")
  strip(CODE_FIRST, "code")
  if (codes.length > 0) strip(TYPE_AFTER_CODE, "word")
  title = title.replace(SAE_TYPE, "$1 ")
  // "5.4.M2 TD4": codes only, the title says nothing without them.
  const isCode = /^\d\.\d/.test(title)
  if (!isBanner && !isCode) strip(LAST, "group")
  const initials = INITIALS_LAST.exec(title)
  if (
    initials &&
    !isCode &&
    teachers.some((name) => initialsOf(name).includes(fold(initials[1])))
  )
    strip(INITIALS_LAST, "word")

  return {
    title,
    location: readLocation(event.location),
    teachers,
    type: type ?? EventType.CLASS,
    labels,
    groups: unique(groups),
    canceled,
    notes: [
      ...notes,
      ...(codes.length > 0 ? [`Code : ${codes.join(" ")}`] : []),
    ],
  }
}
