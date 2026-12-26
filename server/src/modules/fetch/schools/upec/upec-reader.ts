import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import {
  CAPITALS,
  fold,
  linesOf,
  SMALLS,
  squeeze,
  unique,
} from "modules/fetch/readers/text"

/*
 * ADE writes one fact per line: notes typed by hand, groups, teachers as
 * "Dupont Marie", the department, then the date of the export. Every faculty
 * types the title its own way.
 */

const HOUR = 60 * 60 * 1000

// People

const NAME_WORD = new RegExp(
  `^[${CAPITALS}](?:['’][${CAPITALS}])?[${SMALLS}]+(?:(?:--?|['’])[${CAPITALS}${SMALLS}][${SMALLS}]*)*$`,
)
const CAPITALS_WORD = new RegExp(`^[${CAPITALS}][${CAPITALS}'’-]+$`)
const INITIAL = new RegExp(`^[${CAPITALS}][${SMALLS}]?(?:-?[${CAPITALS}])?\\.$`)
const CIVILITY = /^(?:M\.|Mr\.?|Mme\.?|Monsieur|Madame)(?=\s|[A-Z])\s*/
/** "P.Martin" and "J-P.Martin". */
const GLUED_INITIAL = new RegExp(
  `^([${CAPITALS}](?:-[${CAPITALS}])?)\\.(?=[${CAPITALS}]['’${CAPITALS}${SMALLS}]{2})`,
)
const STAFF_ROLE =
  /\s(?:PEMF|CPD|CPC|IEN|\(vacataire\)|vacataire|\(surv\.?\))$/i

// Words that no name of a person has here: subjects, places and activities.
const NOT_A_NAME = new Set(
  (
    "groupe groupes gr td tp cm bat batiment salle amphi gymnase piscine stade halle parc campus lycee college musee maison palais mail " +
    "histoire geographie compta comptabilite financier financiere financiers financieres finance biologie bio sante chimie physique mecanique mecaniques mathematique mathematiques maths math " +
    "anglais espagnol allemand italien portugais chinois mandarin francais langue langues lansad parcours methodologie universitaire conducteur conducteurs travaux public publics droit prive economie macro micro option options " +
    "facilitation test devoir devoirs surveille repetition chorale stage stages memoire autonomie architecture otipm ies trouble neuro intervenant intervenante intervenants enseignant enseignante enseignants professeur professeurs tous toutes " +
    "master licence promo promotion conference reunion soutenance soutenances examen examens projet projets science sciences social sociale sociales sociologie gestion marketing management commerce communication informatique " +
    "distanciel visio cours seance atelier ateliers presentation revision revisions rattrapage rattrapages reserve reservee international moderne contemporaine ancienne medievale superieur superieure centre bibliotheque institut universite ecole formation erasmus " +
    "psychologie philosophie education motricite sport football natation environnement terre vie creation numerique web data analyst business banque patrimoine risque risques assurance assurances immobilier notarial travail entreprise entreprises alternance alternant alternants apprenti apprentis initiale continue " +
    "temps libre pause dejeuner forum salon journee semaine vacances ferie systeme blesses traduction preparation dst surveillant surveillante restitution journal instructeur educateur convention citoyenne etudiant etudiante etudiants appareil remise rapport voyage activite activites redaction based therapy entrainement " +
    "les avec et pour sans sur des vs bureau jury classe partiel partielle partielles bilan cinedoc edulab eprel zoom teams moodle bullet macrame pratique pratiques politique politiques culture cultures culturelle culturelles theorie general generale module optique analyse statistique statistiques juridique professionnel professionnelle " +
    "service services departement pole ue sae portfolio tutorat accueil rentree visite sortie seminaire workshop examinateur diplome fac faculte site hall plateau terrain cinema theatre"
  ).split(" "),
)

const CAPITALS_RUN = new RegExp(`[${CAPITALS}]{2,}`, "g")

const wordsOf = (name: string) =>
  fold(name)
    .split(/[^a-z]+/)
    .filter(Boolean)

const titleCase = (name: string) =>
  name.replace(CAPITALS_RUN, (word) => word[0] + word.slice(1).toLowerCase())

/** "Dupont Marie", "Dupont M.", and typed by hand "DUPONT Marie". */
const readName = (text: string): string | null => {
  const name = squeeze(
    text
      .replace(CIVILITY, "")
      .replace(STAFF_ROLE, "")
      .replace(GLUED_INITIAL, "$1. "),
  )
  if (/\d/.test(name) || name.length > 50) return null
  const words = name.split(" ")
  if (words.length < 2 || words.length > 6) return null

  const plain = words.filter((word) => NAME_WORD.test(word)).length
  const capitals = words.filter((word) => CAPITALS_WORD.test(word)).length
  const initials = words.filter((word) => INITIAL.test(word)).length
  if (plain + capitals + initials !== words.length) return null
  // Two words in capitals and nothing else is a label: "STADE PISTE".
  if (initials > 1 || plain + initials === 0) return null
  if (!words.some((word) => word.length > 2 && !INITIAL.test(word))) return null
  if (wordsOf(name).some((word) => NOT_A_NAME.has(word))) return null
  return titleCase(name)
}

/** "DUPONT Marie et MARTIN Paul". One doubtful part, and nobody is read. */
const readNames = (line: string): string[] => {
  const people = line.replace(/^(?:Cce|Intervenant(?:e|s|es)? ?:)\s+/i, "")
  const names = people.split(/\s+(?:et|\/|-|&)\s+/).map(readName)
  return names.every((name) => name !== null) ? names : []
}

const isKnown = (name: string, teachers: string[]) => {
  const known = new Set(teachers.flatMap(wordsOf))
  return wordsOf(name).some((word) => word.length > 2 && known.has(word))
}

// Lines of the description

const NOISE =
  /^(?:1\d{12}|\((?:Updated|Modifié le|Exported|Exporté le) ?:.*|~ ?à verrouiller par .*|¤ ?pas de salle pour .*|\S+ en attente|ok|(?:cours )?annulé|DS\.?|[[(]v[\])]|\d+ ?\/ ?amphi|test(?: (?:test|eep))+|\d{2,3}|[^\p{L}\d]+)$/iu
const NOBODY =
  /^(?:Enseignante?|EN|Intervenante?) (?:générique|non précisée?|extérieure?)(?:$|[ -])/i
const DEPARTMENT =
  /^(?:SESS|ECO|ERGO|STAPS|IAE|DROIT|SCIENCES|MTU|AEI-IPAG|INSPE|LLSH|UFR|UFR IEP|LETTRES - CMC)$/
/** "05 - CHIMIE" is a whole degree, and a group only when no other is there. */
const DEGREE = /^0\d ?- ?([A-Z].*)$/
const NOT_HELD =
  /^(?:(?:cours|séance|CM|TD|TP|CC|DS|DST|examen|partiel|gr[eè]ve|fermeture|blocage)[ /]*)?annul[ée]e?s?(?![\p{L}])|séances? (?:non réalisée|supprimée)/iu
const ONLINE_LINE =
  /^(?:\[(?:visio|hybride)\]|(?:(?:cours|s[ée]ance|en|passage) )*(?:a?synchrone|visio|distanciel|en ligne|à distance)(?![\p{L}]).*)$/iu
const ALONE = /^(?:travail en )?autonomie$/i

const GROUP_NAME = [
  "L ?[123](?=$|[ -])|M ?[12](?=$|[ .-]|F[AI] )|D[1-4](?=$| )|[12][A-D](?=$|_T[DP])|[A-D]-L[123]-|[A-D]$|[123](?:SEE|DN)",
  "0\\d_|GP ?\\d|GR [A-Z]|1/2 [Gg]roupe|demi-groupe",
  "BUT|GEII|GEA|GEMA|GPRH|GC\\dF?(?=$|[ _])|GC$|CG2P|LPCG|BS ?-|FA ?\\d|FI ?\\d|LEA|LMI|MCI|IES|MULTI|TSE|TC ?\\d|CS ?\\d",
  "C/TD L\\d|CM/TD [A-H]|CM L\\d|T[12]-|S[12]-|SP-|TP-|M1[1-9]$|M[IS] ?\\d?$|RPA|MEEDD|DSDEN",
  "T[DP] (?:[A-Z]\\d?i?(?=$| )|L\\d|FA|FI|S\\d|\\d)|T[DP]\\d$",
  "G(?:roupes?|ROUPES?)(?=$|[ -])|Promo |PROMO |PA Groupe|Licence|LICENCE|Master|MASTER|MAITRISE|MENTION|DU |Option|Parcours|Conducteurs|Chargé Affaires|GB_|Enseignements? optionnels?|Ens\\. Opt",
  // "Anglais L2", "Microéconomie L1", "ESPG M2", "B-Licences1-Semestre2"
  "[A-Z][\\p{L}' ]+ (?:- )?L[123]$|[A-Z]{3,5} M[12]$|[A-E]-Licences ?\\d-",
].join("|")
const GROUP = new RegExp(
  `^(?:-+ ?|\\.|[zZ]{1,2} |A )?(?:FA - )?(?:${GROUP_NAME})`,
  "u",
)
const NOTE_LIKE =
  /\d{1,2} ?h(?:\d\d)?(?![\p{L}])|séance|https?:|\bvoir\b|\bsalle\b|annul|rattrapage|[?!]/iu

// Exams

const EDGE = "(?:^|[^\\p{L}\\d])"
const END = "(?![\\p{L}])"
const AROUND_AN_EXAM =
  /consultation|(?<!p)r[ée]vis|pr[ée]pa|correction|corrig|entra[iî]nement|inscription|(?<!salle de )r[ée]union|remise|d[ée]p[oô]t|rendus?(?![\p{L}])|restitution|r[ée]sultat|cl[oô]ture|semaine d|(?:pas d|initiation à l)['’]examen/iu
const EXAM_TITLE = new RegExp(
  [
    `(?:${EDGE}|\\dh)(?:examens?|exams?|exm)(?:${END}|(?=\\d))(?! clinique)`,
    `${EDGE}(?:partiels?|qcm|dst)${END}`,
    `${EDGE}devoirs? (?:sur table|de rattrapage)${END}`,
    `${EDGE}(?:toeic|concours|[ée]preuves?) blancs?${END}`,
    `(?:^|[ _-])oraux${END}`,
    `${EDGE}[ée]preuves? (?:[ée]crite|orale)`,
    `${EDGE}contr[oô]les? (?:continus?|communs?|terminal|terminaux|final|qcm)${END}`,
    `(?:${EDGE}|^A\\d)rattrapages? contr[oô]les?${END}`,
    `(?<!['’\\p{L}\\d]|(?:et|les|sur|de|en|consignes) )[ée]val(?:uations?)?$`,
  ].join("|"),
  "iu",
)
// "L1 - DS" is Data Science, and "TD CC3" a course of communication.
const TEST_WORD = /(?:^|[ *_-])(?:DS(?:[a-d]| ?\d)?|CC ?\d?)(?=$|[ *_+/-])/
const NOT_A_TEST = /[LM]\d ?-? ?DS(?=$|[ -])|(?:CM|TD|TP) CC ?\d|DISTANCIEL CC$/
const DEFENCE = /soutenance/i
const EXAM_ROOM = /salle (?:d['’] ?)?examen/gi
/** "EXAMEN - M1 EA - Semestre 2": the exams of a year, without a course. */
const EXAMS_OF_A_PERIOD =
  /^\W*(?:(?:examens?|exams?|partiels?|session|semestre|en|de|du|et|eco|ea|fa|fi|[lm]?\d|s\d|lundi|mardi|mercredi|jeudi|vendredi|samedi|matin|apr[eè]s-midi|distanciel)(?![\p{L}\d])\W*)+$/iu
const LONGEST_EXAM = 6
const FINAL_EXAM = /^(?:- ?)?EX (?=\S)/
// The institute of technology: "UE1.2 Contrôle Physique". Elsewhere "contrôle"
// is a course.
const UNIT_TEST =
  /^(?:A\d ?)?UE ?\d\.\d (?:R\d\.[\w.]+ )?(?:TP )?Contrôle(?=[ _])(?! (?:de gestion|interne|moteur|budg|qualit|fiscal|technique (?:de la )?construction))/i
const EXAM_LINE =
  /^(?:EX|EXAMENS?|DST|D\.S\.?|Partiels?|Contr[oô]le continu|CC|CT|[ée]valuations?)(?= en |$)|^CC L\d|^Examens? (?:de \d|final|r[ée]gime|L\d$)/i

const isExam = (event: FetcherCalendarEvent, lines: string[]) => {
  const hours = event.allDay
    ? 24
    : (event.end.getTime() - event.start.getTime()) / HOUR
  // Eight hours a day: the weeks of exams, not one exam.
  if (hours >= 8) return false
  const title = squeeze(event.title.replace(EXAM_ROOM, " "))
  if (DEFENCE.test(title) || AROUND_AN_EXAM.test(title)) return false
  if (EXAMS_OF_A_PERIOD.test(title)) return hours <= LONGEST_EXAM
  return (
    EXAM_TITLE.test(title) ||
    (TEST_WORD.test(title) && !NOT_A_TEST.test(title)) ||
    FINAL_EXAM.test(title) ||
    UNIT_TEST.test(title) ||
    lines.some((line) => EXAM_LINE.test(line))
  )
}

// Kinds of class

const kindIn = (kind: string) =>
  new RegExp(
    `(?:^|[^\\p{L}\\d])C?${kind}(?=[A-H]?\\d{0,2}(?![\\p{L}\\d]))`,
    "u",
  )
const LECTURE = /(?:^|[^\p{L}\d])CM(?=\d{0,2}(?![\p{L}\d]))(?![12](?!\d))/u
const TUTORIAL = kindIn("TD")
const PRACTICE = kindIn("TP")
const LECTURE_AND_TUTORIAL = /(?:^|[^\p{L}\d])(?:C\/TD|CTD)(?![\p{L}])/u
const PROJECT =
  /(?:^|[^\p{L}])(?:SA[ÉEée]S?|PTUT|PFE|projets? (?:tut|transverse))/iu
const TYPE_LINES: Record<string, string> = {
  CM: "CM",
  TD: "TD",
  TP: "TP",
  "CM et TD": "CM TD",
}

const readKind = (
  title: string,
  lines: string[],
): { type: EventType; label?: ReadingLabel } => {
  // "Gr B (TD 02 - 03 - 04)" is a lecture for three groups.
  const outside = title
    .replace(/\((?:TD|CM) ?\d[^)]*\)/g, " ")
    .replace(/\s(?:cm|td|tp)$/, (kind) => kind.toUpperCase())
  for (const text of [
    outside,
    ...lines.map((line) => TYPE_LINES[line] ?? ""),
  ]) {
    const both = LECTURE_AND_TUTORIAL.test(text)
    const cm = both || LECTURE.test(text)
    const td = both || TUTORIAL.test(text)
    const tp = PRACTICE.test(text)
    if (cm && td) return { type: EventType.CLASS, label: "CM-TD" }
    if (cm && tp) return { type: EventType.CLASS, label: "CM-TP" }
    if (td && tp) return { type: EventType.CLASS, label: "TD-TP" }
    if (cm) return { type: EventType.CM }
    if (td) return { type: EventType.TD }
    if (tp) return { type: EventType.TP }
  }
  return { type: PROJECT.test(title) ? EventType.PROJECT : EventType.CLASS }
}

// Titles

const PLANNER_MARKS = /^[\s*_–-]+|[\s*+–_-]+$/g
const ONLINE_MARK =
  /\s*-?\s*\(\s*(?:en )?dist[ae]nciel\s*\)|\s(?:CM|TD|TP) en ligne$/i
const CODES = [
  /^(?:Ecue|ECUE) {0,2}\d+(?:\.\d+)*(?: bis| ter)?(?![\d.])[\s:‐–-]*/,
  /^EC ?\d+(?:\.\d+)*(?![\d.])[\s:‐–-]*/,
  /^S\d ?- ?\d\.\d(?!\d)[\s.:‐–-]*/,
  /^(?:A\d ?)?UE ?\d+(?:\.\d+)*(?![\d.])[\s:_‐–-]*/,
  /^(?:Ressource )?R\d[.-](?:[A-Z\d]{2,5}\.?)?\d{2}(?:\.\d{2})*(?![\d.]|-\d)[\s:_‐–-]*/,
  /^R\d{3}[A-Z]?(?=[\s-])(?: \([A-Z]{1,3}\))?[\s:‐–-]*/,
  /^\d{3} ?[‐–-]\s*|^\d{3} (?=[A-ZÀ-Þ][a-zà-ÿ]{2})/,
  /^\d{1,2}\.\d (?=[A-ZÀ-Þ][a-zà-ÿ])/,
  /^T[DP] R\d [A-Z\d]{2,4}\.\d{2}\s+/,
]
const LEADING_KIND =
  /^(?:(?:CM\/TD|TP\/TD|C\/TD|CTP|CM|TD|TP)[\s_-]+(?:de (?=[A-ZÀ-Þ]))?){1,2}(?=[^\s(]{3})/
const TRAILING_KIND =
  /(?:\s*[‐–-]\s*|\s+|_)(?:1\/2 )?\(?(?:CM\/TD|C\/TD|CM|TD|TP)(?:\s?0?\d{1,2}|\s?[A-D]\d?)?\)?$|\s(?:cm|td|tp)$/
const TRAILING_GROUP =
  /(?:\s*[‐–-]\s*|\s+)(?:(?:CM )?1\/2 )?(?:(?:[Gg]roupe|[Gg]pe|[Gg][Rr]?\.?|GP) ?(?:\d{1,2}[a-z]?|[A-H])|EE ?\d|Div\. [A-D])(?:(?:\s?[-+&/]\s?|\set\s)(?:(?:[Gg]roupe |G ?)\d{1,2}|Div\. [A-D]))*$/
const TRAILING_SEMESTER =
  /\s*\((?:UE ?\d+|S\d)\)(?: S\d)?$|(?<=[a-zà-ÿ])_S[1-6](?:_[A-D])?$/

/** A course name, not the initials of one: "GE3", "OML2". */
const REAL_NAME = /[A-Za-zÀ-ÿ][a-zà-ÿ]{3}|[A-ZÀ-Þ]{6}/

const lettersOf = (text: string) => text.replace(/[^\p{L}]/gu, "").length

const strip = (
  title: string,
  pattern: RegExp,
  isEnough: (t: string) => boolean,
) => {
  const rest = title.replace(pattern, "")
  return rest !== title && isEnough(rest) ? rest : title
}

/** "Maths MD": the initials of Dupont Marie. */
const withoutInitials = (title: string, teachers: string[]) => {
  const initials = /\s([A-Z]{2,3})$/.exec(title)?.[1]
  if (!initials) return title
  const isTeacher = teachers.some((teacher) => {
    const letters = wordsOf(teacher)
      .map((word) => word[0].toUpperCase())
      .join("")
    return (
      letters.length === initials.length &&
      (letters + letters).includes(initials)
    )
  })
  return isTeacher ? title.slice(0, -initials.length) : title
}

/** "D. Dupont", "DUPONT Marie" and "Marie DUPONT", not "Marie Dupont". */
const TYPED_NAME =
  /^[A-Z](?:-[A-Z])?\. |^[A-ZÀ-Þ'’-]{3,} |^[A-ZÀ-Þ][a-zà-ÿ]+ [A-ZÀ-Þ-]{4,}$/

/**
 * Economics and Law end the title with the teacher: "- TD 04 (Mme DUPONT)",
 * "- D. Dupont". Anything else after a dash is part of the name of the class.
 */
const takeTeachers = (title: string, teachers: string[]) => {
  const start = Math.max(
    title.lastIndexOf(" - ") + 1,
    title.lastIndexOf("(") + 1,
    title.search(/\s(?:M\.|Mr\.?|Mme)\s(?!.*\s(?:M\.|Mr\.?|Mme)\s)/) + 1,
  )
  const none = { title, found: [] as string[] }
  if (start < 4) return none
  const parts = title
    .slice(start)
    .replace(/^[\s-]+|\)$/g, "")
    .split(/\s*(?:&|\set\s|\/)\s*/)
    .map((part) => squeeze(part).replace(GLUED_INITIAL, "$1. "))
  const rest = title.slice(0, start).replace(/[\s(‐–-]+$/, "")

  const known = new Set(teachers.flatMap(wordsOf))
  const areKnown = parts.every((part) => {
    const words = wordsOf(part.replace(CIVILITY, "")).filter(
      (word) => word.length > 1,
    )
    return words.length > 0 && words.every((word) => known.has(word))
  })
  if (/\s(?:avec|et|par|de)$/.test(rest)) return none
  if (areKnown) return { title: rest, found: [] }

  const found = parts.map((part) => {
    const bare = part.replace(CIVILITY, "")
    const isOneWord = NAME_WORD.test(bare) || CAPITALS_WORD.test(bare)
    return bare !== part && isOneWord && !NOT_A_NAME.has(fold(bare))
      ? titleCase(bare)
      : readName(part)
  })
  const isNamed = parts.every(
    (part) => CIVILITY.test(part) || TYPED_NAME.test(part),
  )
  return isNamed && found.every((name) => name !== null)
    ? { title: rest, found: found.filter((name) => !isKnown(name, teachers)) }
    : none
}

const cleanTitle = (title: string, teachers: string[]) => {
  const isNamed = (text: string) => REAL_NAME.test(text)
  const isLong = (text: string) => lettersOf(text) >= 3
  const removed: string[] = []

  let text = squeeze(title.replace(PLANNER_MARKS, "").replace(ONLINE_MARK, ""))
  for (const pattern of [LEADING_KIND, ...CODES, LEADING_KIND, ...CODES])
    text = strip(text, pattern, pattern === LEADING_KIND ? isLong : isNamed)

  const people = takeTeachers(text, teachers)
  text = isLong(people.title) ? people.title : text
  text = withoutInitials(text, teachers).trimEnd()

  // Two classes for two groups: "UE6.4 Sols groupe 2 + UE6.2 Biologie groupe 1".
  const isDouble = / \+ UE ?\d/.test(title)
  for (let turn = 0; turn < 3 && !isDouble; turn++) {
    text = strip(text, TRAILING_SEMESTER, isNamed)
    for (const pattern of [TRAILING_KIND, TRAILING_GROUP]) {
      const rest = strip(text, pattern, isLong)
      if (rest !== text) removed.push(text.slice(rest.length))
      text = rest
    }
  }
  text = text.replace(PLANNER_MARKS, "")
  return {
    title: isLong(text) ? text[0].toUpperCase() + text.slice(1) : title,
    found: people.found,
    // "TD 02" tells two classes apart: it must stay somewhere.
    groups: removed
      .map((group) => squeeze(group.replace(/^[\s_(‐–-]+|\)$/g, "")))
      .filter((group) => !/^(?:CM|TD|TP|CM\/TD|C\/TD)$/i.test(group)),
  }
}

/** "Groupe TD 08", "TD 8" and "Gr2", "Groupe 2" are written the same way. */
const compact = (group: string) =>
  fold(group)
    .replace(/groupe|gpe|gr(?=[\s.\d])|gp/g, "g")
    .replace(/division/g, "div")
    .replace(/[^a-z0-9]|0(?=\d)/g, "")

const isSaid = (written: string, groups: string[]) => {
  const said = groups.map(compact)
  return written.split(/\s*[+&/]\s*|\set\s/).every((group) => {
    const short = compact(group)
    return said.some((long) => {
      const at = long.indexOf(short)
      const isWhole = at >= 0 && !/^\d/.test(long.slice(at + short.length))
      // "Groupe E" is "CM/TD E (TD 09 et 10)".
      return isWhole || long.startsWith(`cmtd${short.slice(1)}`)
    })
  })
}

// Rooms

const NO_ROOM =
  /^(?:Pas de salle pour .*|Demande au CC|(?:Cours )?nulle part pour l'instant.*|Voir salle ci-dessus|séances? supprimée.*|Demande à .* : salle (?:de \d|multi).*)$/i

/** "CC P3 013 (ex 037)", "A-305 (17)" and "802 BON - VNI", without the rest. */
const readRooms = (location: string) =>
  unique(
    location
      .split(",")
      .map((room) =>
        squeeze(
          room
            .replace(
              /\((?:ex\b[^)]*|\d{1,3}|\d+-\d+ pl\.?|réservée [^)]*)\)/gi,
              " ",
            )
            .replace(/ - (?:INFO\+)?(?:VNI|TNI)$/, ""),
        ),
      )
      .filter((room) => room && !NO_ROOM.test(room)),
  ).join(", ")

const ONLINE =
  /(?:^|[^\p{L}])(?:dist[ae]nciel|visio|a?synchrone|en ligne|à distance|zoom)(?![\p{L}])|^(?:meet|discord|teams)\b/iu

const readExamLabels = (title: string, lines: string[]): ReadingLabel[] => {
  const says = (word: RegExp, line: RegExp) =>
    word.test(title) || lines.some((text) => line.test(text))
  return [
    ...(says(DEFENCE, /^soutenances?$/i) ? ["Soutenance" as const] : []),
    ...(says(/oraux/i, /^ora(?:l|ux)$/i) ? ["Oral" as const] : []),
    ...(says(/rattrapage|session 2|2nde chance/i, /^rattrapages?$/i)
      ? ["Rattrapage" as const]
      : []),
  ]
}

const readLabels = (
  { title, location }: FetcherCalendarEvent,
  lines: string[],
): ReadingLabel[] => [
  ...(ONLINE.test(title) ||
  ONLINE.test(location) ||
  lines.some((line) => ONLINE_LINE.test(line))
    ? ["À distance" as const]
    : []),
  ...(/(?:^|[^\p{L}])autonomie(?![\p{L}])/iu.test(title) ||
  lines.some((line) => ALONE.test(line))
    ? ["En autonomie" as const]
    : []),
  ...(AROUND_AN_EXAM.test(title) ? [] : readExamLabels(title, lines)),
]

/** "Macro et compta nat." under "Macroéconomie et comptabilité nationale". */
const isCopy = (note: string, title: string) => {
  const text = note.replace(/^\d{3} ?- ?/, "")
  if (/\d/.test(text)) return false
  const words = wordsOf(text).filter((word) => word.length >= 3)
  const known = wordsOf(title)
  return (
    words.length >= 2 &&
    words.every((word) => known.some((other) => other.startsWith(word)))
  )
}

const readLines = (lines: string[]) => {
  const teachers: string[] = []
  const typed: string[][] = []
  const groups: string[] = []
  const degrees: string[] = []
  const notes: string[] = []
  for (const line of lines) {
    const degree = DEGREE.exec(line)
    if (degree) {
      degrees.push(degree[1])
      continue
    }
    if (
      NOISE.test(line) ||
      NOBODY.test(line) ||
      DEPARTMENT.test(line) ||
      TYPE_LINES[line] ||
      (EXAM_LINE.test(line) && !/\d|en |r[ée]gime/.test(line)) ||
      /^(?:soutenances?|oral|oraux|rattrapages?)$/i.test(line) ||
      ALONE.test(line)
    )
      continue
    if (GROUP.test(line) && !NOTE_LIKE.test(line)) {
      groups.push(line.replace(/^(?:-+ ?|\.)/, ""))
      continue
    }
    const names = readNames(line)
    if (names.length === 0) notes.push(line)
    else if (names.length === 1 && names[0] === line) teachers.push(line)
    else typed.push(names)
  }
  // A name typed by hand is mostly the same person again.
  for (const name of typed.flat())
    if (!isKnown(name, teachers)) teachers.push(name)
  return { teachers, groups: groups.length > 0 ? groups : degrees, notes }
}

export const upecReader: SchoolReader = (event) => {
  const lines = linesOf(event.description)
  const { teachers, groups, notes } = readLines(lines)
  const title = squeeze(event.title)
  const exam = isExam(event, lines)
  const kind = readKind(title, lines)
  const clean = cleanTitle(title, teachers)

  return {
    title: clean.title,
    location: readRooms(event.location),
    teachers: [...teachers, ...clean.found],
    type: exam ? EventType.EXAM : kind.type,
    labels: [
      ...(kind.label && !exam ? [kind.label] : []),
      ...readLabels(event, lines),
    ],
    groups: [
      ...groups,
      ...clean.groups.filter((group) => !isSaid(group, groups)),
    ],
    canceled:
      NOT_HELD.test(event.location) ||
      lines.some((line) => NOT_HELD.test(line)),
    notes: notes.filter((note) => !isCopy(note, title)),
  }
}
