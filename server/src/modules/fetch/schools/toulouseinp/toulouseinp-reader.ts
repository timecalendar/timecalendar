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
  SMALLS,
  squeeze,
  unique,
} from "modules/fetch/readers/text"

/*
 * Two timetables on one server. Both write bare lines: notes and groups, then
 * the teachers. One writes "Dupont Marie" and titles in segments,
 * "N7EN10A - TD - 2SN-L12 - Automates". The other writes "DUPONT Marie" and
 * titles that begin with the type, "TD-Séries entières 4/10".
 */

const GROUP_SHAPES = [
  // 2SN-L12-S1 (22), 1 EEEA Groupe D, 3A - AGREST, 1ATC FISA, 2A1S
  /^\d ?\d?(?:SN|EEEA|EEA|EA|MF2E|MFEE|HY|E-ECO|ECO ENERGIE)(?![a-z])/,
  /^\dA(?:$|[ A-Z_\d-])/,
  /^(?:SN|3EA|MF2E|GEA|FLE) (?:APP|SHS|NIGE|GPE)/,
  /^HN(?:\dA|$)/,
  /^(?:APP|Ingénieurs?|Auditeur libre) \dA/,
  /^M[12] ?[A-Z]/,
  /^(?:SM|SEF|SATR) ?\d - /,
  /^(?:MASTERE?|Mast[eè]re?|PSMSC|CNAM|DHET|MSEI|MECTS|PPQPS|Dettes?|Redoublant|Echange UPS|Parcours|PARCOURS|P[oô]le|DU|ISI grp)\b/,
  /^(?:Mo[Ss] |GR?een CAP|SI-PH|CH-PH|M-I$|EcoE$|INITIATION A LA RECHERCHE)/,
  /^N[\dE][A-Z]{1,3}\d\d\w* - dette/,
  // Languages and options: "ESP-Groupe 9 - 2SN", "CAM Leadership 1SN groupe A"
  /^(?:ESP-|[A-Za-z]{5,9} )G(?:rou)?pe \d/,
  /^CAM Leadership /,
  /^GROUPES? [A-Z\d](?: : Par\. |$)/i,
  /\bpeupl[ée]|sans contrainte/,
  // Every size, even empty: "(12)", "()", "(79 = 60 + 19 EES)"
  /\(\s*(?:\d+(?: ?[=+][^)]*)?)?\s*\)$/,
]
const NOT_A_GROUP =
  /^(?:https?:|Dur[ée]e|LIEU|Groupes de|Gr(?:ou)?pe projet|Enseignants?|Responsables?|Membres|ATELIER|Salle)|(?<!^GROUPES? [A-Z\d]) : | en salle /i
/** Electives: "4.1 - PLANT". Under the code of a course it is a topic. */
const ELECTIVE = /^\d\.\d - /
/** "N6EM05A3 BE Bilans intégraux ()": the course again, not who has it. */
const COURSE_LINE =
  /^(?:session \d *(?:- ?[A-Z ]+)?-? *)?N[\dE][A-Z]{1,3}\d\d\w*(?![^]*dette)/i
const isGroup = (line: string, hasCode: boolean) =>
  line.length < 90 &&
  !NOT_A_GROUP.test(line) &&
  !COURSE_LINE.test(line) &&
  (GROUP_SHAPES.some((shape) => shape.test(line)) ||
    (!hasCode && ELECTIVE.test(line)))

const cleanGroup = (group: string) =>
  squeeze(
    group
      .replace(/ ?(?:- |\()?peupl[ée].*$/i, "")
      .replace(/ ?sans contraintes?$/i, "")
      .replace(/ ?\((?:\d+ [ée]tudiants|init [A-Z]+)\)/g, "")
      .replace(/\s*\(\s*(?:\d+(?: ?[=+][^)]*)?)?\s*\)\s*$/, ""),
  ).replace(/[ -]+$/, "")

const readGroups = (lines: string[]) => {
  const groups = unique(lines.map(cleanGroup)).filter(Boolean)
  const compact = new Set(groups.map((group) => group.replace(/ /g, "")))
  // "2A GC gr 5_ECH 2S": the exchange students of "2A GC gr 5".
  return groups.filter((group) => {
    const base = group.replace(/ ?_ECH \dS$/, "")
    return base === group || !compact.has(base.replace(/ /g, ""))
  })
}

/** DUPONT Marie, DE LA TOUR Jean-Paul. "virtuel" before one not hired yet. */
const UPPER_NAME = new RegExp(
  `^(?:virtuel)?((?:[${CAPITALS}][${CAPITALS}'’.-]* )+[${CAPITALS}][${SMALLS}]+(?:[ -]+[${CAPITALS}]?[${SMALLS}]*\\.?){0,3})$`,
)
/** Dupont Marie, Le Goff Jean-Paul. The last word always has small letters. */
const TITLE_NAME = new RegExp(
  `^[${CAPITALS}][${CAPITALS}${SMALLS}'’-]*[${SMALLS}](?: [${CAPITALS}][${CAPITALS}${SMALLS}'’-]*){0,4} [${CAPITALS}][${SMALLS}][${CAPITALS}${SMALLS}'’-]*(?: [${CAPITALS}]\\.)?(?: n°\\d)?$`,
)
const NOT_A_NAME =
  /(?:^|[ -])(?:gr|gre?oupes?|gpe|grp|parcours|p[oô]le|master|option|session|semestre|projets?|examens?|exam|t[dp]|cm|be|ter|tous|toutes|[ée]tudiants?|salles?|hall|amphi|avec|introduction|s[ée]ance|autonomie|cours|ateliers?|conf[ée]rences?|restitutions?|[ée]conomie|management|marketing|not[ée]e?s?|jury|bilan|pr[ée]sentation|visite|bus|retour|d[ée]part|documents?|calculatrice)(?=$|[ -])/i
/**
 * One word, then only the code of a department or of a year: "Virtuel SN",
 * "Virtuel EEEA -1". It holds the place of a teacher. A person has a first
 * name in small letters.
 */
const PLACEHOLDER =
  /^[A-Z][a-z]+(?: (?:\d?[A-Z][A-Z\d]*(?:\/[A-Z\d]+)*|-(?! ?\d)|-? ?\d(?:\/\d?[A-Z]+)?))+$|^enseignants? |^\? /i
const isPlaceholder = (line: string) =>
  PLACEHOLDER.test(line) &&
  (/^(?:enseignant|\?)/i.test(line) || !/ [A-Z\d]*[a-z]/.test(line))

/** Who answers for the year does not teach this class. */
const NOT_TEACHERS_BELOW =
  /^(?:responsables?|membres|d[ée]l[ée]gu[ée]s?)(?![a-z])/i
/** "avec Mme Marie Dupont", "Avec DUPONT Marie" */
const WITH = /^avec (?:(?:mme|mr?\.?) )?/i
/** "Marie DUPONT" */
const LAST_UPPER = new RegExp(
  `^[${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)?(?: [${CAPITALS}][${CAPITALS}'’-]+)+$`,
)
/** "DUPONT MARIE", as one line of a list of "DUPONT Marie". */
const ALL_UPPER = new RegExp(
  `^[${CAPITALS}'’-]{3,}(?: [${CAPITALS}'’-]{3,}){1,2}$`,
)

/** Internal numbers, initials of a planner, boxes to bring. */
const NOISE = /^(?:\d{13}|\d|[A-Z]{3}|ANGLAIS \d|[-.?]+)$|\bbo[iî]tiers?\b/
/** Outside a group, more names than this are a list of students or of staff. */
const MAX_WITHOUT_GROUP = 4
const MAX_TEACHERS = 16

const readUpperName = (line: string) => {
  const name = UPPER_NAME.exec(line)?.[1]
  return name && !NOT_A_NAME.test(name) ? name : null
}

const wordsOf = (text: string) => fold(text).match(/[a-z0-9]+/g) ?? []

const readName = (line: string) =>
  readUpperName(line) ??
  (TITLE_NAME.test(line) && !NOT_A_NAME.test(line)
    ? line.replace(/ n°\d$/, "")
    : null)

const readWith = (line: string) => {
  if (!WITH.test(line)) return null
  const name = line.replace(WITH, "")
  return LAST_UPPER.test(name) ? name : readName(name)
}

const nameKey = (name: string) => wordsOf(name).sort().join(" ")

interface Description {
  groups: string[]
  teachers: string[]
  notes: string[]
  /** An outside speaker, whose name is in the title. */
  hasSpeaker: boolean
}

const readDescription = (description: string, title: string): Description => {
  const lines = description
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/'{2,}/g, "'")
    .split("\n")
    .map(squeeze)
  while (lines.length > 0 && !lines[lines.length - 1]) lines.pop()

  const hasCode = COURSE_CODE.test(title)
  const areGroups = lines.map((line) => isGroup(line, hasCode))
  const titleWords = new Set(wordsOf(title))

  // "Dupont Marie" is only sure in the last lines, under the groups.
  let start = lines.length
  while (
    start > 0 &&
    !areGroups[start - 1] &&
    (readName(lines[start - 1]) || isPlaceholder(lines[start - 1]))
  )
    start--
  if (start > 0 && NOT_TEACHERS_BELOW.test(lines[start - 1]))
    start = lines.length

  const groups: string[] = []
  const teachers: string[] = []
  const notes: string[] = []
  for (const [index, line] of lines.entries()) {
    if (!line || NOISE.test(line)) continue
    if (areGroups[index]) {
      groups.push(line)
      continue
    }
    if (COURSE_LINE.test(line)) {
      // "N6EM05B4 () Exam 2" says nothing more than the title.
      const isNew = wordsOf(line).some(
        (word) => /^[a-z]{5,}$/.test(word) && !titleWords.has(word),
      )
      if (isNew) notes.push(cleanGroup(line))
      continue
    }
    const name =
      (index >= start ? readName(line) : readUpperName(line)) ??
      readWith(line) ??
      (ALL_UPPER.test(line) &&
      !NOT_A_NAME.test(line) &&
      readUpperName(lines[index - 1] ?? "") &&
      readUpperName(lines[index + 1] ?? "")
        ? line
        : null)
    if (name) teachers.push(name)
    else if (!isPlaceholder(line)) notes.push(line.replace(/ ?-$/, ""))
  }
  const isList =
    teachers.length > (groups.length > 0 ? MAX_TEACHERS : MAX_WITHOUT_GROUP)
  return {
    groups: readGroups(groups),
    teachers: isList
      ? []
      : teachers.filter(
          (name, index) =>
            teachers.findIndex((other) => nameKey(other) === nameKey(name)) ===
            index,
        ),
    notes,
    hasSpeaker: lines.some((line) => line.startsWith("? ")),
  }
}

type Kind =
  | "CM"
  | "CTD"
  | "TD"
  | "TDTP"
  | "TP"
  | "BE"
  | "PROJECT"
  | "EXAM"
  | "ALONE"
  | null

const readKind = (word: string): Kind => {
  const text = fold(word)
  if (/^(?:cm|cours)$/.test(text)) return "CM"
  if (/^(?:ctd|cm\/td)$/.test(text)) return "CTD"
  if (/^(?:td\/tp|tp\/td)$/.test(text)) return "TDTP"
  if (/^(?:tdm?|td\/tdm)$/.test(text)) return "TD"
  if (text === "be") return "BE"
  if (/^(?:tp|tppr)$/.test(text)) return "TP"
  if (/^projets?$/.test(text)) return "PROJECT"
  if (/^(?:ex|exam|examens?|oral|quizz|qcm|evaluation)$/.test(text))
    return "EXAM"
  return /^(?:perso|ta)$/.test(text) ? "ALONE" : null
}

const TYPE_OF: Partial<Record<Exclude<Kind, null>, EventType>> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
  PROJECT: EventType.PROJECT,
  EXAM: EventType.EXAM,
}

const KIND_WORD =
  "CTD|CM/TD|TD/TDM|TD/TP|TP/TD|TDM|TD|TPPR|TP|CM|Cours|BE|PERSO|Projet|Examens?|Exam|Oral|QUIZZ|QCM|Evaluation|TA"
/** A segment that says the type only: "TP", "CM(p)", "BE D", "TD Noté (p)". */
const KIND_SEGMENT = new RegExp(
  `^\\(?(?:G\\d )?(${KIND_WORD})(?: (?:BE|TP|QCM|machine|TUTO|Oral|Manipulation|Simulation|EVALUATION|not[ée]s?|dernier|VISIO|en distanciel|Pr[ée]sentiel|non encadr[ée]|si|parcours|abcde?|GR?P? ?\\d|S(?:EF|M|ATR|EC) ?\\d?))*(?:à\\d)? ?(?:\\d{1,3} ?)?([A-Z]{1,5}\\d{0,2})?(?: ?\\([a-z., \\d]{1,16}\\))?$`,
  "i",
)
/** "Projet Long", "Examen OFDM": the last word is the course, not a group. */
const isKindOnly = (code: string | undefined, known: Set<string>) =>
  !code ||
  /^(?:[A-Z]{1,2}\d{0,2}|A?B?C?D?E?F?G?H?)$/i.test(code) ||
  known.has(fold(code))
/** "(p)": in a room, "(auto p)": in a room without a teacher, then the days. */
const PRESENCE =
  / ?\((auto )?p\)(?:[LMJV]+(?![a-z])|lundi|mardi|mercredi|jeudi|vendredi)?/i
/** "TD-Anglais", "CTD Filtrage", "CM3 - Ponte", "EX-Biologie". */
const KIND_START =
  /^(CTD|CM\/TD|TD\/TP|TP\/TD|TDM|TD|TP|CM|Cours|BE|EXAMENS?|Examens?|EXAM|Exam|E[Xx](?=[ -]*-| [A-Z])|QUIZZ|PERSO|ORAL|TA(?= ?-))(?: ?\(p\))? ?(\d{0,2})(?:[ -]*-[ -]*| *: *| +)(?=[^\s-])/

const COURSE_CODE =
  /^(?:N[\dE][A-Z]{1,3}\d{2}[A-Z]{0,2}\d?(?:\/[A-Z](?![A-Z]))?|NE\dM\d\d)(?: *(?:\/|et|,|&) *N[\dE][A-Z]{1,3}\d{2}[A-Z]{0,2}\d?)*(?![A-Za-z\d])[ :-]*/
const PROMOTION =
  /(?<![A-Za-z\d])(?:[123] ?(?:SN|3?EEA|3EA|EEEA|MF2E|MFEE|HY)|1Hy|3EEA|3EA|MF2E|APP ?[12]A|[12]AP{2}|MHY|mixte)(?![a-z])/
const LONG_WORD = /[a-zà-ÿ]{5}/
const GROUP_WORD = /\b(?:groupes?|grpe|dettes?|parcours|mixte)\b/gi

const THIRD_TIME =
  /(?:\([\s+]*)?(?<![a-z])(?:avec |plus |dont )?(?:1\/3|tiers)[ -]?temps\b\)?/i

const trimSigns = (text: string) =>
  squeeze(text).replace(/^[\s:;,_+-]+|(?<!C\+*)[\s:;,_+-]+$| \/$/g, "")

interface Title {
  name: string
  kinds: Kind[]
  groups: string[]
  notes: string[]
  speakers: string[]
  isAlone: boolean
}

/** "2EEEA (NRG E)", "SysCOM, IATI et PN": no word of a course in it. */
const isGroupSegment = (segment: string, known: Set<string>) => {
  if (LONG_WORD.test(segment.replace(GROUP_WORD, ""))) return false
  // "ESPAGNOL gpe 2"
  if (/^\p{Lu}{6,}.* (?:gpe|groupe) /u.test(segment)) return false
  if (/^(?:CAM Mod|PPP )/.test(segment)) return false
  if (PROMOTION.test(segment) || /^[123]A$/.test(segment)) return true
  if (/^G(?:RP?|PE|ROUPE)? ?[A-Z\d]{1,2}(?: GR?\d)*$/i.test(segment))
    return true
  const words = wordsOf(segment).filter((word) => !/^(?:et|avec)$/.test(word))
  return (
    words.length > 0 &&
    /[A-Z]{2}|\d/.test(segment) &&
    words.every((word) => known.has(word))
  )
}

/** Titles in segments: the code, the type, the groups, then the course. */
const readSegments = (text: string, title: Title, known: Set<string>) => {
  const segments = text
    .replace(
      /\(([^()]*)\)/g,
      (_, inside: string) => `(${inside.replace(/ *- */g, " ")})`,
    )
    .split(/\s+-\s*|\s*-\s+/)
    .map(trimSigns)
    .filter(Boolean)
  const kept: string[] = []
  for (const [index, segment] of segments.entries()) {
    const isLast = kept.length === 0 && index === segments.length - 1
    const kind = isLast ? null : KIND_SEGMENT.exec(segment)
    if (kind && isKindOnly(kind[2], known)) {
      title.kinds.push(readKind(kind[1]))
      if (/ BE(?![a-z])/.test(segment)) title.kinds.push("BE")
      if (/ TP(?![a-z])/.test(segment)) title.kinds.push("TP")
      if (/ machine/i.test(segment)) title.notes.push("Examen machine")
      if (/non encadr/i.test(segment)) title.notes.push("Non encadré")
      continue
    }
    if (!isLast && /^tous$/i.test(segment)) continue
    if (!isLast && isGroupSegment(segment, known)) {
      title.groups.push(segment)
      continue
    }
    // "3SN Grpe Optimal control": the option is the course.
    kept.push(
      segment.replace(
        /^[123]SN[ -]*(?:Grpe|Gpe|Groupe) (?=.{4})|^[123]SN (?=[A-Z][a-z]{3})/,
        "",
      ),
    )
  }
  const isSemester = (segment: string) => /^S(?:EM ?)?\d{1,2}$/i.test(segment)
  return kept
    .filter(
      (segment, index) =>
        // "Visite DEF" before "Visite Habilitation électrique"
        !kept[index + 1]?.startsWith(`${segment.replace(/ [A-F]{3}$/, "")} `) &&
        !(isSemester(segment) && kept.some((other) => !isSemester(other))),
    )
    .join(" - ")
}

const GROUP_TAIL =
  /[\s_-]*(?:\((?:gr? ?)(\d{1,2})(- ?info)?\)|(?<![A-Za-z\d])(?:gr|grp|gpe|groupe)\.? ?(\d{1,2}|[A-H]\d?|\d{1,2}[A-H])|(?<= )g(\d))\)?(?=$| - )/i
const ALONE =
  /[\s'-]*(?:\([^()]*\bauto(?:nomie)?\)|(?<![A-Za-zà-ÿ])(?:en )?auto(?:nomie)?(?![A-Za-zà-ÿ-])|(?<= - ?|- )TA ?\d{0,2}(?= -|$)|-TA\d{1,2}(?= -|$))/i
const KIND_TAIL =
  /(?: ?- ?| \/ (?=TP \d)|(?<!\dSN|\ben) (?=(?:CTD|TD|TP|CM) ?\d{0,2}$))(CTD|TD\/TP|TP\/TD|TD|TP|CM|BE|Oral|Exam(?:en)?|EXAM(?:EN)?)(?: ?(\d{1,2}))?(?=$| - )/
const COUNTER = /[ _-]*(?<![\d./])(\d{1,2})? ?\/ ?(\d{1,2})$/
/** "Ep 1ATC : Matériaux": the test of a group. */
const GROUP_EXAM_START = /^Epr?\.? (\d[A-Z]{2,4}) *: */
const EXAM_START =
  /^(?:Epr?(?:euves?)?\b *(?=[.:-]|2.{1,4}session|session|anticip)(?: anticip[ée]e)?|EP(?= *:))[ .:-]*(?:2(?:°|[eè]me|nde?) ?session|session ?2)?[ .:-]*/i
const CONTROL =
  /^Contr[oô]les? (?:[ée]crit )?(?!(?:CM|TD)\b|d[eu]s? |d'|et |de |en |optimal|avanc|qualit|non |proc[ée]d|commande|continu |(?<!p)r[ée]vis|g[ée]n[ée]ral)(?=[A-ZÀ-Þ\d])/

const cutRoomAndTeacher = (
  text: string,
  title: Title,
  { teachers, hasSpeaker }: Description,
  location: string,
) => {
  let name = text
  for (;;) {
    const cut = name.lastIndexOf(" - ")
    if (cut < 3) return name
    const tail = trimSigns(name.slice(cut + 3))
    if (/^salles? (?:[A-Z]{1,2}\d|\d)/i.test(tail)) {
      if (!location.includes(tail.replace(/^\S+ /, ""))) title.notes.push(tail)
    } else {
      const words = wordsOf(tail).sort().join(" ")
      const isKnown = teachers.some(
        (teacher) => wordsOf(teacher).sort().join(" ") === words,
      )
      const isSpeaker =
        hasSpeaker && !NOT_A_NAME.test(tail) && UPPER_NAME.test(tail)
      if (!isKnown && !isSpeaker) return name
      if (!isKnown) title.speakers.unshift(tail)
    }
    name = name.slice(0, cut)
  }
}
/** "Examens Session 2 Semestre 8": the days of the tests, not one of them. */
const isBanner = (raw: string, location: string) =>
  /^(?:20\d\d )?examens (?:de )?(?:la )?(?:session|semestre)/i.test(raw) &&
  !location

const readTitle = (
  raw: string,
  found: Description,
  location: string,
): Title => {
  const title: Title = {
    name: raw,
    kinds: [],
    groups: [],
    notes: [],
    speakers: [],
    isAlone: false,
  }
  const known = new Set(found.groups.flatMap(wordsOf))

  let name = raw
  const cut = (pattern: RegExp) => {
    const match = pattern.exec(name)
    if (!match) return null
    const rest = trimSigns(
      `${name.slice(0, match.index)} ${name.slice(match.index + match[0].length)}`,
    )
    if (!/\p{L}{2}/u.test(rest)) return null
    name = rest
    return match
  }

  if (isBanner(raw, location)) return title
  if (cut(PRESENCE)?.[1]) title.isAlone = true
  const thirdTime = cut(THIRD_TIME)
  // "+ Tiers temps" is for everybody, "1/3 TEMPS EX-" only for them.
  if (thirdTime && /\+|\(|plus|avec|dont/i.test(raw.slice(thirdTime.index - 3)))
    title.notes.push("Avec les étudiants en tiers temps")

  if (/^(?:\d\d-\d\d )?(?:POUR INFO|INFORMATION)/.test(raw)) return title
  const code = cut(COURSE_CODE)
  // "N9EN08A - Exam - Cloud / N9EN04A Exam Satellites": two tests.
  if (code && /\S ?\/ ?N\d[A-Z]{1,3}\d{2}/.test(name)) return title
  cut(/^20\d\d(?:[/-]\d\d)? (?=[A-Z])/)
  name = cutRoomAndTeacher(name, title, found, location)
  const examGroup = cut(GROUP_EXAM_START)
  if (examGroup) title.groups.push(examGroup[1])
  if (examGroup || cut(EXAM_START) || cut(CONTROL)) title.kinds.push("EXAM")
  cut(/[ -]*\(?\bsession ?2\b\)?(?: \(\d\)| et Remplacement)?/i)
  cut(/[ -]*RATTRAPAGES?(?: SEPT)?$/)

  const segments = name.split(/\s+-\s*|\s*-\s+/)
  if (
    code ||
    (segments.length > 2 && segments.some((segment) => PROMOTION.test(segment)))
  )
    name = readSegments(name, title, known) || name

  // "Langage C 1/2" with a code is the first of two courses.
  const count = code ? null : cut(COUNTER)
  if (count?.[1] && Number(count[1]) <= Number(count[2]))
    title.notes.push(`Séance ${count[1]}/${count[2]}`)
  else if (count?.[1]) name = `${name}${count[0]}`

  // "GR1 GR3 Careers Management", "GR2 TD Communication"
  const first = cut(/^(?:GR\d{1,2} ){1,4}(?=T[DP] |\p{Lu}\p{Ll})/u)
  if (first) title.groups.push(...first[0].trim().split(" "))
  cut(/^(?:Grpe|Gpe) (?=\p{Lu}\p{Ll}{3})/u)
  for (;;) {
    const before = name
    const start = cut(KIND_START)
    if (!start) break
    title.kinds.push(readKind(start[1]))
    // "BE industriel" is a name.
    if (
      /^\p{Ll}/u.test(name) &&
      (/^(?:be|cours|perso)$/i.test(start[1]) ||
        /^(?:d[eu]s? |d'|en |sur )/.test(name))
    ) {
      name = before
      break
    }
    if (start[2]) title.notes.push(`${start[1].toUpperCase()} ${start[2]}`)
    // "TD D Fonctions logiques"
    if (code) cut(/^[A-F] (?=\p{Lu}\p{Ll}{3})/u)
  }
  // "1A MFEE - Bilans", "2SN-BML - Recherche": the groups are shown below.
  if (found.groups.length > 0)
    cut(
      /^[123] ?A? ?(?:SN|EEEA|MF2E|MFEE|3EA)(?:-[A-Z\d]+| [A-Z]{2,5})? *(?:- |(?=\p{Lu}\p{Ll}{2}))/u,
    )
  if (cut(ALONE)) title.isAlone = true
  if (cut(/ ?\((?:salle )?info\)$|[ -]+info$/)) title.notes.push("Salle info")
  const tail = cut(KIND_TAIL)
  if (tail) {
    title.kinds.push(readKind(tail[1]))
    if (tail[2]) title.notes.push(`${tail[1]} ${tail[2]}`)
  }
  const group = cut(GROUP_TAIL)
  if (group) {
    if (group[2]) title.notes.push("Salle info")
    title.groups.push(`Groupe ${group[1] ?? group[3] ?? group[4]}`)
  }
  // "Calcul numérique TD gr 7" once its group is gone.
  const kind = group && cut(/[ -]+(TD|TP)$/)
  if (kind) title.kinds.push(readKind(kind[1]))
  // "Professional English 1MFEE" once its group is gone.
  if (group) cut(/[ -]+(?:\d ?(?:SN|3EA|MFEE|MF2E|EEEA)|mixte(?: \dA)?)$/)
  const last = name.lastIndexOf(" ")
  if (last > 3 && found.groups.includes(name.slice(last + 1)))
    name = trimSigns(name.slice(0, last))
  cut(/^(?:Pr[ée]sentiel|PRESENTIEL) (?:- )?|^GR [A-Z]{2} (?=\p{Lu})/u)
  cut(/ ?\([A-Z]{1,8} ?\+ ?dettes?\)+$/)
  // Codes of the registry: "EEA605B - Biochimie - CT-ECRIT".
  cut(/(?:^|- ?)EEA\d{3}[A-Z]? *-/)
  cut(/ *- C[CT]-(?:ECRIT|ORAL|PRATIQUE)(?= -|$)/)
  // "N7EN03D - Oral - 2SN-R1 - Projet": only the code says which one.
  if (code && /^projet$/i.test(name)) title.notes.push(trimSigns(code[0]))
  title.name = /^semestres? /i.test(name)
    ? raw
    : trimSigns(name).replace(/^\p{Ll}(?=\p{Ll}{2})/u, (first) =>
        first.toUpperCase(),
      )
  return title
}

const NOT_AN_EXAM =
  /pour info|^informations? |information :|preparation|preparer|consultation|correction|repetition|(?:^|[^p])revision|pre jury|presentation session|pas de session|copies?\b|devoir maison|entrainement|examens? medica/
const DEFENCE = /(?:^|[^a-z])soutenances?(?![a-z])/
const EXAM =
  /(?:^|[^a-z])(?:examens?|exams?|devoirs? communs?|controle continu|quizz|session ?2|(?:t[dp]|be|ctd) notes?|^tp .* note$|evaluations? (?:orales?|ecrites?|tp|qcm|ppp|: ppp|moodle)|tp evaluation|(?:remplacement )?epreuves?)(?![a-z])/

const isTest = (words: string) =>
  !NOT_AN_EXAM.test(words) && !DEFENCE.test(words)

const isExamTitle = (words: string) =>
  isTest(words) &&
  (EXAM.test(words) ||
    /(?:^|[^a-z])oral(?![a-z])/.test(words) ||
    (/(?:^|[^a-z])qcm(?![a-z])/.test(words) && !/cours/.test(words)))

/** The kinds that no tag says: BE everywhere, TP when it is an exam. */
const readKindNotes = ({ kinds }: Title, type: EventType): string[] => {
  if (kinds.includes("BE")) return ["BE"]
  return type === EventType.EXAM && kinds.includes("TP") ? ["TP"] : []
}

const readType = ({ kinds, name }: Title, words: string): EventType => {
  if (isExamTitle(words)) return EventType.EXAM
  // "BE" is a kind of its own here, beside TD and TP.
  const kind = kinds.find(
    (each) => each !== null && each !== "ALONE" && each !== "BE",
  )
  if (kind === "EXAM" && !isTest(words)) return EventType.CLASS
  if (kind) return TYPE_OF[kind] ?? EventType.CLASS
  // "Projet professionnel" is about finding a job.
  return /^projets? (?!pro)/i.test(name) ? EventType.PROJECT : EventType.CLASS
}

const readLabels = (
  title: Title,
  words: string,
  location: string,
  type: EventType,
): ReadingLabel[] => {
  const isExam = type === EventType.EXAM
  const labels: [ReadingLabel, boolean][] = [
    ["CM-TD", !isExam && title.kinds.includes("CTD")],
    ["TD-TP", !isExam && title.kinds.includes("TDTP")],
    [
      "À distance",
      /distanciel|(?:^|[ (-])(?:visio|zoom)(?=$|[ )-])/.test(words) ||
        /visio à distance/i.test(location),
    ],
    [
      "En autonomie",
      !isExam &&
        (title.isAlone ||
          title.kinds.includes("ALONE") ||
          /en autonomie/.test(words)),
    ],
    ["Soutenance", DEFENCE.test(words) && !NOT_AN_EXAM.test(words)],
    ["Oral", isExam && /(?:^|[^a-z])oral(?![a-z])/.test(words)],
    [
      "Rattrapage",
      /rattrapage/.test(words) ||
        (isExam &&
          /session ?2|2(?:°|eme|nde?) ?session|remplacement/.test(words)),
    ],
    [
      "Tiers temps",
      isExam &&
        THIRD_TIME.test(words) &&
        !title.notes.includes("Avec les étudiants en tiers temps"),
    ],
  ]
  return labels.filter(([, isTrue]) => isTrue).map(([label]) => label)
}

const readRoom = (room: string) =>
  squeeze(room)
    .replace(/ ?\(\d+(?: places?)?\)$| - \d+ places?$/, "")
    .replace(/ - Visio$/, "")
    // "1-a2-2 : Amphi 100"
    .replace(/^(\d-[a-z]\d-\d+) ?:? ((?:Amphi|Salle)\b.*)$/, "$2 ($1)")
    .replace(/^Salle TD Cuisine pédagogique\)$/, "Salle TD Cuisine pédagogique")

const readLocation = (location: string) => {
  const rooms = unique(location.split(",").map(readRoom).filter(Boolean))
  // "Salle virtuelle 3SN" only helps to plan.
  const real = rooms.filter((room) => !/virtuelle/i.test(room))
  return (real.length > 0 ? real : rooms).join(", ")
}

export const toulouseinpReader: SchoolReader = ({
  title: rawTitle,
  location,
  description,
}: FetcherCalendarEvent): Reading => {
  const raw = squeeze(rawTitle.replace(/&gt;/g, ">").replace(/&amp;/g, "&"))
  const words = fold(raw)
  const found = readDescription(description, raw)
  const title = readTitle(raw, found, location)
  const type = isBanner(raw, location)
    ? EventType.CLASS
    : readType(title, words)

  // Groups of the title count when the description does not have them.
  const known = new Set(found.groups.flatMap(wordsOf))
  const others = title.groups.filter((group) => {
    if (/^groupes?$/i.test(group)) return false
    if (found.groups.length === 0) return true
    const numbers = wordsOf(group).slice(1)
    return (
      group.startsWith("Groupe ") &&
      !numbers.every((word) => known.has(word) || known.has(`0${word}`))
    )
  })
  return {
    title: title.name,
    location: readLocation(location),
    teachers: unique([...found.teachers, ...title.speakers]),
    type,
    labels: readLabels(title, words, location, type),
    groups: [...found.groups, ...others],
    notes: unique([
      ...readKindNotes(title, type),
      ...title.notes,
      ...found.notes,
    ]),
  }
}
