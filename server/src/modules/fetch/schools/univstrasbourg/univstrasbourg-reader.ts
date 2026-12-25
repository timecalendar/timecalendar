import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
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

/*
 * Two exports of the same ADE timetable. The application of the university
 * labels its lines ("Filières : ", "Intervenants : ", "Matières : "). The plain
 * ADE export writes one value per line, without a label: the remarks of the
 * office, the groups, then the teachers and the courses.
 */

const LABELLED = /^(Filières|Intervenants|Matières) : (.*)$/
// "Porte Folio" is an account for the slots of the portfolio.
const NOBODY = /^(?:intervenant non défini|porte folio|z\..*)$/i

const wordsOf = (text: string) =>
  fold(text)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
const keyOf = (text: string) => wordsOf(text).join(" ")

// --- Teachers of the plain export: "Dupont Marie", "D'Aubry Le Goff Paul" ---

const NAME_WORD = new RegExp(
  `^(?:[${CAPITALS}]['’])?[${CAPITALS}][${SMALLS}]*(?:(?:--?|['’])[${CAPITALS}]?[${SMALLS}]+)*$`,
)
const NOT_A_NAME = new Set(
  (
    "mention licence master groupe grp gp gr option parcours majeure mineure tutorat tutorats classe prepa promo semestre visitants doctorants divers " +
    "programmation examen examens exam eval evaluation oral oraux soutenance soutenances preparation presentation presentations reunion evenement presence " +
    "obligatoire mandatory student students chapter girls portfolio parc musee museum batiment campus salle amphi testament ski genetique biologie chimie " +
    "physique anglais allemand espagnol italien francais debutant intermediaire avance droit economie politique politiques administratif fonctionnelle " +
    "finance gestion module cours projet projets stage stages atelier visite sante theorie pratique web"
  ).split(" "),
)
const CIVIL_NAME = new RegExp(
  `^(?:Dr|Pr|M\\.|Mr|Mme|Monsieur|Madame)\\.? (?:[${CAPITALS}][${CAPITALS}${SMALLS}'’-]+ ?){1,3}$`,
)

const isTeacher = (line: string, titleWords: Set<string>) => {
  if (line.length > 60) return false
  if (CIVIL_NAME.test(line)) return true
  const words = line.split(" ")
  if (words.length < 2 || words.length > 7) return false
  if (!words.every((word) => NAME_WORD.test(word))) return false
  if (words.filter((word) => word.length > 1).length < 2) return false
  const parts = wordsOf(line)
  return (
    !parts.some((word) => NOT_A_NAME.has(word)) &&
    // "Histoire Ancienne" is the course.
    !parts.every((word) => titleWords.has(word))
  )
}

/** The two exports can write one person in the two orders. */
const uniquePeople = (names: string[]) => {
  const keys = names.map((name) => wordsOf(name).sort().join(" "))
  return names.filter((_, index) => keys.lastIndexOf(keys[index]) === index)
}

// --- Type ---

const TYPE_WORD =
  /(?<![A-Za-zÀ-ÿ&])(CM ?[/+] ?TD|CM|TD|TP)(?=[A-H]?(?:\d|[^A-Za-zÀ-ÿ&]|$))/
const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}
// CI is a "cours intégré", a lecture and its exercises. Not CI1 or CI2, which
// are levels of chemistry.
const INTEGRATED = /^CI(?=[ :-])|^UE ?[\d.]+ CI |[ -]CI$|\(CI\)$/
const PROJECT =
  /(?<![A-Za-zÀ-ÿ])(?:PTUT|SA[EÉé])(?![A-Za-zÀ-ÿ])|^projets? (?:tut|de fin)|^projets?$/i

const anyOf = (patterns: RegExp[]) =>
  new RegExp(patterns.map((pattern) => pattern.source).join("|"))

const EXAM_WORDS = anyOf([
  /(?<![a-z])exam(?:en)?s?(?![a-z])(?! (?:neuro|clini))/,
  /(?<![a-z])(?<!temps )partiels?(?![a-z])(?! temps)/,
  /(?<![a-z])epreuves?(?![a-z])(?! subies)/,
  /(?<![a-z])subst(?:itut(?:ions?|°))?(?![a-z])/,
  /(?<![a-z])(?:tp|seance|evaluation|exercices?|developpements?) notee?s?(?![a-z])/,
  /(?<![a-z])(?:qcm|ctrl|galops?)(?![a-z])/,
  /(?<![a-z])(?:tiers[ -]?temps|1\/3 ?t(?:em)?ps)/,
  /(?<![a-z])controles? (?:n°? ?)?(?:\d|continu|intermediaire|terminal|final|ecrit|convoque|non convoque|ue )/,
  /[-:] controle$/,
  /evaluation (?:continue|des connaissances)/,
  /^session ?2(?![a-z\d])/,
  /(?<![a-z])edn (?:1ere|2eme) session/,
  /(?<![a-z])ecos (?:facultaires|nationaux)/,
])
// In lower case, these are ordinary words or initials.
const EXAM_CAPITALS = anyOf([
  /^(?:\([^)]{1,30}\) )?CC(?=[\d(\s_:-]|$)/,
  /[-_:)] ?CC\d?(?=$| )| \(CC\)$/,
  /(?<![A-Za-z])(?<!IC-|Groupe )CC ?(?:N° ?)?\d(?!\w)/,
  /(?:^|\] |tiers-temps )CT(?= )| - CT(?:$| )|[A-Za-zÉ] CT$/,
  /(?<![A-Za-zÀ-ÿ])CONTR[OÔ]LE(?! (?:D|INTERNE|QUALIT|OPTIMAL))(?![A-Z])/,
  /(?:^|[ _-])(?:EVALUATION|EVAL)(?=$| )/,
  /^DST? | DS$/,
])
const AROUND_AN_EXAM =
  /corrections?|corriges?|consultations?|(?<![a-z])copies(?![a-z])|prepa|(?<![a-z])pre-jury|retour|revisions?|cadrage|resultats?|pas (?:de tp note|d'examen)|reunions?|presentations?|reflexion|methodologie (?:de l'?)?epreuve|(?<![a-z])infos?(?![a-z])/

const indexOf = (text: string, pattern: RegExp) =>
  pattern.exec(text)?.index ?? Infinity

/** "Correction du CC1" is a class, "CC1 et correction" is a test. */
const isExam = (title: string) => {
  const folded = fold(title)
  const exam = Math.min(
    indexOf(folded, EXAM_WORDS),
    indexOf(title, EXAM_CAPITALS),
  )
  return !/soutenance/.test(folded) && exam < indexOf(folded, AROUND_AN_EXAM)
}
/** "Examens", "Epreuve de 2 h": a whole period, or the slot of one test. */
const WITHOUT_COURSE =
  /^(?:(?:examens?|exam|epreuves?|ecrite?s?|ora(?:l|ux)|partiels?|controles?|sessions?|substitutions?|rattrapages?|semestres?|tiers|temps|tps|de|des|du|et|h|min|gp|gr|groupe|promo|\d+(?:h|min|a|er|ere|e|eme)?|[slm]\d+)(?: |$))+$/

const isSlotOfATest = (event: FetcherCalendarEvent) =>
  event.end.getTime() - event.start.getTime() <= 6 * 3_600_000

const THIRD_TIME = /tiers[ -]?temps|1\/3 ?t(?:em)?ps/
const SECOND_CHANCE = /(?<![a-z])subst(?:itut|\.| )|^session ?2/

const readLabels = (title: string): ReadingLabel[] => {
  const folded = fold(title)
  return [
    ...(/soutenance/.test(folded) ? ["Soutenance" as const] : []),
    ...(/(?<![a-z])rattrap/.test(folded) ? ["Rattrapage" as const] : []),
  ]
}

const readExamLabels = (title: string): ReadingLabel[] => {
  const folded = fold(title)
  return [
    ...(/(?<![a-z])ora(?:l|ux)(?![a-z])/.test(folded) ? ["Oral" as const] : []),
    ...(SECOND_CHANCE.test(folded) ? ["Rattrapage" as const] : []),
    ...(THIRD_TIME.test(folded) ? ["Tiers temps" as const] : []),
  ]
}

interface Kind {
  type: EventType
  /** The word of the title that says it. */
  word?: string
  labels: ReadingLabel[]
}

const readTypeWord = (text: string): Kind | null => {
  const word = TYPE_WORD.exec(text)?.[1]
  if (!word) return null
  return word in TYPES
    ? { type: TYPES[word], word, labels: [] }
    : { type: EventType.CLASS, word, labels: ["CM-TD"] }
}

/**
 * "CM AK L2 DROIT", "TD-SIRIS 1A": the groups of the law faculty and of the
 * masters of computer science exist once per type. "TD3" is a group of any
 * class.
 */
const TYPED_GROUP = /^(?:(CM)[ -]|(TD|TP)-)[A-Z]/
const OTHER_GROUP = /^(?:CM|TD|TP)(?![A-Za-z])/
/** The whole year is there, but it is not a lecture. */
const NOT_A_LECTURE =
  /^sir(?![a-z])|projet|proj\.|reunion|forum|stage|seminaire|travail|revisions?|bilan|correction|presentation|soutenance|sout\./

const typeOfGroups = (groups: string[], title: string) => {
  const types = unique(
    groups.map((group) => {
      const type = TYPED_GROUP.exec(group)
      return type?.[1] ?? type?.[2] ?? (OTHER_GROUP.test(group) ? "?" : "")
    }),
  ).filter(Boolean)
  return types.length === 1 && !NOT_A_LECTURE.test(fold(title))
    ? TYPES[types[0]]
    : undefined
}

const readKind = (
  title: string,
  read: Lines,
  event: FetcherCalendarEvent,
): Kind => {
  if (
    (read.exam && !/soutenance/i.test(title)) ||
    (isExam(title) &&
      (!WITHOUT_COURSE.test(keyOf(title)) || isSlotOfATest(event)))
  )
    return { type: EventType.EXAM, labels: readExamLabels(title) }
  const labels = readLabels(title)
  // "Droit pénal (TD)" in a lecture hall is the lecture of a course that has
  // tutorials. In another room the word can mean both.
  if (title.endsWith("(TD)"))
    return /amphi/i.test(event.location) ||
      typeOfGroups(read.groups, title) === EventType.CM
      ? { type: EventType.CM, word: "TD", labels }
      : { type: EventType.CLASS, labels }
  const kind = readTypeWord(title)
  if (kind) return { ...kind, labels: [...kind.labels, ...labels] }
  if (INTEGRATED.test(title))
    return { type: EventType.CLASS, word: "CI", labels: ["CM-TD", ...labels] }
  if (PROJECT.test(title)) return { type: EventType.PROJECT, labels }
  const types = unique(read.subjects.map((name) => readTypeWord(name)?.type))
  return {
    type:
      (types.length === 1 && types[0]) ||
      typeOfGroups(read.groups, title) ||
      EventType.CLASS,
    labels,
  }
}

// --- Title ---

const LAST_WORDS = new RegExp(
  `(?: ?- ?| )([${CAPITALS}][${CAPITALS}${SMALLS}'’-]{2,})$`,
)

/** "Addictologie - DUPONT", when Dupont is the teacher of the class. */
const removeTeacher = (title: string, teachers: string[]) => {
  if (teachers.length === 0) return title
  const last = LAST_WORDS.exec(title)
  if (!last) return title
  const name = `${fold(last[1])} `
  return teachers.some((teacher) => `${fold(teacher)} `.startsWith(name))
    ? title.slice(0, last.index)
    : title
}

const GROUP_END =
  /(?<!\+ ?)[ _-]*(?:\((?:Gr|Gp|Groupe)\.? ?([A-Z]?\d{0,2})\)|[ _-](?:(?:Gr|Gp|Groupe|G[Rr][Pp]|G[Pp][Ee])\.? ?([A-Z]\d{0,2}|\d{1,2})|G ?(\d{1,2})))$/

interface CleanTitle {
  title: string
  groups: string[]
  /** "TD3": the third class, or the third group. The school does not say. */
  numbers: string[]
}

const AROUND = Object.fromEntries(
  ["CM", "TD", "TP", "CI"].map((word) => [
    word,
    {
      start: new RegExp(
        `^(UE ?[\\d.]+[a-z]?[ -]+)?${word}(?: ?- |[ _:]+|: ?)(?=[^\\d\\s(]{3})`,
      ),
      end: new RegExp(`(?:[ _/-]+${word}(\\d{0,2})| ?\\(${word}\\))$`),
    },
  ]),
)

const cleanTitle = (
  title: string,
  word: string,
  teachers: string[],
): CleanTitle => {
  const around = AROUND[word]
  const groups: string[] = []
  const numbers: string[] = []
  if (!around) return { title, groups, numbers }
  let clean = title.replace(around.start, "$1")
  for (let round = 0; round < 3; round += 1) {
    clean = removeTeacher(clean, teachers)
      .replace(around.end, (_, number?: string) => {
        if (number) numbers.push(`${word}${number}`)
        return ""
      })
      .replace(GROUP_END, (_, ...found: (string | undefined)[]) => {
        groups.push(`Groupe ${found.slice(0, 3).find(Boolean) ?? ""}`)
        return ""
      })
      .trim()
  }
  return { title: clean, groups, numbers }
}

/** "TP avancés", "TP base SPI": the type is a part of the name. */
const PART_OF_THE_NAME = /^T[DP] (?:avancée?s?|bases?|avec|auto\w*) /

/** "Semaine de TP" needs its last word. */
const IS_CUT = / (?:de|du|des|et|en|le|la|les|aux?|pour|avec)$/

const hasAName = (title: string) =>
  !IS_CUT.test(title) &&
  /[A-Za-zÀ-ÿ]{4}|^[A-ZÀ-Þ]{3}/.test(title.replace(/ILLKIRCH/g, ""))

/** Medicine writes "B17 - CM4", and the subject on another line. */
const LESSON_NUMBER = /^([A-D]\d{1,2}) - (?:(?:CM|TD|TP) ?)?\d{1,2}[A-Z]?$/

const readTitle = (
  title: string,
  kind: Kind,
  subjects: string[],
  teachers: string[],
): CleanTitle => {
  const kept: CleanTitle = { title, groups: [], numbers: [] }
  const lesson = LESSON_NUMBER.exec(title)
  if (lesson && subjects.length === 1 && subjects[0].length <= 90)
    return { ...kept, title: `${lesson[1]} - ${subjects[0]}` }
  // Two tests of one course differ by one word: their titles stay.
  if (
    !kind.word ||
    kind.type === EventType.EXAM ||
    PART_OF_THE_NAME.test(title)
  )
    return kept
  const clean = cleanTitle(title, kind.word, teachers)
  return hasAName(clean.title) ? clean : kept
}

// --- Location ---

const CAMPUSES: Record<string, string> = {
  ESP: "Esplanade",
  AFO: "Forêt-Noire",
  CRO: "Cronenbourg",
  ILL: "Illkirch",
  HIS: "Campus historique",
  HOP: "Hôpital civil",
  MEI: "Meinau",
  SCH: "Schiltigheim",
  MAN: "Manufacture des tabacs",
  COL: "Colmar",
  HAG: "Haguenau",
  ARG: "Rue de l'Argonne",
  SEL: "Sélestat",
}
/** "A003 (ESP  -CAMPUS ESPLANADE, ATRIUM, SALLES)": campus, building, family. */
const PLACE =
  /^(.*?) ?\(([A-Z]{3} {0,2}-[^,]*|Salles Exterieures|MOBILISATION[^,]*), (.*)\)$/
const NOT_A_BUILDING = /^(?:salles?|amphi|divers|autres|gymnases?|sfc)(?: |$)/i
const NO_ROOM = /^salle non définie(?: \(\))?$/i
const REMOTE_ROOM = /^(?:salle en distanciel|visio-?conférence)(?: \(.*)?$/i

const PART_OF_A_BUILDING = /\bBAT \d|^(?:PAVILLON|FORUM|INSTITUT) /

const readAddress = (place: string, details: string) => {
  const parts = details.split(", ")
  if (place.startsWith("MOBILISATION")) return ""
  if (place === "Salles Exterieures")
    return parts.slice(1).find((part) => !NOT_A_BUILDING.test(part)) ?? ""
  const building = parts.find((part) => PART_OF_A_BUILDING.test(part))
  return [building ?? parts[0], CAMPUSES[place.slice(0, 3)]]
    .filter((part) => part && !NOT_A_BUILDING.test(part))
    .join(", ")
}

/** "C13, C14 (MATH-EOST, Esplanade)": one address for its rooms. */
const readLocation = (location: string) => {
  const isDetailed = location.split(";").some((room) => PLACE.test(room.trim()))
  const byAddress = new Map<string, string[]>()
  for (const raw of location.split(isDetailed ? ";" : ",").map(squeeze)) {
    if (!raw || NO_ROOM.test(raw)) continue
    const place = REMOTE_ROOM.test(raw) ? null : PLACE.exec(raw)
    const room = REMOTE_ROOM.test(raw) ? "À distance" : place?.[1] || raw
    const address = place ? readAddress(place[2], place[3]) : ""
    byAddress.set(address, [
      ...(byAddress.get(address) ?? []),
      room.replace(/^\.(?=\S)/, "").replace(/ \(\)$/, ""),
    ])
  }
  return [...byAddress]
    .map(([address, rooms]) => {
      const names = unique(rooms).join(", ")
      return address ? `${names} (${address})` : names
    })
    .join(", ")
}

// --- Lines of the plain export ---

const CANCELED =
  /^(?:(?:le )?(?:cours|seance|tp|td|cm) )?(?:est )?annul(?:ee?|er|ation)(?![a-z])(?! mais)|^(?:cours |seance )?reporte?e?(?= au| a| le|\.|$)|^(?:seance|cours) du .{4,12} annulee?/

/** A cancellation can name the day of another class: "Annulé le 06/10". */
const isCanceled = (line: string, start: Date) => {
  const text = fold(line)
  if (!CANCELED.test(text)) return false
  const day = `${start.getUTCDate()}/${start.getUTCMonth() + 1}`
  const dates = [...text.matchAll(/(\d{1,2})[/.](\d{1,2})(?!\d)/g)].map(
    ([, date, month]) => `${Number(date)}/${Number(month)}`,
  )
  const newDay = /(?:report|replac)/.test(text)
  if (dates.length === 0) return true
  return newDay ? !dates.includes(day) : dates.includes(day)
}

const REMARK =
  /(?<![a-z])(?:annul|report|replace|deplace|distanciel|visio|obligatoire|mandatory|merci|convocation|appel|apporter|venir|rdv|rendez-vous|tiers[ -]temps|1\/3 temps|amenagement|remplace|attention|repartition|debut|heure|duree)|https?:|[?!|]|^(?:batiment|salle|amphi) /
const GROUP_SHAPE = anyOf([
  /^[LMAP]\d|^\d ?[A-Z]{1,6}(?:$|[ ._*-])/,
  /^(?:BUT|CPGE|CPES|DU|D\.U\.|D[ES]S?|DF[AG]S\w*|SdM|MIP|SDV|PSY)(?:$|[ \d-])/,
  /^(?:Mention|Master|MASTER|LICENCE|Licence|Promo|Semestre|Option|Parcours|PARCOURS|Mag|Groupe|Gr)(?:$|[ .\d])/,
  /^_?[Dd]ivers|^G ?[A-Z\d]{1,2}(?:$|[ -])/,
  // "TD3/S4", "TDG3", "CM AK DROIT 3". Not "TD1 La relation de soin".
  /^(?:TD|TP|CM|CI)(?!\d* (?:- )?[A-ZÀ-Þ]?[a-zß-ÿ])(?:$|[ _*/-]?[A-Z]{0,4}\d|[ _*/-][A-Z]{2})/,
  // "SV-42a", "GB2 SAB S4". Not the topic "AN07 Les os du bras".
  /^[A-Z]{1,5}[ -]?\d{1,2}[a-z]?(?:$|[_*]| (?=[A-Z\d]{2}))|^[A-Z\d]{2,8}[_*]/,
])
/** The office can write it above a class: the class is a test that day. */
const EXAM_LINE =
  /^(?:contr[oô]le(?: continu)?(?: n°? ?\d)?|(?:tp|td) not[ée]|examens?)$/i
const COURSE_CODE =
  /^(?:[A-Z]{2,3}\d[A-Z0-9]{4,6}(?: ?- ?|$)|(?:CM|TD|TP)\d* UE ?\d|UE ?\d|[A-Z]{1,3}\d\d ?[:-] |\d{0,2}[A-Z]{1,4}\d+ ?:)|\d ECTS$/

interface Lines {
  teachers: string[]
  groups: string[]
  subjects: string[]
  notes: string[]
  canceled: boolean
  exam: boolean
}

const readPlainLines = (event: FetcherCalendarEvent): Lines => {
  const titleKey = keyOf(event.title)
  const titleWords = new Set(wordsOf(event.title))
  const read: Lines = {
    teachers: [],
    groups: [],
    subjects: [],
    notes: [],
    canceled: false,
    exam: false,
  }
  for (const line of linesOf(event.description)) {
    if (NOBODY.test(line) || !/[\p{L}\d]/u.test(line)) continue
    if (isCanceled(line, event.start)) read.canceled = true
    if (EXAM_LINE.test(line)) read.exam = true
    else if (line.length > 100 || REMARK.test(fold(line))) read.notes.push(line)
    else if (isTeacher(line, titleWords)) read.teachers.push(line)
    else if (COURSE_CODE.test(line)) read.subjects.push(line)
    else if (GROUP_SHAPE.test(line)) read.groups.push(line)
    else if (titleKey && keyOf(line).includes(titleKey))
      read.subjects.push(line)
    else read.notes.push(line)
  }
  return read
}

// A comma followed by a space belongs to the name of a group.
const splitList = (text: string) =>
  text
    .split(/,(?! )/)
    .map(squeeze)
    .filter(Boolean)

const readLabelledLines = (lines: string[]): Lines => {
  const valuesOf = (label: string) =>
    lines
      .filter((line) => line.startsWith(`${label} : `))
      .flatMap((line) => splitList(line.slice(label.length + 3)))
  return {
    teachers: valuesOf("Intervenants").filter((name) => !NOBODY.test(name)),
    groups: valuesOf("Filières"),
    subjects: valuesOf("Matières"),
    notes: lines.filter((line) => !LABELLED.test(line)),
    canceled: false,
    exam: false,
  }
}

/** "EG16EM12- CM Jeux (L3S5)" gives "Jeux". */
const cleanSubject = (subject: string) =>
  subject
    .replace(/^[A-Z]{2,3}\d[A-Z0-9]{4,6}(?: ?- ?|$)/, "")
    .replace(/^(?:CM|TD|TP) (?:- )?(?=\S{2})/, "")
    .replace(/ ?\((?:[LM]\dS\d|CM|TD|TP)\)/g, "")
    .trim()

/** Not a module: a skill of the BUT ("Exprimer R"), a semester, a code. */
const NOT_A_NOTE =
  /^(?:[A-Z][a-zé]+ [RS]|Multi-competences|UE ?\d+|[\d.]* ?SEMESTRE \d.{0,7})$/
const REMOTE = /^(?:en )?(?:distanciel|visio(?:-?conf[eé]rence)?)$/i
/** "Software engineering TP4A", "TD - G4 - Latin", "Groupe 7+8A". */
const GROUP_OF_A_SUBJECT =
  /(?<![A-Za-zÀ-ÿ\d])(?:T[DP] ?\d{1,2}[AB]?|(?:Groupe|Gr\.?|Gp|G) ?(?:\d{1,2}[A-Za-z]?|[A-Z])(?: ?\+ ?\d{1,2}[A-Z]?)*)(?![A-Za-zÀ-ÿ\d])/i
/** The words that a title must have to say as much as a note. */
const stemsOf = (text: string) =>
  wordsOf(text)
    .filter(
      (word) =>
        /^[a-z]{3,}$|^[a-z]+\d+[a-z]{2}|^[a-z]{3,}\d/.test(word) &&
        !/^(?:des|les|aux|pour|avec)$/.test(word),
    )
    .map((word) => word.replace(/(?:es|s|e)$/, ""))

/** "TD1", "Gr.11B", "TP1 A" and "G A" give "1", "11b", "1a" and "a". */
const numbersOf = (text: string) =>
  wordsOf(text.replace(/(\d) (?=[A-Z](?![A-Za-zÀ-ÿ\d]))/g, "$1"))
    .filter((word) => !/^[lms]\d$/.test(word))
    .map((word) => word.replace(/^[a-z]+(?=\d)/, ""))
    .filter((word) => /^(?:\d+[a-z]?|[a-z])$/.test(word))

const TITLE_CANCELED =
  /^\W*(?:cours |s[ée]ance )?annul(?:[ée]e?|ation)(?![a-zà-ÿ])[\s:–-]*|[\s:–-]+\(?(?:cours |s[ée]ance )?annul(?:[ée]e?|ation)\)?\W*$/i

export const univstrasbourgReader: SchoolReader = (event): Reading => {
  const lines = linesOf(event.description)
  const read = lines.some((line) => LABELLED.test(line))
    ? readLabelledLines(lines)
    : readPlainLines(event)
  const subjects = unique(read.subjects.map(cleanSubject)).filter(Boolean)

  const written = squeeze(event.title)
  const isCanceledInTitle = TITLE_CANCELED.test(written)
  const title = written.replace(TITLE_CANCELED, "") || written
  const kind = readKind(title, read, event)
  const clean = readTitle(title, kind, subjects, read.teachers)
  const shown = keyOf(`${title} ${clean.title}`)
  const shownStems = new Set(stemsOf(shown))
  const knownGroups = ` ${keyOf(read.groups.join(" "))} `

  const knownNumbers = new Set(
    [...read.groups, title]
      .flatMap((text) => numbersOf(text))
      .flatMap((number) => [number, number.replace(/(?<=\d)[a-z]$/, "")]),
  )

  const groupsOfSubjects: string[] = []
  const notes = [...read.notes, ...subjects].filter((note) => {
    if (NOT_A_NOTE.test(note) || REMOTE.test(note)) return false
    const key = keyOf(note)
    if (shown.includes(key)) return false
    // "SAé 3.6" and "SAé3-6".
    if (
      key.length > 4 &&
      shown.replace(/ /g, "").includes(key.replace(/ /g, ""))
    )
      return false
    const group = GROUP_OF_A_SUBJECT.exec(note)?.[0]
    const stems = stemsOf(group ? note.replace(group, "") : note)
    if (stems.length === 0 ? !group : stems.some((s) => !shownStems.has(s)))
      return true
    if (group && numbersOf(group).some((number) => !knownNumbers.has(number)))
      groupsOfSubjects.push(group)
    return false
  })

  return {
    title: clean.title,
    location: readLocation(event.location),
    teachers: uniquePeople(read.teachers),
    type: kind.type,
    labels: [
      ...kind.labels,
      ...(/distanciel|visio-?conf/i.test(event.location) ||
      read.notes.some((note) => REMOTE.test(note))
        ? ["À distance" as const]
        : []),
    ],
    groups: [
      ...read.groups
        // "*M2 EPS" is a mark of the office, "." a line left empty.
        .map((group) => group.replace(/^[.*]+/, ""))
        .filter((group) => group && !/d[eé]coupage par /i.test(group)),
      ...clean.groups.filter((group) => {
        const name = wordsOf(group).pop() ?? ""
        return !knownGroups.includes(`${name} `)
      }),
      ...groupsOfSubjects,
    ],
    canceled: read.canceled || isCanceledInTitle,
    notes: unique([
      ...clean.numbers.filter(
        (number) => !knownGroups.includes(` ${fold(number)} `),
      ),
      ...notes,
    ]),
  }
}
