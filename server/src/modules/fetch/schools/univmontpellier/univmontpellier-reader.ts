import { EventType } from "modules/fetch/models/event.model"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import {
  CAPITALS,
  fold,
  SMALLS,
  squeeze,
  unique,
} from "modules/fetch/readers/text"

/*
 * ADE. A description holds the stamp of the pay office, sometimes a note
 * between planners, the groups, the full name of the course (sciences), then
 * the teachers and the state of their pay, in any order.
 */

const PAY_STAMP = /^#(?:VERIFIE|TRANSFERE|MOIS\d+)#/
/**
 * The state of the pay of the teachers. "Annulé" is one of them, and the class
 * is not cancelled.
 */
const PAY_STATES = new Set([
  "Transféré",
  "Validé",
  "A valider",
  "Staps validation",
  "Attesté",
  "Non attesté",
  "Visibilité",
  "Refusé",
  "Annulé",
])
const EQUIPMENT = /^(?:Sans-)?ChariotPC_\d/

/** "DUPONT   MARIE": ADE puts three spaces before the first name. */
const TEACHER = new RegExp(
  `^([${CAPITALS}](?:[${CAPITALS}' .-]| / )*?) {3}([${CAPITALS}][${CAPITALS}' .-]*)$`,
)
const NOT_A_PERSON = /^(?:ZZ |VUE? |PROJET {3}|VACATAIRE)|A DEFINIR/

const LINK = /https?:\/\//i
/** What planners write to each other, and what they know about a student. */
const OFFICE_NOTE =
  /\b(?:abs d[eu]|conflit|bloc(?:us|age)|excel|erreur|garder|reppot\w+|initialement|[aà] confirmer|valid[eé]e|attribu[eé]e|surveillants?|teach(?:ers?)?|profs|mails?|demandes?|demand[eé]e?|dmd|vue? avec|attention|bouger|besoin|proches?|rajouter|prendre|pouvant|b[eé]quilles?|handi\w*|pmr)\b|\bd[eé2]?plac(?:er|[eé])|\bok$|^salles? en mode|une salle|grandes? salles?|salles? dont|non trouv[eé]|^salle ?:$/i
const REMARK =
  /\b(?:mel|salles?|amphi|voir|learning|visio|virtuelle|saisir|num[eé]rique|informatique|r[eé]serv\w+)\b/i
const ROOM = /^[A-Z] ?\d{3}$|^[IJ]\d$|^[^A-Za-zÀ-ÿ]*$|^amphi|\bsalles? \w/i

/**
 * "MARIE DUPONT", with one space only: a student who follows the class alone,
 * from an exchange or with special needs. This is nobody else's business.
 */
const STUDENT = new RegExp(
  `^(?!.*\\b(?:SALLE|AMPHI|PEIP|STUDENTS|UNIQUEMENT)\\b)(?=.*[${CAPITALS}]{4})[${CAPITALS}]{3,}(?:(?: | & |-)[${CAPITALS}]{3,}){0,3}$|^[${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)? [${CAPITALS}]{4,}$|[ée]tudiante?\\b`,
)

const GROUP_START =
  /^\*?(?:\(\dA\) ?)?\[?(?:L ?[1-3]|M ?[12]|LP|DU|DIE|B?UT|DE Psycho|DE Audio|DF[AG]|DOUBLE|Double L|CMI|LICENCE|MASTER|Master \d|INFO GR|PCSI|SVSE|SCV|LAS|CUPGE|PEIP|TEE|(?:IG|MI|GBA|MAT|MEA|STE|MSI|SE|EGC|PROD|GI|DO)\d|EII|TC|T[DP]|Cert {1,2}CAP|S\d|G[rR]\b|[Gg]roupe(?!s? (?:et|de|des) [a-zà-ÿ])|DEUST|Talents |S[ée]rie|Orthop|ELAN|Bi-licence|BLOC \d|(?:MPF|ACQ|SYN|Fr|[12])_|BIO-ME|PCAV|MA1|Magist)/
const GROUP_SHORT =
  /^(?=.{1,8}$)[A-Z]{0,5}-?\d?[A-Z]?\d?'?(?:[ -][A-Z]\d?\w?)?$|^(?:CFr|IFr|RFr|REn)\d?$|^[ABC]-?\d(?:_\d)? ?-?S(?:emestre-)?\d$/
const GROUP_WORD = /[- ](?:TOUS|PROMO|promo$|Gr ?[A-Z]\d?\b|G\d[ab]?\b)/

const isGroup = (line: string) =>
  !ROOM.test(line) &&
  (GROUP_START.test(line) ||
    (!REMARK.test(line) && (GROUP_SHORT.test(line) || GROUP_WORD.test(line))))

/** Neither the name of a course nor something to read before class. */
const NOT_A_COURSE = new RegExp(
  `^(?:Classe mobile|(?:Sous )?[Pp]ortail|[Aa]synchrone|[${CAPITALS}][${SMALLS}'-]+ [${CAPITALS}]{2,}$|[${CAPITALS}]+ [${CAPITALS}]+$)`,
)

/** "HAX999V": sciences write the name of the course in the description. */
const SCIENCES_CODE =
  "(?<![A-Z0-9])H[A-Z0-9]{2}(?:\\d{3}|[A-Z]\\d{2})[A-Z]{0,2}\\d?(?![a-z0-9])"
const HAS_SCIENCES_CODE = new RegExp(SCIENCES_CODE)
const LEADING_CODE = new RegExp(`^${SCIENCES_CODE}[\\s:-]*`)

const capitalize = (name: string) =>
  name
    .toLowerCase()
    .replace(/(^|[ '-])(\S)/g, (_, before: string, letter: string) => {
      return before + letter.toUpperCase()
    })

const readLines = (description: string) => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  // The line just before the first teacher or the first state.
  let course: string | undefined
  let isAbove = true
  for (const raw of description.split("\n")) {
    // The stamp is sometimes glued to a note: "Amphi D#MOIS9#".
    const line = raw.replace(/(\S)#[A-Z]+\d*#.*$/, "$1").trim()
    if (!line || PAY_STAMP.test(line) || EQUIPMENT.test(line)) continue
    const teacher = TEACHER.exec(line)
    if (PAY_STATES.has(line) || teacher || NOT_A_PERSON.test(line)) {
      isAbove = false
      if (teacher && !NOT_A_PERSON.test(line))
        teachers.push(`${teacher[1]} ${capitalize(teacher[2])}`)
      continue
    }
    if (LINK.test(line)) {
      notes.push(squeeze(line))
      continue
    }
    if (OFFICE_NOTE.test(line)) continue
    const isGroupLine = isGroup(line)
    // "*PCSI - Gr G" and "[PEIP-A2]" lose their marks.
    if (isGroupLine)
      groups.push(
        squeeze(line.replace(/^\*/, "").replace(/^\[([^[\]]+)\]$/, "$1")),
      )
    else if (!STUDENT.test(line))
      notes.push(squeeze(line.replace(LEADING_CODE, "")))
    if (isAbove) course = isGroupLine ? undefined : squeeze(line)
  }
  return {
    teachers: unique(teachers),
    groups: unique(groups),
    notes: unique(notes),
    course:
      course && !ROOM.test(course) && !NOT_A_COURSE.test(course)
        ? course
        : undefined,
  }
}

/** Some names lose a letter on their way: "Système d?information". */
const repair = (text: string) =>
  squeeze(
    text
      .replace(/([A-Za-z])´/g, (_, letter: string) =>
        `${letter}\u0301`.normalize("NFC"),
      )
      .replace(/\b([dlnsDLNS]|[Qq]u)\?(?=[a-zA-ZÀ-ÿ])/g, "$1'")
      .replace(/ \? /g, " - ")
      .replace(/_FDS$/, ""),
  )

const NOT_IN_A_WORD = "(?<![A-Za-zÀ-ÿ0-9])"
const END_OF_WORD = "(?![A-Za-zÀ-ÿ])"
const word = (pattern: string, flags = "") =>
  new RegExp(`${NOT_IN_A_WORD}(?:${pattern})${END_OF_WORD}`, flags)

const AROUND_AN_EXAM =
  /soutenances?|auto-?[ée]val|retour (?:de )?test|entrainement|organisation d'un examen|consultations? d[e'e]s? ?copie|correction|(?<!p)r[ée]vision|pr[ée]pa\w*[ -]|se pr[ée]parer|entra[iî]nement|\br[ée]v\.|r[ée]union|crit[eè]res|examens? (?:courants?|compl[ée]mentaires? en|cliniques?)|conf[ée]rences? de m[ée]thodologie/i
const EXAM = [
  word(
    "examens?|exams?|partiels?|DST|kh[oô]lles?|[ée]preuves?|devoirs? (?:blanc|encadr[ée]|surveill[ée])\\w*|concours blancs?|2nde? (?:chance|evaluation)|seconde chance|TOEIC blanc|galop|[ée]valuation (?:orale|[ée]crite|\\d+ oral)",
    "i",
  ),
  word("DS\\d*|CC\\d?|CT(?= )|EXA|ECOS"),
  word("tiers[- ]temps|1/3 temps", "i"),
  /contr[oô]les?(?: continus?| terminal| terminaux| final| \d)/i,
  /\bCONTROLE\b/,
  /^[ée]val(?:uation)?(?: ?: |s? (?:CC|TP|SAE)\b)/i,
  /(?<!\bET |\bD['’]|\bDE |\bL['’])\bEVAL(?:UATION)?\b/,
  // "Arts visuels LIC 3 Evaluation", not "Techniques d'évaluation".
  /(?<=[)\dA-Z] |[-(] ?|^[^()]*\b[A-Z][A-Za-z]+ )(?<!\bet |\bd['’]|\bde )[ée]val(?:uation)?\.?\)?$/i,
  /(?<!suivi.*)(?:\bT[DP]\d*|\b(?:SA[EÉé]|Sa[eé]) ?\d[\d.]*|séances|\() ?[-:]?[ée]val(?:uation)?(?= (?:moodle|SA[EÉé]|TP|ECBU|[A-Z]\d?$))/i,
  /^DEVOIR\b/,
  /\bT[DP] contr[oô]le (?!de |des |et |qualit|moteur|commande|non )/i,
  /(?<!point de )\bcontr[oô]le SA[EÉé]/i,
  /(?:[-,(] ?|\bTD )test(?: final)?\)?$|\btest (?:final\b|TOUS$|gr[A-H]$)/i,
  /^test[ -](?!(?:d[eu]s?|et|entr[ée]e|rentr[ée]e|harmo|niveau|europ[ée]en|licence|initial|positionnement|culture|maths fran[cç]ais)\b|d['’]|&)/i,
  /\bQCM final|\bquiz #\d|^interros?$/i,
  /^ora(?:l|ux) (?!.*(?:projet|soutien|pr[ée]pa))|\bCOA oral\b/i,
]
/** "Contrôle Acoustique" is a test, "Contrôle Physique Ondulatoire TD" is not. */
const TEST =
  /(?:^|^tiers temps |\d-)contr[oô]les? (?!de gestion|et |moteur|qualit|des? |commande|non destructif)/i
/** Nobody sits for so long: the days of an exam session. */
const BANNER_HOURS = 8
const NAMELESS_EXAM_HOURS = 6
/** "EXAMENS DFGSM3 session 2": which course, nobody says. */
const NAMELESS_EXAM =
  /^(?:(?:exam(?:en)?s?|partiels?|[ée]preuves?|[ée]crits?|contr[oô]les?|continus?|terminal|terminaux|final|devoirs?|blancs?|ds|dst|cc|ecos|facultaires|rattrap+ages?|sessions?|semestres?|promos?|r[ée]serve|tiers|temps|tous|t[dp]|et|de|staps|orthophonie|psychomotricit[ée]|df[ag]s\w*|[slma]?\d+(?!\d)a?)(?![a-zà-ÿ])[^a-zà-ÿ0-9]*)+$/i

// "TD1 préparation du TP Biochimie" is not a lab.
const KIND = new RegExp(
  `(?<!${NOT_IN_A_WORD}(?:du|de|des|aux?|post|les?|un|après|avant|[ée]val(?:uation)?|r[ée]sultats|pr[ée]pa\\w*) )${NOT_IN_A_WORD}(?:(CM)(?:s| ?\\d{1,2}(?!\\d))?|(C[MT]?TD|TD|ED|TP|[Tt]p|td)(?:s|i|b| ?\\d+|( ?\\d*[A-H]\\d?|G[AB]))?)${END_OF_WORD}`,
  "g",
)
const MIXED: Record<string, ReadingLabel> = {
  "CM,TD": "CM-TD",
  "CM,TP": "CM-TP",
  "TD,TP": "TD-TP",
}
const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}

const kindsOf = (title: string) => {
  const found = [...title.matchAll(KIND)]
  // In "TP Microbiologie TDB", TDB is the group.
  const alone = found.filter(([, , , group]) => !group)
  const isBoth = /CM ?[-/+&] ?TD/.test(title)
  return unique(
    (alone.length > 0 && !isBoth ? alone : found).flatMap(
      ([, lecture, other]) => {
        if (lecture) return ["CM"]
        if (/^C.*TD$/.test(other)) return ["CM", "TD"]
        return [other === "ED" ? "TD" : other.toUpperCase()]
      },
    ),
  ).sort()
}

const PROJECT = word(
  "(?<!(?:gestion|management|p[ée]dagogie|conduite|m[ée]thodologie|programmation|et|de) (?:de |du |d'|un )?)projets?(?! (?:professionn|personnel|et ))|SA[EÉeé] ?[\\d.]*|PTUT|Ptut|PFE|PIM|portfolio",
  "i",
)
const SOUTENANCE = /soutenances?/i
const NOT_A_CLASS =
  /r[ée]union|rentr[ée]e|conf[ée]rence|forum|journ[ée]e|accueil|pr[ée]sentation|information/i

const isExamTitle = (title: string, kinds: string[], hours: number) =>
  !AROUND_AN_EXAM.test(title) &&
  hours <= BANNER_HOURS &&
  !(hours > NAMELESS_EXAM_HOURS && NAMELESS_EXAM.test(title)) &&
  (EXAM.some((pattern) => pattern.test(title)) ||
    (kinds.length === 0 && TEST.test(title)))

const readType = (
  title: string,
  kinds: string[],
  { hours, location }: { hours: number; location: string },
  groups: string[],
) => {
  if (isExamTitle(title, kinds, hours)) return EventType.EXAM
  if (SOUTENANCE.test(title))
    return PROJECT.test(title) ? EventType.PROJECT : EventType.CLASS
  // "Travail en autonomie - TPC2": the group is there, not the teacher.
  const isAlone = /\bautonomie\b/i.test(title)
  if (kinds.length === 1 && !isAlone) return TYPES[kinds[0]]
  if (kinds.length > 1 || NOT_A_CLASS.test(title)) return EventType.CLASS
  if (PROJECT.test(title)) return EventType.PROJECT
  // The room alone is wrong one time out of two, both never are.
  const isLab =
    HAS_SCIENCES_CODE.test(title) &&
    /^(?:Salle )?TP/.test(location) &&
    groups.length > 0 &&
    groups.every((group) => /(?<![A-Za-z])TP/.test(group) && !/TD/.test(group))
  return isLab ? EventType.TP : EventType.CLASS
}

/** After a code, these say more than a group and stay in the title. */
const SAYS_MORE =
  /\bCC\d?\b|\bCT\b|\bDST?\b|contr[oô]le|partiel|soutenance|rattrap|session|\boral|oraux|tiers|1\/3|[ée]preuve|projet|sortie|terrain|visite|travail|r[ée]union|stage|tutorat|soutien|cr[ée]neau|consultation|correction|devoir|rentr|test|[ée]valuation|report|s[ée]minaire|conf[ée]rence|cours|autonomie|pr[ée]sentation|(?<!p)r[ée]vision|\bexam(?:en)?s? (?:\d|TP$|CC|sur |quiz|substitution)/i
const letters = (text: string) => fold(text).replace(/[^a-z0-9]/g, "")

const GROUP_FILLERS = new Set(
  "g gr grp grpe gp gpe groupe td tp cm cmtd ctd ed et pe lpe tous promo but".split(
    " ",
  ),
)
/** "TDA", "Gr A" and "Groupe A" are all "a", "LIC 1" and "L1" are "l 1". */
const groupParts = (text: string) =>
  Array.from(fold(text).matchAll(/[a-z]+|\d+/g), ([part]) => part)
    .map((part) =>
      part
        .replace(/^(?:t[dp]g?|gr?)([a-h])$/, "$1")
        .replace(/^lic(?:ence)?$/, "l")
        .replace(/^0(?=\d)/, ""),
    )
    .filter((part) => !GROUP_FILLERS.has(part))
/** Whether the title only says again which groups come. */
const isKnownGroup = (text: string, groups: string[]) => {
  const known = new Set(groups.flatMap(groupParts))
  // "Info" is short for "Informatique".
  const isShort = (part: string) =>
    part.length > 2 && [...known].some((name) => name.startsWith(part))
  return groupParts(text).every(
    (part) =>
      known.has(part) ||
      isShort(part) ||
      // "Gr2" comes with "groupe B".
      (/^[1-8]$/.test(part) && known.has("_abcdefgh"[Number(part)])),
  )
}

const CODE_FIRST =
  /^(?:(?:UE|ECUE|Ecue)[ -]?[A-Z]{0,4}-?\d[\d.]*[A-Z]?(?![a-z])(?:(?: ?, ?| et | )\d{3,4}(?:\.\d)?(?= ))*|XA\dS\d{3}[A-Z]?(?= )|R\d\.(?:[A-Z\d]+\.)?V?\d+(?:\/\d+)?(?=[ :_-])|BUT\d_SAB(?:-\d)?_)[\s:\-_–]*/
// "TP massé Rugby": a practice on a few days, and the name needs its "TP".
const KIND_FIRST =
  /^(?:(?:CMTD|CTD|CM|TD|TP)(?! {1,3}mass[ée])(?:[A-H]\d?| [A-H]\d?(?= )|i?-?\d?(?=_))?(?![A-Za-z0-9.])|UE(?= [A-ZÀ-Þ][a-zà-ÿ])|L\d ?PE(?: [A-C](?: et [A-C])?| \d(?= -))?(?![A-Za-z])|[LM][1-3](?: [A-D])?(?= (?:(?:TD|CM|DST) )?(?:UE|ECUE|Ecue|TD|CM)))[\s:\-_–]*/
const KIND_LAST =
  /[\s:\-_–(]*(?:(?<![A-Za-z0-9])\d_(?:TD[A-H](?:&[A-H])?|SAB-\d|BMB-\d)|(?<![A-Za-z0-9]|\d_)(?:CMTD|CTD|CM|TD|TP|ED)(?: ?[A-H]?\d{0,2}|G[AB])|LIC(?:ENCE)? ?[1-3]|(?<![A-Za-z0-9])[LM][1-3](?: (?:LPE|M2PE|M2E|PEFE|MEEF))?(?: ?G\d[ab]?)?|(?<![A-Za-z0-9])(?:G|Gr|GR|Grp|Gp)[ .]?(?:\d{1,2}[ab]?|[A-H]\d?)|BMB-?\d)(?: duo)?\)?\s*$/
const NEEDS_MORE =
  /(?:^| )(?:avec|et|de|des|du|en|sans|la|le|au|vers|pour|ni|ou)$|[+&/,]$/i
const EXAM_LAST = /[\s,:\-_–(]+(?:examen|exam|partiel|DST|DS|CC)\)?$/i
const EXAM_FIRST = new RegExp(
  `^(?:[Ee]xamens?|EXAMENS?|[Ee]xam|EXAM|[Pp]artiel|DST(?: 2nde EVALUATION| [Aa]cad[ée]mique)?|CC|DS|[Rr]attrapage|RATTRAPAGE|[Cc]ontr[oô]le)(?: ?[:_-] ?| )(?=R\\d|E?C?UE |(?!Continu|Final|Terminal)[${CAPITALS}][${SMALLS}]{3})(?!.*(?:semestre|session|promo|groupe|cours))`,
)

const isName = (text: string) =>
  text.length >= 4 && new RegExp(`[${CAPITALS}${SMALLS}]{3}`).test(text)

/** "Finance d'entreprise - Marie", "Droit - M Dupont", once she is known. */
const withoutTeacher = (title: string, teachers: string[]) => {
  const last = /(?<!(?:^|[ -])[A-Z]) ?[-–] ?((?:[A-Z]-)?[^-–]+)$/.exec(title)
  if (!last || teachers.length === 0) return title
  const words = fold(last[1])
    .split(/[ .-]+/)
    .filter(Boolean)
  const isTeacher = teachers.some((teacher) => {
    const names = fold(teacher).split(/[ -]+/)
    return (
      words.some((part) => part.length > 2) &&
      words.every((part) =>
        names.some((name) =>
          part.length === 1 ? name.startsWith(part) : name === part,
        ),
      )
    )
  })
  return isTeacher ? title.slice(0, last.index) : title
}

const upperFirst = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1)

/** The name of the course, and what was cut and says something. */
const cleanTitle = (title: string, teachers: string[], isExam: boolean) => {
  const cut: string[] = []
  const remove = (text: string, pattern: RegExp) => {
    const match = pattern.exec(text)
    if (!match) return text
    const rest = (
      match.index === 0
        ? text.slice(match[0].length)
        : text.slice(0, match.index)
    ).trim()
    const isAcronym = match.index === 0 && /^[A-Z]{3}$/.test(rest)
    if (
      !(isAcronym || isName(rest)) ||
      (match.index > 0 && NEEDS_MORE.test(rest))
    )
      return text
    cut.push(match[0].replace(/^[\s:\-_–(]+|[\s:\-_–)]+$/g, ""))
    return rest
  }
  // "UE 607 LIC 3 et UE 309 LIC 2": each year goes with its course.
  const isForMany = /\bE?C?UE\b.*\bE?C?UE\b/.test(title)
  let name = withoutTeacher(title, teachers)
  for (let i = 0; i < 3; i++) {
    const before = name
    if (isExam) {
      name = remove(name, EXAM_LAST)
      name = remove(name, EXAM_FIRST)
    }
    if (!isForMany) name = remove(name, CODE_FIRST)
    name = remove(name, KIND_FIRST)
    if (!isForMany) name = remove(name, KIND_LAST)
    if (name === before) break
  }
  name = name
    .replace(/(?<!(?:^|[ (])\d)_+/g, " ")
    .replace(/^(SA[EÉé] ?\d\.\d+)-(?:CM|TD|TP) (?=\S)/, "$1 - ")
    .replace(/ -$/, "")
  return {
    name: cut.length > 0 ? name.replace(/^[a-zà-ÿ]{2}/, upperFirst) : name,
    cut,
  }
}

/** A bare kind says nothing more than the type, a code says nothing at all. */
const NOTHING_NEW =
  /^(?:UE|CMTD|CTD|CM|TD|TP|ED|examens?|exam|partiel|rattrapage|DST|DS|CC|contr[oô]le|(?:E?C?UE[ -]?(?!\d{1,2}$)|XA\dS|R\d\.).*)?$/i
/** "Série 1 GrD", "B2" and "BUT2_SAB", not "NPP", "TPi-3" or "UE 5". */
const isCutGroup = (text: string) =>
  !/^(?:UE|TPi)|duo$/.test(text) &&
  (GROUP_START.test(text) ||
    GROUP_WORD.test(text) ||
    /\bGr|\bS[ée]rie |^(?:LIC|BUT)|^(?:G|G?[A-H])\d{0,2}$/.test(text))
/** "CM4" is the fourth class. */
const SESSION = /^(?:CM|TD|TP|ED)[ -]?\d+$/

const readTitle = (
  title: string,
  lines: ReturnType<typeof readLines>,
  isExam: boolean,
) => {
  const sort = (name: string, removed: string[]) => {
    const cut = removed.flatMap((text) =>
      text.split(/[\s-]*\b(NPP)\b[\s-]*/).filter(Boolean),
    )
    const isNew = (text: string) =>
      !NOTHING_NEW.test(text) &&
      (SESSION.test(text)
        ? !lines.groups.some((group) => letters(group).includes(letters(text)))
        : !isKnownGroup(text, lines.groups))
    const news = cut.filter(isNew)
    const isForGroups = (text: string) =>
      !SESSION.test(text) && isCutGroup(text)
    const groups = news.filter(isForGroups)
    const notes = news.filter((text) => !isForGroups(text))
    return { title: name, groups, notes }
  }
  if (HAS_SCIENCES_CODE.test(title) && lines.course) {
    const extra = squeeze(
      title
        .replace(new RegExp(SCIENCES_CODE, "g"), " ")
        .replace(/\bX\d{4}[A-Z]?\b| ok$|\d ?(?:teach|profs?(?: abs)?)$/gi, " "),
    ).replace(/^[\s/:+_–-]+|[\s/:+_–-]+$/g, "")
    const name = repair(lines.course)
    if (SAYS_MORE.test(extra)) return sort(`${name} - ${extra}`, [])
    const rest = extra.replace(/^examens?\b[\s-]*|[\s-]*\bexamens?$/i, "")
    // "Optique NPP1", for the course "Optique"
    return sort(name, [
      rest.startsWith(`${name} `) ? rest.slice(name.length + 1) : rest,
    ])
  }
  const { name, cut } = cleanTitle(repair(title), lines.teachers, isExam)
  // "Soutenance Marie DUPONT": which student, nobody else has to know.
  const withoutStudent = name.replace(
    new RegExp(
      `^(Soutenance|SOUTENANCE) [${CAPITALS}][${SMALLS}-]+ [${CAPITALS}-]{4,}$`,
    ),
    "$1",
  )
  return sort(withoutStudent, cut)
}

const readLabels = (
  title: string,
  location: string,
  kinds: string[],
  type: EventType,
): ReadingLabel[] => {
  const isExam = type === EventType.EXAM
  const mixed = MIXED[kinds.join(",")]
  const labels: [ReadingLabel, boolean][] = [
    [
      "À distance",
      /classe virtuelle|cours en ligne|distanciel/i.test(location) ||
        (!location && /\b(?:asynchrone|distanciel|zoom|visio)\b/i.test(title)),
    ],
    [
      "En autonomie",
      /\ben[- ]autonomie\b|\bautonomie \(|- autonomie$/i.test(title),
    ],
    ["Soutenance", SOUTENANCE.test(title)],
    ["Oral", isExam && /\b(?:oral|oraux)\b/i.test(title)],
    [
      "Rattrapage",
      /rattrap+age|(?:2nde?|seconde) (?:chance|evaluation)/i.test(title),
    ],
    [
      "Tiers temps",
      isExam &&
        /^(?:tiers[ -]temps|1\/3 ?temps)|[-_:] ?(?:tiers[ -]temps|1\/3 ?temps)\b/i.test(
          title,
        ),
    ],
  ]
  return [
    ...(mixed && !isExam ? [mixed] : []),
    ...labels.flatMap(([label, isTrue]) => (isTrue ? [label] : [])),
  ]
}

const readRooms = (location: string) =>
  unique(
    location
      .split(",")
      .map(squeeze)
      .filter((room) => room && room !== "Salle indéterminée"),
  ).join(", ")

export const univmontpellierReader: SchoolReader = (event) => {
  const original = squeeze(event.title)
  const lines = readLines(event.description)
  const kinds = kindsOf(original)
  const hours = (event.end.getTime() - event.start.getTime()) / 3_600_000
  const type = readType(
    original,
    kinds,
    { hours, location: event.location },
    lines.groups,
  )
  const { title, groups, notes } = readTitle(
    original,
    lines,
    type === EventType.EXAM,
  )

  return {
    title,
    location: readRooms(event.location),
    teachers: lines.teachers,
    type,
    labels: readLabels(original, event.location, kinds, type),
    groups: unique([...lines.groups, ...groups]),
    notes: unique([
      ...lines.notes.map(repair).filter((note) => note && note !== title),
      ...notes,
    ]),
  }
}
