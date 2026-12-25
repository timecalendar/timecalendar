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
  linesOf,
  SMALLS,
  squeeze,
  unique,
} from "modules/fetch/readers/text"

/*
 * ADE prints a free note, an empty line, then one resource per line: the
 * groups, the teachers as "Dupont Marie" and the state of the pay of the hours.
 */

const NOT_IN_A_WORD = `(?<![${CAPITALS}${SMALLS}0-9])`
const END_OF_WORD = `(?![${CAPITALS}${SMALLS}])`

// "#TRANSFERE#123456#02/12/2025#" ends the note when the hours are paid.
const PAY_MARK = /#TRANSFERE#[\d,]*#[\d/]*#/g
const PAY_STATE =
  /^(?:Transf[ée]r[ée]|Valid[ée]|Attest[ée]|A Attester|Refus[ée])$/

const NAME_WORD = `(?:[DLO]['’])?[${CAPITALS}][${SMALLS}'’]+(?:[A-Z][${SMALLS}]+)?`
const NAME = new RegExp(`^${NAME_WORD}(?:(?: |--?)${NAME_WORD}){1,4}$`)
const NOT_A_NAME = new RegExp(
  "^(?:(?:La|Le|Les) \\S+$|(?:Groupe|Promo|Planning|Licence|Master|Semestre|" +
    "Cours|Pop|Div|Diversification|Salle|Hall|Journ[ée]e|Attention|" +
    "Contr[oô]le|Evaluation|Examen|Th[ée]matique|Spectro|Fluorescence|" +
    "Caf[ée]t[ae]ria|Devoir|Rattrapage|Polyvalence|Tennis|Langue|Option|Liste|" +
    "Intervenant|Enseignant|Compr[ée]hension|Expression|Pr[ée]paration|" +
    "Pr[ée]sentation|R[ée]union|Conf[ée]rence|Atelier|Projet|Visite|Sortie|" +
    `Parcours|Report|Amphi|Campus|Gymnase|Tutorat|Stage)s?${END_OF_WORD})`,
)

const NOT_A_GROUP =
  /^(?:Semestre \d|(?:DS|examens?)(?![a-z]).*)$|non utilis[ée]$/i
// "DS", "DS PROMO" and "Examen CLA2" are resources that book a test.
const EXAM_RESOURCE = /^(?:DS(?![a-z])|examens? )/i

const isName = (line: string) =>
  line.length <= 45 &&
  line.includes(" ") &&
  NAME.test(line) &&
  !NOT_A_NAME.test(line)

/** The note above the last empty line, and the resources below it. */
const splitDescription = (description: string) => {
  const text = description.replace(PAY_MARK, "\n\n").trimEnd()
  const end = text.lastIndexOf("\n\n")
  return end < 0
    ? { note: "", resources: text }
    : { note: text.slice(0, end), resources: text.slice(end) }
}

const readDescription = (description: string) => {
  const { note, resources } = splitDescription(description)
  const lines = linesOf(resources).filter((line) => !PAY_STATE.test(line))
  return {
    teachers: lines.filter(isName),
    groups: lines
      .filter((line) => !isName(line) && !NOT_A_GROUP.test(line))
      // "L1 LEA Pop Globale CM*", a mark of the planners.
      .map((line) =>
        line.replace(/^Planning ?-? ?(?=\S)/, "").replace(/\*+$/, ""),
      ),
    notes: linesOf(note).filter((line) => !/^surveillants?\b/i.test(line)),
    isExamBooked: lines.some((line) => EXAM_RESOURCE.test(line)),
  }
}

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}
const MIXED: Record<string, ReadingLabel> = {
  "CM,TD": "CM-TD",
  "CM,TP": "CM-TP",
  "TD,TP": "TD-TP",
}
const TYPE_WORD = new RegExp(
  `(?:${NOT_IN_A_WORD}|(?<=Gr))(?:CM|TD|TP)(?=(?:[A-H]|[A-H]?\\d{1,2}[A-Za-z]?\\d?)?${END_OF_WORD})`,
  "g",
)
// "3TD2", "L1_DROIT_TD4", "B2CHIMIES3TP1"
const TYPE_OF_GROUP =
  /^(?:\d+|L\d_[A-Z]+_|B\d[A-Z]+S\d|M\d[^ ]*-)?(CM|TD|TP)(?![a-z])/

const typesOf = (text: string): string[] =>
  unique(text.match(TYPE_WORD) ?? []).sort()

/**
 * The groups of a class tell its type when they agree. A lecture often lists
 * all the TD groups that attend, so two different numbers prove nothing.
 */
const typeOfGroups = (groups: string[]): string | null => {
  const typed = groups.flatMap((line) => {
    const own = typesOf(line)
    const types = own.length > 0 ? own : [TYPE_OF_GROUP.exec(line)?.[1] ?? ""]
    return types[0] === "" ? [] : [{ line, types }]
  })
  if (typed.length === 0) return null
  if (typed[0].types.join() === "CM") return "CM"
  const types = unique(typed.flatMap((group) => group.types))
  const numbers = unique(
    typed.map(
      ({ line }) => /(?:TD|TP) ?0?([A-H]?\d*[A-Z]?\d?)/.exec(line)?.[1] ?? "",
    ),
  )
  return types.length === 1 && (types[0] === "CM" || numbers.length === 1)
    ? types[0]
    : null
}

// CC and CT are the weekly classes and lectures of law here, not tests.
const EXAM = new RegExp(
  `${NOT_IN_A_WORD}(?:examens?|partiels?|galops?|QCM|oraux|` +
    "interro(?:gation)?s?|devoirs? surveill[ée]s?|contr[oô]les? (?:continus?|" +
    `termina(?:le?s?|ux)|TP))${END_OF_WORD}|` +
    "^contr[oô]le de \\d|^colles?(?![a-z/])|^oral ?[-_]|" +
    "^[ée]preuve |^certification PIX|" +
    "[- ](?:evaluation|contr[oô]le|devoir)(?: par groupe| ?\\d)?$",
  "i",
)
const EXAM_IN_CAPITALS = new RegExp(
  `${NOT_IN_A_WORD}(?:EVALUATIONS?|ECRITS? ?\\d ?H|DS ?(?:n°)?\\d*|DEVOIRS?|` +
    `Exam|Eval|EVAL)${END_OF_WORD}|^(?:ORAL|ECRIT)[ _-]|[ -](?:ORAL|ECRIT)$|` +
    "^(?:Evaluation|Devoir)(?: TT| ?\\d+| (?:CM|TD|SAE) .*)?$|^Evaluation [A-Z]|^CC ?\\d ?:",
)
// "Contrôle Grammaire" is a test of that class, whatever the class is.
const TEST_OF_A_CLASS = /^[*¨\s]*(?:Contr[oô]le|CONTROLE) (?!de |d['’])/
// Written only on the tests: how the student with extra time sits them.
const EXTRA_TIME_NOTE =
  /tiers[ -]temps|r[ée]duction (?:du )?sujet|temps suppl[ée]mentaire/i
const NOT_AN_EXAM =
  /correction|remise|consult|concours|capet|capes|pr[ée]p(?:a|aration)?(?![a-z])|(?<!p)r[ée]vision|restitution|m[ée]thod|surveillance|effectif|ult[ée]rieure|contr[oô]le (?:de |d['’])?gestion/i
const EXAM_NOTE = new RegExp(
  "^(?:\\d+e )?(?:DS|[eé]valuations?(?! [aà] la fin)|examen|oraux|galop|" +
    "contr[oô]les?(?: tp| continu)?(?! d)|" +
    `devoir surveill[ée])${END_OF_WORD}`,
  "i",
)
const EXTRA_TIME = new RegExp(
  `${NOT_IN_A_WORD}(?:TT|1/3 ?temps|tiers[ -]temps)${END_OF_WORD}`,
  "i",
)

const isExam = (title: string, notes: string[]) =>
  title.startsWith("DS ") ||
  TEST_OF_A_CLASS.test(title) ||
  [title, ...notes].some((text) => EXTRA_TIME_NOTE.test(text)) ||
  (!NOT_AN_EXAM.test(title) &&
    (EXAM.test(title) || EXAM_IN_CAPITALS.test(title))) ||
  notes.some((note) => EXAM_NOTE.test(note) && !NOT_AN_EXAM.test(note))

const labelsOf = (title: string): ReadingLabel[] => [
  ...(/soutenance/i.test(title) ? ["Soutenance" as const] : []),
  ...(/rattrapage/i.test(title) ? ["Rattrapage" as const] : []),
]

const examLabels = (title: string): ReadingLabel[] => [
  ...(/\boraux|\boral(?![a-z])|^colle/i.test(title) ? ["Oral" as const] : []),
  ...(EXTRA_TIME.test(title) ? ["Tiers temps" as const] : []),
]

const readType = (
  title: string,
  { groups, notes, isExamBooked }: ReturnType<typeof readDescription>,
): { type: EventType; labels: ReadingLabel[] } => {
  if (isExamBooked || isExam(title, notes))
    return { type: EventType.EXAM, labels: examLabels(title) }
  const types = typesOf(title)
  const mixed = MIXED[types.join()]
  if (mixed) return { type: EventType.CLASS, labels: [mixed] }
  const type = types.length === 0 ? typeOfGroups(groups) : types[0]
  return {
    type: type && types.length < 2 ? TYPES[type] : EventType.CLASS,
    labels: [],
  }
}

const GROUP_WORD = "(?:[Gg]r(?:oupe|p)?|GR(?:OUPE|P)?|G)"
const GROUP_NUMBER = "[A-H]?\\d{1,2}[A-Ha-h]?"
const TYPE_AND_GROUP = `(?:CM|TD|TP)(?: ?${GROUP_NUMBER}| ?[A-H](?![A-Za-z]))?`

const START_OF_TITLE = [
  new RegExp(`^${GROUP_WORD} ?${GROUP_NUMBER} (?=(?:CM|TD|TP) )`),
  new RegExp(
    `^${TYPE_AND_GROUP}(?: ${GROUP_WORD} ?${GROUP_NUMBER})?(?:${END_OF_WORD}[\\s:-]+|(?=EC \\d))`,
  ),
]
const END_OF_TITLE = [
  new RegExp(`[\\s-]+\\(${TYPE_AND_GROUP}\\)$`),
  new RegExp(`[\\s-]+${TYPE_AND_GROUP}$`),
  new RegExp(`(?:\\s*-\\s*|\\s+|(?<=\\)))${GROUP_WORD} ?${GROUP_NUMBER}$`),
  new RegExp(`\\s+Gr(?:TP|TD)?[A-H]?\\d(?:[/-]\\d)*$`),
]
// "EC 4.S2 Histoire", "R2.11 : Droit", "R303B-Commande"
const COURSE_CODE =
  /^(EC \d{1,2}(?:\.S\d)?|UE \d(?:\.\d)?|[RS]\d\.(?:[A-Z]+\.)?\d{2}(?:_S\d\.\d{2})?|[RS]\d{3}[A-Z]?\d?)(?![\d.])[\s:-]+(?=.*[A-Za-zÀ-ÿ]{3})/

const NOT_A_COURSE =
  /^(?:exam|evaluation|contr[oô]le|partie|s[ée]ance|suppl[ée]mentaire|rattrapage|autonomie|\d+$)/i

const isCourseName = (name: string) =>
  /[A-Za-zÀ-ÿ]{2}/.test(name) && !NOT_A_COURSE.test(name)

/** Takes a pattern away when a name of a course is left. */
const without = (title: string, pattern: RegExp): string => {
  const name = title.replace(pattern, "")
  return isCourseName(name) ? name : title
}

const INITIALS = /(?:\s*-\s*|\s+)(?:\(([A-Z]{2,3})\)|([A-Z]{2,3}))$/
const NOT_INITIALS = /^(?:CM|TD|TP|TT|CC|CT|DS)$/

/** "Statistiques TD1 (MD)" and "Statistiques - DM", for "Dupont Marie". */
const withoutInitials = (title: string, teachers: string[]): string => {
  const [end, inBrackets, bare] = INITIALS.exec(title) ?? []
  const initials = inBrackets ?? bare
  if (!end || !initials || NOT_INITIALS.test(initials)) return title
  const sorted = [...initials].sort().join("")
  const isTeacher = teachers.some(
    (teacher) =>
      teacher
        .split(/[ '’-]+/)
        .map((word) => word.charAt(0).toUpperCase())
        .sort()
        .join("") === sorted,
  )
  return isTeacher ? title.slice(0, -end.length) : title
}

const readTitle = (title: string, teachers: string[]) => {
  let name = withoutInitials(squeeze(title), teachers)
    // The name of the student who has extra time comes after "TT".
    .replace(/^(evaluation) TT\b.*$/i, "$1")
    .replace(/^(rattrapage\b.*)_[^_]+$/i, "$1")
  for (const pattern of START_OF_TITLE) name = without(name, pattern)
  for (let pass = 0; pass < 2; pass++)
    for (const pattern of END_OF_TITLE) name = without(name, pattern)
  const code = COURSE_CODE.exec(name)
  return {
    title: code ? name.slice(code[0].length) : name,
    notes: code ? [code[1]] : [],
  }
}

const GROUP_IN_TITLE = new RegExp(
  `(?:${NOT_IN_A_WORD}(?:TD|TP) ?|${NOT_IN_A_WORD}${GROUP_WORD} ?|(?<=Gr)(?:TD|TP))(${GROUP_NUMBER})(?![\\w./])`,
  "g",
)

/**
 * The group of the title, unless a line of the description ends with it. The
 * number of "Master 1 CMI sem1" is not a group.
 */
const groupsOfTitle = (title: string, groups: string[]): string[] =>
  [...title.matchAll(GROUP_IN_TITLE)]
    .filter(
      ([, number]) =>
        !groups.some(
          (group) =>
            group.endsWith(number.trim()) &&
            !/\bsem(?:estre)? ?\d$/i.test(group),
        ),
    )
    .map(([text]) => text)

/** "CM Droit de la famille", the course itself, in the list of the groups. */
const isCourse = (group: string, title: string) =>
  squeeze(group)
    .replace(/^(?:CM|TD|TP) /, "")
    .toLowerCase() === title.toLowerCase()

const readLocation = (location: string) => {
  const places = location.split(",").map(squeeze).filter(Boolean)
  const rooms = places.filter((place) => !place.startsWith("==>"))
  const isRemote = places.some((place) => /^==> ?DISTANCIEL/.test(place))
  return {
    isRemote,
    location: [...rooms, ...(isRemote ? ["À distance"] : [])].join(", "),
  }
}

export const univartoisReader: SchoolReader = ({
  title,
  location,
  description,
}: FetcherCalendarEvent): Reading => {
  const read = readDescription(description)
  const { teachers, groups, notes } = read
  const place = readLocation(location)
  const name = readTitle(title, teachers)
  const { type, labels } = readType(title, read)
  return {
    title: name.title,
    location: place.location,
    teachers,
    type,
    labels: [
      ...labelsOf(title),
      ...labels,
      ...(place.isRemote ? ["À distance" as const] : []),
    ],
    groups: [
      ...groups.filter(
        (group) => !(group in TYPES) && !isCourse(group, name.title),
      ),
      ...groupsOfTitle(title, groups),
    ],
    notes: [...name.notes, ...notes],
  }
}
