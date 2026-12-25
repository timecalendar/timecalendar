import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { htmlLines, unescapeHtml } from "modules/fetch/readers/html-to-text"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import { fold, squeeze, unique, wordsOf } from "modules/fetch/readers/text"

/*
 * Hyperplanning (Index Education) is one software that many schools use. Each
 * event is a sheet of "Label : value" lines, and the uid says what it is:
 * "Cours-12-3-...-Index-Education", "COURSANNULE-..." for a cancelled class and
 * "Ferie-..." for a holiday. Each school names its own types and its own groups.
 */

export const isHyperplanning = (event: FetcherCalendarEvent): boolean =>
  event.uid.endsWith("-Index-Education")

// Some platforms put their own numbers before the uid: "138#5#Cours-...".
const UID_KIND = /(?:^|#)(Cours|COURSANNULE|Ferie)-/

// ---------------------------------------------------------------- The sheet

type Field =
  | "course"
  | "teachers"
  | "rooms"
  | "site"
  | "type"
  | "memo"
  | "groups"
  | "headcount"

/** By label, lower case, without accents nor the final "s". */
const FIELDS = new Map<string, Field>([
  ["matiere", "course"],
  ["enseignant", "teachers"],
  ["intervenant", "teachers"],
  ["professeur", "teachers"],
  ["formateur", "teachers"],
  ["salle", "rooms"],
  ["local", "rooms"],
  ["locaux", "rooms"],
  ["site", "site"],
  ["type", "type"],
  ["memo", "memo"],
  ["etudiant", "headcount"],
  ["promotion", "groups"],
  ["td", "groups"],
  ["option", "groups"],
  ["regroupement", "groups"],
  ["groupe", "groups"],
  ["sous-groupe", "groups"],
  ["classe", "groups"],
  ["section", "groups"],
  ["formation", "groups"],
])

// These labels in the singular hold one value, commas included: "Promotion :
// L2 Economie, Gestion". "TD" and "Classe" can hold several.
const ONE_VALUE =
  /^(?:Promotion|Option|Regroupement|Groupe|Section|Formation|Enseignant|Intervenant)$/
const LABELLED_LINE = /^([^:\n]{2,60}?) :(?: (.*))?$/
const CONTENT_START = /^(?:Contenu pédagogique|Travail )/
const ANY_STATUS = /^(?:rattrap|absen)/

interface Sheet {
  course: string
  teachers: string[]
  rooms: string[]
  site: string
  type: string
  memo: string
  groups: string[]
  /** The groups of the "TD" line: the only ones that can name a type. */
  classGroups: string[]
  /** What the first line says of the class: "Annulation", "Rattrapage". */
  status: string
  others: string[]
  /** What the teacher writes about the class, in HTML. */
  content: string
}

/**
 * "<L3 Finance, banque> L3 Finance, banque, <L2> TD2": a comma can be a part of
 * a level, and a small letter after it goes on with the same name.
 */
const splitValues = (value: string): string[] =>
  value.includes("<")
    ? value.split(/, (?!\p{Ll})(?![^<>]*>)/u)
    : // "CM 1 Analyses (chromatographie, spectrométrie" is one group.
      value.split(/(?<!\([^()]*), |(?<=\([^()]*), (?!\p{Ll})/u)

const readField = (
  sheet: Sheet,
  field: Field,
  label: string,
  value: string,
) => {
  const text = unescapeHtml(value)
  const values = ONE_VALUE.test(label) ? [text] : splitValues(text)
  if (field === "headcount" || value === "") return
  if (field === "teachers") sheet.teachers.push(...values)
  else if (field === "rooms") sheet.rooms.push(...values)
  else if (field === "groups") {
    const groups = values.map((group) => squeeze(group))
    sheet.groups.push(...groups)
    if (label === "TD") sheet.classGroups.push(...groups)
  } else sheet[field] = squeeze(text)
}

const readSheet = (description: string, isCanceled: boolean): Sheet => {
  const sheet: Sheet = {
    course: "",
    teachers: [],
    rooms: [],
    site: "",
    type: "",
    memo: "",
    groups: [],
    classGroups: [],
    status: "",
    others: [],
    content: "",
  }
  const lines = description.trim().split("\n")
  let index = 0
  for (; index < lines.length; index++) {
    const line = lines[index].trim()
    if (line === "" || CONTENT_START.test(line)) break
    const [, label = "", value = ""] = LABELLED_LINE.exec(line) ?? []
    const name = fold(label)
    const field = FIELDS.get(name) ?? FIELDS.get(name.replace(/s$/, ""))
    if (field) readField(sheet, field, label, value.trim())
    else if (label && ((isCanceled && index === 0) || ANY_STATUS.test(name)))
      sheet.status = squeeze(`${label} ${value}`)
    else sheet.others.push(squeeze(unescapeHtml(line)))
  }
  sheet.content = lines.slice(index).join("\n")
  return sheet
}

// ---------------------------------------------------------------- Teachers

/** What planners write in place of a name. */
const NOBODY =
  /^(?:enseignants?\b|zz|auto-?formation|[\d-]*equipes?\b|vacataires?\b|intervenants?\b|surveillants?\b|prof\b|profs\b|professeurs?\b|formateurs?\b|a definir|ater\b|spc\b|associations?\b|services? |oteci\b|x+$)|_script$|\b(?:indefini|non defini|a preciser|a recruter)\b|^(?:monsieur|madame)$/

// "AI-SURV-MARTIN Paul" only watches the exam of another teacher.
const INVIGILATOR = /^(?:AI-)?SURV[-_ ]/

const cleanTeacher = (raw: string): string => {
  if (INVIGILATOR.test(raw.trim())) return ""
  const name = squeeze(raw)
    .replace(/ ?\*+/g, "")
    .replace(/ \([^)]*\)$/, "")
    // The mark of a temporary teacher.
    .replace(/^(?:AI-)?VAC(?:-[A-Z]{2,4})?[-_] ?/, "")
    .replace(/_cc\b/i, "")
    .replace(/^((?:M|Mme|Mr)\.?) \./, "$1 ")
  return NOBODY.test(fold(name.replace(/^(?:M\.?|Mr\.?|Mme) /, ""))) ? "" : name
}

// "Mme DUPONT Marie", "Enseignant : DUPONT", as the whole memo.
const TEACHER_MEMO =
  /^(?:(?:ENSEIGNANTE?|Enseignante?) : (?=\p{Lu})|(?=(?:MME|Mme|Mlle|M\.|MR|Mr|Dr|M(?= \p{Lu}\p{Ll}{2}))\.? ))(?:(?:MME|Mme|Mlle|M|MR|Mr|Dr)\.? )?\p{Lu}[\p{L}'’-]*(?: \p{Lu}[\p{L}'’-]*){0,3}$/u
// "P. Martin". "Paul MARTIN" looks too much like "Festival PANORAMA".
const INITIAL_MEMO = /^\p{Lu}\. ?\p{Lu}[\p{L}'’-]{2,}$/u

const readTeacherMemo = (memo: string): string | null =>
  TEACHER_MEMO.test(memo) || INITIAL_MEMO.test(memo)
    ? memo.replace(/^enseignante? : /i, "")
    : null

/** "P. Martin" and "Me Paul MARTIN" say nothing beside "MARTIN Paul". */
const isTeacherSaid = (memo: string, teachers: string[]): boolean => {
  const words = wordsOf(memo).filter(
    (word) => !/^(?:mme|mlle|mr|me|dr|madame|monsieur)$/.test(word),
  )
  return (
    words.some((word) => word.length > 2) &&
    teachers.some((teacher) => {
      const known = wordsOf(teacher)
      return words.every((word) =>
        word.length === 1
          ? known.some((other) => other.startsWith(word)) || word === "m"
          : known.includes(word),
      )
    })
  )
}

// ---------------------------------------------------------------- Type

interface TypeReading {
  type?: EventType
  labels: ReadingLabel[]
  /** The words of the school, when they say more than the type. */
  detail?: string
}

const NOT_AN_EXAM =
  /prepa|(?<!p)revision|correct|consult|soutien|pedago|enseignement|information|reunion|accueil|campagne|surveillance|rattraper|sante|global ?exam/
const EXAM_TYPE =
  /^(?:ex[. ]|controle|cont\. ?cont|c\. ?cont|ccf?\b|ct\b|dst?\b|partiels?\b|eval|oral\b|oraux|tiers|1\/3|epreuve|tests?\b|interro|galop|qcm|mini session)|\bexam|toeic blanc/
// A defence has its own label: it is not a test on a course.
const DEFENCE = /\bsout(?:enances?\b|\. ?mem)/
const NOT_A_DEFENCE = /prepa|repetition|consigne|information|pedago/

const isDefenceText = (text: string): boolean =>
  DEFENCE.test(text) && !NOT_A_DEFENCE.test(text)

// Not "amphi 500.1/300".
const THIRD_TIME = /tiers|(?<![\d.])1\/3(?!\d)/

const examLabels = (text: string): ReadingLabel[] => [
  ...(THIRD_TIME.test(text) ? ["Tiers temps" as const] : []),
  ...(/\bora(?:l|ux)\b/.test(text.replace(/_/g, " ")) ? ["Oral" as const] : []),
  ...(/rattrap|substitut|2e? ?(?:nde )?(?:chance|session)|seconde (?:chance|session)/.test(
    text,
  )
    ? ["Rattrapage" as const]
    : []),
]

const MIXED: [RegExp, ReadingLabel][] = [
  [/^(?:cm|cours) ?[/+-] ?td\b/, "CM-TD"],
  [/^(?:cm|cours) ?[/+-] ?tp\b/, "CM-TP"],
  [/^td ?[/+-] ?tp\b/, "TD-TP"],
]
const KINDS: [RegExp, EventType][] = [
  [
    /^(?:cm\b|cours\.?$|cours (?:hybride|magist|distan)|theorie$)/,
    EventType.CM,
  ],
  [/^(?:tde?|ed)\b/, EventType.TD],
  [/^(?:tp\b|travaux prat|pratique$)/, EventType.TP],
  [/^(?:saes?|projets?|proj|ptut)\b/, EventType.PROJECT],
]
const REMOTE =
  /distanc|asynchrone|\bvisio(?!\s?-?\s?proj)|\bzoom\b|\bteams\b|\be-?learning|\ben ligne\b|-cv$/
const ALONE = /autonomie/

/** What a label already says: "Ens. Distanc.", "Examen_oral", "1/3 tps". */
const SAID_BY_LABEL =
  /distanc\w*|asynchrone|visio\w*|e-?learning|en ligne|autonomie|\b(?:ens|cours|a|en|de|exam(?:en)?s?|ex|eval(?:uation)?s?|controles?|orale?s?|oraux|soutenances?|tiers|temps|tps|cv|1\/3)\b/g

const isSaidByLabel = (text: string): boolean =>
  !/[\p{L}\d]/u.test(text.replace(/_/g, " ").replace(SAID_BY_LABEL, ""))

// "HG", "EVE", "CRS": codes of the planners, not words for a student.
const isTypeCode = (type: string): boolean =>
  (/^[A-Z]{1,4}$/.test(type) && !/^(?:AAP|TPA|CI|TOSA|VBA)$/.test(type)) ||
  /^(?:OPTION|Option)$/.test(type)

/** "ACCOMPGT-CV", "CRS-ATLIER": words that a list of types has cut. */
const wholeTypeName = (type: string): string =>
  type
    .replace(/^CRS-(?=[A-Z]{4})/, "")
    .replace(/(?<=[A-Z]{4})-CV$/, "")
    .replace(/^ENCADREMNT$/, "Encadrement")
    .replace(/^ACCOMPGT$/, "Accompagnement")
    .replace(/^ATLIER$/, "Atelier")
    .replace(/^EVENEMENTS?$/, "")

/** The "Type" line. The words differ in each school, the vocabulary is one. */
const readType = (raw: string): TypeReading => {
  const text = fold(raw)
  if (text === "") return { labels: [] }
  if (isDefenceText(text))
    return {
      labels: ["Soutenance"],
      detail: isSaidByLabel(text) ? undefined : raw,
    }
  if (EXAM_TYPE.test(text) && !NOT_AN_EXAM.test(text))
    return {
      type: EventType.EXAM,
      labels: examLabels(text),
      detail: isSaidByLabel(text) ? undefined : raw,
    }

  const isMakeUp = /^ratt(?:rap(?:age)?)?\b/.test(text)
  const isExtra = /^rnf\b/.test(text)
  const kind = text
    .replace(/^(?:ratt(?:rap(?:age)?)?\b\.?|rnf\b)\s*/, "")
    .replace(/^crs-/, "")
  const labels: ReadingLabel[] = [
    ...(isMakeUp ? ["Rattrapage" as const] : []),
    ...(REMOTE.test(text) ? ["À distance" as const] : []),
    ...(ALONE.test(text) ? ["En autonomie" as const] : []),
  ]
  const mixed = MIXED.find(([pattern]) => pattern.test(kind))
  if (mixed) return { type: EventType.CLASS, labels: [mixed[1], ...labels] }

  const type = KINDS.find(([pattern]) => pattern.test(kind))?.[1]
  if (type)
    return {
      type,
      labels,
      // A school that has "TD" and "TDE" makes a difference between them.
      detail: isExtra ? "Renforcement" : text === "tde" ? raw : undefined,
    }
  const name = wholeTypeName(raw)
  const saysMore =
    kind !== "" && !isTypeCode(name) && !/^(?:crs-|\W*$)/i.test(name)
  return {
    labels,
    detail: saysMore && !isSaidByLabel(fold(name)) ? name : undefined,
  }
}

const EXAM_WORDS =
  "ds|dst|cc|ccf|qcm|eval(?:uation)?s?|interro(?:gation)?s?|ecrits?|oral|oraux|partiels?|exam(?:en)?s?|controles? continus?|devoirs? surveilles?|(?:1/3|tiers)[ -]?(?:temps|tps)"
const EXAM_MEMO = new RegExp(
  `^\\(?(?:amphi )?(?:${EXAM_WORDS})(?: ?(?:n°)? ?\\d+)?\\)?$|^\\(?(?:amphi )?(?:ds|cc ?\\d|cc\\) de|mini cc|exam(?:en)?s?|partiels?|oraux (?!(?:de )?(?:stages?|soutenances?|memoires?))|controle continu|devoir surveille|evaluation (?:orale?|ecrite?|finale|continue|\\d)|(?:session|epreuves?) (?:de )?substitution|rattrapages? (?:d['’]|du )?(?:examens?|qcm|cc|ds|oral|oraux|ecrits?)|1/3 temps|tiers[ -]temps)\\b`,
)
const TYPE_MEMO = /^\(?(CM|TD|TP)\)?(?: ?n?° ?\d+| ?\d+)?$/

// What follows "Examen" in the name of a test. "Examen clinique" is a course.
const EXAM_COURSE =
  /^(?:(?:\da|ue ?[\d/]+|bloc ?\d|s\d) ?-? ?)?(?:(?:examens?|partiels?)(?:$| ?[-:(\d]| (?:sessions?|final|terminal|partiel|blancs?|ecrit|oral|ue|s\d|cc|de (?:substitution|rattrapage|session))\b)|(?:tiers|1\/3)[ -]temps|devoirs? surveilles?|ds ?\d*(?:$| ?[-:])|controle continu|evaluation (?:certificative|finale|\d)|(?:ecrits?|oraux|oral|bts|bac|concours|toeic) blancs?\b)/
// "UE12 Examen Anglais".
const EXAM_OF_UNIT = /^ue ?[\d/]+ examen\b/

const isExamCourse = (course: string): boolean => {
  const text = fold(course).replace(/^\*+ ?/, "")
  return (
    (EXAM_COURSE.test(text) || EXAM_OF_UNIT.test(text)) &&
    !NOT_AN_EXAM.test(text)
  )
}

/**
 * For schools that never fill "Type": groups called "TD01", "LCETD02", "CM".
 * "TD 4", with a space, is often the name of a group that has all its classes.
 */
const typeOfGroups = (groups: string[]): EventType | undefined => {
  const types = unique(
    groups
      .filter((group) => !/^(?:DISPENS|MOBILIT)/i.test(group))
      .map((group) => {
        if (/^CM ?\d*$/.test(group)) return EventType.CM
        if (/^[A-Z]{0,5}TD\d+$/.test(group)) return EventType.TD
        return /^TP ?\d+$/.test(group) ? EventType.TP : undefined
      }),
  )
  return types.length === 1 ? types[0] : undefined
}

const KIND_NAMES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}

// ---------------------------------------------------------------- Title

const FILLER_COURSE =
  /^(?:matiere a preciser|reservations? (?:de )?salles?|autres?)$/
const BARE_TEST =
  /^(?:(?:examens?|partiels?|ecrits?|evaluations?|controles?|epreuves?|matiere a preciser|reservations? (?:de )?salles?|autres?|tiers temps|terminal|final|blancs?|session|s?\d)(?:[ -]+|$))+$/

// "5LLHE22 - Histoire", "SYS3045 - Signaux", "A4.7.PROJ.01 - Projet". Students
// say "R3.09" and "SAE 3.02" themselves: those stay.
const CODE_FIRST =
  /^(?:_GEN_\d+|(?!(?:R|SA[EÉ]|UE|BUT)\d)(?=[A-Z0-9.-]*\d[A-Z0-9.-]*\d)(?=[A-Z0-9.-]*[A-Z])[A-Z0-9][A-Z0-9.-]{4,}|_?[A-Z]{2}\d{3}) - +(?=.{2})/
// "Anglais (B3S5T2A)", often cut before the bracket closes.
const CODE_LAST = /(?<=.{3}) ?\((?=[A-Z]*\d)[A-Z][A-Z0-9]{4,}\)?$/
// "932 Conférences", "RA51d Économétrie", "BSM362 Biofilms": the unit number.
const NUMBER_FIRST =
  /^(?:RA ?\d{2}[a-z]?|(?!19\d\d|202\d)\d{3,4}[a-zA-Z]?|\d{2}[a-f]|[BCX]SM\d{3}) +(?=\p{Lu}.{2})/u
const YEAR_FIRST = /^(\d)A(?: App)? ?- ?/
// "Introduction au droit (ap": the software cuts long names.
const CUT_TAIL = /(?<=.{8}) \([^)]{0,3}$/
const KIND_FIRST =
  /^(CM|TD|TP) *[-:]? +(?!(?:de|du|des|en|et|pour|sur|au|aux) )(?=\p{L}.{2})/u
const KIND_LAST = /(?<=.{3})[ -]{0,5}(?: |\()\(?(CM ?[+/ ]? ?TD|CM|TD|TP)\)?$/

const withCapital = (title: string): string =>
  title.slice(0, 1).toUpperCase() + title.slice(1)

interface TitleReading {
  title: string
  code?: string
  /** The type written in the name: "CM", "TD", "TP" or "CM+TD". */
  kind?: string
}

const readCourse = (
  sheet: Sheet,
  isTest: boolean,
  typed?: EventType,
): TitleReading => {
  let title = sheet.course.replace(/^\*+ */, "").replace(/ *\*+$/, "")

  const code = CODE_FIRST.exec(title) ?? NUMBER_FIRST.exec(title)
  if (code) title = title.slice(code[0].length)
  const lastCode = CODE_LAST.exec(title)
  if (lastCode) title = title.slice(0, lastCode.index)
  const year = YEAR_FIRST.exec(title)
  if (year && sheet.groups.some((group) => group.startsWith(`${year[1]}A`)))
    title = title.slice(year[0].length)
  title = title
    .replace(CUT_TAIL, "")
    .replace(/(?<![ :;,])[ :;,]+$| -$/, "")
    .replace(/\b1\/3 temps\b/i, "Tiers temps (1/3)")

  let kind: string | undefined
  if (isTest)
    title = title.replace(/(?<=.{3}) - (?:CM|TD|TP)$| ?\(?CM ?\+ ?TD\)?$/, "")
  else {
    const first = KIND_FIRST.exec(title)
    const last = first ? null : KIND_LAST.exec(title)
    kind = first?.[1] ?? last?.[1]
    // "TP Chimie" in a list of lectures: the two do not agree, so both stay.
    const written = KIND_NAMES[kind ?? ""]
    const isOther = typed && written && written !== typed
    if (first && !isOther) title = title.slice(first[0].length)
    if (last && !isOther) title = title.slice(0, last.index)
  }

  const codeText = (lastCode?.[0] ?? code?.[0] ?? "").replace(
    /^ ?\(|(?<![ )-])[ )-]+$/g,
    "",
  )
  return {
    title: withCapital(title),
    kind,
    // A bare number means nothing out of its list.
    code: /^[A-Z].{4,}/.test(codeText) ? codeText : undefined,
  }
}

// A longer name is cut in the list of the groups too.
const MAX_WHOLE_NAME = 48

/** "Act° extérieure" for "Action extérieure", but not "Eco" for "Géographie". */
const isShortFor = (short: string, whole: string): boolean => {
  const words = wordsOf(whole)
  const numbers: string[] = whole.match(/\d+/g) ?? []
  const isStartOf = (word: string, other: string) =>
    other.startsWith(word.slice(0, Math.max(3, word.length - 1)))
  return (
    (short.match(/\d+/g) ?? []).every((number) => numbers.includes(number)) &&
    wordsOf(short)
      .filter((word) => word.length > 2)
      .every((word) => words.some((other) => isStartOf(word, other)))
  )
}

/** "Introduction à la strat" is cut, and a group can hold the whole name. */
const wholeName = (title: string, groups: string[]): string => {
  const names = groups
    .filter((group) => LONG_CODE.test(group))
    .map((group) => squeeze(group.replace(LONG_CODE, "")))
    .sort((a, b) => a.length - b.length)
  const [name = title] = names
  const isOnlyOne = names.every((other) => other.startsWith(name))
  return isOnlyOne && name.length <= MAX_WHOLE_NAME && isShortFor(title, name)
    ? withCapital(name)
    : title
}

// ---------------------------------------------------------------- Groups

// "27.MATI.S1 - Probabilités 1": a course in the list of the groups.
const LONG_CODE = /^\d+\.[A-Z]+\.S\d - /
// "CM Droit des sociétés" too, but not "CM Groupe 2".
const COURSE_GROUP = /^(?:CM|UE) +(?!gr|promo)[^\d]{5,}$/i
// "EI_DUPONT_MARIE": another student, added to the class by hand.
const STUDENT = /^(?:EI|AL)_/
const LEVEL = /^<([^<>]+)> *(.*)$/
const NO_GROUP =
  /^(?:cm|cours|.*\ba (?:determiner|definir|preciser)|.*\bobsolete\b.*)$/

const lettersOf = (text: string): string => wordsOf(text).join("")

/** "CM Drt fiscal des affaire" is the course "UE Droit fiscal affaires". */
const isCourseName = (group: string, title: string): boolean => {
  const starts = new Set(
    wordsOf(title).flatMap((word) => (word.length > 2 ? word.slice(0, 3) : [])),
  )
  return (
    COURSE_GROUP.test(group) &&
    wordsOf(group).some((word) => starts.has(word.slice(0, 3)))
  )
}

/** "<L1 Gestion-S2> L1 Gestion" and "<L3> TD1": the level, then the group. */
const withLevel = (level: string, name: string): string => {
  if (lettersOf(level).includes(lettersOf(name))) return level
  return lettersOf(name).includes(lettersOf(level)) ? name : `${level} ${name}`
}

/**
 * "TD01" and "TD01 - Sociologie" are one group, in two lists, as are "Maths"
 * and "Groupe Maths".
 */
const withoutTwins = (groups: string[], title: string): string[] => {
  const course = lettersOf(title)
  const twins = groups.filter((group) => /^(?:TD|TP) ?\d+$/.test(group))
  const dropped = new Set(
    twins.flatMap((twin) => {
      const longer = groups.filter((group) =>
        /^[ -]+\D/.test(group.startsWith(twin) ? group.slice(twin.length) : ""),
      )
      const isCourse = (group: string) => {
        const rest = lettersOf(group.slice(twin.length))
        return rest.startsWith(course) || course.startsWith(rest)
      }
      if (longer.length === 0) return []
      return longer.every(isCourse) ? longer : [twin]
    }),
  )
  const seen = new Set<string>()
  return groups.filter((group) => {
    const key = lettersOf(group).replace(/^groupe(?!s)/, "")
    if (dropped.has(group) || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const readGroups = (sheet: Sheet, title: string): string[] => {
  const groups = sheet.groups.map((group) =>
    group.replace(/^\[(.*)\]$/, "$1").replace(/^A SUPPR /, ""),
  )
  const plain = groups.filter((group) => !LEVEL.test(group))
  const names = groups.map((group) => {
    if (STUDENT.test(group) || LONG_CODE.test(group)) return ""
    const [, level = "", inner = group] = LEVEL.exec(group) ?? []
    const name =
      isCourseName(inner, sheet.course) ||
      (level && COURSE_GROUP.test(inner)) ||
      NO_GROUP.test(fold(inner))
        ? ""
        : inner
    const isKnown = plain.some((other) => other.includes(level))
    return level && !isKnown ? withLevel(level, name) : name
  })
  // "5LLHM12M" gathers the students of the course "5LLHM12 - Kanji".
  const [code = ""] = CODE_FIRST.exec(sheet.course)?.[0].split(" ") ?? []
  const isCourseCode = (name: string) =>
    code !== "" && name.startsWith(code) && name.length <= code.length + 1
  const kept = unique(names).filter((name) => name && !isCourseCode(name))
  const isNumber = (name: string) => /^\d{1,2}$/.test(name)
  return withoutTwins(
    kept.every(isNumber) ? kept : kept.filter((name) => !isNumber(name)),
    title,
  )
}

// ---------------------------------------------------------------- Place

// Seats and equipment: "B204 (40 places)", "C12 (23)", "A3 (vidéoproj.)".
const EQUIPMENT =
  / *\( ?(?:\d{1,3}(?: ?pl(?:aces?|\.)?)?|vid[eé]o[^()]{0,12}|HDMI|VP|GT) ?\)/gi

/** "(badge DENY)" is for the locks, "(accès badge)" for the students. */
const BADGE = / *\(badge [A-Z]+\)/g

const cleanRoom = (room: string): string =>
  squeeze(
    room
      .replace(/[\uE000-\uF8FF]/g, "")
      .replace(/^salles? : /i, "")
      .replace(EQUIPMENT, "")
      .replace(BADGE, "")
      .replace(/ INDISPO\b.*$/, "")
      .replace(/\*{2,}.*$/, "")
      .replace(/(?<![ |*-])[ |*-]+$/, ""),
  )

const ALONE_ROOM = /^autonomie$/i

const readPlace = (sheet: Sheet, location: string): string => {
  if (sheet.rooms.length === 0 && sheet.site === "")
    return cleanRoom(location.replace(/^\s*- /, "")) || location
  const rooms = unique(
    sheet.rooms.map((room) => cleanRoom(room) || squeeze(room)),
  ).filter((room) => !ALONE_ROOM.test(room))
  const site = squeeze(sheet.site)
  const isSaid =
    /^principal$/i.test(site) ||
    (rooms.length > 0 && rooms.every((room) => fold(room).includes(fold(site))))
  return [rooms.join(", "), isSaid ? "" : site].filter(Boolean).join(" - ")
}

const REMOTE_ROOM =
  /distanc|\ben ligne\b|\bzoom\b|\bteams\b|e-?learning|virtuel|^visio(?!\s?-?\s?proj)|\bmoodle\b/

const isRemotePlace = (sheet: Sheet): boolean =>
  REMOTE_ROOM.test(fold(sheet.site)) ||
  (sheet.rooms.length > 0 &&
    sheet.rooms.every((room) => REMOTE_ROOM.test(fold(room))))

const isRemoteMemo = (sheet: Sheet): boolean =>
  sheet.rooms.length === 0 && REMOTE.test(fold(sheet.memo))

// ---------------------------------------------------------------- Notes

/** Memos between planners: "ne pas déplacer", "VP", "2025/26". */
const PLANNER_MEMO =
  /^(?:(?:npc|ne pas (?:deplacer|toucher|changer|bouger))\b[^.]*|salles? requises?|salle \d+ places|salle avec vp|vp|amphi|cloisons? (?:ouvertes?|fermees?)|fermee?(?: ?\/\/.*)?|ouverte?|ok|seule salle disponible|besoin \d+ surveillants?|(?:\+ ?)?(?:\d+ )?(?:nouveaux? )?surveillant.*|\/\/ ?(?:amphi\b|[a-z]{1,3} ?\d).*|[a-z]{2} ?\d{3}(?: [a-z]{2})+|\(?annulee?\)?|20\d\d ?[/-] ?(?:20)?\d\d|\d\d-\d\d)$/
/** The same, inside a longer memo. */
const PLANNER_WORDS =
  /\b(?:salles? [ée]quip[ée]es? d['’]au moins \d+ places|(?:grande )?salle (?:de )?\d+ places|(?:amphi ou )?(?:grande )?salle (?:avec )?(?:VP|PV)\b|m[êe]me salle(?: \d+h\d* ?- ?\d+h\d*)?)|^20\d\d ?[/-] ?(?:20)?\d\d - /gi

const cleanMemo = (memo: string): string =>
  squeeze(memo.replace(PLANNER_WORDS, " "))
    .replace(/^" ?([^"]*?) ?"$/, "$1")
    .replace(/^- +/, "")
    .replace(/^\((?=[^()]*$)/, "")
    .replace(/^m[ée]mo ?: ?/i, "")

/** Lines that the software or the school puts under every class. */
const EMPTY_CONTENT =
  /^(?:sans titre|infos pratiques|aucun contenu|contenu|contenu pedagogique.*|progression .*|appel en ligne\b.*|sowesign\b.*|svp, ajoutez vos documents.*|(?:travail a faire pour cette|donne a la .{1,12}) seance .*: \d+)$/

const readContent = (content: string): string[] => {
  const lines = htmlLines(content).filter(
    (line) => !EMPTY_CONTENT.test(fold(line)),
  )
  const isHeader = (line: string | undefined) =>
    line === undefined || /^Travail .* :$/.test(line)
  return lines.filter(
    (line, index) => !isHeader(line) || !isHeader(lines[index + 1]),
  )
}

/** The link of the memo is often written a second time in the content. */
const withoutSameLinks = (notes: string[]): string[] => {
  const seen = new Set<string>()
  return notes.filter((note) => {
    const [written] = /https?:\/\/\S+/.exec(note) ?? []
    if (!written) return true
    const link = unescapeHtml(written)
    const beside = note.replace(written, "")
    // A code or a password beside the link is worth the repetition.
    const saysMore = beside.length > 40 || /\d|code|passe|mdp/i.test(beside)
    if (seen.has(link) && !saysMore) return false
    seen.add(link)
    return true
  })
}

/**
 * The first line. A cancelled class says why, and a class that is only moved
 * online takes place. The illness of a teacher is nobody's business.
 */
const readStatus = (
  status: string,
): { isRemote: boolean; isMakeUp: boolean; note: string } => {
  const text = fold(status)
  const isRemote = REMOTE.test(text)
  const isMakeUp = text.startsWith("rattrap")
  const isPlain =
    /^(?:annul|absen)\w*$|^rattrapage$/.test(text) || isSaidByLabel(text)
  return {
    isRemote,
    isMakeUp,
    note: isPlain
      ? ""
      : status.replace(
          /^(?:annul\w*|maladie|absen\w*)\W+(?=Rattrapage le )/i,
          "",
        ),
  }
}

// ---------------------------------------------------------------- The reader

const LONGEST_TEST = 6 * 60 * 60 * 1000

/** "Examens S7" for a whole day is an exam week, not a test. */
const isRealTest = (sheet: Sheet, event: FetcherCalendarEvent): boolean => {
  const course = fold(
    sheet.course.replace(/^\*+ ?/, "").replace(YEAR_FIRST, ""),
  ).replace("1/3", "tiers")
  const isNamed =
    !BARE_TEST.test(course) ||
    sheet.groups.some((group) => /^(?:CM|TD|TP) : /.test(group)) ||
    (sheet.memo !== "" && isSubject(sheet.memo))
  return isNamed || event.end.getTime() - event.start.getTime() <= LONGEST_TEST
}

const NOT_A_SUBJECT =
  /exam(?:en)?s?|partiels?|rattrapages?|sessions?|seconde?|premiere|semestres?|(?:im)?pair|options?|tiers|temps|tps|substitution|epreuves?|ecrits?|oral|oraux|cc|qcm|groupes?|uniquement|seulement|etudiants?|duree/g

/** "Stéréochimie", as the memo of a test that has no course. */
const isSubject = (memo: string): boolean => {
  const text = fold(memo)
  return (
    !PLANNER_MEMO.test(text) && /[a-z]{4}/.test(text.replace(NOT_A_SUBJECT, ""))
  )
}

const MAX_MEMO_TITLE = 80

/** The memo, when the name of the course says nothing. */
const readMemoTitle = (title: string, memo: string): string => {
  const text = fold(title)
  const start = (
    memo.length <= MAX_MEMO_TITLE ? memo : memo.split(/\. | \(| : /)[0]
  )
    .replace(/^\((.*)\)$/, "$1")
    .replace(/(?<![ .-])[ .-]+$/, "")
  if (/^(?:$|\d\dh)/.test(start) || start.length > MAX_MEMO_TITLE) return ""
  if (FILLER_COURSE.test(text)) return withCapital(start)
  if (!/^examens?$/.test(text) || !isSubject(memo)) return ""
  return /examen/i.test(start) ? withCapital(start) : `Examen - ${start}`
}

export const hyperplanningReader: SchoolReader = (event) => {
  const uidKind = UID_KIND.exec(event.uid)?.[1]
  if (!isHyperplanning(event) || uidKind === "Ferie") return {}

  const sheet = readSheet(event.description, uidKind === "COURSANNULE")
  const memo = cleanMemo(sheet.memo)
  const memoText = fold(memo)
  const status = readStatus(sheet.status)
  const canceled =
    (uidKind === "COURSANNULE" && !status.isRemote) ||
    /^(?:annul|absen)/.test(fold(sheet.status)) ||
    /^\(?(?:cours )?annulee?\)?$/.test(memoText)

  const teachers = sheet.teachers.map(cleanTeacher).filter(Boolean)
  const teacherMemo = teachers.length === 0 ? readTeacherMemo(memo) : null
  if (teacherMemo) teachers.push(teacherMemo)

  const typed = readType(sheet.type)
  const isDefence =
    isDefenceText(fold(sheet.type)) ||
    isDefenceText(fold(sheet.course)) ||
    (/^\W*sout/.test(memoText) && isDefenceText(memoText))
  const isExamMemo =
    EXAM_MEMO.test(memoText) &&
    !NOT_AN_EXAM.test(memoText) &&
    !/consult|correct/.test(fold(sheet.course))
  const isTest =
    !isDefence &&
    (typed.type === EventType.EXAM || isExamMemo || isExamCourse(sheet.course))
  const isExam = isTest && isRealTest(sheet, event)
  const isTypedClass =
    typed.type !== EventType.EXAM && !(isDefence && typed.type === EventType.CM)
  const typedClass = isTypedClass ? typed.type : undefined
  const course = readCourse(sheet, isExam || isDefence, typedClass)
  // "Consultation de copies" is not a class, whatever its course.
  const titleKind = NOT_AN_EXAM.test(fold(sheet.type)) ? "" : course.kind
  const isMixed = /[+/ ]/.test(course.kind ?? "")
  const type = isExam
    ? EventType.EXAM
    : (typedClass ??
      KIND_NAMES[TYPE_MEMO.exec(memo)?.[1] ?? titleKind ?? ""] ??
      (sheet.type ? undefined : typeOfGroups(sheet.classGroups)))

  const memoTitle = teacherMemo ? "" : readMemoTitle(course.title, memo)
  const title =
    isDefence && /^examens?$/i.test(course.title)
      ? "Soutenance"
      : memoTitle || wholeName(course.title, sheet.groups)
  const isMakeUp =
    status.isMakeUp || /^(?:option )?rattrapages?\b/.test(fold(title))
  const isMemoSaid =
    (memoTitle !== "" && memo.length <= MAX_MEMO_TITLE) ||
    teacherMemo !== null ||
    PLANNER_MEMO.test(memoText) ||
    (isRemoteMemo(sheet) &&
      !/\?|asynchrone/.test(memoText) &&
      isSaidByLabel(memoText)) ||
    /^\(?(?:CM|TD|TP)\)?$/.test(memo) ||
    ((isExam || isDefence) &&
      // "EX 1/3 tps ST": the exam, then the code of a campus.
      isSaidByLabel(memoText.replace(/(?<=1\/3 tps) [a-z]{2}$/, ""))) ||
    isTeacherSaid(memo, teachers)

  return {
    ...(title ? { title } : {}),
    location: readPlace(sheet, event.location),
    teachers,
    ...(type ? { type } : {}),
    labels: unique<ReadingLabel>([
      ...typed.labels,
      ...(isDefence ? ["Soutenance" as const] : []),
      ...(isMakeUp ? ["Rattrapage" as const] : []),
      ...(isTest ? examLabels(fold(`${sheet.course} ${memo}`)) : []),
      ...(isMixed && !type ? ["CM-TD" as const] : []),
      ...(status.isRemote || isRemotePlace(sheet) || isRemoteMemo(sheet)
        ? ["À distance" as const]
        : []),
      ...(sheet.rooms.some((room) => ALONE_ROOM.test(cleanRoom(room)))
        ? ["En autonomie" as const]
        : []),
    ]),
    groups: readGroups(sheet, title),
    canceled,
    notes: withoutSameLinks(
      unique([
        status.note,
        typed.detail ?? "",
        isMemoSaid ? "" : memo,
        ...sheet.others,
        ...readContent(sheet.content),
        course.code ? `Code : ${course.code}` : "",
      ]).filter(Boolean),
    ),
  }
}

/**
 * For schools where "Cours" is the type of any class, languages and projects
 * included. In the others, next to "TD" and "TP", it means "CM".
 */
export const hyperplanningAnyCourseReader: SchoolReader = (event) => {
  const reading = hyperplanningReader(event)
  const isLecture = /^Mémo : CM\b/m.test(event.description)
  return reading.type === EventType.CM &&
    !isLecture &&
    /^Type : Cours\.?$/m.test(event.description)
    ? { ...reading, type: EventType.CLASS }
    : reading
}
