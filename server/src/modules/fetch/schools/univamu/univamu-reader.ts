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
} from "modules/fetch/readers/text"

/*
 * ADE writes one item per line, without labels: the groups, the teachers
 * ("SURNAME Firstname"), then now and then the module, a remark or a number.
 */

const LETTERS = `${CAPITALS}${SMALLS}`

// Words in capitals that start a group, a module or a kind of class.
const NOT_A_SURNAME = new Set(
  (
    "CM TD TP TC ED EC UE DU DIU BU BUT GR GPE GRP GROUPE OP OPTION LP LAS LANSAD SPDD DESU STAGE MENU PROMO CIPE " +
    "CONFERENCE ATELIER SALLE AMPHI MODULE SORTIE VISITE EXAMEN COURS SEMESTRE LICENCE MASTER MAGISTERE DIVISION " +
    "LSF LV LVE SAE EPS OSU ANGLAIS INFO APP REUNION TUTORAT PROJET TEST UFR IUT BDE"
  ).split(" "),
)
const TEACHER = new RegExp(
  `^((?:[DLO]['’ ])?[${CAPITALS}][${CAPITALS}'’-]+(?: [${CAPITALS}'’-]+)*) ` +
    `[${CAPITALS}](?:[${SMALLS}'’]+|\\.|['’][${CAPITALS}][${SMALLS}]+)` +
    `(?:[ -](?:[${CAPITALS}][${SMALLS}]+|[${CAPITALS}]\\.?|[${SMALLS}]{1,3}))*$`,
)
// What the planners add to the name of a teacher.
const TEACHER_REMARK = / ?(?:\*|-|\(iut\)|\(NE_PLUS_UTILISER\)|A SUPPRIMER)$/i

/** "PXXX II Aix": a programme, its year and its town. */
const NUMBERED_PROGRAMME = /^[A-Z]{3,5} I{1,3} [A-Za-z]{3,9}$/

/** "DUPONT Marie", "D'ANGELO Anne Sophie". Null when unsure. */
const readTeacher = (line: string): string | null => {
  const name = line.replace(TEACHER_REMARK, "")
  if (name.length > 45 || / -|- /.test(name)) return null
  if (NUMBERED_PROGRAMME.test(name)) return null
  const surname = TEACHER.exec(name)?.[1]
  return surname && !NOT_A_SURNAME.has(surname.split(" ")[0]) ? name : null
}

// "HXX1U01 - TD - Histoire de la musique - Hist. de la musique G01"
const MODULE_LINE = /^[A-Z]{3,5}\w{2,6} - (CM|TD|TP) - (.+)$/
const NOISE = /^(?:\d{12,14}|[-*.]+|prof|enseignant à définir)$/i
const NOT_A_GROUP = new RegExp(
  [
    "^(?:cours|s[ée]ance|module|conf[ée]rence|partie|salle|jour|ue|up|ipc|step|au|le) ?\\d",
    // "HXXBU02 - Histoire de la musique", "TD3 : Le romantisme", "CM 1 Maths".
    "^[A-Z]{2,7}\\d\\w{1,6} - (?!semestre)",
    "^E\\dS\\d",
    "^(?:cm|t[dp]) ?\\d[\\d/]*(?: ?:| +[a-zà-ÿ'’]{2,})",
    "^(?:visio|zoom|avc|eps|examen|sortie|cm)$",
  ].join("|"),
  "i",
)
const GROUP = new RegExp(
  [
    "^(?:gr|gpe|grpe?|groupe|g)(?:[. _-]|(?=\\d))",
    "^S(?:10|\\d)(?!\\d)",
    "^(?:licences?|master|magistère|but|lp|l|m|du|diu|desu|dfgsm|dfasm|pass|promo|semestre|option|menu|[ée]tudiants|lansad|division)(?![a-zà-ÿ'’]|\\. )",
    "^\\d(?:ère|e|ème|er) année",
    "^\\d[a-z]{1,4}(?:[ -]|$)",
    "^\\d\\.[a-z\\d]{1,2}$",
    // "TDB", "TP 3", "TD CD (alternants)", not "TD Lecture".
    "^(?:cm|t[dp])(?:[a-f]{0,2}\\d{0,2}|[ -]?(?:\\d{1,2}|[a-z]{1,3})[a-c]?)(?:$|[ -]+[(\\d])",
    // "GMP 3A", "Biotech_5 D1", "SEE2 TP4".
    "^(?=.{1,22}$|.*semestre)[a-z]{2,7}[ _-]?\\d",
    "^(?:cm|t[dp]) g(?:r|pe?|rpe?)?[. ]?\\d",
    "^p\\.a\\.s",
  ].join("|"),
  "i",
)
const ACRONYM = /^[A-Z]{2,6}$/

// The codes of the modules: "SXX6U47L", "E3S5W01".
const CODE =
  "(?:[A-Z]{2,5}\\d(?=[A-Z0-9]*\\d)[A-Z0-9]{2,6}|[A-Z]{3,5}U\\d{2}|E\\dS\\d[A-Z]\\d{2})"
const CODE_ONLY = new RegExp(`^${CODE}$`)
/** "DXX461BB", not "DXX163A01", which is the group 01 of a module. */
const isACode = (line: string) =>
  CODE_ONLY.test(line) && !/[A-TV-Z]\d\d$/.test(line)
const LEADING_CODES = new RegExp(
  `^(?:(?:${CODE}|UP\\d\\d-\\d\\d)(?: - | ?: ?| |$))+`,
)

const isGroup = (line: string) =>
  line.length <= 60 &&
  !isACode(line) &&
  !NOT_A_GROUP.test(line) &&
  (GROUP.test(line) || ACRONYM.test(line) || NUMBERED_PROGRAMME.test(line))

const readLines = (description: string) => {
  const teachers: string[] = []
  const groups: string[] = []
  const modules: string[] = []
  const notes: string[] = []
  for (const line of linesOf(description)) {
    if (NOISE.test(line)) continue
    const teacher = readTeacher(line)
    if (teacher) teachers.push(teacher)
    else if (MODULE_LINE.test(line)) modules.push(line)
    else if (isGroup(line)) groups.push(line)
    else notes.push(line)
  }
  return {
    teachers,
    // "TD GR2" says nothing more than "GR2".
    groups: groups.filter(
      (group) =>
        !groups.includes(group.replace(/^(?:CM|TD|TP) (?=G)/i, "")) ||
        !/^(?:CM|TD|TP) G/i.test(group),
    ),
    modules,
    notes,
  }
}

// A word that stands alone, "_" and digits being no letters.
const START = `(?<![${LETTERS}])`
const END = `(?![${LETTERS}])`
const alone = (words: string, flags = "") =>
  new RegExp(`${START}(?:${words})${END}`, flags)

const AROUND_AN_EXAM = new RegExp(
  [
    "r[ée]vis",
    "pr[ée]pa",
    "entra[iî]nement",
    "simulation",
    "soutenance",
    "corrig|correction",
    "consultation|remise|consigne",
    "pas exam",
    "pendant ",
    "remplacement(?! (?:DS|CC|exam))",
    "participation",
    "pr[ée]-sout",
    "banalis",
    "soutien",
    "salle test",
    "test driven",
    "position?n?ement|positt",
    "tests? (?:de )?niveau",
    "(?:cours|s[ée]ance de|séances de) rattrapage",
    "rattrapage (?:cours|de colle)",
    "voir (?:le )?(?:planning|calendrier)",
    "oral[ -]b(?![a-z])",
    "(?:^point|infos?) exam",
    "(?:semaines?|p[ée]riode) (?:de|d['’])",
  ].join("|"),
  "i",
)
const EXAMS = [
  alone("exam(?:en)?s?\\d*|partiels?|colles?", "i"),
  // "Tiers-temps": the room of the students with more time.
  alone("tiers[ -]?temps", "i"),
  alone("(?<!M[12] )DS\\.?\\d*"),
  alone("CC ?\\d?(?!\\d)"),
  alone("ORAL|ORAUX|Oral|Oraux|TESTS?\\d*|Tests?\\d*|QCM"),
  / - oral$|ann[ée]e oral$/,
  // "Hydraulique EVAL", not "EVALUATION DES METHODES", "Bilan et évaluation".
  alone(
    "(?<! (?:et|ET|&) )(?:EVALUATIONS?|EVAL)(?! (?:de(?! (?:CM|TD|TP))|des|du|DE|DES|DU|ET) )",
  ),
  /(?<! (?:et|&) )(?<![a-zà-ÿ])[EeÉé]valuations?(?: (?:finales?|formatives?|sommatives?|interm[ée]diaires?|CC\d?|CM|TD|TP|LV\d?|Groupes?|S\d)(?![a-zà-ÿ]))/i,
  /(?<! (?:et|&) )(?<![a-zà-ÿ])[EÉ]valuations?$|^[ée]valuations?$/,
  /(?<! (?:et|&) )(?<=[a-zà-ÿA-Z] )[EeÉé]val(?:(?:uation)? (?:mme|mr?|CM|TD|TP)(?![a-zà-ÿ])|$)/,
  // "R3.02 Anglais évaluation", "R5.XX.10 Evaluation Logistique".
  /^(?:S\d[-_])?(?:R\d|SAE).* (?:[EeÉé]val(?:uation)?|test)(?= T[DP]|$)/,
  /^(?:S\d[-_])?R\d\S* (?:- )?[EÉ]val(?:uation)? (?!d|et )/,
  /(?<=[a-zà-ÿ] )test$/,
  /contr[ôo]le? (?:continue?|connaissance|TP|S\d|\d)/i,
  /CONTR[ÔO]LE$|^Contr[ôo]le (?=Maths|Anglais|Info)|(?:CM|Anglais) contr[ôo]le$/i,
  /devoirs? surveill|(?<![a-zà-ÿ])(?:TD|TP|QCM|projet|devoir) (?:not[ée]|[ée]valu[ée])(?![a-zà-ÿ])|(?:concours|capeps|capes|crpe|agr[ée]gation|[ée]crit) blanc/i,
]
// "TP Chimie AB CC", "TDC CC", "CC cd": the initials of a teacher.
const INITIALS_CC =
  /T[DP][A-D] CC|(?<![A-Za-z])[A-Z]{2,4} [A-Z]{2,3} CC$|(?<![A-Za-z])CC (?:[a-z]{2}$|[A-Z] )/

// A period of exams is not an exam.
const BANNER_HOURS = 8
const NAMELESS_EXAM_HOURS = 6
const ON_ONE_BY_ONE = /ora(?:l|ux)(?![a-z])/i
// "EXAMENS SEMESTRE 3", "Partiel S1 M1": which course, nobody says.
const NAMELESS_EXAM =
  /^(?:(?:exam(?:en)?s?|partiels?|[ée]preuves?|[ée]crits?|ora(?:l|ux)|tests?|contr[ôo]les?|continus?|ds|cc|qcm|[ée]val(?:uation)?s?|terminal|terminaux|final|sessions?|semestres?|licences?|masters?|but|promo|groupes?|gr|ann[ée]e|[èe](?:re|me)|de|des|du|et|tiers|temps|[slm]?\d+(?!\d))(?![a-zà-ÿ])[^a-zà-ÿ0-9]*)+$/i

const isExam = (
  { title, hours }: { title: string; hours: number },
  groups: string[],
): boolean => {
  if (AROUND_AN_EXAM.test(title)) return false
  if (hours >= BANNER_HOURS && !ON_ONE_BY_ONE.test(title)) return false
  if (hours > NAMELESS_EXAM_HOURS && NAMELESS_EXAM.test(title)) return false
  let text = INITIALS_CC.test(title) ? title.replace(/CC/g, "") : title
  // The students of "M1 DS", Data Science.
  if (groups.some((group) => PROGRAMME_DS.test(group)))
    text = text.replace(/DS/g, "")
  return EXAMS.some((exam) => exam.test(text))
}
const PROGRAMME_DS = alone("DS")

const TYPES: Record<string, EventType> = {
  C: EventType.CM,
  CM: EventType.CM,
  TD: EventType.TD,
  ED: EventType.TD,
  TP: EventType.TP,
}
// "CMA" is a lecture, not "CMI", which is a degree.
const ONE_TYPE = `(CM(?![BE-SU-Z])|TD|TP(?!R\\d)|ED(?![${CAPITALS}]))(?![${SMALLS}])`
const TYPE = new RegExp(`${START}(?:${ONE_TYPE}|(t[dp])(?= ?\\d))`, "g")
const TWO_TYPES = new RegExp(
  `${START}(CM?|TD|TP|ED) ?(?:[/+&-]|et) ?${ONE_TYPE}`,
)
const MIXED: Record<string, ReadingLabel> = {
  "cm,td": "CM-TD",
  "cm,tp": "CM-TP",
  "td,tp": "TD-TP",
}
const PROJECT = /^\W*(?:S\d-)?(?:APP)?SA[EÉé](?![a-z])/

const typeOf = (match: RegExpMatchArray): EventType =>
  TYPES[(match[1] ?? match[2]).toUpperCase()]

const readType = (
  title: string,
  isAnExam: boolean,
  modules: string[],
): { type: EventType; labels: ReadingLabel[] } => {
  const is = (type: EventType, ...labels: ReadingLabel[]) => ({ type, labels })
  if (isAnExam) return is(EventType.EXAM)

  const two = TWO_TYPES.exec(title)
  if (two && TYPES[two[1]] !== TYPES[two[2]]) {
    const label = MIXED[[TYPES[two[1]], TYPES[two[2]]].sort().join()]
    return is(EventType.CLASS, ...(label ? [label] : []))
  }
  const found = [...title.matchAll(TYPE)]
  if (found.length > 0) {
    const types = new Set(found.map(typeOf))
    // "CM - Les TP intégrés": the first word of the title is the type.
    return is(
      types.size === 1 || found[0].index === 0
        ? typeOf(found[0])
        : EventType.CLASS,
    )
  }
  if (modules.length === 1)
    return is(TYPES[MODULE_LINE.exec(modules[0])?.[1] ?? ""])
  return is(PROJECT.test(title) ? EventType.PROJECT : EventType.CLASS)
}

const REMOTE = alone(
  "visio(?:conf[ée]rence)?|distanciel|[àa] distance|zoom|e-learning",
  "i",
)
const REMOTE_LINE = /^(?:cours )?(?:en |[àa] )?(?:visio|distan)|zoom\.us/i
const DEFENCE = alone("soutenances?", "i")
const NOT_A_DEFENCE = /pr[ée]pa|pr[ée]-sout|consigne/i
const ORAL = alone("ORAL|ORAUX|Oral|Oraux|oral")

const readLabels = (
  { title, location }: FetcherCalendarEvent,
  isAnExam: boolean,
  notes: string[],
): ReadingLabel[] => [
  ...(DEFENCE.test(title) && !NOT_A_DEFENCE.test(title)
    ? ["Soutenance" as const]
    : []),
  ...(isAnExam && ORAL.test(title) ? ["Oral" as const] : []),
  ...(/rattrapage|(?<![a-z])ratt?\.?$/i.test(title)
    ? ["Rattrapage" as const]
    : []),
  ...(/tiers[ -]?t(?:em)?ps|1\/3 ?T/i.test(title)
    ? ["Tiers temps" as const]
    : []),
  ...(/autonomie/i.test(title) || ALONE_AT_THE_IUT.test(title)
    ? ["En autonomie" as const]
    : []),
  ...(REMOTE.test(title) ||
  // Not "Amphi A,cours à distance": the students of the room must come.
  (location !== "" && location.split(",").every((room) => REMOTE.test(room))) ||
  notes.some((note) => REMOTE_LINE.test(note))
    ? ["À distance" as const]
    : []),
]

/** "S2-SAE2.1-05-AUTO-TDC": no teacher, unlike "604C - Auto - Cours". */
const ALONE_AT_THE_IUT = /- ?auto(?=[- _]T[DP]| *$)/i

const CANCELED = /(?<![a-zà-ÿ])(?:cours )?annul[ée]e?s?(?![a-zà-ÿ])/i

// "S2-R2.01-11-TD-TDD (Méca) Tour": semester, module, lesson, type, group.
const IUT_TITLE =
  /^((?:(?:S\d[-_])?((?:R|SAE)\d\.\d{1,2}[A-C]?)|S\d[-_]([A-Z]{3,}))[-_]\d{1,2}[a-z]?-[^( ]*(?: et TD.*)?)([^(]*)(?:\(([^)]+)\))?(.*)$/
// "R3.03 Matériaux - 13 - TPB1".
const IUT_LESSON =
  /^(R\d(?:\.[A-Z0-9]{1,4}){1,2}) (.+?) - ?([A-Za-z]?\d{1,2} ?- ?.*)$/

// A project keeps its number, which is its name.
const MODULE_CODE = new RegExp(
  `(?<![A-Za-z0-9])(?!SAE)${CODE}(?=(?:TD|TP|CM)?(?![A-Za-z0-9]))`,
  "g",
)
// "UE 4.05", "R3.AGRO.16", "3.08".
const EXAM_WORD = "(?:exam(?:en)?|DS\\.?|test|CC|partiel|CM|TD|TP|ED) "
const COURSE_NUMBERS = [
  "(?:APP)?R\\d(?:[.-] ?[A-Z][A-Z0-9&]{0,5}(?=[.-]))?[.-] ?L?\\d{1,2}(?:/\\d\\d)?(?:\\.?[A-C])?",
  "(?:ec)?U[EP] ?\\d{1,2}(?:[-. ]\\d{1,2}){0,2}[A-C]?",
  "\\d\\.(?:[A-Z]{1,4}\\.)?\\d{1,2}(?= )",
  "\\d{3}[A-Z](?= )",
  "\\([A-Z]{2}\\d{3}\\)",
]
const NUMBERS = new RegExp(
  `^((?:${EXAM_WORD})?)(${COURSE_NUMBERS.join("|")})(?![${LETTERS}0-9.])`,
  "i",
)
const SOME_TYPES = "(?:C ?[-/]? ?TD|CM|TD|TP|ED)"
const TYPE_TOKEN = new RegExp(
  `(?<![${LETTERS}0-9.])(?<! (?:de|des|du|en|les|PREPA) )(?<!salle |Salle |SALLE )(?!CMB)${SOME_TYPES}` +
    `(?: ?(?:[/&+-]|et) ?${SOME_TYPES}(?![${LETTERS}]))*` +
    "(?: ?\\d{1,2} ?(?:et|\\+|&) ?\\d{1,2}(?= |$)|[A-F]{0,2} \\d{1,2}(?= |$|[-(/])|(?:-\\d\\d)+|-[A-F]{1,2}| [A-H](?= *$)|(?:FAB)?[A-F]{0,2}\\d{0,2}[a-f]{0,4}|G\\d(?:G\\d)?)" +
    `(?![${LETTERS}0-9]| (?:[Ii]nt[ée]gr|INT[EÉ]GR))`,
  "g",
)
const GROUP_ID =
  "(?:\\d{1,2}(?:\\.\\d)?[a-z]{0,5}[A-Z]?|[A-Z]{1,4}(?:\\.?\\d)?|[A-Z][a-d]{1,3}|[a-h])"
const TITLE_GROUP = new RegExp(
  `(?<![${LETTERS}0-9])(?:(?:Groupes?|GROUPES?|Grpe|grpe|Grps?|G[Pp][Ee]?s?|Gr|GR|gr)(?:[. ]+|-|(?=\\d))${GROUP_ID}|G\\d{1,2}[A-Za-z]?(?:G\\d)?)` +
    `(?:(?: ?(?:et|ET|à|\\+|&|/|,) ?|-)(?:G[Rr]? ?)?${GROUP_ID}(?![${LETTERS}0-9]))*` +
    `(?! ?[+&,/.] ?[A-Z0-9]{1,4}(?:$|[ )]))(?![${LETTERS}0-9.])`,
  "g",
)
const REMOTE_TAIL =
  /[\s\-/(]*(?<![A-Za-zÀ-ÿ])(?:en )?(?:VISIO|DISTANCIEL|ZOOM)\)?$/i

const hasAName = (text: string) => /[A-Za-zÀ-ÿ]{3}/.test(text)

const tidy = (text: string) =>
  squeeze(text)
    .replace(/\([\s\-/+]*\)/g, "")
    .replace(/(?:\s*[-:/,+]\s*){2,}/g, " - ")
    .replace(/^[\s\-:/,.+*#]+|(?:[\s\-:/,+*#]| et(?=\s|$))+$/g, "")
    .replace(/(?<=\S)- | -(?=\S)/g, " - ")
    .replace(/^\(([^()]*)\)$/, "$1")

/** Takes "M. DUPONT" out, only for a teacher of the class. */
const withoutTeacher = (title: string, teacher: string): string => {
  const surname = teacher.split(new RegExp(` [${CAPITALS}](?=[${SMALLS}.])`))[0]
  if (surname.length < 4) return title
  const at = title.toUpperCase().indexOf(surname.toUpperCase())
  if (at < 3) return title
  const before = title.slice(0, at)
  const after = title.slice(at + surname.length)
  const courtesy = /(?:^| )(?:M\.?|m|mr|Mme|mme|MME|Mr|[A-Z]\.) ?$/.exec(before)
  const isAlone =
    /[\s(-]$/.test(before) && !new RegExp(`^[${LETTERS}0-9]`).test(after)
  // "Amphi FABRE", "Droit de la VILLE" are no teachers.
  const isAWord = /(?:amphi|salle|sortie|visite|à|de|du|la|le|des|et) $/i.test(
    before,
  )
  if (!isAlone || (isAWord && !courtesy)) return title
  // "BIOPHYS dupont S2", not "Dupont" in the name of a place.
  const found = title.slice(at, at + surname.length)
  const isWritten = found === surname || found === surname.toLowerCase()
  if (!courtesy && !isWritten) return title
  // "DUPONT Marie", or "DUPONT M".
  const first = teacher.slice(surname.length)
  const rest = after.toUpperCase().startsWith(first.toUpperCase())
    ? after.slice(first.length)
    : after.replace(new RegExp(`^${first.slice(0, 2)}\\.?(?= |$)`), "")
  return `${before.slice(0, courtesy?.index)} ${rest}`
}

const GROUP_PREFIX = "(?:groupes?|grpe?s?|gpes?|gps?|gr|g|cm|td|tp)"
const escaped = (text: string) => text.replace(/[^a-z0-9 ]/g, "\\$&")

/** "gr 02" of the title is "S3 INFO Grpe 2" in the description. */
const isListed = (token: string, groups: string[]): boolean => {
  const written = fold(token).replace(/^c ?[-/]? ?(?=td)/, "")
  const id = written
    .replace(new RegExp(`^${GROUP_PREFIX}[-. ]*`), "")
    .replace(/^0/, "")
  if (id === "") return false
  const others = groups.map(fold)
  // "G2" is "G2-TI" and "S1 GR2 STD", "2" is "1A-TD2".
  const named = new RegExp(
    `(?:^|[^a-z])${GROUP_PREFIX}[-_. ]*0?${escaped(id)}(?![a-z0-9.])`,
  )
  const last = new RegExp(`(?:[^a-z0-9]0?|t[dp]|cm|\\dg)${escaped(id)}$`)
  if (others.some((group) => named.test(group) || last.test(` ${group}`)))
    return true
  // "GR2 + LAS": each of them.
  const parts = id.split(/ ?(?:[+&/,]| et ) ?/).filter(Boolean)
  return (
    parts.length > 1 &&
    parts.every((part) =>
      part.length > 2
        ? others.some((group) => group.split(/[^a-z0-9]+/).includes(part))
        : isListed(part, groups),
    )
  )
}

interface Title {
  title: string
  groups: string[]
  note: string
}

/** The long name and the group of the line of the module. */
const readModuleTitle = (
  title: string,
  modules: string[],
): (Title & { line: string }) | null => {
  for (const line of modules) {
    const names = MODULE_LINE.exec(line)?.[2] ?? ""
    if (!names.endsWith(` - ${title}`)) continue
    const name = names.slice(0, -title.length - 3)
    const group = /(?:G\d\d|[A-D]\d\d|G[A-D]|CM[A-D]?)$/.exec(title)?.[0]
    const short = title
      .slice(0, title.length - (group?.length ?? 0))
      .replace(/ (?:CM|TD|TP)?$/, "")
    return {
      title: name.length < short.length ? short : name,
      groups: group && group !== "CM" ? [group] : [],
      note: "",
      line,
    }
  }
  return null
}

/** The group at the end of "S2-R2.10A-02-TP-TPB1", when nobody lists it. */
const unlisted = (lesson: string, groups: string[]): string[] => {
  const group = /(?<![A-Z])T[DP][A-D]\d?$/.exec(lesson.trim())?.[0]
  return group && !isListed(group, groups) ? [group] : []
}

const readTitle = (
  written: string,
  isAnExam: boolean,
  teachers: string[],
  groups: string[],
): Title => {
  const base = squeeze(written.replace(/&gt;/g, ">")).replace(
    /^[\s*#.]+|[\s*#]+$/g,
    "",
  )
  const iut = IUT_TITLE.exec(base)
  if (iut) {
    const name = tidy(`${iut[5] ?? ""} ${iut[4]} ${iut[6]}`.replace(/_/g, " "))
    return {
      title: hasAName(name) ? name : (iut[2] ?? iut[3]),
      groups: unlisted(iut[1], groups),
      note: "",
    }
  }
  const lesson = IUT_LESSON.exec(base)
  if (lesson)
    return {
      title: lesson[2],
      groups: unlisted(lesson[3], groups),
      note: "",
    }
  if (base.includes("://")) return { title: base, groups: [], note: "" }

  const taken: string[] = []
  const inTitle: string[] = []
  const take = (token: string) => {
    taken.push(token.trim())
    return " "
  }
  let text = base
    .replace(ALONE_AT_THE_IUT, " ")
    .replace(/^TD\/PI(?= - )/, "TD")
    .replace(MODULE_CODE, " ")
    .replace(/_/g, " ")
    .replace(/^[\s\-:/,.]+/, "")
    .replace(NUMBERS, (_, before: string, code: string) => {
      // The lectures of "UE 9" are named after their subject.
      if (/^U[EP] ?\d+$/i.test(code)) take(code)
      return `${before} `
    })
    .replace(REMOTE_TAIL, "")
  if (!isAnExam)
    text = text
      .replace(/^\s*(?:CM|TD|TP) (?:de |du |des |d['’])(?=\S)/, "")
      .replace(TYPE_TOKEN, (token) => {
        if (
          /\d|[A-Za-z]{3}|[ -][A-F]{1,2}$/.test(token) &&
          !isListed(token, groups)
        )
          take(token)
        return " "
      })
  text = text.replace(TITLE_GROUP, (token) => {
    if (!isListed(token, groups)) inTitle.push(token)
    return " "
  })
  text = tidy(teachers.reduce(withoutTeacher, text))
    // "3.1/3.2 - Biologie" for two groups of the list.
    .replace(/^(\d\.\d(?:\/\d\.\d)*) - /, (found, ids: string) =>
      ids.split("/").every((id) => isListed(id, groups)) ? "" : found,
    )
  // "TP solutions" is now "Solutions".
  if (/^[a-zà-ÿ]{3}/.test(text) && !base.startsWith(text.slice(0, 3)))
    text = text.charAt(0).toUpperCase() + text.slice(1)
  if (!hasAName(text)) return { title: base, groups: [], note: "" }
  return { title: text, groups: inTitle, note: taken.join(" ") }
}

// Commas that do not separate two rooms.
const EQUIPMENT_AFTER_COMMA =
  /, ?(?:HDMI|pas VGA|micros(?:\+cravate)?|Amu prod)(?:\.|\))*(?=,|$)/gi
const EQUIPMENT =
  /\s*(?:"?(?:avec|sans) VP"?|\((?:avec|sans) VP[^)]*\)?|-? *(?:Equipée |Pédagogie active - )?VPI\.?|-? *VIDEO PROJECTEUR|-? *(?:Prioritaire|PRIVE)(?: [^(]*)?|(?:- ?)?M[DP]\*?(?: à M\..*)?|VP(?: (?:vid[ée]o|visio|micros?|acces .*))?)\s*$/i

const RESERVED = / - (?:réservé|Priorité) [^-(]*(?= - | \(|$)/

// A mark of the planners: "MP 15 postes", "MD à Mme X", "MP VP INFORMATIQUE".
const MARK_AND_REMARK =
  /(?<=\S)(?: -)? M[DP](?: (?:- )?(?:\d+ postes|[àA] M.*|Direction.*|en travaux|TV|VP .*|Ecran .*))?$/

const readRoom = (room: string): string => {
  let name = squeeze(room).replace(RESERVED, "").replace(MARK_AND_REMARK, "")
  for (let i = 0; i < 4 && EQUIPMENT.test(name); i++) {
    const rest = name.replace(EQUIPMENT, "")
    if (!rest) return name
    name = rest
  }
  // "A109 - (BAT AMPHI) -" and "0.05B - Bât B (ancienne salle ...)".
  return name
    .replace(/ -+ \(/g, " (")
    .replace(/ \(ancienne? [^)]*\)$/i, "")
    .replace(/[ -]+$/, "")
}

const readLocation = (location: string): string => {
  const rooms = location
    .replace(EQUIPMENT_AFTER_COMMA, "")
    .split(",")
    .map(readRoom)
    .filter((room) => room && room !== "*")
  return [...new Set(rooms)].join(", ")
}

export const univamuReader: SchoolReader = (event): Reading => {
  const { teachers, groups, modules, notes } = readLines(event.description)
  const isCanceled = CANCELED.test(event.title)
  // "Droit civil TD ANNULE CAR GREVE": the reason goes to the notes.
  const [, kept, reason] = /^([^]*?)( ID de réunion[^]*)?$/i.exec(
    event.title,
  ) ?? ["", event.title, ""]
  const written = squeeze(isCanceled ? kept.replace(CANCELED, " ") : kept)
  const hours = (event.end.getTime() - event.start.getTime()) / 3_600_000
  const isAnExam = isExam({ title: written, hours }, groups)
  const { type, labels } = readType(written, isAnExam, modules)
  const module = readModuleTitle(written, modules)
  const clean = module ?? readTitle(written, isAnExam, teachers, groups)
  const said = new Set([event.title, written, clean.title].map(fold))
  return {
    title: clean.title,
    location: readLocation(event.location),
    teachers,
    type,
    labels: [...labels, ...readLabels(event, isAnExam, notes)],
    groups: [...groups, ...clean.groups],
    canceled: isCanceled,
    notes: [
      ...(clean.note ? [clean.note] : []),
      ...(reason ? [reason.trim()] : []),
      ...[...modules.filter((line) => line !== module?.line), ...notes]
        .map((note) => note.replace(LEADING_CODES, ""))
        .filter((note) => note && !said.has(fold(note))),
    ],
  }
}
