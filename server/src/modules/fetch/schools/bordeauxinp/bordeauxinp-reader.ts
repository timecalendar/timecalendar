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
 * ADE. The title is the name of the course. The description has one resource
 * per line, always in this order, and every part can be missing: remark of the
 * office, code of the module, type, groups, name of the course, teachers.
 */

const TYPES: Record<string, EventType> = {
  cm: EventType.CM,
  td: EventType.TD,
  // On computers, and in the field.
  tdm: EventType.TD,
  tdt: EventType.TD,
  tp: EventType.TP,
  prj: EventType.PROJECT,
  projet: EventType.PROJECT,
  // "Cours intégré": a lecture and its exercises.
  ci: EventType.CLASS,
}
const ON_THEIR_OWN = /^(?:travail |seances? )?(?:en )?autonomie$/
const NOISE =
  /^(?:[*\s.-]*|scolarite|a classer|test|ti|reunion|annulee?|gestionnaire de .*|encadrants .*|intervenant (?:indetermine|en attente.*|exterieur)|enseignants(?: \S+)?|observateur .*|\(?pas d'intervenant\)?)$/

const CODE = /^[A-Z]{2,3}\d{1,2}(?:-[A-Z0-9&]{2,}|[A-Z0-9]{4,})$/
const STARTS_AS_A_CODE = /^[A-Z]{2,3}\d/
// "EEL6-ANGL1", or several: "EEL6-ANGL1-EIN6-ANGL1".
const isCode = (line: string) => {
  if (!STARTS_AS_A_CODE.test(line)) return false
  const parts = line.split(/-?[ ,/]+|-(?=[A-Z]{3}\d-)/).filter(Boolean)
  return parts.every((part) => CODE.test(part))
}

/** Lines of the office: "Examen", "EXAMEN - 40 minutes", "DS sur machine". */
const EXAM_LINE =
  /^(?:(?:ds|exam|examens?)(?![a-z]).{0,40}|qcm|oraux|controle continu(?: \d.{0,60})?|(?:.{1,8} )?(?:tiers[ -]temps|1\/3 temps)|2nde session)$/
const EXAM_TITLE =
  /^(?:ds|examens?)(?![a-z])|[ _-]exam(?:en)?$|^qcm$|1\/3 ?t(?:em)?ps|tiers[ -]temps|session (?:2|de rattrapage)(?!\d)|2nde session|rattrapage evaluation|(?<![a-z])evaluation (?:orthodidacte|tp(?![a-z]))/
const NOT_AN_EXAM =
  /prepa|correction|corrige|consultation|(?<!p)revision|mise en place|configuration|dejeuner|debrief|copil|accompagnement|suivi|periode|global exam|(?<![a-z])(?:jurys?|theses?)(?![a-z])|non realise/
const DEFENCE = /(?<![a-z])soutenances?(?![a-z])/
const SECOND_CHANCE = /session (?:2|de rattrapage)|rattrapage|2nde|seconde/
/** "Examens S7": the exams of a whole semester, without the name of a course. */
const EXAMS_OF_A_PERIOD =
  /^examens?(?: (?:anticipes|session|semestre|et|resa|salles|cgp|agb|mat|s?\d|\da))*$/
const LONGEST_EXAM = 6 * 60 * 60 * 1000

const GROUP =
  /^\d ?A(?![a-zà-ÿ])|^(?:AGB|CGP|MAT|MCM|AGI)-\d ?A|^ENSEGID \d ?A|^Promo ?\d|^[EIMTRSG]\d[a-z]{0,2}(?:$|[ _-])|^Ann[ée]e Am[ée]nag|^(?:TSI|SRT|SE|RSC|GLRT|ESYBIO|I2SC|AM2AS|FC|DU|GA|GB|GC)(?:$|[ _](?:[A-Z\d]{1,3}$|G[Rr]))|^GP\d|^\d+ (?:Physique|Chimie|Math|Info)|^(?:Allemand|Anglais|Espagnol)_\dA|^(?:Parcours|Sp[ée]cialit[ée]|Approfondissement) |^Groupe [A-Z\d]$/

/** "M1 Réunion" and "E1 - Réunions" are the group when it has no class. */
const NOT_A_GROUP = /(?<=\S)(?: -)?[ _](?:r[ée]unions?|manifestation)$/i

const SURNAME = `(?:[${CAPITALS}]['’])?[${CAPITALS}]{2,}(?:(?:--?|['’])[${CAPITALS}]+)*`
const FIRST_NAME = `[${CAPITALS}][${SMALLS}]+(?:(?:-[${SMALLS}]?| )[${CAPITALS}${SMALLS}][${SMALLS}]*){0,3}`
/** "DUPONT Marie", "Mme Dupont" and "Mme DUPONT Marie". */
const NAME = new RegExp(
  `^(?:${SURNAME}(?: ${SURNAME}){0,3} ${FIRST_NAME}|(?:Mr|M\\.|Mme|Madame|Monsieur) ?[${CAPITALS}][${CAPITALS}${SMALLS}'’-]+(?: [${CAPITALS}][${CAPITALS}${SMALLS}'’-]+)?)$`,
)
/**
 * "Marie DUPONT", on a line that the office added above the class. Below, it
 * is the name of a course: "Mesures RF".
 */
const ADDED_NAME = new RegExp(
  `^[${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)? (?=[${CAPITALS}]{3})${SURNAME}$`,
)
/** "TP Plateforme" and "GA Espagnol" have the shape of a name. */
const NOT_A_NAME = new Set(
  (
    "tp td tdm cm ci ds dsp usp lv lva lvb pfe pfa ter rmn pcr ipf qhse rse ddrs ap be sm fc du bde wei ia ux ai ga gb gc ensegid enseirb ensc enstbb ensmac " +
    "ensi insic inp staps salle amphi groupe groupes examen exam soutenance soutenances oral jury jurys mise en annule annulee reunion forum projet projets fin " +
    "pitch info elec tcom mmk hall stage stages anglais espagnol allemand toeic certification observateur enseignants directeur responsable intelligence securite visite cours atelier conference seminaire " +
    "module option parcours promo test master et ou des pour par avec sur " +
    "campus certification hackathon hachkaton " +
    "restitution preparation plateforme chimie physique biologie informatique mathematiques electronique"
  ).split(" "),
)
/** "RSE-Mme Dupont" and "Mr Martin (Nutrition SA)" are a speaker. */
const AROUND_A_SPEAKER =
  /^RSE-(?=Mme )|(?<=^(?:Mr|Mme) [^()]{2,40}) \([^()]+\)$/
/** Of a folded text: its words, separated by one space. */
const keyOf = (text: string) => text.replace(/[^a-z0-9]+/g, " ").trim()

const isTeacher = (line: string, key: string, name = NAME) =>
  line.length <= 60 &&
  name.test(line) &&
  !key.split(" ").some((word) => NOT_A_NAME.has(word))
/**
 * "Dupont Marie", without accents, is a student who follows the class of
 * another year, sits an exam again or goes to a remedial class. A few teachers
 * are written the same way: nothing tells them apart, so nobody is shown.
 */
const PERSON =
  /^(?:de |d'|du )?[A-Z][a-z]+(?:(?: |--?)(?:de |du |la )?[A-Z][a-z]+(?:_[A-Z][a-z]+)?){1,4}$/
const isPerson = (line: string, key: string) =>
  PERSON.test(line) && !key.split(" ").some((word) => NOT_A_NAME.has(word))

const sortedWords = (key: string) => key.split(" ").sort().join(" ")
/** "Structures et propriétés" under "Structure et propriétés". */
const repeats = (key: string, other: string) => {
  const words = other.split(" ")
  return key
    .split(" ")
    .every((word) =>
      words.some(
        (known) =>
          known === word ||
          (word.length >= 3 &&
            known.length >= 3 &&
            (known.startsWith(word) || word.startsWith(known))),
      ),
    )
}

const CANCELED = /(?<![a-z])annule(?:e?s?)(?![a-z])/
const CANCELED_TITLE = /^\W*annul[ée]e?s?[\s:–-]+(?=\S)/i

const NO_ROOM = /^(?:[*-]?|salle fantome|tempo|a definir)$/
/** "EA- (AMPHI E)" has no room number: the hall comes first. */
const readLocation = (location: string) =>
  unique(
    location
      .split(",")
      .map(squeeze)
      .filter((room) => !NO_ROOM.test(fold(room)))
      .map((room) => room.replace(/^([A-Z]{2})- \((.+)\)$/, "$2 ($1)")),
  ).join(", ")

const EXTRA_TIME = /1\/3|tiers[ -]temps/
const readExamLabels = (text: string): ReadingLabel[] => [
  ...(DEFENCE.test(text) ? ["Soutenance" as const] : []),
  ...(/(?<![a-z])oraux(?![a-z])/.test(text) ? ["Oral" as const] : []),
  ...(SECOND_CHANCE.test(text) ? ["Rattrapage" as const] : []),
  ...(EXTRA_TIME.test(text) ? ["Tiers temps" as const] : []),
]

const durationOf = (event: FetcherCalendarEvent) =>
  event.end.getTime() - event.start.getTime()

/** "Examens S7" for a whole day is a period, not the slot of one exam. */
const isPeriod = (event: FetcherCalendarEvent, titleKey: string) =>
  EXAMS_OF_A_PERIOD.test(titleKey) && durationOf(event) > LONGEST_EXAM

const readTypeOfTitle = (title: string): EventType | null => {
  // "TP Colloïdes" filed as a TD is a lab.
  if (/^TPs?(?![a-zà-ÿ])/i.test(title)) return EventType.TP
  return null
}

export const bordeauxinpReader: SchoolReader = (event): Reading => {
  const title = fold(event.title)
  const titleKey = keyOf(title)
  const lines = linesOf(event.description)
    .map((line) =>
      line.includes("*") ? squeeze(line.replace(/\*/g, " ")) : line,
    )
    .map((line) => line.replace(AROUND_A_SPEAKER, ""))
    .map((line) => {
      const text = fold(line)
      return { line, text, key: keyOf(text) }
    })
  const course = lines.findIndex(({ key }) => key !== "" && key === titleKey)
  const header = lines.findIndex(
    ({ line, text }) => text in TYPES || isCode(line),
  )

  const teachers: string[] = []
  const groups: string[] = []
  const notes: { line: string; key: string }[] = []
  const exams: string[] = []
  let kind = ""
  let isAlone = false
  let isDefence = DEFENCE.test(title)
  let canceled = CANCELED.test(title)
  // The people of a class come below its groups. A name above is a remark.
  let isAmongPeople = false
  lines.forEach(({ line, text, key }, index) => {
    if (CANCELED.test(text)) canceled = true
    if (!key || NOISE.test(text) || isCode(line)) return
    const wasAmongPeople = isAmongPeople
    const next = lines[index + 1]
    isAmongPeople = false
    if (text in TYPES) kind ||= text
    else if (/^soutenances?$/.test(text)) isDefence = true
    else if (EXAM_LINE.test(text) && !NOT_AN_EXAM.test(text)) {
      exams.push(text)
      if (/temps|\d|sur /.test(text)) notes.push({ line, key })
    } else if (ON_THEIR_OWN.test(text)) isAlone = true
    else if (
      isTeacher(line, key) ||
      ((header < 0 || index < header) && isTeacher(line, key, ADDED_NAME))
    ) {
      // The extra time of one student is private.
      if (EXTRA_TIME.test(title) && ADDED_NAME.test(line)) return
      teachers.push(line)
      isAmongPeople = true
    } else if (
      isPerson(line, key) &&
      (wasAmongPeople ||
        isAlone ||
        groups.length > 0 ||
        (header >= 0 && header < index) ||
        (next && isPerson(next.line, next.key)))
    )
      isAmongPeople = true
    else if (
      GROUP.test(line) ||
      (header >= 0 && header < index && index < course && line.length <= 40)
    )
      groups.push(line.replace(NOT_A_GROUP, ""))
    else if (repeats(key, titleKey)) isAmongPeople = true
    else notes.push({ line, key })
  })

  const isNotAnExam = NOT_AN_EXAM.test(title)
  const isExam =
    !isNotAnExam &&
    !isDefence &&
    !isPeriod(event, titleKey) &&
    (exams.length > 0 || EXAM_TITLE.test(title))
  const type = isExam
    ? EventType.EXAM
    : (readTypeOfTitle(event.title) ?? TYPES[kind] ?? EventType.CLASS)
  const teacherKeys = teachers.map((name) => sortedWords(keyOf(fold(name))))
  const isLast = (key: string, index: number) =>
    teacherKeys.lastIndexOf(key) === index
  return {
    title: event.title.replace(CANCELED_TITLE, ""),
    location: readLocation(event.location),
    // "Marie DUPONT" is written again as "DUPONT Marie".
    teachers: teachers.filter((_, index) => isLast(teacherKeys[index], index)),
    type,
    labels: [
      ...(isNotAnExam
        ? []
        : readExamLabels(
            [title, ...exams, isDefence ? "soutenance" : ""].join(" "),
          )),
      ...(type === EventType.CLASS && kind === "ci" ? ["CM-TD" as const] : []),
      ...(isAlone ? ["En autonomie" as const] : []),
    ],
    groups,
    canceled,
    notes: notes
      .filter(
        ({ key }, index) =>
          !teacherKeys.includes(sortedWords(key)) &&
          !notes.slice(0, index).some((note) => repeats(key, note.key)),
      )
      .map(({ line }) => line),
  }
}
