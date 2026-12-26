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
 * ADE writes one bare fact per line: a 13-digit stamp, the groups, the
 * teachers in capitals, then sometimes a module, a theme or a request to the
 * office that gives the rooms. Each faculty writes its titles its own way.
 */

// Words of groups, services and requests, that no name of a person has here.
const NOT_A_NAME = new Set(
  (
    "but lp diu du aeu ta td tp cm ds cc ue uel ed sae master masters licence licences deust promo promotion groupe groupes grp grpe gr gp " +
    "ecmp mrh meef peip cpe fi fc fa fise fisa acq syn entreprise entreprises projet projets reunion examen examens session semestre annee parcours option " +
    "cours salle amphi amphis stage stages info inspe sport sports cancer sciences science sante inter gestion devoir alternant alternants alternance erasmus " +
    "redoublant redoublants rattrapage final feminin masculin bleu rouge vert jaune orthoptie anglais espagnol allemand italien staps et pour les aux en sur avec sans par " +
    "tablettes pole equipe team fff non oui analyse analyses prepa forum metiers job journee accueil doua tous toutes prevoir attention " +
    "biologie chimie physique mathematiques maths informatique mecanique genie civil droit management marketing pharmacie medecine odontologie " +
    "psychologie statistique statistiques theorie pratique atelier laboratoire departement service niveau debutant tutorat soutien conference vacances " +
    "distanciel presentiel visio autonomie travail travaux seance enseignant enseignants intervenant intervenants vacataire surveillant surveillants internat"
  ).split(" "),
)
const SERVICE =
  /\s*(?:\((?:IUT|ISTR|INSPE|STAPS|GEA|EXT|VAC)[^)]*\)|- ?(?:IUT|ISTR|INSPE)| (?:GEA|IUT))$/
const UPPER_WORD = new RegExp(`^[${CAPITALS}][${CAPITALS}'’.-]*$`)
const FIRST_NAME = new RegExp(
  `^[${CAPITALS}][${SMALLS}]{2,}(?:-[${CAPITALS}][${SMALLS}]+)?$`,
)

// "TDA" and "TPB" are groups too.
const isGroupWord = (word: string) =>
  NOT_A_NAME.has(fold(word)) || /^T[DP][A-F]$/i.test(word)
const NAME_WITH_INITIAL = new RegExp(
  `^(?:[${CAPITALS}][${SMALLS}]+ ){1,3}[A-Z]\\.$`,
)

/** "LAST FIRST", "LAST First", or "Last F." */
const readTeacher = (line: string): string | null => {
  const name = line.replace(SERVICE, "").replace(/^(?:ANG|CC|VAC) (?=\S+ )/, "")
  if (name.length < 5 || name.length > 45 || /[\d_/:+*[\]()]/.test(name))
    return null
  const words = name.split(" ").filter((word) => word !== "-")
  if (words.length < 2 || words.length > 6) return null
  if (words.some((word) => word.split(/[-'’]/).some(isGroupWord))) return null
  if (NAME_WITH_INITIAL.test(name)) return name
  const hasFirstName = FIRST_NAME.test(words[words.length - 1])
  const capitals = hasFirstName ? words.slice(0, -1) : words
  if (!capitals.every((word) => UPPER_WORD.test(word))) return null
  if (hasFirstName) return capitals[0].length > 2 ? name : null
  return words.filter((word) => word.length > 1).length > 1 ? name : null
}

// Notes to the office that gives the rooms, and marks of the timetable tool.
const NOISE =
  /^(?:\d{13}|\?+|\.+|-|\[[^\]]{0,6}\]|Tomuss .*|[ÉE]margement.*|Distanciel|en visio)$|\bSVP\b|vid[ée]o ?-?proj|attente (?:de )?salle|\d+ (?:[ée]tudiants|personnes)\b|^(?:amphis? pour|m[êe]me salle)/i
const EXAM_LINE = /^examens?\b|\b(?:condition|situation)s? d['’]examen/i
const ONLINE_LINE = /^distanciel|^en (?:visio|distanciel)|^s[ée]ance en visio/i
/** Science licence: "A01 (A-BIO1003L-4)" is the group A01 of BIO1003L. */
const GROUP_OF_MODULE = /^([A-Z]\d{2}) \([AP]-([A-Z]{3}\d{4}[LM])-\d+\)$/
const MODULE = /^([A-Z]{3}\d{4}[LM] .+?)(?: \(\d+\))?$/
/**
 * "SHN101-DUPONT", "ADA305": one student with an arrangement (sport, health).
 * Not for everybody, even without the name.
 */
const PERSONAL_GROUP =
  /^(?:(?:SHN|ADA|ES)\d{3,}[a-c]?(?:[-_][A-ZÀ-Þ].*)?|(?:[A-Z]{1,3}\d{3,}[a-c]?|ERASMUS)[-_][A-ZÀ-Þ_-]{3,})$/
/** A kind of class, or a code that the timetable tool gives by itself. */
const NOT_A_GROUP = /^(?:CM|TD|TP|DS|CC|r[ée]union ?[A-Z]*|[A-Z]{2}\d{8}\w*)$/i
const CODE_AFTER_TEACHER = /^(?:UE ?\d+(?:\.\d+)?|[MR]\d(?:\d{3}|\.\d+))$/
const THEME = /^\(\d+\/\d+\)$|^[ée]valuation\b(?!.*TD ?\d+$)/i

const CAPITALS_ONLY = new RegExp(`^[${CAPITALS}][${CAPITALS} '’-]*$`)
const INSPE_MODULE = /^IN[A-Z]\d{4}M-/
/**
 * A class for a whole group names the group. Without one, a list of people is
 * the class itself, person by person: a roll, a resit, a tutorial.
 */
const isRoll = (teachers: string[], groups: string[]) => {
  // "DU PONT LOUISE" looks like the group of a diploma.
  const others = groups.filter(
    (group) => !(CAPITALS_ONLY.test(group) && / .* /.test(group)),
  )
  return (
    teachers.length > 2 &&
    (others.length === 0 ||
      (teachers.length > 4 &&
        others.every((group) => INSPE_MODULE.test(group))))
  )
}

const readDescription = (description: string) => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  let isExam = false
  let isOnline = false
  let hasModule = false
  for (const line of linesOf(description)) {
    if (EXAM_LINE.test(line)) isExam = true
    if (ONLINE_LINE.test(line)) isOnline = true
    if (NOISE.test(line) || PERSONAL_GROUP.test(line) || NOT_A_GROUP.test(line))
      continue
    const group = GROUP_OF_MODULE.exec(line)
    if (group) {
      hasModule = true
      groups.push(group[1])
      notes.push(group[2])
      continue
    }
    const module = MODULE.exec(line)
    const starred = /^\* ?(.+?) ?\*$/.exec(line)
    if (module || starred) {
      notes.push((module ?? starred ?? [""])[1])
      continue
    }
    const teacher = readTeacher(line)
    if (teacher) {
      teachers.push(teacher)
      continue
    }
    const isAfterTeacher = teachers.length > 0
    if (
      CODE_AFTER_TEACHER.test(line) ||
      THEME.test(line) ||
      (isAfterTeacher && !/\d/.test(line) && line.length > 7)
    )
      notes.push(line)
    else groups.push(line.replace(/^- /, ""))
  }
  const roll = isRoll(teachers, groups)
  return {
    teachers: roll ? [] : teachers,
    groups: roll
      ? groups.filter((group) => INSPE_MODULE.test(group))
      : unique(groups),
    notes: unique(notes),
    isExam,
    isOnline,
    hasModule,
  }
}

type Description = ReturnType<typeof readDescription>

const NOT_IN_WORD = "(?<![\\wÀ-ÿ])"
const END_OF_WORD = "(?![\\wÀ-ÿ])"

const NOT_AN_EXAM =
  /pr[ée]pa|corr(?:ection|ig[ée])|(?<!p)r[ée]vis(?:i?ons?)\b|soutenance|pas d['’]examen|modalit[ée]s|m[ée]thodologie|r[ée]union|^test tablettes|consultation|blo(?:cage|qu[ée])|en vue\b|permanence|consignes|organisation|pr[ée]sentation des|examens? (?:compl|cliniq|externe|psychomot|neurolo)|des examens d/i
const EXAM_WORD = new RegExp(
  `${NOT_IN_WORD}(?:exam|examens?|partiels?|interro|interrogations?|colles?|oraux|devoirs?(?= (?:commun|surveill|[A-ZÀ-Þ]))|contr[oô]les? (?:continus?|terminal|terminaux)|session 2|qcm)${END_OF_WORD}`,
  "i",
)
const DS = /(?<![0-9A-Za-zÀ-ÿ/])DS\d?(?![0-9A-Za-zÀ-ÿ/])|\/ ?DS-/
/**
 * "CC1 : Culture et communication" is a course of one IUT. The continuous
 * assessment is written "CC Biochimie", "CC1 UE3.2", "Statistique - CC".
 */
const CONTINUOUS_ASSESSMENT =
  /^CC(?= [^:])|^CC\d ?UE| CC T[DP]$|(?:[-:(]\s*)CC\d?\)?(?:\s*\(G[^)]{1,4}\))?$/
/** "Saé 1.4 Test 2 D", "Stratégie d'entreprise TEST" */
const NUMBERED_TEST = /(?<![\wÀ-ÿ])[Tt]est \d(?![\d/])|(?<=[\wÀ-ÿ)] )TEST$/
const THIRD_TIME = /(?<![\wÀ-ÿ])TT(?![\wÀ-ÿ])|tiers[ -]temps/i
const ONLY_THIRD_TIME = /(?<![\wÀ-ÿ])TT(?: \d)?\)?$|\(tiers[ -]temps\)/i
/** A course with more time for some students, not an exam. */
const THIRD_TIME_OF_CLASS = /encadr[ée]|tutor|(?:TD|TP) ?\/ ?TT/i
const HOUR = /\d ?h/i
/** "TS4" is a test in class, "Eval" too, but "Eval. Qualité" is a course. */
const SHORT_TEST =
  /^TS (?=[A-ZÀ-Þ][a-zà-ÿ])|(?<=\d )TS\d$|^Eval\. TP |(?<=[\wÀ-ÿ] )(?:Eval|EVAL|eval)(?: ?-? ?(?:T[DP](?: ?[A-F\d]\d?)?|C\d))?$/

const isExamTitle = (title: string) =>
  !NOT_AN_EXAM.test(title) &&
  (EXAM_WORD.test(title) ||
    DS.test(title) ||
    CONTINUOUS_ASSESSMENT.test(title) ||
    NUMBERED_TEST.test(title) ||
    SHORT_TEST.test(title) ||
    (THIRD_TIME.test(title) && !THIRD_TIME_OF_CLASS.test(title)))

/** "EXAMENS TERMINAUX S1" from 8:00 to 20:00 is a day of the exam period. */
const EXAM_PERIOD =
  /^(?:P\d )?(?:examens?(?! commun)|session 2|oraux blancs|rattrapages?)(?![\wÀ-ÿ])/i
const LONGEST_EXAM = 6 * 60 * 60 * 1000

const isExamPeriod = ({ title, start, end }: FetcherCalendarEvent) =>
  EXAM_PERIOD.test(title) && end.getTime() - start.getTime() > LONGEST_EXAM

const LINK_WORD =
  /^(?:De|Des|Du|Et|La|Le|Les|Pour|À|Au|Aux|En|L['’]\S+|D['’]\S+)$/

/**
 * Exams of the science licence have no exam word. But the exam office gives a
 * capital to every word, and nobody else does: "Algèbre 2 Pour L'Informatique"
 * is the exam of "Algèbre 2 pour l'informatique".
 */
const isTitleOfExamOffice = (title: string) => {
  const words = title.split(/[\s:,()-]+/).filter(Boolean)
  return (
    words.length > 2 &&
    /[a-zà-ÿ]{3}/.test(title) &&
    !words.some((word) => /^[a-zà-ÿ]{2}/.test(word)) &&
    words.slice(1).some((word) => LINK_WORD.test(word))
  )
}

const TYPE_WORDS: [RegExp, EventType][] = [
  [/(?<![\wÀ-ÿ])C?CM\d{0,2}[ab]?(?![\wÀ-ÿ])/, EventType.CM],
  // ED is the TD of the health faculties.
  [/(?<![\wÀ-ÿ])(?:TD[A-F]?|ED)\d{0,2}(?![\wÀ-ÿ])/, EventType.TD],
  [/(?<![\wÀ-ÿ])TP[A-F]?\d{0,2}(?![\wÀ-ÿ])/, EventType.TP],
]
const WORK_ALONE = /^(?:\d )?TA(?=\d{0,2}[\s-])/
const NOT_A_CLASS =
  /soutenance|stage|vacances|f[ée]ri[ée]|cong[ée]s|r[ée]union|rentr[ée]e|forum|accueil|autonomie|conf[ée]rence|journ[ée]e|olympiades|s[ée]minaire|pr[ée]sentation|examen|rattrapage|jury|[ée]valuation|(?<!p)r[ée]visions?\b|pr[ée]paration/i
const TWO_TYPES: [RegExp, ReadingLabel[]][] = [
  [/(?<![\wÀ-ÿ])(?:CM ?[/+&-] ?TD|TD ?[/+&-] ?CM)(?![\wÀ-ÿ])/, ["CM-TD"]],
  [/(?<![\wÀ-ÿ])(?:CM ?[/+&-] ?TP|TP ?[/+&-] ?CM)(?![\wÀ-ÿ])/, ["CM-TP"]],
  [/(?<![\wÀ-ÿ])(?:TD ?[/+&-] ?TP|TP ?[/+&-] ?TD)(?![\wÀ-ÿ])/, ["TD-TP"]],
]
const TD_GROUP = /(?:^|[ -])TD ?[A-F\d]{0,2}$/

/** "TA" is work alone, "salle TP" a room. */
const typesOfTitle = (title: string): EventType[] =>
  WORK_ALONE.test(title)
    ? []
    : TYPE_WORDS.filter(([word]) =>
        word.test(title.replace(/salle ?T[DP](?![a-z])/i, "")),
      ).map(([, type]) => type)

const readType = (
  event: FetcherCalendarEvent,
  description: Description,
  mechanics: Mechanics | null,
  civil: Civil | null,
): EventType => {
  const { title } = event
  if (isExamPeriod(event)) return EventType.CLASS
  if (
    isExamTitle(title) ||
    description.isExam ||
    (description.hasModule && isTitleOfExamOffice(title))
  )
    return EventType.EXAM
  if (/blocage/i.test(title)) return EventType.CLASS
  if (civil && civil.kind in CIVIL_TYPES) return CIVIL_TYPES[civil.kind]
  const types = typesOfTitle(title)
  if (types.length > 0) return types.length === 1 ? types[0] : EventType.CLASS
  if (/(?<![\wÀ-ÿ])PTUT(?![\wÀ-ÿ])|projets? tut/i.test(title))
    return EventType.PROJECT
  // The letter of a group of mechanics and a room named "Amphi" say too little.
  if (mechanics || WORK_ALONE.test(title) || NOT_A_CLASS.test(title))
    return EventType.CLASS
  const tdGroups = description.groups.filter((group) => TD_GROUP.test(group))
  return tdGroups.length === 1 && description.groups.length < 3
    ? EventType.TD
    : EventType.CLASS
}

interface Civil {
  code: string
  kind: string
  name: string
}

const CIVIL_TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
  TA: EventType.CLASS,
  PTUT: EventType.PROJECT,
}

interface Mechanics {
  name: string
  code: string
  isAlone: boolean
}

/** "Maths.2B08-R4.MMP.04-E", with A at the end for work alone. */
const readMechanics = (title: string): Mechanics | null => {
  const match =
    /^(.+?)[ .-]((?:S\d+-)?\d?[A-D](?:\d{2}[a-c\d]?)?(?:(?:\+| et )[\dA-Da-c]+)*)(?:[.-]SAE[\d.]+)? ?- ?((?:R|SAE)\d[\w.]*)-([EA])$/.exec(
      title,
    )
  return match
    ? {
        name: match[1]
          .replace(/_/g, " ")
          .replace(/(?<=[a-zà-ÿ])\.(?=[A-Z])/, " - "),
        code: match[3],
        isAlone: match[4] === "A",
      }
    : null
}

/** "BC31 SAE1.4/ TP-Réseaux-4B" */
const readCivilEngineering = (title: string): Civil | null => {
  const match =
    /^(?:BC\d+ )?((?:R|SA[EÉé]) ?\d+\.\d+|RT\d) ?\/ ?(CM|TD|TP|TA|DS|PTUT)[- ](.+?)(?:(?:-\d{1,2}[A-D]?)+|-CM)?$/.exec(
      title,
    )
  return match && /[A-Za-zÀ-ÿ]{2}/.test(match[3])
    ? { code: match[1], kind: match[2], name: match[3].replace(/_/g, " ") }
    : null
}

const compact = (text: string) => fold(text).replace(/[^a-z\d]/g, "")

const GROUP_LABEL =
  "(?:[Gg]pes?|GPE|[Gg]rpe?|GRPE?|[Gg]roupe|GROUPE|[Gg]r|GR|GP|Gp|G)"
const GROUP_IN_TITLE = new RegExp(
  `[\\s–(-]{0,6}(?<![\\wÀ-ÿ])(${GROUP_LABEL}(?:[. ]{0,2}\\d{1,2}[A-D]?\\d?|[. ]{1,2}[A-H]\\d?))\\)?$`,
)
const GROUP_IN_MIDDLE =
  /(?<=\S )((?:Grpe?|Gpe|Gr|GR|Groupe|GROUPE) ?(?:\d{1,2}[A-D]?| [A-H]))(?= (?![+&/]|à |et |- ?\d))/
const TYPE_AT_END =
  /\s*[-–:]?\s*(?<![\wÀ-ÿ/+]|ORAUX )\(?(?:(?:CM|TD|TP) ?[-/+] ?(?:CM|TD|TP)|(?:C?CM|TD|TP|ED) ?(?:N ?°)? ?[A-F]?\d{0,2}[ab]?)\)?$/
const TYPE_AT_START =
  /^(?:C?CM|TD|TP|ED)[A-F]?(\d{0,2})(?:\s*[-:]\s*|\s+)(?=\S{3})/
const NUMBER_OF_TYPE = /((?:C?CM|TD|TP|ED) ?(N ?°)? ?\d{1,2}[ab]?)\)?$/
// "- BMB2-TD1", "- DNp2", "- AGRO1"
const CLASS_AT_END =
  /(\s*-)?\s*(?<![\wÀ-ÿ])([A-Z]{2,5})\d?( ?[-_]? ?(?:p|TD|TP)\d(?:\+E)?)?$/
const RESOURCE =
  /^(?:\d{2} ?(?=[RS]\d\.))?((?:R ?\d\.(?:[A-Z]{1,3}\.)?\d{2}|(?<=\d ?)S\d\.\d{2}|R\d{3}|[A-Z]\d[A-Z]{2}\d{3}|[A-Z]{3}\d{4}[LM])(?:-\d|[A-Z]{3}\d)?)(?: ?[-:] ?| )(?=(?:(?:CM|TD|TP)(?: - | ))?\S*[A-Za-zÀ-ÿ]{3})/

/** "PE - M2 B3 IRS Mod1 : Français" */
const BLOCK_AND_MODULE = /^PE - M\d (B\d [A-Z\d]+ Mod\d[a-z]?) : (?=\S{3})/
/** "Electricité 2-1 R2.04": the group 2M-1, then the code. */
const CODE_AT_END = /(?: (\d-\d{1,2}[a-c]?))? ?-? ?((?:R|S[Aa][EÉé])\d\.\d{2})$/

/** The name of a teacher that the description already gives. */
const withoutTeacher = (title: string, teachers: string[]) => {
  for (const teacher of teachers) {
    const [surname, ...others] = teacher.split(" ")
    const initials = [surname, ...others].map((word) => word[0])
    const mark = /\(([A-Z]{2,3})\)$/.exec(title)
    if (
      mark &&
      [initials, [...initials].reverse()].some(
        (letters) => letters.join("") === mark[1],
      )
    )
      return title.slice(0, mark.index)
    if (surname.length < 4) continue
    const tail =
      /[\s–(-]{1,6}(?:avec )?(?:(?:Mr?|Mme|Dr|Pr)\.? ?|[A-ZÀ-Þ]\. ?)?([A-ZÀ-Þ][\wÀ-ÿ'’-]+)(?: ([A-ZÀ-Þ][\wÀ-ÿ'’-]+|[A-Z]\.))?\)?$/i.exec(
        title,
      )
    if (!tail) return title
    const first = others.join(" ")
    const isTheTeacher =
      fold(tail[1]) === fold(surname)
        ? !tail[2] || fold(first).startsWith(fold(tail[2]).replace(".", ""))
        : tail[2] !== undefined &&
          fold(tail[2]) === fold(surname) &&
          fold(first).startsWith(fold(tail[1]))
    if (isTheTeacher) return title.slice(0, tail.index)
  }
  return title
}

const SURNAME = "[A-ZÀ-Þ][A-ZÀ-Þ'’-]{2,}(?: [A-ZÀ-Þ][A-ZÀ-Þ'’-]+){0,2}"
const INITIAL_AND_SURNAME = `[A-ZÀ-Þ]{1,2}\\. ?(?:-?[A-ZÀ-Þ]\\. ?)?${SURNAME}`
const TEACHERS_AT_END = new RegExp(
  `[\\s:–(-]{1,6}(?:(?:avec|AVEC|Dr|Pr) )?(${INITIAL_AND_SURNAME}(?:(?: ?/ ?| - )${INITIAL_AND_SURNAME})*)\\)?$`,
)
const SMALL_FIRST_NAME = `[A-ZÀ-Þ][a-zà-ÿ]+(?:-[A-ZÀ-Þ][a-zà-ÿ]+)? ${SURNAME}`
/** "TD N°2 (GR.4) - AVEC MARIE DUPONT", "avec Marie DUPONT" */
const TEACHERS_AFTER_WITH = new RegExp(
  `(?: -|(?<=\\))) AVEC ([A-ZÀ-Þ-]{4,} ${SURNAME})$|(?: -)? avec (${SMALL_FIRST_NAME}(?: et ${SMALL_FIRST_NAME})?)$`,
)

/** Some faculties write the teacher in the title only. */
const readTeachersOfTitle = (title: string) => {
  const match = TEACHERS_AT_END.exec(title) ?? TEACHERS_AFTER_WITH.exec(title)
  const names = match?.[1] ?? match?.[2]
  if (!match || !names || !MIN_TITLE.test(title.slice(0, match.index)))
    return { title, teachers: [] }
  const teachers = names
    .split(/ ?\/ ?| et | - /)
    .map((name) => name.replace(/-+$/, ""))
  return teachers.some((name) => name.split(/[ .]/).some(isGroupWord))
    ? { title, teachers: [] }
    : { title: title.slice(0, match.index), teachers }
}

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1)

const MIN_TITLE = /[A-Za-zÀ-ÿ]{2}/
const CUT_SHORT = / (?:et|ou|de|du|des)$/i

const withoutClass = (title: string, groups: string[]) => {
  const tail = CLASS_AT_END.exec(title)
  if (!tail || /^(?:CM|TD|TP|DS|CC|TT|SAE|UE)$/.test(tail[2])) return title
  const rest = title.slice(0, tail.index)
  const isClass = tail[3]
    ? MIN_TITLE.test(rest)
    : tail[1] && /[A-Za-zÀ-ÿ]{4}/.test(rest)
  const name = new RegExp(`(?<![a-z])${tail[2]}(?![a-z])`, "i")
  return isClass && groups.some((group) => name.test(group)) ? rest : title
}

/** "GR.4" is known when a group is "MK5-4A1" or "P1 GROUPE 4-TD". */
const isKnownGroup = (label: string, groups: string[]) => {
  const name = /(\d{1,2}[A-D]?\d?|(?<![A-Za-z])[A-H]\d?)$/.exec(label)?.[1]
  if (!name) return false
  const end = new RegExp(`(?<!\\d)0?${name}(?:[A-D]\\d?)?(?:[ -]*TD)?$`, "i")
  return groups.some((group) => end.test(group))
}

const readCommonTitle = (raw: string, { teachers, groups }: Description) => {
  const notes: string[] = []
  const titleGroups: string[] = []
  const keepGroup = (name: string) => {
    if (!isKnownGroup(name, groups)) titleGroups.push(name)
  }

  let title = withoutTeacher(raw, teachers)
    .trimEnd()
    .replace(/[\s-]{0,6}\(\d{1,2} ?h\)$/, "")
    .replace(/[\s-]{1,6}salle ?T[DP]$/i, "")
    .replace(/\s*\(S\d{1,2}\)(?= |$)/, "")
  const session = /\s*\((\d{1,2}\/\d{1,2})\)/.exec(title)
  if (session && MIN_TITLE.test(title.slice(0, session.index))) {
    notes.push(`Séance ${session[1]}`)
    title = title.replace(session[0], "")
  }
  title = withoutClass(title, groups)

  const middle = GROUP_IN_MIDDLE.exec(title)
  if (middle) {
    keepGroup(middle[1])
    title = title.replace(GROUP_IN_MIDDLE, "")
  }
  // "Maths TD 2 - Gr 3", and "Maths Gr 3 TD 2"
  for (let round = 0; round < 2; round++) {
    const group = GROUP_IN_TITLE.exec(title)
    if (group && MIN_TITLE.test(title.slice(0, group.index))) {
      keepGroup(group[1])
      title = title.slice(0, group.index)
    }
    const numbered = NUMBER_OF_TYPE.exec(title)
    if (numbered && (numbered[2] || !isKnownGroup(numbered[1], groups)))
      notes.push(numbered[1])
    title = title.replace(TYPE_AT_END, "")
  }
  const start = TYPE_AT_START.exec(title)
  if (start?.[1]) notes.push(start[0].replace(/[\s:-]+$/, ""))
  title = withoutTeacher(title.replace(TYPE_AT_START, ""), teachers)
    .trimEnd()
    .replace(TYPE_AT_END, "")

  const module = BLOCK_AND_MODULE.exec(title)
  if (module) {
    notes.push(module[1])
    title = title.slice(module[0].length)
  }
  const code = CODE_AT_END.exec(title)
  if (code && /[A-Za-zÀ-ÿ]{3}/.test(title.slice(0, code.index))) {
    notes.push(code[2])
    const isKnown = groups.some(
      (group) => group.replace(/[A-Z]|[a-c]$/g, "") === code[1],
    )
    title =
      title.slice(0, code.index) + (code[1] && !isKnown ? ` ${code[1]}` : "")
  }
  const resource = RESOURCE.exec(title)
  if (resource) {
    notes.push(resource[1])
    title = title.slice(resource[0].length).replace(TYPE_AT_START, "")
  }
  // "Atomistique B", "HISTORY OF SCIENCE-3D2": the end of the group too.
  const tail =
    /[ -]([A-E]|FIS[AE]|(?!S\d$)(?=\w*\d)[A-Z\d]*[A-Z][A-Z\d]*)$/.exec(title)
  if (
    tail &&
    tail[1].length < 9 &&
    groups.some(
      (group) =>
        (group === tail[1] && /^\d+[A-Z]$/.test(group)) ||
        (group !== tail[1] &&
          group.endsWith(tail[1]) &&
          /[ -]/.test(group.charAt(group.length - tail[1].length - 1))),
    )
  )
    title = title.slice(0, tail.index).replace(TYPE_AT_END, "")

  title = title
    .replace(/(?: {1,3}-){2,}(?= )/g, " -")
    .replace(/[\s:,–-]+$/, "")
    .replace(/^[\s:,–-]+/, "")
  if (title.split("(").length > title.split(")").length) title += ")"
  // "Biologie TD GR1 ET GR2", "TD ou TP": the end belongs to what is before.
  const isCutShort = CUT_SHORT.test(title) && !CUT_SHORT.test(raw)
  return MIN_TITLE.test(title) && title.length > 2 && !isCutShort
    ? { title: capitalize(squeeze(title)), groups: titleGroups, notes }
    : { title: raw, groups: [], notes: [] }
}

/** "Mathématiques-FI-BEC-TP": the end is also in "S51-G3-TP". */
const withoutPaths = (title: string, groups: string[]) => {
  const known = new Set(["FI", "FA", ...groups.join("-").split(/[-_ ]/)])
  const words = title.split("-")
  while (words.length > 1 && known.has(words[words.length - 1])) words.pop()
  return words.join("-")
}

const readTitle = (
  title: string,
  mechanics: Mechanics | null,
  civil: Civil | null,
  description: Description,
) => {
  if (mechanics)
    return {
      title: capitalize(mechanics.name),
      groups: [],
      notes: [mechanics.code],
    }
  if (civil) {
    const name = withoutPaths(civil.name.replace(/\.$/, ""), description.groups)
    return {
      title: civil.kind === "DS" ? `DS ${name}` : capitalize(name),
      groups: [],
      notes: [civil.code],
    }
  }
  return readCommonTitle(title, description)
}

const NO_ROOM_YET = /^(?:\[\?.*\]|demande salle.*|pas de salle.*)$/i
const CANCELED_ROOM = /^cours (?:annul|report)/i

const readLocation = (location: string) => {
  const rooms = location
    .split(",")
    .map((room) => squeeze(room).replace(/^- /, ""))
    .filter((room) => room && room !== "." && room !== "()")
  return {
    location: unique(
      rooms
        .filter((room) => !CANCELED_ROOM.test(room))
        .map((room) =>
          NO_ROOM_YET.test(room)
            ? "Salle à confirmer"
            : room
                .replace(/\s*\((?:pr[ée]voir pc|r[ée]serv[^)]*|)\)/gi, "")
                .trim(),
        ),
    ).join(", "),
    notes: [
      ...rooms.filter((room) => CANCELED_ROOM.test(room)),
      ...(rooms.some((room) => /pr[ée]voir pc/i.test(room))
        ? ["Prévoir un ordinateur"]
        : []),
    ],
    canceled: rooms.some((room) => CANCELED_ROOM.test(room)),
  }
}

const ONLINE = /\bdistanciel\b|asynchrone|\bmoodle\b|\bvisio\b/i

export const univlyon1Reader: SchoolReader = (event): Reading => {
  // Planners write "###" to see an event first in their list.
  const rawTitle = squeeze(event.title).replace(
    /^(?:[#*!.\s]+|zz(?=[A-Z]))/,
    "",
  )
  const description = readDescription(event.description)
  const mechanics = readMechanics(rawTitle)
  const civil = mechanics ? null : readCivilEngineering(rawTitle)
  const { title: bareTitle, teachers } =
    description.teachers.length > 0
      ? { title: rawTitle, teachers: description.teachers }
      : readTeachersOfTitle(rawTitle)
  const title = readTitle(bareTitle, mechanics, civil, description)
  const place = readLocation(event.location)
  const type = readType(
    { ...event, title: rawTitle },
    description,
    mechanics,
    civil,
  )

  const labels: ReadingLabel[] = []
  if (
    description.isOnline ||
    ONLINE.test(event.location) ||
    ONLINE.test(rawTitle)
  )
    labels.push("À distance")
  if (
    mechanics?.isAlone ||
    /autonomie/i.test(event.location) ||
    /autonomie/i.test(rawTitle) ||
    WORK_ALONE.test(rawTitle)
  )
    labels.push("En autonomie")
  if (type === EventType.EXAM) {
    if (ONLY_THIRD_TIME.test(title.title) && !HOUR.test(rawTitle))
      labels.push("Tiers temps")
  }
  if (/soutenance/i.test(rawTitle)) labels.push("Soutenance")
  labels.push(...(TWO_TYPES.find(([word]) => word.test(rawTitle))?.[1] ?? []))

  return {
    title: title.title,
    location: place.location,
    teachers,
    type,
    labels,
    groups: [...description.groups, ...title.groups],
    canceled: place.canceled || undefined,
    notes: unique([
      ...place.notes,
      ...title.notes,
      ...description.notes,
    ]).filter((note) => !compact(title.title).includes(compact(note))),
  }
}
