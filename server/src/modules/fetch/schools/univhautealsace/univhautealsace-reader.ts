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
 * ADE writes one item per line, without labels: the groups, then the teachers
 * ("SURNAME Firstname"), then now and then a piece of equipment.
 */

const LETTERS = `${CAPITALS}${SMALLS}`

// Words in capitals that start the name of a group, as in "TP Cyber-FI".
const GROUP_WORDS = new Set(
  (
    "TP TD CM MS TC RT DU DIU UE EC LP LV MCF CJ GB BUT IUT MLT GMP HSE IBM CPB DSCG EGEE FITEC QUEBEC TOEIC PIX " +
    "ALL ANG ESP ITA FI FA AP SC SP SO SEF PE CLE LEA AES STAPS MIAGE EEA INFO PC OPT OPTION PROMO GR GPE GROUPE " +
    "LICENCE MASTER ENSISA ENSCMU FST FSESJ FLSH"
  ).split(" "),
)
// What follows the name of a programme, where a first name would be.
const COURSE_WORDS =
  /^(?:Anglais|Allemand|Espagnol|Italien|Russe|Chinois|Latin|Promo|Groupe|Choix|Contrat|Pro|Init|App|Info|M[ée]ca|Auto|Textile|Tissage|Maille|Alternance|Initial|Projet|Option)$/i
const UPPER = new RegExp(`^[${CAPITALS}][${CAPITALS}'’.-]*$`)
const FIRST_NAME = new RegExp(
  `^[${CAPITALS}][${SMALLS}'’]+(?:-[${LETTERS}][${SMALLS}'’]*)*$`,
)

/** "DUPONT Marie", "LE GALL-MARTIN Anne Sophie". Null when unsure. */
const readTeacher = (line: string): string | null => {
  const name = line.replace(/^_+/, "").replace(/_[A-Z]$/, "")
  if (name.length < 5 || name.length > 50 || /[\d(),:/&+²°*]/.test(name))
    return null
  const words = name.split(" ")
  if (GROUP_WORDS.has(words[0].split(/[.-]/)[0])) return null
  const first = words.findIndex((word) => word !== "-" && !UPPER.test(word))
  if (first < 1 || words.length - first > 4) return null
  if (words.slice(0, first).join("").length < 2) return null
  return words
    .slice(first)
    .every((word) => FIRST_NAME.test(word) && !COURSE_WORDS.test(word))
    ? name
    : null
}

const NO_EQUIPMENT = /^Pas d'équipement$/i
const EQUIPMENT =
  /^(?:Classe mobile|Paper board|Détecteur|Vidéoprojecteur|En parallèle )/i
// A teacher not hired yet.
const VACANT_POST = /^MCF\b/
// "Marie DUPONT", "DUPONT MARIE": too rare here to tell from a group.
const MAYBE_A_NAME = new RegExp(
  `^(?:[${CAPITALS}][${SMALLS}]+ [${CAPITALS}]{4,}|[${CAPITALS}]{4,} [${CAPITALS}]{4,})$`,
)

const readPeople = (description: string) => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  for (const line of linesOf(description)) {
    if (NO_EQUIPMENT.test(line) || VACANT_POST.test(line)) continue
    const teacher = readTeacher(line)
    if (teacher) teachers.push(teacher)
    else if (EQUIPMENT.test(line) || MAYBE_A_NAME.test(line)) notes.push(line)
    else groups.push(line.replace(/^_/, "").replace(/\*$/, ""))
  }
  return { teachers, groups, notes }
}

const OFF =
  /^(?:0 )?(?:vacances|congés|jours? fériés?|férié|pont\b|pas cours|ne rien placer|indisponible)/i
// Free slots and lessons that only speak of an exam.
const AROUND_AN_EXAM =
  /^(?:projets? ?\/|période de|aménagements? |rattrapage ?\/|prépa|révisions?|notions|présentation)|travail autonomie|\/ entreprise.stage$|challenge test|suite à test/i
const EXAMS = [
  /examen|\bexams?\d?\b|partiel\b|deuxième session|seconde chance|\bsess ?2\b/i,
  // EC, EC1, EC2: the written tests of the science faculties.
  /(?:^|[\s-])EC ?[1-3]?(?=[\s,+-]|$)/,
  /(?:^|[\s_-])TEST(?=[\s_-]|$)|^test\b|[_-]test\b|\bTP Test\b/i,
  // "RA Chimie", often glued: a resit of the school of chemistry.
  /^RA(?= |[A-ZÉ][a-zé])|^RAEX/,
  /^Ratt?\b/i,
  /tiers[ -]?t(?:em)?ps\b/i,
  /(?:^|[\s(])(?:CT|CCF)(?=[\s)]|$)/,
  /(?:^|- |S\d |TD\d? |\d |[a-zé] )contrôle(?= ?(?:$|- |\d|GEMA|TD|continu))/i,
  /[ée]valuation (?:écrite|finale|interm)|[/:] évaluation$|^evaluation \d| évaluation(?: \(|$)|-eval\b/i,
  /^DS\b|^EF |^EX |^Oraux\b|^(?:Oral|Ecrit) (?:L\d|anglais|allemand)|[-:] oral$| oraux$/i,
  /\bORAL\b/,
  /\b(?:CTRL|Ctrl)\b(?!\.)/,
  /^\.?rattrapage.*(?:examen|absences|convoqu)/i,
  /[ée]preuve de /i,
  // "R6.04 Méthode - T [XY]": the test of a module, one per year of study.
  /^(?:R\d|SAE \d|\d\.\d\d).*[ -]T(?=$| \[| GMP| CM$| Intervenant|-GMP| [A-Z][a-z])/,
]
const isExam = (title: string) =>
  !AROUND_AN_EXAM.test(title) && EXAMS.some((exam) => exam.test(title))
// "Examens session 2 du S5": nothing tells which course it is about.
const EXAM_WITHOUT_COURSE =
  /^(?:rattrapages? d')?(?:examens?|seconde chance|session)(?: (?:session|sur|convocation|de|du|remplacement|s?\d|mlt\d|fi|fa))*$/
const HOURS_OF_AN_EXAM = 6

const DEFENCE = /soutenance/i

const isBanner = ({ title, start, end }: FetcherCalendarEvent) =>
  EXAM_WITHOUT_COURSE.test(squeeze(fold(title).replace(/[()+&.]/g, " "))) &&
  end.getTime() - start.getTime() > HOURS_OF_AN_EXAM * 3_600_000

const TYPE_WORD =
  /(^|[\s\-_(/–.])(CM|TD|TP|Tp|Cours|COURS)( \d{1,2}(?=$| ?-)|(?:gp)?\d*(?:-\d+)?)(?=$|[\s\-_)/:,.+])/
const TYPE_WORDS = new RegExp(TYPE_WORD.source, "g")
const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  COURS: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}
const PROJECT =
  /^(?:Autonomie )?SA[EÉeé](?![a-z])|(?:^|[\s-])(?:PT|Ptut|PFE)(?=[\s-]|$)|^(?:PROJETS?|Projets?)(?! (?:personnel et|professionnel)| \/)\b/i
const COMPANY =
  /entreprise(?: semaine)?(?:$| \(|-BUT| CN| AP\b| AJ| en )|^(?:0 )?(?:en )?entreprise\b|période de stage|^stage\b|_ ?stage|stage en entreprise/i

// "TD2 1A info", "1A-TP-Gr.B2" and "HSE 2 - Gr. TD". Not "TP BUT3 Cyber-FA": a
// whole class, that gets its lectures too.
const HALF_CLASS =
  /(?:^|[ _-])(T[DP])(?: ?\d|[ -]Gr\.? ?[A-Z0-9]|[ -]PA\d)|- Gr\. (TD)$/

const typeOfGroups = ([group, ...others]: string[]): EventType => {
  const match = group && !others.length ? HALF_CLASS.exec(group) : null
  return match ? TYPES[match[1] ?? match[2]] : EventType.CLASS
}

const readType = (event: FetcherCalendarEvent, groups: string[]): EventType => {
  const { title } = event
  if (DEFENCE.test(title))
    return PROJECT.test(title) ? EventType.PROJECT : EventType.CLASS
  if (isExam(title) && !isBanner(event)) return EventType.EXAM
  const types = new Set(
    [...title.matchAll(TYPE_WORDS)].map((match) => match[2].toUpperCase()),
  )
  if (types.size > 1) return EventType.CLASS
  const [type] = types
  if (type) return TYPES[type]
  if (OFF.test(title) || COMPANY.test(title)) return EventType.CLASS
  if (PROJECT.test(title)) return EventType.PROJECT
  return typeOfGroups(groups)
}

const LABELS: [ReadingLabel, RegExp][] = [
  ["Soutenance", DEFENCE],
  ["Oral", /\boraux\b|\bORAL\b|^oral\b|[-:] oral$|\(oral\)|examen oral/i],
  ["Tiers temps", /tiers[ -]?t(?:em)?ps/i],
  [
    "Rattrapage",
    /rattrapage|seconde chance|deuxième session|\bsess ?2\b|^Ratt?\b|substitu?tion|^RA(?= |[A-ZÉ][a-zé])|^RAEX/i,
  ],
  ["En autonomie", /autonomie|\bautonome\b|^AUTO /i],
  ["À distance", /\bEAD\b|\bvisio\b|à distance|asynchrone/i],
]
const AT_A_DISTANCE = /(?:^|,)(?:a distance|FAD\b|formation à distance)/i

const readLabels = (title: string, location: string): ReadingLabel[] => {
  const isAround = AROUND_AN_EXAM.test(title)
  const labels = LABELS.filter(
    ([name, pattern]) =>
      pattern.test(title) && (!isAround || name === "En autonomie"),
  ).map(([name]) => name)
  return AT_A_DISTANCE.test(location) ? [...labels, "À distance"] : labels
}

// "R6.Agro.05", "UE1" and "2.05" at the start, or "(ENER2)" anywhere. Not a
// project ("SAE 2.1"): its number is its name.
const CODE =
  /(^|^TEST )((?:R\d(?:\.[A-Za-z][A-Za-z0-9]{0,6}|\.\d{1,2}){1,3}(?:-\d\d)?(?:(?: - |\/)(?=R\d\.))?){1,2}|UE ?\d|[1-6]\.\d{2}(?=[ _]))(?![\p{L}\d.])(?: ?\(([A-Z])(?:-(?:CM|TD|TP))?\))?/iu
// "R4.CG2P.09.Gestion": the dot after the number starts the name.
const DOT_BEFORE_NAME = new RegExp(
  `^(R\\d(?:\\.[A-Z\\d]{1,7}){0,2}\\.\\d{1,2})\\.(?=[${CAPITALS}][${SMALLS}]{2})`,
)
const CODE_IN_BRACKETS =
  /\((?!LV)([A-Z][A-Za-zé]{1,4}\d)(?: spéc\.?)?(?: ?[A-Z]{3})?\)/
const GROUP =
  /(^|[\s-])((?:[Gg](?:pe|rp|r|p|roupe)|G(?:PE|RP|R|P|ROUPE))\.? ?(?:[A-F]|\d{1,2})|G\d{1,2})(?=$|[\s,)-])/
const GROUPS = new RegExp(GROUP.source, "g")

const SHARED = / mutualisé$/i
// "Anglais - FA1 - FI1": the students in apprenticeship and the others.
const AUDIENCES = / ?- (F[AI]\d?(?: ?[-+/] ?F[AI]\d?)*)(?= -|$)/

const surnameOf = (teacher: string) =>
  teacher
    .split(" ")
    .filter((word) => UPPER.test(word))
    .join(" ")

const initialsOf = (teacher: string) => {
  const words = teacher.split(" ")
  const first = words[words.findIndex((word) => !UPPER.test(word))] ?? ""
  // "JDW" is "DUPONT-WEBER Jean".
  const parts = surnameOf(teacher).split(/[ -]+/)
  const all = parts.map((part) => part[0]).join("")
  return [
    `${words[0][0]}${first[0]}`,
    `${first[0]}${words[0][0]}`,
    `${first[0]}${all}`,
  ]
}

/** "Droit commercial - M. DUPONT Marie", only for a teacher of the class. */
const withoutTeacher = (title: string, teacher: string): string => {
  const surname = surnameOf(teacher)
  const at = fold(title).lastIndexOf(fold(surname))
  if (surname.length < 4 || at < 4) return title
  const before = title.slice(0, at)
  const after = title
    .slice(at + surname.length)
    .replace(new RegExp(`^ [${CAPITALS}][${SMALLS}-]+$`), "")
  if (!/^(?:$|\s)/.test(after)) return title
  const courtesy = /[\s-]+(?:M|Mme|Mr|[A-Z])(?:\. ?| )$/.exec(before)
  if (courtesy)
    return before.slice(0, courtesy.index).replace(/ Gr$/, "") + after
  return !after && title.endsWith(surname) && /[\s-]$/.test(before)
    ? before
    : title
}

/** "2AJ-FI" is the group "2AJ FI". */
const glued = (group: string) => group.replace(/[ _-]/g, "")

/** The groups and the initials of the teacher that end a title. */
const withoutTail = (
  title: string,
  teachers: string[],
  groups: string[],
  isNumbered: boolean,
): string => {
  const initials = teachers.flatMap(initialsOf)
  let text = title
  for (let i = 0; i < 4; i++) {
    text = text.replace(/[\s\-:_,/]+$/, "").replace(/[\s-]+\d+h(?:\d\d)?$/, "")
    const tail = /[\s-]+\(?([A-Z0-9][A-Z0-9_-]*)\)?$/.exec(text)
    if (!tail) return text
    const word = tail[1]
    // "TD3 PHP 1", with a numbered lesson, is for the groups "MMI1I-11" and "MMI1I-12".
    const isGroup = /^\d\d?$/.test(word)
      ? isNumbered &&
        groups.some((group) => new RegExp(`-${word}\\d?$`).test(group))
      : word.length > 2 &&
        /\d/.test(word) &&
        groups.some((group) => glued(group).endsWith(glued(word)))
    if (!isGroup && !initials.includes(word)) return text
    // "GN + GB1": half of a list says less than none.
    if (/[+&]$|\bet$/.test(text.slice(0, tail.index))) return text
    text = text.slice(0, tail.index)
  }
  return text
}

const saysMore = (title: string) =>
  title
    .split(/[\s_/]+/)
    .some((word) =>
      /\d/.test(word)
        ? /^[A-ZÀ-Þ]?[a-zà-ÿ]{3,}\d$/.test(word)
        : /[A-Za-zÀ-ÿ]{3}/.test(word),
    )

/** Takes the codes, the type and the group out, when a name remains. */
const readTitle = (
  title: string,
  keepsType: boolean,
  teachers: string[],
  groups: string[],
): { title: string; note: string; added: string[] } => {
  // A dot, a star or a zero comes first to sort the lists of the school.
  const base = squeeze(title)
    .replace(/^[.*]+/, "")
    .replace(/^0 (?=[A-Z])/, "")
    .replace(/^RA(?=[A-ZÉ][a-zé])|^RAEX(?=[A-ZÉ])/, "RA ")
    .replace(DOT_BEFORE_NAME, "$1 ")
  if (OFF.test(base) || base.startsWith("["))
    return { title: base, note: "", added: [] }

  const isModule = CODE_IN_BRACKETS.test(base)
  let text = base
    .replace(CODE, "$1")
    // The students of the "R4.07 AP : Gestion": their group says it again.
    .replace(/^[ :]*(?:AP|FA|FI) ?: /, "")
    .replace(CODE_IN_BRACKETS, " ")
    .replace(/\s*\[[A-Z]{2,3}(?:\+[A-Z]{2,3})*\]/, "")

  const inTitle = [...text.matchAll(GROUPS)]
  const group = inTitle.length === 1 ? inTitle[0][2] : undefined
  if (group) text = text.replace(GROUP, "$1")

  const isShared = SHARED.test(text)
  text = text.replace(SHARED, "")

  const audiences = AUDIENCES.exec(text)?.[1].match(/F[AI]\d?/g) ?? []
  text = text.replace(AUDIENCES, "")

  const types = keepsType ? [] : [...text.matchAll(TYPE_WORDS)]
  const type = types.length === 1 ? types[0] : undefined
  if (type)
    text = text.replace(`(${type[2]}${type[3]})`, " ").replace(TYPE_WORD, "$1")
  // The name of the teacher after "(ENER2)": "(AB)", "(AB/CD)".
  if (isModule) text = text.replace(/\s*\([A-Z]{2}(?:\/[A-Z]{2})?\)\s*$/, "")

  const isNumbered = type?.index === 0 && /^\d/.test(type[3])
  text = teachers.reduce(withoutTeacher, text)
  text = squeeze(withoutTail(text, teachers, groups, isNumbered))
    .replace(/\(\s*\)/g, "")
    .replace(/\(\s+/g, "(")
    .replace(/ -(?=[^\s-])/g, " - ")
    .replace(/(?:\s*[-:_,]){2,}\s*/g, " - ")
    .replace(/^(TEST) [-:] */i, "$1 ")
    .replace(/^[\s\-:_,./]+|[\s\-:_,/]+$/g, "")
  if (!saysMore(text)) return { title: base, note: "", added: [] }
  const number = squeeze(type?.[3] ?? "")
  const isGroup =
    number.startsWith("gp") ||
    groups.some((other) =>
      new RegExp(`(?:^|[^A-Za-z])${type?.[2]}${number}(?!\\d)`).test(other),
    )
  return {
    title: text[0].toUpperCase() + text.slice(1),
    added: [
      ...audiences,
      ...(group ? [group] : number.startsWith("gp") ? [number] : []),
    ],
    note:
      type && number && !isGroup
        ? type[2] + number
        : isShared
          ? "Mutualisé"
          : "",
  }
}

const CAMPUSES: Record<string, string> = {
  ILL: "Illberg",
  FON: "Fonderie",
  COL: "Collines",
  GRI: "Grillenbreit",
  BIO: "Biopôle",
}
const ROOM =
  /^(ILL|FON|GRI|COL|BIO)_(?:([A-Z])(?:_| (?=[A-Z][A-Za-z]{3})))?(.+)$/
const NO_ROOM = /^(?:N\/A|DEFINIR SALLE.*)$/i

/** "ILL_K_AMPHI A" is "Amphi A", in the building K of the campus Illberg. */
const readRoom = (room: string): { name: string; place: string } => {
  const parts = ROOM.exec(room)
  if (!parts) return { name: NO_ROOM.test(room) ? "" : room, place: "" }
  const [, campus, building = "", rest] = parts
  const name = rest
    .replace(/ - (?:TBI|ENI)\b/, "")
    .replace(/^(\d+) TD$/, "$1")
    .replace(/_/g, " ")
    .replace(/\bamphi\b\.?/i, "Amphi")
  const isInName = building !== "" && /^[A-Z]\d/.test(name)
  return {
    name,
    place: squeeze(
      `${CAMPUSES[campus]} ${isInName && name.startsWith(building) ? "" : building}`,
    ),
  }
}

/** "104, 105 (Grillenbreit G), RG121 (Fonderie)": each place once. */
const readLocation = (location: string) => {
  const rooms = location
    .split(",")
    .map((room) => readRoom(squeeze(room)))
    .filter(({ name }) => name)
  return rooms
    .map(({ name, place }, i) =>
      place && rooms[i + 1]?.place !== place ? `${name} (${place})` : name,
    )
    .join(", ")
}

/** The title says "Gpe B" and the groups "L1 INFO GROUPE B": once is enough. */
const isListed = (group: string, groups: string[]) => {
  const id = fold(group).replace(/^(?:groupe|gpe|grp|gr|gp|g)\.? ?/, "")
  return groups.some((other) =>
    new RegExp(`(?:^|[^a-z0-9])(?:[a-z]*[. ]?)?${id}$`).test(fold(other)),
  )
}

// "Industrial Processes - D. DUPONT", when the description names nobody.
const TEACHER_AT_THE_END = new RegExp(` - ([A-Z]\\. [${CAPITALS}-]{4,})$`)

export const univhautealsaceReader: SchoolReader = (event): Reading => {
  const { location, description } = event
  const { teachers, groups, notes } = readPeople(description)
  const named = teachers.length ? null : TEACHER_AT_THE_END.exec(event.title)
  if (named) teachers.push(named[1])
  const title = named ? event.title.slice(0, named.index) : event.title
  const type = readType(event, groups)
  const keepsType = type === EventType.EXAM || DEFENCE.test(title)
  const clean = readTitle(title, keepsType, teachers, groups)
  return {
    title: clean.title,
    location: readLocation(location),
    teachers,
    type,
    labels: readLabels(title, location),
    groups: [
      ...groups,
      ...clean.added.filter((group) => !isListed(group, groups)),
    ],
    notes: [...(clean.note ? [clean.note] : []), ...notes],
  }
}
