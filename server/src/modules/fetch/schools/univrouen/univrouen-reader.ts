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

/*
 * ADE. The title is "KIND group code Name", the health faculty writes the kind
 * at the end. The description is a list of lines without labels: the name of
 * the activity, groups, and teachers as "LAST FIRST", in any order.
 */

const key = (text: string) => fold(text).replace(/[^a-z0-9]+/g, "")

// Words written in capitals in groups, courses and remarks of this school.
const NOT_A_NAME = new Set(
  (
    "TD TP CM ED ES EF CD AB BC GH DEFG DF PB EG CC CT TT DS UE EC SAE EAD ARE CMAD TDAD TER PVE EA FI FA FC FIC ALT GR GRP GRPE GRPS GROUPE GROUPES DIV " +
    "BUT DUT LP LAP LAS LICENCE LICENCES MASTER PROMO SECTION OPTION OPTIONS PARCOURS PORTAIL FILIERE OFFICINE INDUSTRIE INTERNAT IEJ CRFPA ENM ENSP CNEMI RGPD ESP ALL BISE IVCM APPN APAS CAB " +
    "SPIMR GAIA SME BDMRC BDRMC MDEE MMPV BI BS MCP GIL SIME GEII GEA GMP RT RSDD PCP DPE NCP NPC PTIPS PNC SPS STAPS TDAH TOP AES ECO ESS PME GPRH GRH CO PC EEA " +
    "SEMESTRE SEMAINE ANNEE VISIO DISTANCIEL AUTONOMIE EXAMEN EXAMENS PARTIEL PARTIELS SURVEILLANCE INTERVENANT INTERVENANTE INTERVENANTS VACATAIRE VACATAIRES ENSEIGNANT ENSEIGNANTS " +
    "VACANCES STAGE STAGES PROJET REUNION TUTORAT RATTRAPAGE SALLE AMPHI BATIMENT COURS ET EN PAR UN UNE POUR SUR AUX AVEC SANS " +
    "CHIMIE BIOLOGIE PHYSIQUE ANIMALE VEGETAL VEGETALE CULTURE NUMERIQUE OUTILS MATHEMATIQUES DETERMINATION STRUCTURALE ANGLAIS SCIENTIFIQUE ORTHOPHONIE HYGIENE SANTE DROIT " +
    "TENNIS FOOTBALL GYMNASTIQUE NATATION RUGBY DANSE JUDO"
  ).split(" "),
)
const PARTICLE = /^(?:DE|DU|DES|LE|LA|EL|AL|DI|DA|VAN|BEN|AIT)$/
// ADE leaves an accented letter small in a name in capitals: "GRéGORY".
const NAME_WORD = new RegExp(`^[${CAPITALS}][${CAPITALS}à-öø-ÿ'’-]*$`)
const FIRST_NAME = new RegExp(
  `^[${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)?$`,
)

/** "LAST FIRST", "LAST First" or "LAST F." */
const readTeacher = (line: string): string | null => {
  if (line.length < 6 || line.length > 48 || /\d/.test(line)) return null
  // "(TURN)": the hospital or the service of the person.
  const words = line.replace(/ \([A-Z]{3,8}\)$/, "").split(" ")
  if (words.length < 2 || words.length > 7) return null

  const last = words[words.length - 1]
  const lastNames = words.slice(0, -1)
  if (!lastNames.every((word) => NAME_WORD.test(word))) return null
  const isInitial = /^[A-Z]\.?$/.test(last)
  if (!isInitial && !NAME_WORD.test(last) && !FIRST_NAME.test(last)) return null

  const folded = words.map((word) => fold(word).toUpperCase())
  const isGroup = folded.some(
    (word) =>
      !PARTICLE.test(word) &&
      word.split("-").some((part) => part.length > 1 && NOT_A_NAME.has(part)),
  )
  if (isGroup || words.every((word) => word.length <= 2)) return null
  // "BISE B" is a group, "DUPONT B" a person.
  if (/^[A-Z]$/.test(last) && words[0].length < 5) return null
  return words.join(" ")
}

const LAST_FIRST = new RegExp(
  `^[${CAPITALS}][${SMALLS}]{3,}(?:-[${CAPITALS}][${SMALLS}]+)? [${CAPITALS}][${SMALLS}]{3,}(?:-[${CAPITALS}][${SMALLS}]+)?$`,
)
const COURSE_ENDING = /(?:ique|tion|ment|ite|ing|ale|aire|iel)s?(?![a-z])/
/** "Dupont Marie" and "A. DUPONT": sure only when nobody else is written. */
const isLonelyTeacher = (line: string) =>
  /^[A-Z][a-z]?\. [A-Z][A-Z'-]{3,}$/.test(line) ||
  (LAST_FIRST.test(line) && !COURSE_ENDING.test(fold(line)))

const GROUP_WORD =
  /^(?:gr(?:[oue]*pe?|o+ue)s?|cohorte|promo|section|semestre|option|parcours|filiere|specialites?|portail|licences?|lap|las|masters?|m[12]|l[1-3]|but ?\d?|dut|lp|du|d[ue]pac|dfgs\w*|dfas\w*|ph\d|pharmacie|orthophonie|droit l\d|iej|bise|ivcm|appn|alt|fi|fa|a2ia|deust|mineures?|mixte)(?![a-z])/
/** "3 MMPV Alt", "TP2 BDMRC", "Gr 3 LAS", "L3Chimie S5" */
const GROUP_OF_TRACK =
  /^(?=.{1,24}$)(?:g(?:r|rp)? ?\d|\d ?[a-z]? |l\d[a-z\d]+ s\d|[a-k] - |.* (?:alt|fic|sme|mmpv|bdr?mr?c)$)/
const GROUP_OF_KIND =
  /^(?:td|tp|cm|ed)[-_ ]?(?:\d{1,2} ?[a-k]{0,4}|[a-z]{1,2})\d?(?: ?- ?[a-z-]{2,6})?$/
const SCHOOL_YEAR = /\d ?(?:ere|re|eme|e|nde) annee/
/** "GC1AB", "RT1 CD", "1B ESP", "AB ALT" */
const GROUP_CODE =
  /^(?=.{1,14}$)(?:[A-Z]{1,5}\d?|\d{1,2}[A-Z]{0,4}|[A-Z]{1,4}\d[A-Z]{1,4})(?:[ -]+(?:[A-Z]{1,4}\d?|\d[A-Z]{0,2}))*-?$/

const isGroup = (written: string) => {
  const line = written.replace(/[\s:-]+$/, "")
  const text = fold(line)
  return (
    GROUP_OF_KIND.test(text) ||
    GROUP_WORD.test(text) ||
    GROUP_OF_TRACK.test(text) ||
    SCHOOL_YEAR.test(text) ||
    GROUP_CODE.test(line)
  )
}

/** "TD15 LAS", "TP2C = 5A" */
const GROUP_OF_NUMBER =
  /^(?:TD|TP|CM|ED) ?\d{1,2} ?[A-H]{0,2}[ =(-]+[^\s.:].{0,24}$/
const GROUP_OF_COLOR =
  /^(?:td|tp|groupe) (?:rouge|bleu|vert|jaune|orange|violet|rose|noir|blanc|gris)$/i
/** "TP N1 Neurosciences", "CM Section 2 SV": the group, then the course. */
const GROUP_THEN_COURSE = /^T[DP] [A-N]\d(?= [A-Z][a-z])/
/** "PS3 Gr. 2 / B" */
const GROUP_OF_CLASS = /^[A-Z]{2,3}\d Gr\. ?\d/
const SECTION = /^CM (?=section \d)/i

/** "TD 01", "TD01" and "Groupe TD1" are one group. */
const groupKey = (group: string) =>
  key(
    fold(group)
      .replace(/^gro?u?pe?s? (?=(?:td|tp|cm|ed)(?![a-z]))/, "")
      .replace(/(^|\D)0+(?=\d)/g, "$1"),
  )

/** "Semestre 1" and "TD" alone do not say who comes. */
const isEmptyGroup = (id: string) =>
  /^(?:s(?:emestre)?\d|t[dp]|cm|ed)$/.test(id)

/** One group is often written twice: here "id" beside the others. */
const isSaid = (id: string, index: number, ids: string[]) => {
  // "AB" beside "TD AB"
  if (/^[a-k]{1,4}$/.test(id))
    return ids.some((other) => /^t[dp]/.test(other) && other.endsWith(id))
  // "Cohorte A" beside "Groupe A"
  if (id.startsWith("cohorte")) return ids.includes(`groupe${id.slice(7)}`)
  // "SV" beside "L2 SV S4"
  if (/^[a-z]{2,4}$/.test(id))
    return ids.some(
      (other) =>
        /^l\d/.test(other) && other.slice(2).split(/\d/)[0] === `${id}s`,
    )
  const bare = id.replace(/^t[dp]/, "")
  // "05A" and "TD 05A" beside "GR05 DIV A"
  const division = /^(\d{1,2})([ab])$/.exec(bare)
  if (division && ids.includes(`gr${division[1]}div${division[2]}`)) return true
  // "TD 3" beside "GR3"
  if (/^\d/.test(bare) && ids.includes(`gr${bare}`)) return true
  // "TD 1A" beside "TP1A"
  const before = ids.slice(0, index)
  return (
    /^t[dp]\d{1,2}[a-h]$/.test(id) &&
    (before.includes(`td${bare}`) || before.includes(`tp${bare}`))
  )
}

/** "TD16 LAS" says nothing more beside "TD16", or under a title with "TD 2". */
const isNewNumber = (line: string, title: string, groups: string[]) => {
  const number = /^[a-z]+\d+/.exec(groupKey(line))?.[0] ?? ""
  if (/T[DP] ?\d/.test(title)) return false
  return !groups
    .map(groupKey)
    .some(
      (id) => id.startsWith(number) && /^[a-h]?$/.test(id.slice(number.length)),
    )
}

const readGroups = (lines: string[]): string[] => {
  const groups = new Map<string, string>()
  for (const line of lines) {
    const id = groupKey(line)
    if (id && !groups.has(id))
      groups.set(id, line.replace(/[\s:-]+$/, "").replace(/, ?/g, " "))
  }
  const ids = [...groups.keys()]
  return [...groups]
    .filter(([id], index) => !isEmptyGroup(id) && !isSaid(id, index, ids))
    .map(([, group]) => group)
}

const GUEST = new RegExp(
  `^(?:Interven(?:tions?|ante?) ?:? ?(?:de |du )?)?(?:Madame|Monsieur|Mme|M\\.|Dr|Pr) ([${CAPITALS}][${CAPITALS}${SMALLS}' -]{3,40})$`,
)
const NOISE =
  /^(?:\d{8,}|(?:CM|TD|TP|ED)\s*:?|Ts_VH)$|^conflit\/indisponibilit|^vacataire /i
/** How much of a line is, word by word, in the title. */
const shareInTitle = (line: string, titleWords: string[]) => {
  const words: string[] = fold(line).match(/[a-z]{3,}/g) ?? []
  const known = words.filter((word) =>
    titleWords.some((other) => other.startsWith(word.slice(0, 3))),
  )
  return words.length > 0 ? known.length / words.length : 0
}
/** "Phys. Organ. eucaryotes" and "Physio. Organ. eucaryotes" are one course. */
const shortKey = (line: string) =>
  line.includes(".") && !/\d/.test(line)
    ? fold(line)
        .split(/[^a-z]+/)
        .map((word) => word.slice(0, 3))
        .filter((word) => word.length === 3)
        .join(" ")
    : line
/** "Hist des idées CM DIV A": the group of the law faculty inside a line. */
const GROUP_INSIDE =
  /\b(?:GR(?:P|OUPE)? ?(?:\d{1,2}(?: DIV [AB])?|[A-H])|DIV [AB]|T[DP](?:\d|[A-H]))$/i
/** "CM Hist nat et dém scient": the short name of the course. */
const COURSE_LINE = /^(?:EAD )?(?:UE )?(?:CM|TD|TP)(?:AD)? ?(?=\S{2})/
const MODULE = /(?<![A-Z])R ?\d[.\d]/
/** A room booked for the students with more time: the names are theirs. */
const STUDENTS_ROOM =
  /^(?:r[ée]sa|r[ée]servation|sc) .*(?:tiers.temps|effectif|\b(?:cc|ct) ?\d?\b|\bqcm\b)/i
const NOBODY = /^(?:vacataire|intervenante?|enseignante?)s? ?\d*$/i

const readDescription = (
  description: string,
  title: string,
  location: string,
) => {
  const titleKey = key(title)
  const courseKey = key(title.replace(COURSE_LINE, ""))
  const titleWords = fold(title).split(/[^a-z]+/)
  const teachers: string[] = []
  const lonely: string[] = []
  const groups: string[] = []
  const numbered: string[] = []
  const courses: string[] = []
  const notes = new Map<string, string>()

  const readCourse = (line: string) => {
    courses.push(line)
    // "CM R3.03 - Vie de l'entreprise" under "CM VE3": the full name.
    const name = line.replace(COURSE_LINE, "")
    const isOther = MODULE.test(title) && MODULE.test(name)
    if (
      COURSE_LINE.test(line) &&
      !isOther &&
      !/^[A-Z\d ]{1,8}$|\dh\d/.test(name) &&
      shareInTitle(name, titleWords) < 0.5
    )
      notes.set(name, name)
  }

  for (const line of unique(linesOf(description))) {
    if (NOBODY.test(line) || NOISE.test(line)) continue
    const teacher = readTeacher(line)
    const inside = GROUP_INSIDE.exec(line)
    const guest = GUEST.exec(line)
    const isTitle = () => {
      const name = key(line.replace(COURSE_LINE, ""))
      return name.length > 3 && titleKey.includes(name)
    }
    if (guest) teachers.push(...guest[1].split(/ (?:ou|et) /))
    else if (teacher && key(line) !== courseKey) teachers.push(teacher)
    // "ETP" and "B200" have the shape of a group.
    else if (/^[A-Z]{3,5}$/.test(line) && title.endsWith(` ${line}`))
      courses.push(line)
    else if (/^[A-Z]\d{3}$/.test(line) && location.includes(line)) continue
    else if (
      isGroup(line) ||
      GROUP_OF_COLOR.test(line) ||
      GROUP_OF_CLASS.test(line)
    )
      groups.push(line)
    else if (SECTION.test(line)) groups.push(line.replace(SECTION, ""))
    else if (GROUP_OF_NUMBER.test(line) && !titleKey.includes(key(line)))
      numbered.push(line)
    else if (GROUP_THEN_COURSE.test(line))
      groups.push(line.split(" ").slice(0, 2).join(" "))
    else if (inside) groups.push(inside[0])
    else if (COURSE_LINE.test(line) || isTitle()) readCourse(line)
    else if (shareInTitle(line, titleWords) === 1) courses.push(line)
    else if (isLonelyTeacher(line)) lonely.push(line)
    // "Phycologie[UCAEN]"
    else if (titleKey.includes(key(line.replace(/ ?\[[^\]]*\]$/, "")))) continue
    else if (key(line) && !notes.has(shortKey(line)))
      notes.set(shortKey(line), line.replace(/'{2,}/g, "'"))
  }
  const isAlone =
    teachers.length === 0 && lonely.length === 1 && !/soutenance/i.test(title)
  const isStudents = teachers.length > 3 && STUDENTS_ROOM.test(title)
  return {
    teachers: isStudents ? [] : isAlone ? lonely : teachers,
    groups: readGroups([
      ...groups,
      ...numbered.filter((line) => isNewNumber(line, title, groups)),
    ]),
    courses,
    notes: [...(isAlone ? [] : lonely), ...notes.values()],
  }
}

// Zeros, stars and dashes that sort the list in ADE: "00000UE8", "--UE10".
const SORT_PADDING = /^(?:0+(?=\D)|[*+\s.-])+/
const CANCELED = /^ANNUL[EÉ]E?S?(?![a-zà-ÿ])[\s:/-]*/i

const ONLINE =
  /(?:^|[^a-zà-ÿ])(?:distanciel(?:le)?|[aà] distance|visio|virtuelle?|a?synchrone|EAD|(?:CM|TD|TP)AD)(?![a-zà-ÿ])/i
/** A room with a camera is still a room. */
const ROOM_WITH_VIDEO = /équipée visio\w*|\(Visio maths\)/gi
const ONLINE_WORD =
  "(?:(?:en |[aà] )?(?:distanciel(?:le)?|distance|visio|EAD|a?sy[a-z]{3,6}ne|universitice))"
const ONLINE_START = new RegExp(
  `^(?:cours (?=en visio)|sur (?=universitice))?${ONLINE_WORD}(?![a-zà-ÿ])[\\s/:-]*`,
  "i",
)
/** "Voir Universitice" stays: it says where the test is. */
const ONLINE_END = new RegExp(
  `(?:(?<!voir)[\\s/-]+(?:(?:cours )?(?:en ligne )?sur )?| ?\\()${ONLINE_WORD}\\)?$`,
  "i",
)

const KINDS: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  ED: EventType.TD,
  TP: EventType.TP,
}
/** "TD02", "TP-D", "TD-FA", "TDAD", "TP 1A", "TD 1 + TD5" */
const KIND_START =
  /^(CM|TD|TP|ED)(?:AD)?(?:-(?:FAFI|FA|FI|FC))?(?:-?(\d{1,2}[A-Ha-h]{0,2}|[A-H])(?=[\s:+-]|$)|\s+(\d{1,2}[A-Ha-h]{0,2}|[A-H])(?=\s*[\s+:-]\s*[[A-Za-zÀ-ÿ\d]))?(?![A-Za-zÀ-ÿ\d])/
const MORE_GROUPS = /^\s*\+\s*(?:T[DP] ?)?\d{1,2}[A-H]?(?=[\s+])/
const KIND_LATER =
  /[\s(-](CM|(?:TD|TP|ED)(?: ?(?:\d{1,2}[A-H]?|[A-H]))?)(?=[\s).,-]|$)/
const KIND_END =
  /[\s-]+(CM|Cours|(?:TD|TP|ED)(?: ?(?:n°)?(?:\d{1,2}[A-H]?|[A-H]))?)$/

const NOT_AN_EXAM =
  /corrections?\b|\bcorrige|\brevisions?\b|\bprepa|\bpreparer|\bentrainement|ne pas placer|pas d'examen|\bconsultation|\bcopies\b|\binscriptions?\b|examens? cliniques?|admissib|methodologie|\breunion|\btutorat|semaine|\bacc\.|\bsoutenances?\b/
/** GEII: "TP CC1" is a class of "Culture & Communication 1". */
const COURSE_CC =
  /^(?:distanciel )?(?:CM|TD|TP)(?:-[A-F]{1,2})? CC ?\d(?: Bur)?$/i
const EXAM_CODE =
  /^(?:(?:CM|TD|TP|UE ?\d(?:\.\d)?(?: ?-)?)\s+)?(?:TT|CT|CC ?\d?|CCi|DS ?\d?|QCM ?\d?)(?![A-Za-zÀ-ÿ&\d])|\bCC ?\d\b|\bCC (?:oral|oraux|écrit|sur TP)|\bCC(?: \(?tablettes\)?)?$|\(CC\)$|^T[DP]\/CC\b|\bCT\b/i
const EXAM_WORD =
  /\bexam(?:en)?s?\b|\bpartiels\b|\b(?:2nde|2nce|2eme|seconde) chance\b|\boraux\b|^oral\b|^interrogation\b|^test oral\b|^conco?urs blancs?\b|\btoeic blanc\b|\bcont?role (?:continu|terminal|final)\b|^cont?roles?\b(?! (?:de gestion|analytique|qualite))|^rattrapage (?:contr?ole|cc|qcm|oral|evaluation|pour absence|.*\babsen(?:ts?|ce) justifie)|^evaluations?\b|(?: -|\() ?evaluations?\b|\bevaluation (?:pratique|orale|ecrite|finale)\b|\bepreuves? (?:ecrite|orale|terminale|seconde|cles)|\bsession de rattrapage/

/** The words of the title that say a test is held. */
const saysExam = (title: string) => {
  const text = fold(title)
  if (COURSE_CC.test(title)) return false
  if (/^(?:cc ?\d|tiers.temps)/.test(text)) return true
  return (
    !NOT_AN_EXAM.test(text) && (EXAM_CODE.test(title) || EXAM_WORD.test(text))
  )
}

/** All that a period of tests is called: kind, session, year and track. */
const PERIOD_WORD =
  /^(?:examens?|epreuves?|partiels|cci?|ct|ds|session|semestre|(?:im)?pairs?|nde|nce|seconde|premiere|chance|terminaux|terminal|anticipes|ecrits|oraux|rattrapage|master|licence|but|sps|las|officine|industrie|orthophonie|esb|ph|dfasp|dfgso|dfgsp|n|s|l|m|de|et)$/
const MAX_HOURS = 6

/** "PH2 - EXAMENS Session 1" from 8:00 to 18:00: the days, not a test. */
const isPeriod = (title: string, hours: number) => {
  const words = fold(title).match(/[a-z]+/g) ?? []
  const isUnnamed = words.every((word) => PERIOD_WORD.test(word))
  return isUnnamed && hours > MAX_HOURS
}

const NOT_A_CLASS =
  /^(?:vacances|entreprises?|stages?|f[ée]ri[ée]|r[ée]union|rentr[ée]e|tutorat|visite|accueil|pr[ée]sentation)/i

const readType = (title: string, isExam: boolean): EventType => {
  if (isExam) return EventType.EXAM
  if (NOT_A_CLASS.test(title)) return EventType.CLASS
  const kind = KIND_START.exec(title) ?? KIND_LATER.exec(title)
  if (kind) return KINDS[kind[1].slice(0, 2)]
  if (/^(?:SA[EÉé](?![a-zà-ÿ])|PTUT|projets?(?![a-zà-ÿ]))/i.test(title))
    return EventType.PROJECT
  return / cours$/i.test(title) ? EventType.CM : EventType.CLASS
}

const LABELS: [RegExp, ReadingLabel][] = [
  [/\bsoutenances?\b/, "Soutenance"],
  [/\boraux\b|^oral\b|\b(?:cc|ct|examen|test) oral\b/, "Oral"],
  [
    /\b(?:2nde|2nce|2eme|seconde) chance\b|^rattrapage|session de rattrapage/,
    "Rattrapage",
  ],
  [/^tt\b|^tiers.temps/, "Tiers temps"],
  [/\bautonomie\b/, "En autonomie"],
]

/** "UE 5.3", "PH2-S1-UE1.2", "L2 SPS UE4", "R1.ES.09", "2.14", "22ARE116" */
const CODE =
  /^((?:S\d - |PH\d-(?:S\d[- ])?|L\d SPS[ -]+(?:S\d[ -]+)?)?(?:UE|EC) ?O?\.?\d{1,2}(?:[.-]\d{1,2}){0,2}|R ?\d(?:\.[A-Za-z]{1,5})?\.? ?\d{1,3}[a-z]?|\d\.(?:[A-Z]{2,4}\.)?\d{2,3}|\d{2}ARE\d{3})(?=[\s:-])[\s:-]*/
const CODE_END = /\s+-\s+(UE ?\d{1,2}(?:\.\d{1,2})?)$/
/** After a code, these words are not the name of a course. */
const NOT_A_COURSE =
  /^(?:e-learning|cours|examen|semaine|suite|groupe|option \d|reunion|evaluation|soutenance)/
const hasName = (text: string) =>
  /^[^-]*[A-Za-zÀ-ÿ]{3}/.test(text) && !NOT_A_COURSE.test(fold(text))

const LAW_GROUP = /^(\d{2}[AB])\s+(?=[A-Za-zÀ-ÿ]{3})/
/** "TD 8 [Phy A - SV]": the track is the only name of the course. */
const TRACK_ALONE = /^\[([^\]]+)\]$/
const TRACK_START = /^\[([^\]]{1,14})\]\s*(?=\S)/
const TRACK_END = /\s*\[([^\]]{1,14})\]$/
const GROUP_END =
  /[\s-]+(?!GRH$)(DIV [AB]|(?:groupes?|gpe|grp|gp|gr|g(?=\d)) ?(?:T[DP] ?)?(?:\d{1,2}[a-h]?|[A-H])(?:(?: et | ?[+-] ?)\d{1,2})?(?: alt| non alt)?)[\s-]*$/i
const CLASS_END = /[\s-]+(\d[A-H])$/
const WEEKLY_SLOT =
  /\s+-\s+(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche) \d{1,2}[:h]\d{0,2} ?- ?\d{1,2}[:h]\d{0,2}$/i
const ROOM_END = /\s+-\s+((?:salle|amphi) [^\s-]+(?: TP)?)$/i
const PLACE_END = /\s+-\s+([A-Za-zÀ-ÿ]{4,})$/

const PERSON = `[${CAPITALS}][${CAPITALS}${SMALLS}'’-]{2,}`
/** "- C. MARTIN", "(Mme DUPONT)": only a mark before the name proves it. */
const SIGNATURE = new RegExp(
  `(?:\\s+-\\s+|\\s*\\(|\\s+)((?:(?:M\\.|Mr|Mme|MME|Dr|Pr) ?|[A-Z][a-z]?\\. ?)(?:(?:LE|DE|LA) )?${PERSON}(?: ${PERSON})?)\\)?$`,
)

const INITIALS_END = /\s+-\s+([A-Z]{2,4})$/
/** "MD" for "DUPONT MARIE", "PJM" for "JEAN-MARTIN PAUL" */
const isInitials = (initials: string, teacher: string) => {
  const letters = fold(teacher).replace(/([a-z])[a-z]*|[^a-z]/g, "$1")
  return (
    initials.length === letters.length &&
    `${letters}${letters}`.includes(initials.toLowerCase())
  )
}

/** "Consolidation - DUPONT Marie", "Finance // DUPONT Marie" */
const NAME_END = new RegExp(
  `\\s+(?:-|//)\\s+([${CAPITALS}][${CAPITALS}'’-]{3,} [${CAPITALS}][${SMALLS}]{2,}(?:-[${CAPITALS}][${SMALLS}]+)?)$`,
)

/** "AU3" and "An1" are names of courses too. */
const hasLetters = (text: string) =>
  /[A-Za-zÀ-ÿ]{3}|^[A-Z][A-Za-z]\d$/.test(text)

/** "voies d'accès avec M. DUPONT": the name belongs to the sentence. */
const LINK_WORD = /(?:[\s,](?:avec|de|du|des|par|et|à)|,)$/i

const sortWords = (text: string) => fold(text).split(" ").sort().join(" ")

const sortNames = (name: string) => sortWords(name.replace(/-/g, " "))
const CIVILITY = / (?:M\.|Mr|Mme|MME|Dr|Pr)$/

/** Takes a teacher of the description out of the end of the title. */
const removeTeacher = (title: string, teachers: string[]): string => {
  const words = title.split(" ")
  const lastWord = key(words[words.length - 1])
  // Nearly no title ends with a teacher: do not compare all the names.
  if (!teachers.some((name) => key(name).includes(lastWord))) return title
  const names = new Set(teachers.map(sortNames))
  for (let count = Math.min(5, words.length - 1); count > 0; count--) {
    const end = sortNames(words.slice(-count).join(" ").replace(/[()]/g, ""))
    if (!names.has(end)) continue
    const rest = words.slice(0, -count).join(" ").replace(CIVILITY, "")
    return hasLetters(rest) && !LINK_WORD.test(rest) ? rest : title
  }
  return title
}

interface Title {
  title: string
  groups: string[]
  teachers: string[]
  codes: string[]
  room: string
}

const removeStart = (title: string, groups: string[]) => {
  const kind = KIND_START.exec(title)
  // "TP de chimie" is a sentence.
  if (!kind || /^\S+ (?:de|du|des|d['’])(?![a-zà-ÿ])/.test(title)) return title
  const [match, name, glued, spaced] = kind
  const group = glued ?? spaced
  // "TP C avancé": the language, when no group has this letter.
  if (
    spaced &&
    /^[A-H]$/.test(spaced) &&
    !groups.some((known) => groupKey(known).endsWith(spaced.toLowerCase()))
  )
    return title.slice(name.length)
  let rest = title.slice(match.length)
  if (group) groups.push(`${name} ${group}`)
  for (let i = 0; i < 4; i++) rest = rest.replace(MORE_GROUPS, "")
  return rest
}

const cleanTitle = (
  original: string,
  location: string,
  people: { teachers: string[]; groups: string[] },
): Title => {
  const groups = [...people.groups]
  const teachers = [...people.teachers]
  const codes: string[] = []
  let room = ""
  let title = original

  const cut = (
    pattern: RegExp,
    use?: (found: string, rest: string) => boolean | void,
  ) => {
    const match = pattern.exec(title)
    if (!match) return
    const rest =
      title.slice(0, match.index) + title.slice(match.index + match[0].length)
    if (!hasLetters(rest) || use?.(match[1], rest) === false) return
    title = squeeze(rest)
  }

  const isAnExam = saysExam(original)
  for (let i = 0; i < 3; i++) cut(ONLINE_START)
  if (!isAnExam) {
    const rest = removeStart(title, groups).replace(/^[\s:-]+(?:AD\s)?/, "")
    if (hasLetters(rest)) title = rest
    for (let i = 0; i < 3; i++) cut(ONLINE_START)
    cut(/^en présentiel(?: \+ distanciel)?\s*/i)
    cut(/^L\d SPS(?:[ -]+S\d)?[ -]+(?=[A-Z][A-Za-z]{3})/)
    cut(LAW_GROUP, (group) => void groups.push(group))
    // "TDAD asynchrone 01 Culture numérique" for the group "GR01"
    cut(/^(\d{2})\s+(?=[A-Za-zÀ-ÿ]{3})/, (number) =>
      groups.some((group) => groupKey(group) === `gr${Number(number)}`),
    )
    // "TP 2A SVT Roches" for the group "2A - SVT"
    cut(/^([A-Z]{2,4}) (?=[A-ZÀ-Þ][a-zà-ÿ])/, (track) =>
      groups.some((group) => group.split(/[ -]+/).slice(1).includes(track)),
    )
    cut(TRACK_START, (group) => void groups.push(group))
    const code = CODE.exec(title)
    if (code && hasName(title.slice(code[0].length))) {
      codes.push(code[1])
      title = title.slice(code[0].length)
      cut(/^(?:CM|TD|TP|ED)\s+(?=\S)/)
    }
  }
  for (let i = 0; i < 4; i++) {
    const before = title
    cut(ONLINE_END)
    cut(WEEKLY_SLOT)
    // "TRAITEMENT DES DONNEES CM 2h"
    cut(/(?<= (?:CM|TD|TP)) \d ?h$/)
    cut(INITIALS_END, (initials) =>
      people.teachers.some((teacher) => isInitials(initials, teacher)),
    )
    title = removeTeacher(title, people.teachers)
    cut(NAME_END, (name) => {
      if (!readTeacher(name) || /soutenance/i.test(original)) return false
      teachers.push(name)
    })
    cut(SIGNATURE, (name, rest) => {
      if (LINK_WORD.test(rest)) return false
      const last = fold(name.replace(/^.*[\s.]/, ""))
      if (!teachers.some((known) => fold(known).split(" ").includes(last)))
        teachers.push(name)
    })
    cut(ROOM_END, (found) => {
      room = found
    })
    cut(PLACE_END, (place) => fold(location).includes(fold(place)))
    if (!isAnExam) {
      cut(
        TRACK_END,
        (group) => void groups.push(group.replace(/^sec\. ?/i, "Section ")),
      )
      cut(GROUP_END, (group) => void groups.push(group))
      cut(CLASS_END, (group) =>
        groups.some((known) => groupKey(known).includes(group.toLowerCase())),
      )
      cut(CODE_END, (code) => void codes.push(code))
      cut(KIND_END, (kind) => {
        if (/^(?:CM|[TE][DP]) ?(?:n°)?[\dA-H]/.test(kind)) groups.push(kind)
      })
    }
    title = title.replace(/[\s:*/.,+-]+$/, "").replace(TRACK_ALONE, "$1")
    if (title === before) break
  }
  return { title, groups, teachers, codes, room }
}

const SEATS =
  /[\s-]*\(?(?:info-)?(?:\bExt )?\b\d{1,3} ?(?:places?|pl\b\.?|postes?)(?![a-z])\)?/gi
const ROOM_EXTRA =
  /\s*-?\s*\*+ ?CODE D.ACC[EÈ]S ?\*+|\s*-\s*(?:modulable|bancs fixes)|\s*équipée visio[a-zà-ÿ]*|\s*\(Visio maths\)|\s*à (?:craie|feutre)(?:\s+vidéo)?(?:\+Audio)?|\s*-?\s*réservée SHS/gi

const readRoom = (room: string) => {
  const name = squeeze(
    room
      .replace(ROOM_EXTRA, "")
      .replace(SEATS, " ")
      .replace(/\(\s*\)/g, ""),
  )
    .replace(/\)-/g, ") -")
    .replace(/[\s-]+$/, "")
  return name || room
}

const readLocation = (location: string) =>
  unique(location.split(",").map(squeeze).filter(Boolean).map(readRoom)).join(
    ", ",
  )

/** A small letter at the start of a name: "TD02 biochimie". */
const capitalize = (title: string) =>
  title.replace(/^[a-zà-ÿ](?=[a-zà-ÿ]{2})/, (letter) => letter.toUpperCase())

export const univrouenReader: SchoolReader = (event): Reading => {
  const canceled = CANCELED.test(event.title.replace(SORT_PADDING, ""))
  const written = squeeze(
    event.title.replace(SORT_PADDING, "").replace(CANCELED, ""),
  )
  const people = readDescription(event.description, written, event.location)
  const read = cleanTitle(written, event.location, people)
  const location = readLocation(event.location)
  const course = people.courses[0]?.replace(COURSE_LINE, "")

  const hours = (event.end.getTime() - event.start.getTime()) / 3_600_000
  const isExam = saysExam(written) && !isPeriod(written, hours)
  const text = fold(written)
  const isOnline =
    ONLINE.test(event.title) ||
    ONLINE.test(event.location.replace(ROOM_WITH_VIDEO, ""))
  const isOtherRoom = read.room && !key(location).includes(key(read.room))
  return {
    title: capitalize(read.title || course || ""),
    location: location || read.room,
    teachers: read.teachers,
    type: readType(written.replace(ONLINE_START, ""), isExam),
    labels: [
      ...(isOnline ? ["À distance" as const] : []),
      ...LABELS.filter(([pattern]) => pattern.test(text)).map(
        ([, label]) => label,
      ),
    ],
    groups: readGroups(read.groups),
    canceled,
    notes: [
      ...read.codes.map((code) =>
        /^(?:R|\d)/.test(code) ? `Module ${code}` : code,
      ),
      ...(location && isOtherRoom ? [read.room] : []),
      ...(/asynchrone/i.test(written) ? ["Asynchrone"] : []),
      ...(/CODE D.ACC/i.test(event.location) ? ["Salle à code d'accès"] : []),
      ...people.notes,
    ],
  }
}
