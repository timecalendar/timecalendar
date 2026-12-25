import { EventType } from "modules/fetch/models/event.model"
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
  wordsOf,
} from "modules/fetch/readers/text"

/*
 * Synapses (AgroParisTech, Télécom Paris) writes a code, a kind of class, the
 * name of the session, the name of the course, remarks, then "Groupe : ",
 * "Intervenants : " and "Salles : ". A session or a remark can take several
 * lines. The name of the course is the only one that ends with a space.
 */

const FIELD = /^(Groupe|Intervenants|Salles) : (.*)$/

const TYPES: Record<string, EventType> = {
  cm: EventType.CM,
  "cours magistral": EventType.CM,
  td: EventType.TD,
  "travaux diriges": EventType.TD,
  tp: EventType.TP,
  "travaux pratiques": EventType.TP,
  projet: EventType.PROJECT,
  "encadrement de projet": EventType.PROJECT,
}
// "Cours" and "Langues" do not say if the class is a lecture or a tutorial.
const KIND_WITHOUT_NEWS =
  /^(?:|autre|travail personnel|cours|cours de langues|langues|even\w* re)$/

const EXAM_KIND = /^(?:evaluation|controle)/
const EXAM_SESSION =
  /^examens?(?!\s*\/)\b|\bexam$|^controle$|\b(?:td|tp) (?:notes?|evalues?)$|^toeic blanc|^tests? (?:du |de )?niveaux?\b/
const AROUND_AN_EXAM = /(?<!p)revision|correction|prepa/
// The students show their work: nobody sits a test.
const PRESENTATION =
  /soutenance|restitution|presentation|expose|deadline|rendu|point d'etat|preparation|reunions? publique|mise en commun|travail sur|debat|retour|redaction du/
const TEST = /\bexam|\bqcm\b|rattrapage|\boral blanc|\becrite?\b|sur table/

const isExam = (kind: string, session: string): boolean =>
  EXAM_KIND.test(kind)
    ? !PRESENTATION.test(session) || TEST.test(session)
    : EXAM_SESSION.test(session) && !AROUND_AN_EXAM.test(session)

const CANCELED =
  /(?:(?:s[ée]ance|cours|cm|td|tp)\s+)?(?<![A-Za-zÀ-ÿ])annul[ée]e?(?![A-Za-zÀ-ÿ])/i
const CANCELED_SESSION = new RegExp(
  `^${CANCELED.source}|${CANCELED.source}[\\s!.)*]*$`,
  "i",
)

const NAME_WORD = new RegExp(
  `^(?:[${CAPITALS}]\\.-?)?(?:[dl]['’])?[${CAPITALS}](?:[${CAPITALS}'’-]*|[${SMALLS}]+(?:[-'’][${CAPITALS}]?[${CAPITALS}${SMALLS}]+)*|[${SMALLS}]+[${CAPITALS}][${SMALLS}]+)$`,
)
const INITIAL = new RegExp(
  `^[${CAPITALS}](?:\\.|[${SMALLS}]\\.)?(?:-?[${CAPITALS}]\\.)?$`,
)
const PARTICLE = /^(?:de|du|des|la|le|da|di|dos|van|von|der|den|del|el|ben)$/i
const PLACE = /^(?:de|du|des|la|le) \S+$/
// The staff field is typed by hand: employers, jobs and messages go there too.
const NOT_A_PERSON =
  /\b(?:agence|institut|universite|univ|hopital|federation|direct(?:ion|eur|rice)|equipe|ensei\w*|doctorant\w*|auditeur|umr|inrae?|inserm|cnrs|cnes|cea|afz|odg|annule\w*|absent\w*|report\w*|distanciel|visio|seminaire|entrepreneu\w*|inconnu|definir|externe|intervenant\w*|chambre|ministere|office|centre|groupe|groupes|societe|association|jury|tuteurs?|encadrants?|etudiants?|responsable|salle|amphi|surveillant\w*|expert\w*|ingenieur\w*|agriculteurs?|agricult\w*|ferme|paris|france|departement|laboratoire|consult\w*|confirmer|autonomie|ddt|ca|\w*therapeutics)\b/
const NO_NEWS =
  /^(?:enseignant\w*|intervenant\w*|surveillant\w*|externe|a definir|a prevoir|inconnu|[\W_]*)+$/
/** The school or the company that follows a name. */
const EMPLOYER =
  /(?<=\S \S.*) (?:(?:de )?Polytechnique\b.*|ENSA[A-Z]*|ESACM|FAO)$/

const isPerson = (name: string): boolean => {
  if (NOT_A_PERSON.test(fold(name)) || PLACE.test(name)) return false
  const words = name.split(" ")
  if (words.length > 5) return false
  const surnames = words.filter(
    (word) => NAME_WORD.test(word) && !INITIAL.test(word) && word.length > 1,
  )
  const hasOnlyNames = words.every(
    (word) => NAME_WORD.test(word) || INITIAL.test(word) || PARTICLE.test(word),
  )
  const hasInitial = words.length === 1 && /^[A-ZÀ-Þ]\.\S{3}/.test(name)
  return hasOnlyNames && surnames.length > 0 && (words.length > 1 || hasInitial)
}

const FULL_NAME = `[${CAPITALS}][${SMALLS}-]+ [${CAPITALS}]{3,}`
const TWO_FULL_NAMES = new RegExp(`^(${FULL_NAME}) (${FULL_NAME})$`)

/** Two people written with nothing but spaces between them. */
const splitPeople = (text: string): string[] => {
  const parts = text.trim().split(/\s{2,}/)
  const isWhole = (part: string) =>
    isPerson(part) && !/ (?:d[aeiu]|del|van|von)$/i.test(part)
  if (parts.length > 1 && parts.every(isWhole)) return parts
  // "DUPONT Dupont Marie"
  const name = squeeze(text).replace(
    /^(\S+) (\S+)(?= \S)/,
    (both, first: string, second: string) =>
      fold(first) === fold(second) ? first : both,
  )
  const two = TWO_FULL_NAMES.exec(name)
  return two ? [two[1], two[2]] : [name]
}

const readStaff = (field: string) => {
  const teachers: string[] = []
  const others: string[] = []
  const parts = field
    .replace(/\([^()]*\)?/g, " ")
    .replace(/\S+@\S*/g, " ")
    .split(/[,;]|\set\s|\s&\s|\s-\s|\s(?=(?:Mme|M\.) )/)
    .flatMap(splitPeople)
  for (const part of parts) {
    const written = part.replace(EMPLOYER, "")
    const name = written.replace(/^(?:mme|mlle|mr|mm|m)\.? (?=\S{2})/i, "")
    // "M. MARTIN" is a teacher, "MARTIN" alone may be a place or a company.
    const isTitled = name !== written && NAME_WORD.test(name)
    if (isPerson(name)) teachers.push(name)
    else if (isTitled && !NOT_A_PERSON.test(fold(name))) teachers.push(written)
    else if (part && !NO_NEWS.test(fold(part))) others.push(part)
  }
  return { teachers, others }
}

const NOT_A_ROOM = /^(?:controle|examen|cours|seance)$/

/** "TP Palaiseau 1D19" beside "1D19", "AnticipLab" beside "0B03 AnticipLab". */
const isSameRoom = (room: string, other: string): boolean =>
  /\d|^amphi/i.test(room)
    ? /\d|^amphi/i.test(other) && room.endsWith(` ${other}`)
    : other.endsWith(` ${room}`)

const readLocation = (location: string): string => {
  const rooms = location
    .split(",")
    .map((room) =>
      squeeze(
        room
          .replace(CANCELED, " ")
          .replace(/\(\s*(?:\d+ ?(?:pl(?:aces)?\.?|p)|hybride)\s*\)/gi, " ")
          .replace(
            /(\S)\s+(?:cours (?:hybride|configurable)|hybride|cours)\s*$/i,
            "$1",
          ),
      ),
    )
    .filter((room) => /[a-z\d]/i.test(room) && !NOT_A_ROOM.test(fold(room)))
  return unique(rooms)
    .filter((room) => !rooms.some((other) => isSameRoom(room, other)))
    .join(", ")
}

const FILLER = new Set(
  "autre class cours d de des deux du en et encadre est examen examens groupe groupes info l la le les partie pas pour projet rattrapage rattrapages salle seance semestre trois une".split(
    " ",
  ),
)

/** What names something in a text. */
const mainWords = (text: string): string[] =>
  wordsOf(text).filter((word) => /[a-z]{3}/.test(word) && !FILLER.has(word))

const names = (text: string): boolean => mainWords(text).length > 0

// A calendar for the news of the year: only the session names the event.
const CALENDAR =
  /^(?:emploi du temps|amphis? (?:d'information|infos?|bci)\b|informations? generales|reunions et conferences|evenements de rentree|activites pedagogiques hors module)|\binformations autres$/
/** " -- lien de connexion : https://..." */
const LINK = /[\s:-]*(?:lien[^:]{0,30}:\s*)?https?:.*$/i
const HOLIDAY =
  /^(?:(?:jour|lundi (?:de )?\S+|ascension(?: - jour)?) )?(?:feriee?|conges?|vacances)\b/
const CAMPUS = /[\s-]+(?:Palaiseau|Nancy|Paris)$/
// "1A- ANG 03-2" is a group of the language classes, not a name.
const ONLY_A_CODE = /^(?=.*\d)(?!.*[a-zà-ÿ]{3})(?!.*[A-ZÀ-Þ]{5})/
/** "Anglais S1-2A-ANG 09-A" */
const LANGUAGE_GROUP =
  /^(.*[^\s-])\s?-\s?(\d[A-Z]+\s?-\s?[A-Z]{2,4}[- ]\d+-\w)$/
/** "ES3-A1-S1", "EN3-G5-Building Confidence-S1" */
const LANGUAGE_CODE =
  /^([A-Z]{2})(\d(?:-[A-RT-Z]\d+)+)(?:-(?!S\d$)(.+?))?(?:-S\d)?$/
const LANGUAGES: Record<string, string> = {
  AR: "Arabe",
  DE: "Allemand",
  EN: "Anglais",
  ES: "Espagnol",
  FR: "Français",
  IT: "Italien",
  JA: "Japonais",
  PT: "Portugais",
  RU: "Russe",
  ZH: "Chinois",
}

const isPartOfCode = (part: string, code: string): boolean =>
  part.length > 3 && /\d/.test(part) && code.includes(part)

/** "Badminton_0SP10_S2_Lundi" */
const SPORT_SLOT = /_+\dSP\d+_+S\d_+[A-Z][a-z]+$/

/** "Bases de données - DATA705 - S1P2 - A2", the code being the title. */
const withoutCode = (course: string, code: string): string => {
  const named = course
    .replace(/(?<![\s-])\s+S\dP\d$/, "")
    .replace(SPORT_SLOT, "")
  const parts = named.split(/\s+-(?!-)\s*|(?<!-)-\s+/)
  const kept = parts.filter(
    (part, index) =>
      index === 0 ||
      !(isPartOfCode(part, code) || /^\(?S\d(?:P\d)?\)?$|^A\d$/.test(part)),
  )
  const name = kept.length < parts.length ? kept.join(" - ") : named
  return code && name.endsWith(` ${code}`) ? name.slice(0, -code.length) : name
}

/** "3TC30 (Réseaux) - Examen" becomes "Examen", the course being "Réseaux". */
const withoutCourse = (
  session: string,
  code: string,
  course: string,
): string => {
  const line = squeeze(session.replace(/_{3,}/g, " ")).replace(
    // Between two semesters: the date says it.
    /^Inter Sem \/ /,
    "",
  )
  const said = /^(\S+)\s*\(((?:[^()]|\([^()]*\))*)\)?\s*(.*)$/.exec(line)
  if (!said || !isPartOfCode(said[1], code)) return line
  // "TSE101 (Cours d'histoire - S2P3)" names a part of the course.
  const part = withoutCode(said[2], code)
  const known = wordsOf(course)
  const isPart = mainWords(part).every((word) => !known.includes(word))
  const rest = said[3].replace(/^[\s-]+/, "")
  return [isPart ? part : "", rest].filter(Boolean).join(" - ")
}

/** "2ASIMM-STATS" for the code "2ASIMM-STATS", "D3 BSTIE" for "2AD3-BSTIE". */
const moduleOfCode = (course: string, code: string): string | undefined => {
  const isModule =
    /^(?:\d[A-Z\d]*-|D\d )/.test(course) &&
    !/[a-zà-ÿ]/.test(course) &&
    (course === code ||
      code.endsWith(`-${course.slice(course.indexOf(" ") + 1)}`))
  return isModule ? course.replace(/^(?:\d[A-Z\d]*-|D\d )/, "") : undefined
}

const MAX_DETAIL = 60

/** "STATS" and "TD ANOVA" make "STATS - ANOVA", "TD1" adds nothing. */
const withDetail = (name: string, session: string): string => {
  const detail = session.replace(
    /^(?:(?:CM|TD|TP)\s?\d*(?![a-z\d])[\s:-]*(?:et\s+|en visio$)?)+/i,
    "",
  )
  const known = wordsOf(name)
  const isNew = mainWords(detail).some((word) =>
    known.every((said) => !said.startsWith(word) && !word.startsWith(said)),
  )
  return isNew && detail.length <= MAX_DETAIL ? `${name} - ${detail}` : name
}

const readTitle = (
  written: { course: string; code: string; kind: string; session: string },
  exam: boolean,
): { title: string; group?: string } => {
  const { course, code, kind, session } = written
  const isCalendar =
    CALENDAR.test(fold(course)) ||
    (/^travail personnel$/i.test(course) && !kind.startsWith("travail"))
  if (!course || HOLIDAY.test(fold(session))) return { title: session }
  if (isCalendar) {
    // "UC 2" says too little alone.
    const isShort = !/[a-zà-ÿ]{4}/i.test(session)
    if (session && isShort) return { title: `${session} - ${course}` }
    return { title: session.replace(LINK, "") || course }
  }

  const spoken = LANGUAGE_CODE.exec(course)
  if (spoken && LANGUAGES[spoken[1]])
    return {
      title: spoken[3] || LANGUAGES[spoken[1]],
      group: spoken[1] + spoken[2],
    }
  const inGroup = LANGUAGE_GROUP.exec(course)
  if (inGroup)
    return {
      title: inGroup[1].replace(/([a-z])(S\d)$/, "$1 $2"),
      group: inGroup[2],
    }

  const bare = course.replace(CAMPUS, "")
  const moduleName = moduleOfCode(bare, code)
  if (moduleName)
    return { title: exam ? moduleName : withDetail(moduleName, session) }
  if (session && ONLY_A_CODE.test(bare.replace(" deb ", " ")))
    return {
      title: names(session) ? session : code.replace(/^\d[A-Z\d]*-/, ""),
      group: course,
    }
  return { title: course }
}

/** "COMM" under "Communication", "Espagnol Groupe 2" for its group "Esp G2". */
const isSaid = (note: string, title: string, groups: string[]): boolean => {
  const words = wordsOf(note).filter((word) => !/^(?:langues?|gr?)$/.test(word))
  const said = wordsOf([title, ...groups].join(" "))
  const known = new Set([
    ...said,
    ...said.map((word) => word.replace(/^gr?/, "")),
  ])
  if (/^travail personnel$/i.test(note)) return true
  if (words.every((word) => FILLER.has(word) || known.has(word))) return true
  return (
    words.length === 1 &&
    /^[a-z]{3}/.test(words[0]) &&
    said.some((word) => word.startsWith(words[0]))
  )
}

const kindNotes = (kind: string, session: string, title: string): string[] => {
  const words = wordsOf(kind).filter((word) => word.length > 3)
  const said = wordsOf(`${session} ${title}`)
  const isKnown = words.some((word) =>
    said.some((other) => other.startsWith(word.slice(0, 5))),
  )
  return isKnown || KIND_WITHOUT_NEWS.test(fold(kind)) ? [] : [kind]
}

const readLabels = (kind: string, session: string): ReadingLabel[] => [
  ...(/\ben (?:visio|distanciel)\b|\ben ligne$|\bvisio\)?$/.test(session)
    ? (["À distance"] as const)
    : []),
  ...(/soutenance/.test(kind) ||
  /^(?!.*(?:prepa|participation|sur soutenance)).*soutenance/.test(session)
    ? (["Soutenance"] as const)
    : []),
  ...(/^travail personnel$/.test(kind) || /^travail personnel$/.test(session)
    ? (["En autonomie"] as const)
    : []),
  ...(/^(?:oral de )?rattrapages?\b/.test(session)
    ? (["Rattrapage"] as const)
    : []),
]

/** News of the school: its category, its name, what it says, then who for. */
const readNews = (
  title: string,
  location: string,
  lines: string[],
): Reading => {
  const [category, , ...said] = lines.map(squeeze)
  return {
    title: /^[eé]v[eé]nement re$/i.test(title) ? category : title,
    location: /https?:/.test(location) ? location : readLocation(location),
    notes: [
      ...said.filter(
        (line) => !/^(?:cat[eé]gories concern|salles :)/i.test(line),
      ),
      ...(/^autre$/i.test(category) ? [] : [category]),
    ],
  }
}

/** "GR1 1 cc": the first test of the group. */
const TEST_OF_GROUP = /(?<=\d)(?: \d)? cc$/

const letters = (text = ""): string => fold(text).replace(/[^a-z\d]/g, "")

/** The defence of one student: the name of the student stays out. */
const DEFENCE = /^(soutenance (?:de |d')[a-zà-ÿ' ]*?)\s+(?:de |d')(?=[A-ZÀ-Þ])/i

const MAX_EXAM_HOURS = 6

export const synapsesReader: SchoolReader = ({
  title,
  location,
  description,
  start,
  end,
}): Reading => {
  const lines = description.split("\n")
  const firstField = lines.findIndex((line) => line.startsWith("Groupe : "))
  if (firstField < 2) {
    if (lines.some((line) => line.startsWith("Catégories concernées : ")))
      return readNews(title, location, lines)
    const defence = DEFENCE.exec(title)
    return defence ? { title: defence[1], labels: ["Soutenance"] } : {}
  }

  const code = lines[0].trim()
  const kind = lines[1].trim()
  const body = lines.slice(2, firstField)
  const courseAt = body.findIndex((line) => /\S $/.test(line))
  const course = courseAt < 0 ? "" : withoutCode(squeeze(body[courseAt]), code)
  const session = withoutCourse(
    squeeze(body.slice(0, Math.max(courseAt, 0)).join(" ")),
    code,
    course,
  )
  const remarks = body.slice(courseAt + 1)

  const groups: string[] = []
  let staff = ""
  let rooms = ""
  for (const line of lines.slice(firstField)) {
    const field = FIELD.exec(line)
    if (!field) remarks.push(line)
    else if (field[1] === "Intervenants") staff = field[2]
    else if (field[1] === "Salles") rooms = field[2]
    else if (!/^tous les/i.test(field[2]))
      groups.push(field[2].replace(TEST_OF_GROUP, ""))
  }

  const { teachers, others } = readStaff(staff.replace(CANCELED, ","))
  const canceled =
    CANCELED_SESSION.test(session) ||
    [staff, rooms, location].some((field) => CANCELED.test(field))
  const cleanSession = canceled
    ? squeeze(session.replace(CANCELED, " ").replace(/\(\s*\)|[\s:*-]+$/g, " "))
    : session

  const hours = (end.getTime() - start.getTime()) / 3_600_000
  const isPeriod =
    (/^travail personnel$/i.test(course) || CALENDAR.test(fold(course))) &&
    hours > MAX_EXAM_HOURS
  const exam = !isPeriod && isExam(fold(kind), fold(session))
  const read = readTitle(
    { course, code, kind: fold(kind), session: cleanSession },
    exam,
  )
  // "GR 11-1" is the group "GR11.1" that the course is for.
  if (
    read.group &&
    !groups.some((group) => letters(group) === letters(read.group))
  )
    groups.push(read.group)
  const labels = readLabels(fold(kind), fold(session))
  const isKindShown = exam
    ? true
    : EXAM_KIND.test(fold(kind))
      ? labels.includes("Rattrapage")
      : TYPES[fold(kind)] !== undefined

  return {
    title: read.title || undefined,
    location: readLocation(location),
    teachers,
    type: exam ? EventType.EXAM : (TYPES[fold(kind)] ?? EventType.CLASS),
    labels,
    groups,
    ...(canceled ? { canceled } : {}),
    notes: [
      ...[
        cleanSession === course ? "" : cleanSession,
        ...others,
        ...remarks.map(squeeze),
      ].filter((note) => !isSaid(note, read.title, groups)),
      ...(HOLIDAY.test(fold(session)) &&
      !CALENDAR.test(fold(course)) &&
      !/^travail personnel$/i.test(course)
        ? [course]
        : []),
      ...(isKindShown ? [] : kindNotes(kind, session, read.title)),
    ],
  }
}
