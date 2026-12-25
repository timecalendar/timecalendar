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
} from "modules/fetch/readers/text"

/*
 * ADE. Every faculty writes its titles in its own way: "TD2 Histoire",
 * "TD-MACROECONOMIE-TD 03-L2S3", "Thermique TP A&I 1", "R1.04 Optique_EF1",
 * "[TD] Finance". The description holds one item per line, without a mark:
 * groups first, then teachers, then remarks.
 */

const WORD = `${CAPITALS}${SMALLS}\\d`

/** "DUPONT MARIE", or "DUPONT Marie" for the staff and the guests. */
const TEACHER = new RegExp(
  `^[${CAPITALS}][${CAPITALS}'’.-]+(?: (?:-|[${CAPITALS}][${WORD}'’.-]*|de|du|da|le|la|el|al|ben|van|von))+$`,
)
/** "Marie Dupont", "Dupont Marie" and "Marie DUPONT". */
const WRITTEN_NAME = new RegExp(
  `^[${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)*(?: [${CAPITALS}][${WORD}'’-]*[${WORD}])+$`,
)
// Degrees, places and remarks are in capitals too.
const NOT_IN_A_NAME = new Set(
  (
    "a et en sur pour avec dans des les un une ou par ok cm td tp ue ueo cc ds " +
    "lp lpro lpcnd licence licences master masters bachelor doctorat doctorant doctorante diplome parcours majeure mineure option specialite promo groupe groupes groupeetudiants grp gr etudiants etudiantes " +
    "l1 l2 l3 m1 m2 but iut ufr dept depart departement institut ecole inspe iej ifsa ira ensim esgt daeu ead cnd cmi cpes sfc saf msh bu llce llcer meef gtdl mafec ecnd academy staps apa apas em ms bo bmc bg st sv pc geo " +
    "batiment bat batiments prefabrique papeterie rue saint dpt daeu info salle salles amphi amphis site place campus terrain gymnase halle musee laboratoire labo rdv rendez vous sortie mail envoye confirmer annule reporte absent absente " +
    "langue langues lettres litterature literature sciences science histoire history geographie maths mathematiques chimie physique biologie geologie informatique actuariat acoustique vibrations " +
    "anglais espagnol allemand italien japonais coreen droit juridique judiciaires economie eco gestion management marketing finance finances assurance psychologie sociologie politique politics patrimoine culture cultures cinema arts creation critique studies amenagement environnement " +
    "metier metiers vacataire ater envie equipe secretariat personnel personne technique intervenant intervenante intervenants tutorat tuteur soutien renforcement musculaire restauration fete benevole benevoles " +
    "espace cours correction devoir examen examens oral oraux ecrit temps tiers relais ordinateur visio teams distanciel tronc commun double alternant alternants alternance formation initiale continue reunion conference jury soutenance projet projets stage"
  ).split(" "),
)

const holdsOtherWord = (line: string) =>
  fold(line)
    .split(/[ '’.-]+/)
    .some((word) => NOT_IN_A_NAME.has(word))

const readTeacher = (line: string): string | null => {
  if (line.length < 5 || line.length > 45 || !TEACHER.test(line)) return null
  // "DU" opens a few names, and the name of many degrees.
  if (line.startsWith("DU ") && line !== line.toUpperCase()) return null
  return holdsOtherWord(line) ? null : line
}

const GROUPS = [
  /^(?:P ?-? ?)?[LM][123](?=$|[ *_/-])/, // L2 ACOUSTIQUE ET VIBRATIONS, L1-G3 A
  /^(?:(?:P|S|CMI|EM|BO|BG|ST|SV|APAS?|MS|EAD|Gp|GP) ?[A-H]?\d? ?(?:- )?)[LM][123]\b/,
  /^[A-Z][A-Za-zé -]{1,25} L[123](?: [A-Z&]{1,6})?$/, // Physique L3, BO L3 SV
  /^BUT ?\d?(?=$|[ -])/,
  /^(?:SHN|Prépa) ?- ?BUT/,
  /^(?:GEA|GMP|MPS|MP|GB|CH|MMI|TC|INFO)\d(?:-? ?S\d)?$/,
  /^LP(?:RO)?(?: |-)\S/,
  /^UEO?\b/,
  /^(?:Parcours|PARCOURS|MAJEURE|MASTER|Master|LICENCES?|Licence|DOUBLE LICENCE|GROUPES?|Groupe|GROUPEETUDIANTS)\b/,
  /^S[1-6] MASTER\b/,
  /^2ème S\./,
  /^(?:G|GR|Gr|GP|Gp|gp|Grp|GRP|GP[A-Z]) ?\d{1,2}(?=$|[^\d:.,h])/, // G02 L2 DROIT, GR2-L2 S4 LEA A/E
  /^G[PRr]p? [A-F]\b/,
  /^(?:TD|TP|CM)(?: ?[A-H]?\d{1,3}[A-H]?(?:-[A-H]?\d+)?|[A-H]?(?:\.\d)?)(?=$|[ .-])/, // TD 21, TP E8-F8, TPB.1
  /^(?:EM|MS|APAS?|BO|BG|BMC|SAF|SV|ST)(?: [A-H]\d(?:\/[A-H]\d)*)?(?: L\d)?$/,
  /^APAS [A-H]\d/,
  /^[1-5](?:TD|TP)? ?(?:A&I|INFO|IE|IPS|VA|ASTRE)(?:Alt)?\b/,
  /^[1-5]A$/,
  /^[A-F]{1,2}\d(?:[-_](?:MP|CH|GM))?$/, // CD1-CH, B1_MP
  /^(?:MCPC|MAE|MPF|MPS)[-_][A-Za-z]{1,2}\d(?:_MP)?$/,
  /^(?:MCPC|MAE|MPF|MPS|CPES|INSPE|GDSM|LEA|PROPE|PASS)(?: ?\d(?:-\d)?(?: ?alt)?)?$/,
  /^Tutorat m[ée]thodologique\b/,
  /^(?:CMI|PAM) ?\d? ?L\d/,
  /^\d\d[A-F]$/,
  /^[GT]\d\d[A-F]?$/,
  /^P\d ?S\d/,
  /^CHIMIE S\d/,
  /^M&A\b/,
  /^Franco[ -]Allemand/,
  /^SAPA\d/,
  /^Ecole d'Actuariat$/,
]
const NOT_A_GROUP =
  /^(?:UE|CM|TD|TP)\b.*(?: : |\d+h|annul|salle)|^\d{1,2}h|\?$|\b(?:report|annul|d[ée]plac)/i
const isGroup = (line: string) =>
  line.length <= 80 &&
  !NOT_A_GROUP.test(line) &&
  GROUPS.some((pattern) => pattern.test(line))

/** What the office writes to itself. */
const NOISE =
  /^(?:garder (?:les |la )|mettre en |ne pas changer|vacataire\b|ater\b|personnel technique|secr[ée]tariat d|personne \d|absente?$|couralafac$|\d+ [ée]tudiants$)|relais handicap|\(non affect[ée]\)/i

// Students are booked by name for a defence and for a second session.
const STUDENTS_BOOKED =
  /(?<!ou )soutenance|\bjury\b|\bora(?:l|ux)\b|session 2|c[ée]r[ée]monie|^plage |tiers.temps|\beval 1\/3/i
const isOral = (title: string) =>
  /\bora(?:l|ux)\b/i.test(title) && !/soutenance|session 2/i.test(title)
/**
 * "Marie Dupont" is written like "Pop Culture". It closes the description, and
 * nobody else gives the class.
 */
const readLastTeacher = (line: string, teachers: string[]): string | null => {
  if (line.length > 45 || !WRITTEN_NAME.test(line)) return null
  const isSure = / [A-ZÀ-Þ-]{3,}$/.test(line)
  return (teachers.length > 0 && !isSure) || holdsOtherWord(line) ? null : line
}
/** More names than that are a list of guests or of students. */
const MOST_TEACHERS = 13

const readLines = (lines: string[], title: string) => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  const isDefence = STUDENTS_BOOKED.test(title)
  const words = isDefence ? fold(title).split(/[^a-z]+/) : []
  const isStudent = (name: string) =>
    isDefence &&
    (name !== name.toUpperCase() ||
      fold(name)
        .split(/[ -]+/)
        .some((word) => word.length > 3 && words.includes(word)))

  const students: string[] = []
  for (const [index, line] of lines.entries()) {
    if (NOISE.test(line) || !/[a-z\d]/i.test(line)) continue
    const teacher =
      readTeacher(line.replace(/^Vac\. /, "")) ??
      (index === lines.length - 1 ? readLastTeacher(line, teachers) : null)
    if (teacher) (isStudent(teacher) ? students : teachers).push(teacher)
    else (isGroup(line) ? groups : notes).push(line)
  }
  // The only person of an oral exam is the one who listens.
  if (teachers.length === 0 && students.length === 1 && isOral(title))
    teachers.push(...students.splice(0))
  // Some practical classes book each student too, and then the teacher.
  const last = teachers[teachers.length - 1]
  if (
    teachers.length > 3 &&
    last === last?.toUpperCase() &&
    /\bTP\b/.test(title) &&
    teachers.slice(0, -1).every((name) => name !== name.toUpperCase())
  )
    teachers.splice(0, teachers.length - 1)
  if (teachers.length > MOST_TEACHERS)
    notes.push(...teachers.splice(0, teachers.length))
  return { teachers, groups, notes, students }
}

const EXTRA_TIME = /(?<!\d)1\/3(?=[ -]?(?:$|t))|tiers[ -]temps/i
// CC, DS and IE are tests in class, CT and ET the final ones.
const EXAM_START =
  /^(?:1\/3[ -]?[Tt](?:[Ee]?[Mm])?(?:[Pp][Ss]?)?[ .-]*)?(?:(?:RATT|[Rr]att)[A-Za-z]*[ -]*)?(?:(?:CC|DS|IE)\d?|CT|ET|(?:EXAM|[Ee]xam)(?:EN|en)?[Ss]?)(?=$|[ _:/&-])|^CC(?:T[DP]\d|\d[A-Z])/
/** These words prove the exam, whatever the course is called. */
const SURE_EXAM = [
  EXAM_START,
  /^session 2\b/i,
  /^\[(?:contr[ôo]le|(?:rattrapage )?ora(?:l|ux)|QCM)\b/i,
  /^[ée]valuation(?: TD ?\d)? ?:/i,
  /\bEval(?=$| )/,
]
const EXAM_TITLE = [
  EXTRA_TIME,
  /\bexam(?:en)?s?(?![a-zé])/i,
  /(?<!temps )\bpartiels?\b/i,
  /\bgalops? d['’]essai/i,
  /\b(?:TOEIC|CAPES|concours) blancs?\b/i,
  /\bsession 2$|- session [12](?= -|$| TD)/i,
  /^[ée]valuation SA[eé](?![a-zé])|_[ée]valuation(?:_|$)|\d ?h [ée]valuation$/i,
  /\bQCM\d?\b/,
  /^ratt[ -]+[ée]crit\b/i,
  /^(?:ratt(?:rapage)?[ -]+)?(?:oral|oraux)\b|- oraux\b| oraux$|\boral final\b/i,
  /^contr[ôo]les? ["(«]|contr[ôo]le (?:interm[ée]diaire|continu|terminal|S\d)|- contr[ôo]le(?: -|$)/i,
  / - C[IT](?=$| -| \d)/,
  /\sCC(?:\d(?= )|\d?$)/,
  /(?<!Gp) DS$/,
  /[-(] ?[ée]preuve(?: pratique| [ée]crite| orale)?(?:$|[ )])/i,
  /^devoir (?:\d |[ée]crit)/i,
  /^Test (?!Logiciel)[A-Z][a-zé]+$/,
]
const AFTER_AN_EXAM = /correction|consultation|remise|restitution|\bretour\b/i
const AROUND_AN_EXAM =
  /pr[ée]pa|pas d['’]examen|m[ée]tho|consignes|visite|(?<!p)r[ée]vision|r[ée]p[ée]tition|aide aux|stage ou soutenance|sujets?\b|\bjurys?\b|tutorat|certification|soutenance/i
/** "Examens L2/L3", from morning to evening, is a period and not a test. */
const LONGEST_EXAM_HOURS = 8
/** "EXAMEN" alone is a test when it does not last all day. */
const LONGEST_NAMELESS_HOURS = 6

const isExam = (title: string, event: FetcherCalendarEvent) => {
  const hours = (event.end.getTime() - event.start.getTime()) / 3_600_000
  if (event.allDay || hours > LONGEST_EXAM_HOURS || AFTER_AN_EXAM.test(title))
    return false
  if (!namesCourse(title) && hours > LONGEST_NAMELESS_HOURS) return false
  if (SURE_EXAM.some((pattern) => pattern.test(title))) return true
  return (
    !AROUND_AN_EXAM.test(title) &&
    EXAM_TITLE.some((pattern) => pattern.test(title))
  )
}

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}
const MARK = new RegExp(
  `(?<![${WORD}])(CM|TD|TP)(?=$|[^${CAPITALS}${SMALLS}]|Gr|m(?![a-z])|[A-L]\\d?(?![${WORD}&]))`,
  "g",
)
const MIXED =
  /(?<![A-Za-z\d])(CM|TD|TP) ?[/+] ?(CM|TD|TP)(?![A-Za-z])|(?<![A-Za-z\d])(CM)-(TD|TP)(?![A-Za-z])/
const MIXED_LABELS: Record<string, ReadingLabel> = {
  "CM,TD": "CM-TD",
  "CM,TP": "CM-TP",
  "TD,TP": "TD-TP",
}
const PROJECT =
  /^\[?SA[EÉé](?![a-zé])|^projets?\b(?! (?:voltaire|personnel|professionnel))|\bprojets? tut/i

const readMixed = (title: string): ReadingLabel | undefined => {
  const mixed = MIXED.exec(title)
  if (!mixed) return undefined
  return MIXED_LABELS[
    [mixed[1] ?? mixed[3], mixed[2] ?? mixed[4]].sort().join()
  ]
}

const readType = (title: string): EventType => {
  if (readMixed(title)) return EventType.CLASS
  const mark = [...title.matchAll(MARK)].map(([found]) => found)[0]
  if (mark) return TYPES[mark]
  if (title.endsWith(" - Cours")) return EventType.CM
  if (PROJECT.test(title)) return EventType.PROJECT
  // Two letters are two groups of a practical class put together. Where the
  // title also writes the type, they agree 99 times out of 100.
  if (/_[A-F]{2}\d$/.test(title)) return EventType.TD
  return /_[A-F]\d$/.test(title) ? EventType.TP : EventType.CLASS
}

const REMOTE_LINE =
  /^(?:(?:cours )?(?:sur |en |par )?(?:teams|visio(?:conf[ée]rence)?|distanciel|zoom)|[àa] distance)(?![a-zé])/i
const REMOTE_LINK = /https?:\/\/[\w.]*(?:teams|marsha|zoom|bbb|visio)/i

const readLabels = (
  title: string,
  location: string,
  notes: string[],
  exam: boolean,
): ReadingLabel[] => {
  const mixed = readMixed(title)
  const labels: [ReadingLabel, boolean][] = [
    [
      "À distance",
      [title, location, ...notes].some((text) => REMOTE_LINE.test(text)) ||
        (location === "" && notes.some((note) => REMOTE_LINK.test(note))),
    ],
    ["En autonomie", /autonomie/i.test(title)],
    ["Soutenance", /\bsoutenances?\b/i.test(title)],
    ["Oral", /^\W?(?:oral|oraux)\b|- oraux\b|\bexam oral\b/i.test(title)],
    [
      "Rattrapage",
      /\bratt(?:rap(?:ages?)?)?\b/i.test(title) ||
        (exam && /\bsession 2\b/i.test(title)),
    ],
    [
      "Tiers temps",
      [title, ...notes].some(
        (text) => EXTRA_TIME.test(text) && !/\binclus\b/i.test(text),
      ),
    ],
  ]
  return [
    ...(mixed && !exam ? [mixed] : []),
    ...labels.filter(([, holds]) => holds).map(([label]) => label),
  ]
}

const COURSE_CODE =
  /^R ?\d\.(?:[A-Za-z]{2,5}(?:-[A-Z]{2,3})?\.)?\d{1,2}[a-c]?(?=[ :_-])[ :_-]*/
/** "(UE 1.2 FR 1.03)" or "(R5.01)", at the end. */
const COURSE_REFERENCE = /\s*\((UE [\d.]+ FR [\d.]+|R\d\.\d+)\)$/
const LEVEL_BEFORE_KIND =
  /^(?:LP|MS|EM|APAS|DAEU|[LM][123](?: ?S\d)?)(?: [A-Z ]{1,40})?[ -]+(?=(?:CM|TD|TP)[A-Lm]?\d?[ -])/
const LEADING_KIND =
  /^(?:\[(?:CM|TD|TP) ?(?:-R)? ?\] *|(?:CM|TD|TP)(?: ?[/+-] ?(?:CM|TD|TP)(?=[ -]))?(?:m| ?(?![23]D\b)(?:[A-L]\d?|\d{1,2}(?:\.\d|[a-d]| ?[A-L])?)(?: ?[/+] ?[A-L]?\d{1,2}(?:\.\d)?|-[A-L]\d{1,2}|-\d|\/TD[A-L])?(?=[ ._:]|-(?![a-z])))?[ ._:-]+)/
const LEADING_GROUP = /^(?:G|GR|Gr|GP|Gp|Grp) ?\d(?=[ :-]+[^\d\s+/-])[ :-]+/
// Macroeconomics "-L2S3*", at the end.
const TRAILING_LEVEL =
  /[ -]+([LM][123] ?-?S\d\d?\*?(?: ?[+/&] ?[LM][123] ?-?S\d\d?\*?)*)(?:-AN)?$/
const TRACK = "(?:A&I|INFO|IE|IPS|VA|ASTRE|ON|CI|FISA|FISE)"
const TRAILING_KIND = [
  / *- *(?:TD ?-?(?:\d{1,2}(?:-AN)?|[A-Z\d]{0,3})(?:-S\d)?|G ?\d{1,2}(?: ?[A-D])?(?: ?\+ ?\d{1,2})*)\*?$/,
  new RegExp(
    `(?<! et)[ _-]+(?:CM|TD|TP)(?: ${TRACK}(?:(?: ?[+/] ?| )${TRACK}){0,2})?(?: Alt)?(?: ?\\d{1,2})?(?: \\d/\\d)?$`,
  ),
  new RegExp(`(?: TP)? ${TRACK}(?: Alt)? \\d(?: ?\\+ ?\\d)?(?: \\d/\\d)?$`),
  /\/(?:TD|TP)$/,
  / - (?:(?:(?:CM|TD|TP) ?)?(?:Gr ?[A-F\d]|Gp ?[A-Z\d]{1,3})|(?:TD|TP) ?[A-L]?\d{0,2}|Cours)$/,
  /[ -]+Grp ?\d{1,2}$/,
  /(?:_(?:TD|TP|CM))?(?:_(?:[A-F]{1,2}\d|[A-F]|Alt(?:_[A-F])?|Gp\d)| [A-F]{2}\d)$/,
]
const KIND_BETWEEN = / - (?:CM|(?:TD|TP)(?:m| ?(?:[A-L]|\d{1,2})?))(?= - )/
/** What is not the name of a course, when nothing else is left. */
const NOT_A_NAME =
  /^(?:R ?\d|SA[EÉé] ?\d)[\w.-]*|(?<![a-zà-ÿ])(?:cours|projets?|options?|modules?|groupes?|autonomie|exam(?:en)?s?|eval|[ée]valuation|[ée]preuve|pratique|[ée]crit|oral|oraux|session|contr[ôo]le|soutenances?|tiers.temps|1\/3 ?t\w*|avec|ratt\w*)(?![a-zà-ÿ])/gi
const LETTERS = new RegExp(`[${CAPITALS}${SMALLS}]{4}`)
const holdsName = (text: string) => LETTERS.test(text.replace(NOT_A_NAME, " "))
/** "CC1 Gym" says what the test is about, "EXAMEN" does not. */
const namesCourse = (title: string) =>
  /[a-z]{3}/.test(fold(title.replace(NOT_A_NAME, " ")))

/** "TD1" is not worth a note when the groups hold "L2 TD 01". */
const isKnownGroup = (mark: string, groups: string[]) => {
  const plain = (text: string) =>
    text.toUpperCase().replace(/(?<!\d)0|[^A-Z\d]/g, "")
  const group = plain(mark)
  // Next to TD1 to TD5 of another subject, "TD1" is a group of this one.
  const others = groups.filter((known) => /^TD\d/.test(known))
  if (/^TD\d$/.test(mark) && others.length > 3) return false
  return groups.some((known) => plain(known).includes(group))
}

const cleanTitle = (title: string, groups: string[], exam: boolean) => {
  const notes: string[] = []
  const marks: string[] = []
  let name = title
  const take = (pattern: RegExp, into: string[]) => {
    const found = pattern.exec(name)
    if (!found) return
    const rest =
      name.slice(0, found.index) + name.slice(found.index + found[0].length)
    if (!holdsName(rest)) return
    name = rest
    into.push(
      (found[1] ?? found[0].replace(/^[ _:[\]-]+|[ _:.*[\]-]+$/g, "")).replace(
        /_/g,
        " ",
      ),
    )
  }

  take(COURSE_REFERENCE, notes)
  take(COURSE_CODE, notes)
  take(/^\[autonomie\] */i, [])
  take(TRAILING_LEVEL, groups.length > 0 ? [] : notes)
  if (!exam) {
    take(LEVEL_BEFORE_KIND, marks)
    take(LEADING_GROUP, marks)
    take(LEADING_KIND, marks)
    // "TP2 Optique // TP2 Chimie".
    name = name.replace(`// ${marks[marks.length - 1]} `, "// ")
    take(LEADING_GROUP, marks)
    take(KIND_BETWEEN, marks)
    for (const pattern of TRAILING_KIND) take(pattern, marks)
  }
  name = squeeze(name.replace(/_/g, " ")).replace(/^[-: ]+|[-: ]+$/g, "")
  if (!holdsName(name)) return { title, notes: [] }

  return {
    title: name,
    notes: [
      ...notes,
      ...marks.filter(
        (mark) =>
          !/^(?:\/?(?:CM|TD|TP)|Cours|(?:CM|TD|TP)[ /+-]+(?:CM|TD|TP)|(?:TD|TP) ?-R)$/.test(
            mark,
          ) && !isKnownGroup(mark, groups),
      ),
    ],
  }
}

/** "48pl -24+1 D": the seats, the seats in an exam, the codes of the office. */
const SEATS =
  /[ -]*\b\d+ ?(?:pl\b\.?|places?\b|postes\b)(?: (?:équipée pour )?visio)?(?: ?- ?\d+(?: ?\+ ?\d+)?)*(?: (?:badge|D|hp)\b)*/
const readRoom = (room: string) => {
  const clean = room
    .replace(/"[^"]*@[^"]*"/, "")
    .replace(
      / *\(([^()]*\d ?(?:pl|places|postes|PC)[^()]*)\)/g,
      (_, inside) => {
        const rest = squeeze(
          String(inside).replace(
            /(?:\d+\+)?\d+ ?(?:pl(?:aces)?|postes|PC)|\b(?:VP|visio|Imp)\b|[+-]/g,
            " ",
          ),
        )
        return rest ? ` (${rest})` : ""
      },
    )
    .replace(SEATS, "")
    .replace(/(?:capt\. vidéo|visio)\/RENAvisio/, " ")
    .replace(/ hp$|-Compatible SAS$/, "")
  return squeeze(clean).replace(/ *-$/, "")
}
const NO_ROOM = /^pas de salle$/i

const readLocation = (location: string) =>
  location
    .split(",")
    .map((room) => readRoom(squeeze(room)) || squeeze(room))
    .filter((room) => room && !NO_ROOM.test(room))
    .join(", ")

/**
 * Cuts the name at the end of "Tutorat G1 - DUPONT Marie", "Poésie - M. Dupont"
 * and "Soutenance de stage - MARTIN Paul (2A)".
 */
const splitPerson = (title: string, teachers: string[]) => {
  const start = title.lastIndexOf(" - ")
  const end = title.slice(start + 3).replace(/ \(\dA\)$/, "")
  const person = readTeacher(end)
  if (start < 1 || !person || person === person.toUpperCase())
    return { title, tutor: null }
  const family = fold(person).replace(/^[a-z]{1,2}\.? /, "")
  const isKnown = teachers.some((teacher) => fold(teacher).startsWith(family))
  const isTutor = /tutorat/i.test(title)
  return isKnown || isTutor || /soutenance/i.test(title)
    ? {
        title: title.slice(0, start),
        tutor: isTutor && !isKnown ? person : null,
      }
    : { title, tutor: null }
}

const CANCELED = /^annulation des cours/i

export const univlemansReader: SchoolReader = (event) => {
  // A "1" is stuck to the title of some classes: "1CM Urbanisme".
  const written = squeeze(event.title).replace(
    new RegExp(`^1{1,2}(?=[${CAPITALS}][${CAPITALS}${SMALLS}])`),
    "",
  )
  const { teachers, groups, notes, students } = readLines(
    linesOf(event.description),
    written,
  )
  const { title, tutor } = splitPerson(written, teachers)
  if (tutor) teachers.push(tutor)
  // Nobody needs the name of the only student of a defence, nor who gets more
  // time in an exam.
  const isPrivate = students.length === 1 || EXTRA_TIME.test(written)

  const exam = isExam(title, event)
  const clean = cleanTitle(title, groups, exam)
  const location = readLocation(event.location)

  return {
    title: clean.title,
    location,
    teachers,
    type: exam ? EventType.EXAM : readType(title),
    labels: readLabels(title, location, notes, exam),
    groups,
    ...(CANCELED.test(title) && { canceled: true }),
    notes: [...clean.notes, ...notes, ...(isPrivate ? [] : students)],
  }
}
