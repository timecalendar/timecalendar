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
 * ADE writes one resource per line in the description: the groups first, then
 * the teachers, as "Surname F." or "Surname Firstname".
 */

const NOT_IN_A_WORD = `(?<![${CAPITALS}${SMALLS}])`
const END_OF_WORD = `(?![${CAPITALS}${SMALLS}])`

const NAME_PART = `(?:[DLO]['’]|(?![DLO]['’][A-Z]))[${CAPITALS}][${SMALLS}'’]+(?:[A-Z][${SMALLS}]+)?`
const INITIALS = `[${CAPITALS}]{1,2}\\.?(?:[ -]?[A-Z]\\.?)?|[A-Z][a-z]\\.`
const NAME = new RegExp(
  `^${NAME_PART}(?:(?: - |[ -])${NAME_PART})*(?: (?:${INITIALS})| [A-Z]\\.${NAME_PART})?$`,
)
const NAME_MARK = /\s*\((?:[aà] supprimer|centre de langues|[A-Z ]{2,8})\)$/i

// First words of groups, options, services and remarks written like a name.
const NOT_A_NAME = new RegExp(
  "^(?:LP|DIU|DU|AO|EA|Gr|Gpe|TD|TP|CM|LV\\d?|ESP|OUI|EN|Options?|Parcours|Profil|" +
    "Double|Masters?|Licences?|Soutien|Formation|Formateur|Chromato|Lecteur|" +
    "Direct(?:eur|rice)|Responsable|Evt|Cours|Vase|Grands?|Point|Oral|Bio|" +
    "Retour|Pr[ée]pa(?:ration)?|Pr[ée]sentation|Langues?|Lettres|Histoire|" +
    "Exercices?|Debriefing|Devant|Algues|Sciences?|Approches|Travail|" +
    "Transition|Examens?|Groupes?|Promo|Salle|Amphi|Sortie|Visite|Projets?|" +
    "Option|Test|Anglais|Espagnol|Allemand|Tuteurs?|Equipe|Enseignants?|" +
    "Intervenants?|Personnel|Semestre|Module|Atelier|Conf[ée]rence|R[ée]union|" +
    `Service|Ecole|Campus|Sport|Section|Anonyme)${END_OF_WORD}`,
)
const NOBODY =
  /^(?:1\/3 tps$|anonyme|aucun|fictif|x personne|joker|permanents|\d+-REC-|pas d'enseignant|direct(?:eur|rice) )/i
const STAFF = /\((?:scolarit[ée]|responsable|charg[ée]e? )[^)]*\)$/i

const readTeacher = (line: string): string | null => {
  const name = squeeze(line.replace(NAME_MARK, "").replace(/ --$/, ""))
  return name.length >= 4 &&
    name.length <= 45 &&
    name.includes(" ") &&
    NAME.test(name) &&
    !NOT_A_NAME.test(name)
    ? name.replace(/^(\S+) Docteur$/, "Dr $1")
    : null
}

const GROUP = new RegExp(
  "\\d|^[A-Z]{1,6}$|^(?:LP|DIU|DU|AO|EA|Gr|gpe|TD|TP|ESP|Germanistes|Hispanistes|" +
    `Tchèques|Parcours|Options?|Double|LLCER|Soutien)${END_OF_WORD}`,
)
const SENTENCE =
  /(?<! (?:All|Esp|Ang))[.!?:]$|visio|examen|\d ?h ?\d|\bsalle\b|pr[ée]sentation/i

const readLines = (description: string) => {
  const groups: string[] = []
  const teachers: string[] = []
  const notes: string[] = []
  for (const line of linesOf(description)) {
    if (NOBODY.test(line) || STAFF.test(line)) continue
    const teacher = readTeacher(line)
    if (teacher) teachers.push(teacher)
    else if (line.length <= 60 && GROUP.test(line) && !SENTENCE.test(line))
      // "L1 DROIT (377)": the number of students.
      groups.push(
        line.replace(/\s*\(\d*\)/g, "").replace(/ \(NE PAS UTILISER\)$/, ""),
      )
    else notes.push(line)
  }
  return { groups, teachers, notes }
}

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}
// "Anglais S1 TDC": TDC is a course of studies there, not a group.
const TYPE_WORD = new RegExp(
  `${NOT_IN_A_WORD}(?!TDC(?!\\d))(?:CM|TD|TP)(?=[A-H]?\\d{0,2}[a-z]?${END_OF_WORD})`,
  "g",
)
const MIXED: Record<string, ReadingLabel> = {
  "CM,TD": "CM-TD",
  "CM,TP": "CM-TP",
  "TD,TP": "TD-TP",
}

// CI, CC and CT are the tests during and at the end of the semester. CC is also
// the end of the name of a course: "INNOVATION CC TD".
const EXAM_CODE = new RegExp(
  `${NOT_IN_A_WORD}(?:CC ?\\d*(?! ?(?:CM|TD|TP))|CT|CI|DS ?\\d*)${END_OF_WORD}`,
)
const EXAM_WORD = new RegExp(
  `${NOT_IN_A_WORD}(?:exam(?:en)?s?|partiels?|galops?|colles?|QCM|oraux|` +
    "contr[oô]les? continus?|contr[oô]le des connaissances|concours blancs?|" +
    "to(?:ei|ie)c blanc|grand oral|certification (?:finale|blanche|voltaire)|" +
    `test voltaire|session ?2)${END_OF_WORD}`,
  "i",
)
// "CONTROLE COMPTA" and "UEP BIO 1319 Contrôle" are tests, "Contrôle de
// gestion" and "Contrôle moteur" are courses.
const TEST = new RegExp(
  `^contr[oô]les? (?!(?:de|des|du|et|moteur|internes?|qualit[ée]|budg[ée]taire)${END_OF_WORD}|d['’])|` +
    "\\d{4}[A-Z]? contr[oô]le$|^oral (?:tp|exam|rattrapage)(?![a-z])",
  "i",
)
const ORAL_AT_THE_END = /\bORAL$/
const DEFENCE =
  /(?<!pr[ée]sent[a-z]* |pr[ée])soutenances?(?![a-z])|oral defense/i
const THIRD_TIME = new RegExp(
  `${NOT_IN_A_WORD}(?:TT|1/3[ -]?(?:temps|tps|t)|tiers[ -]temps)${END_OF_WORD}|1/3$`,
  "i",
)
const AROUND_AN_EXAM =
  /correction|remise|consult|voir|pr[ée]p(?:a|aration)?(?![a-z])|(?<!p)r[ée]vision|m[ée]thodologie|soutien|forum|entra[iî]nement/i

const isExam = (title: string) =>
  !AROUND_AN_EXAM.test(title) &&
  !DEFENCE.test(title) &&
  [EXAM_CODE, EXAM_WORD, TEST, ORAL_AT_THE_END, THIRD_TIME].some((exam) =>
    exam.test(title),
  )

const readLabels = (title: string, exam: boolean): ReadingLabel[] => [
  ...(/distanciel|[aà] distance|\bvisio\b/i.test(title)
    ? ["À distance" as const]
    : []),
  ...(/(?<!['’]|et )autonomie/i.test(title) ? ["En autonomie" as const] : []),
  ...(DEFENCE.test(title) && !AROUND_AN_EXAM.test(title)
    ? ["Soutenance" as const]
    : []),
  ...(exam && /oraux|\bcolles?\b|\boral\b/i.test(title)
    ? ["Oral" as const]
    : []),
  // "(rattrapage)" and "néo-entrants+rattrapage" are for some of the students.
  ...(/(?<![(+])rattrapage|session ?2/i.test(title)
    ? ["Rattrapage" as const]
    : []),
  ...(exam && THIRD_TIME.test(title) ? ["Tiers temps" as const] : []),
]

const readType = (
  title: string,
): { type: EventType; labels: ReadingLabel[] } => {
  if (isExam(title))
    return { type: EventType.EXAM, labels: readLabels(title, true) }
  const types = unique(title.match(TYPE_WORD) ?? []).sort()
  const mixed = MIXED[types.join()]
  return {
    type: types.length === 1 ? TYPES[types[0]] : EventType.CLASS,
    labels: [...readLabels(title, false), ...(mixed ? [mixed] : [])],
  }
}

const START_OF_TITLE = [
  // "[TD-gr1, autonomie] - ", "bis--[ANG3]"
  /^(?:bis)?-*\[[^\]]*\]\s*-?\s*/,
  /^(?:S\d - )?(?:CM|TD|TP)(?: ?[A-H]?\d{1,2}| ?[A-H])?(?:\s*\+\s*(?:TD|TP) ?\d{1,2})*\*?(?![A-Za-zÀ-ÿ/])\s*-?\s*(?!\+)/,
]
const END_OF_TITLE = [
  // "(VM) (178)": who teaches, and how many students
  /\s*(?:\([A-Za-z]{1,4}(?:\/[A-Za-z]{1,4})*\)\s*)?\(\d*\)$/,
  /[\s*]+$/,
  /(?<=[\s-](?:CM|TD|TP)(?: ?G?[A-H]?\d{0,2})?) \([A-Za-z]{1,4}(?:\/[A-Za-z]{1,4})*\)$/,
  /\s*-\s*\[[A-Z]{2}\]$/,
  /\s*\(autonomie\)$/i,
  /\s+(?:(?:CM|TD|TP)\s+)?(?:S\d\s+)?R\d\.[A-Z0-9.]+$/,
  /[\s-]+(?!TDC(?!\d))(?:CM|TD|TP)(?: ?[A-H]?\d{0,2}[a-z]?|-[A-Z0-9]{3,5}| (?:G|Gr|GR) ?[A-H]?\d{0,2})$/,
  /\s+(?:(?:Gr|gr|GR|G) ?[A-H]?\d{1,2}|[Gg]r ?[A-H]|GR [A-H])$/,
  /\s+[-:/]*$/,
]
const COURSE_CODE =
  /^((?:(?:UEO|UEP|O|UE) )?[A-Z]{3} ?\d{4}[A-Z]?|R\d\.[A-Z0-9.]+)(?=[\s:-])[\s:-]*/
const NOT_A_COURSE =
  /^(?:exam|contr[oô]le(?! (?:de|et|moteur|interne) )|1\/3|session|tiers|oral|oraux|soutenance|autonomie|projet|sortie|groupe|partie|s[ée]ance|CM|TD|TP|[+(])/i

const isCourseName = (name: string) =>
  /[a-zà-ÿ]{3}/i.test(name) && !NOT_A_COURSE.test(name)

const removeAround = (title: string) => {
  let name = title.replace(/^\/{1,2}(.+?)\/{1,2}$/, "$1")
  for (const pattern of START_OF_TITLE) name = name.replace(pattern, "")
  for (let pass = 0; pass < 3; pass++)
    for (const pattern of END_OF_TITLE) name = name.replace(pattern, "")
  return squeeze(name)
}

// "Soutenance Marie DUPONT", "Aménagement Examens : M. DUPONT"
const DEFENCE_OF =
  /^(soutenance|oral defense) (?:[A-Z][a-zà-ÿ'-]+ )?[A-ZÀ-Þ'/-]{3,}$/i
const DEFENCE_OF_ONE = /^(soutenance) [A-ZÀ-Þ][a-zà-ÿ'-]+$/
const NOT_A_STUDENT =
  /(?:projets?|stages?|m[ée]moires?|sa[ée]s?|orales?|finales?|rapports?|portfolios?|alternan[a-z]+|tuteur[a-zé]*)$/i
const ARRANGEMENT = /^(am[ée]nagement examens?) ?:.*$/i

/** The defence of one student: the name is nobody else's business. */
const hideStudent = (title: string) => {
  const defence = NOT_A_STUDENT.test(title)
    ? null
    : (DEFENCE_OF.exec(title) ?? DEFENCE_OF_ONE.exec(title))
  return defence ? defence[1] : title.replace(ARRANGEMENT, "$1")
}

/** Brackets that the type, the groups and the labels already tell. */
const TOLD =
  /(?:CM|TD|TP|DS|gr|cours|soutenance|autonomie|distanciel|[aà] distance)(?![a-z])/i

const readTitle = (title: string) => {
  const name = hideStudent(removeAround(title))
  if (!/[a-zà-ÿ]{2}/i.test(name)) return { notes: [] }
  const code = COURSE_CODE.exec(name)
  const course = code ? name.slice(code[0].length) : ""
  const lastCode = /\sR\d\.[A-Z0-9.]+$/.exec(title)
  const bracket = /^(?:bis)?-*\[([^\]]*)\]/.exec(title)?.[1]
  return {
    title: code && isCourseName(course) ? course : name,
    notes: [
      ...(bracket && !TOLD.test(bracket) ? [bracket] : []),
      ...(code && isCourseName(course) ? [code[1]] : []),
      ...(lastCode ? [lastCode[0].trim()] : []),
    ],
  }
}

const GROUP_IN_TITLE =
  /(?<![\wÀ-ÿ])(?:(?:TD|TP)[ -]?)?(?:(?:TD|TP|G|[Gg][Rr]p?|[Gg]pe|[Gg]roupe) ?[A-H]?\d{1,2}(?:[-/+]\d{1,2})*|(?:TD|TP|[Gg][Rr]p?|[Gg]pe|[Gg]roupe) ?[A-H]|G [A-H])(?![\w.])/g

/** The groups that leave the title, when no line of the description has them. */
const readTitleGroups = (title: string, shown: string, groups: string[]) =>
  unique(title.match(GROUP_IN_TITLE) ?? []).filter((group) => {
    const name = group
      .replace(/^(?:(?:TD|TP)[ -]?)?(?:TD|TP|Gpe|Groupe|Grp?|G)? ?/i, "")
      .replace(/\+/g, "\\+")
    // "TPA1" and "TPA2" say "TPA"
    const end = /\d$/.test(name) ? "(?!\\w)" : "(?![A-Za-z])"
    const listed = new RegExp(
      `(?:(?<![\\w-])(?:G|GR|GPE|GROUPE|AG|ESP|(?:\\d|-)?(?:TD|TP))?|-TD|-TP|\\d-)[ -]?${name}${end}`,
      "i",
    )
    return !shown.includes(group) && !groups.some((line) => listed.test(line))
  })

const CAMPUSES: Record<string, string> = { V: "Vannes", L: "Lorient" }

const NOT_A_ROOM =
  /^(?:salle (?:fictive|non r[ée]serv[ée]e)$|\[C\d\] classe mobile)|-aucune\b/i

const readRoom = (text: string): string => {
  const room = squeeze(text)
    .replace(/\s*\(\d+(?:-\d+)?\)/g, "")
    .replace(/ ?- ?r[ée]serv[ée]e .*$/, "")
    // Equipment of the rooms of one building in Vannes.
    .replace(/ - (?:CD|IC|C4)(?:, ?(?:CD|IC|C4))*$/, "")
    .replace(/- ?S(?:-cl[ée])? /, " S ")
  if (NOT_A_ROOM.test(room)) return ""

  // "L-PQT.2.8 Malte": the rooms of this building have a name.
  const named = /^L-((?:PQT|KER)\.\d\.\d+)\s+(.+)$/.exec(room)
  if (named) return `${named[2]} (${named[1]}, Lorient)`
  const inBuilding = /^([A-Z] \d+U?) V-([A-Z/-]+)(?: \(([^)]*)\))?$/.exec(room)
  if (inBuilding)
    return `${inBuilding[1]} (${[...inBuilding.slice(2).filter(Boolean), "Vannes"].join(", ")})`
  const onCampus = /^([VL])-(.+)$/.exec(room)
  return onCampus ? `${onCampus[2]} (${CAMPUSES[onCampus[1]]})` : room
}

/** Rooms are separated by a comma without a space. */
const readLocation = (location: string): string =>
  unique(
    location
      .split(/,(?! )/)
      .map(readRoom)
      .filter(Boolean),
  ).join(", ")

export const univbretagnesudReader: SchoolReader = ({
  title,
  location,
  description,
}: FetcherCalendarEvent): Reading => {
  const { groups, teachers, notes } = readLines(description)
  const name = readTitle(title)
  return {
    title: name.title,
    location: readLocation(location),
    teachers,
    ...readType(title),
    groups: [...readTitleGroups(title, name.title ?? "", groups), ...groups],
    notes: [...name.notes, ...notes],
  }
}
