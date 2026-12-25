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
  wordsOf,
} from "modules/fetch/readers/text"

/*
 * Two formats, told apart by the description:
 * - Tempo, one line, teachers first: "DUPONT M., L2 Socio, L2 Socio - Gr 2",
 *   ", L2 Socio" when nobody is given;
 * - ADE, one entry per line, teachers last: "L2 Socio\nDUPONT M.".
 */

const SURNAME = `[${CAPITALS}][${CAPITALS}'’-]+(?: [${CAPITALS}][${CAPITALS}'’-]*)*`
const FIRST_NAME = `[${CAPITALS}][${SMALLS}]+(?:[- '][${CAPITALS}][${SMALLS}]+)*`
// "DUPONT M.", "DUPONT J-M", "DUPONT.M" / "DUPONT Marie".
const SURE_NAME = new RegExp(
  `^${SURNAME}(?: ?[ .] ?[${CAPITALS}]{1,2}(?:[-. ]{1,2}[${CAPITALS}]{1,2})?\\.*| ${FIRST_NAME}\\.?)$`,
)
// Where the feed always puts a teacher: "Marie DUPONT", "M. DUPONT",
// "Dupont M.", "DUPONT MARIE", "DUPONT".
const LIKELY_NAME = new RegExp(
  `^(?:(?:${FIRST_NAME}|[${CAPITALS}]\\.) ${SURNAME}|${FIRST_NAME}(?:-${FIRST_NAME})? [${CAPITALS}](?:\\.? ?[${CAPITALS}])?\\.|${SURNAME}\\.?)$`,
)
// Alone after the bar of a title: "Marie DUPONT", "CC  M DUPONT".
const NAME_IN_REMARK = new RegExp(
  `^(?:CC +)?(${FIRST_NAME} ${SURNAME})$|^CC +([${CAPITALS}] ${SURNAME})$`,
)
// "Marie Dupont", "DUPONT marie".
const TWO_WORDS = new RegExp(
  `^(?:${FIRST_NAME} ${FIRST_NAME}|${SURNAME} [${SMALLS}]{4,})$`,
)

const NOT_A_NAME =
  /(?:^|[\s_-])(?:UE[A-Z]*|UFR|LSF|CEV|EM|TD|TP|CM|CC|GP|GR|GPE|GRP|STAPS|DIU|LP|DEUST|MASTERS?|LICENCE|AGREGATION|CAPES|MEEF|LEA|LETTRES|ETUDES|HISTOIRE|GEO|ANGLAIS|ITALIEN|ESPAGNOL|ALLEMAND|CHINOIS|JAPONAIS|RUSSE|ARABE|BRETON$|PORTUGAIS|MOUI|SSMA|CURSUS|STAGE|OPTION|GROUPE|EVENEMENTS|RENTREE|ETA|PREPA|ETUDIANTS?|APSA|HUMANITES|AES|LTRS|GEOGRAPHIE|TRANSVERSAUX)(?=$|[\s_\d-])/i
const NOBODY =
  /^(?:pas d.enseignant|enseignant|intervenant|autonomie|soci[ée]t[ée] |x$|[a-z] ?staps$)/i
const ROLE =
  /^(?:lecteur|lectrice) [A-Z] ?- ?|^(?:tuteur|tutrice)s? | ?\((?:R\d|ater ?\d*|tut(?:eur|rice)|autonomie|ueo)\)$| (?:CDD LRU|ATER ?\d*)$/gi

const cleanName = (name: string) =>
  squeeze(name.replace(/\.+$/, ""))
    .replace(/([A-Za-zÀ-ÿ]{2}) ?\. ?(?=[A-Z])/, "$1 ")
    .replace(/ [A-Z]{1,2}(?:[-. ]{1,2}[A-Z]{1,2})?$/, "$&.")

type Trust = "anywhere" | "last lines" | "last line" | "first words"

const readTeacher = (text: string, trust: Trust) => {
  const name = squeeze(text.replace(ROLE, "")).replace(/ \.([A-Z])$/, " $1.")
  if (name.length > 45 || NOBODY.test(name) || NOT_A_NAME.test(name))
    return null
  if (SURE_NAME.test(name)) return cleanName(name)
  if (trust === "anywhere" || name.length < 5) return null
  // "RIVES" above a teacher is a group.
  if (LIKELY_NAME.test(name))
    return trust === "last lines" && !name.includes(" ")
      ? null
      : cleanName(name)
  const isRole = /^tut(?:eur|rice)/i.test(text)
  return (trust === "first words" || isRole) && TWO_WORDS.test(name)
    ? name
    : null
}

// Entries that only keep a slot in the timetable. The second one is about the
// health of a student.
const EXAM_SLOT = /^(?:contr[ôo]le continu|examen relais handicap) ?\d*$/i
const OTHER_SLOT =
  /^(?:[ée]v[ée]nements? (?:divers|enseignants)|rentree|cours) \d+$|^groupes [ée]tudiants(?: TD)?$/i
const SEMESTER = /^s(?:emestre)? ?\d{1,2}$/i

const isGlued = (entry: string) =>
  /^[a-zà-ÿ]/.test(entry) &&
  !/^(?:groupe|gr|gpe|uel|conf|atelier|initiation|m[ée]thodes|pratiques)/.test(
    entry,
  )

interface People {
  teachers: string[]
  others: string[]
}

const readTempo = (line: string): People => {
  const entries = line.split(",").map(squeeze)
  const teachers: string[] = []
  const others: string[] = []
  entries.forEach((entry, index) => {
    const teacher = others.every((other) => NOBODY.test(other))
      ? readTeacher(entry, index === 0 ? "first words" : "anywhere")
      : null
    if (teacher) teachers.push(teacher)
    // The commas inside the name of a group are not marked.
    else if (others.length > 0 && isGlued(entry))
      others.push(`${others.pop()}, ${entry}`)
    else if (entry) others.push(entry)
  })
  return { teachers, others }
}

const readAde = (lines: string[]): People => {
  const teachers: string[] = []
  const others: string[] = []
  let isLast = lines.length > 1
  for (const line of [...lines].reverse()) {
    const place = teachers.length === 0 ? "last line" : "last lines"
    const teacher = readTeacher(line, isLast ? place : "anywhere")
    if (teacher) teachers.unshift(teacher)
    else {
      others.unshift(line)
      if (!NOBODY.test(line)) isLast = false
    }
  }
  // One entry alone can be a group whose name holds a comma.
  return { teachers, others }
}

const readPeople = (description: string) => {
  const lines = linesOf(description)
  const people =
    lines.length === 1 && lines[0].includes(",")
      ? readTempo(lines[0])
      : readAde(lines)
  const seen = new Set<string>()
  return {
    teachers: people.teachers,
    groups: people.others
      .filter(
        (entry) =>
          !NOBODY.test(entry) &&
          !EXAM_SLOT.test(entry) &&
          !OTHER_SLOT.test(entry),
      )
      .map((entry) => entry.replace(/^\*+/, ""))
      .filter((entry) => {
        const key = fold(entry)
        const isNew = !seen.has(key)
        seen.add(key)
        return isNew
      }),
    isExam: people.others.some((entry) => EXAM_SLOT.test(entry)),
    isAlone: people.others.some((entry) => /^autonomie/i.test(entry)),
  }
}

const START = "(?<![A-Za-zÀ-ÿ0-9])"
const END = "(?![A-Za-zÀ-ÿ])"

const TEST_FIRST = /^\*?C[Cc] ?\d*(?:[ _:-]|$)|^ET - /
const TEST = new RegExp(
  `${START}(?:C[Cc] ?\\d*${END}|cc$|(?:QCM|ORAUX|[Oo]raux)${END}(?! blancs))`,
)
const TEST_WORD = new RegExp(
  `${START}(?:examens?|partiels?|galop|concours blanc|contr[ôo]les? (?:continus?|de connaissances)|[ée]preuves? de contr[ôo]le|[ée]valuations? (?:pratique|orale|[ée]crite|finale|de remplacement))${END}|(?:\\d|pratique|-) *(?:[ée]valuation|contr[ôo]le) *(?:\\||$)`,
  "i",
)
const COMPLEMENT = /compl[ée]ment ling/i
const ABOUT_A_TEST =
  /capes|capeps|agr[ée]g|pr[ée]pa(?!.*blanc)|correction|(?<!p)r[ée]vision|copies|modalit|r[ée]alisation et|examen psycho|hors cc|soutenance/i

const isExam = (title: string) =>
  !COMPLEMENT.test(title) &&
  (TEST_FIRST.test(title) ||
    ((TEST.test(title) || TEST_WORD.test(title)) && !ABOUT_A_TEST.test(title)))

const TYPE = new RegExp(`${START}(CM|TD|TP)${END}`, "g")
const MIXED = new RegExp(`${START}(?:(CM) ?[/+&-] ?TD|TD ?[/+&-] ?(CM))${END}`)
const NOT_A_CLASS =
  /r[ée]union|rentr[ée]e|conf[ée]rence|work|pr[ée]sentation|information|visite|forum|stage|permanence|banalis|oraux|pas de cours/i
const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}

// "CM - Droit des obligations (TD de 1 à 4)".
const TYPE_FIRST = /^(CM|TD|TP) ?[-:] ?(?!CM|TD|TP)/

const readType = (title: string, groups: string[]): EventType => {
  const first = TYPE_FIRST.exec(title)
  if (first) return TYPES[first[1]]
  const written = unique(title.match(TYPE) ?? [])
  if (written.length > 0)
    return written.length > 1 ? EventType.CLASS : TYPES[written[0]]
  if (NOT_A_CLASS.test(title)) return EventType.CLASS
  // "L2 Socio - CM" is the group of the lectures.
  const given = groups.map((group) => unique(group.match(TYPE) ?? []))
  const kinds = unique(given.flat())
  if (kinds.length !== 1) return EventType.CLASS
  if (kinds[0] === "CM") return EventType.CM
  // Several groups together are often there for something else.
  return kinds[0] === "TD" && groups.length === 1
    ? EventType.TD
    : EventType.CLASS
}

const ABSENT = "absen(?:te?s?|ces?)"
const CANCELED = new RegExp(
  `(?:^(?:S ?\\d )?|[|(-] ?|  )(?:ens )?${ABSENT}(?![a-zà-ÿ])(?! d)|absente?(?: !| *$| *\\|| cours)|(?<![a-z])pas (?:de )?cours|cours (?:annul[ée]|report[ée]|supprim[ée]|d[ée]plac[ée] au)|^annulation -|^annulation [A-Z]`,
  "i",
)
const NOT_CANCELED = /maintenu|remplacement|justifi|absente?s? \+|\+.*absent/i
const CANCELED_WORDS = new RegExp(
  `[ (|-]*(?<![A-Za-zÀ-ÿ])(?:(?:ens )?${ABSENT}|pas (?:de )?cours|cours (?:annul[ée]|report[ée])|annulation)(?![A-Za-zÀ-ÿ])[ !)|-]*`,
  "gi",
)

const KIND = "(?:CM ?[/+&] ?TD|TD ?[/+&] ?CM|CM|TD|TP)"
const GROUP = "(?:G[Rr]?[Pp]?[Ee]?|g(?:r|pe?|rpe?)|[Gg]roupe|GROUPE)"
const UNIT =
  /^(?:UE[A-Z]{0,2} ?\d{1,2}|E[SC] ?\d{1,2}|S ?\d{1,2}(?= [A-ZÀ-Þ])|\d{2}[A-Z]{1,2}\d{3})(?![\dA-Za-z])(?: \([A-Z]{3,5}\d?\) ?-)?[ .:,-]*/
const LEVEL = new RegExp(
  `^(?:[LM] ?\\d|Master ?\\d?)(?: ?(?!TD|CM|TP)[A-Z][A-Za-z]{1,4})?(?: ?${GROUP} ?(?:\\d+[a-z]?|[A-H])(?: ?[&+] ?G?\\d+)?)?(?: ?[A-Z]{2,5})?(?: - G[A-H](?= -))? ?[-_:] ?`,
)
const FIRST_KIND = new RegExp(
  `^${KIND}[ °]*(?:\\d{1,2}[A-Za-z]?)?(?: ?[:–_-]+ ?| )(?=["A-ZÀ-Þ0-9])(?!${GROUP}(?![A-Za-zÀ-ÿ])|TD|CM|TP|\\d+ ?[&/])`,
)
const LAST_KIND = new RegExp(
  `[ ,.:/–_-]+\\(?(?:${GROUP} ?)?${KIND}[ °]*(?:\\d{1,2}[A-Za-z]?|[A-H]|I{1,3})?(?: ?bis)?\\)?$`,
)
const LAST_GROUP = new RegExp(
  `[ ,.:/–_-]+\\(?${GROUP}\\.? ?(?:\\d{1,2}(?:\\.\\d)?[a-z]?|[A-H])\\)?$`,
)
// "Rattrapage TD", "Thème et TD", "Thème TD6/TD7": the type is a part of the title.
const NEEDS_ITS_END =
  /(?:^|[ '’])(?:et|ou|de|des|du|en|le|la|les|pour|sans|avec|au|aux|un|une|sur|par|si|rattrapages?|report|s[ée]ances?|(?:cm|td|tp) ?\d+[a-z]?)$|[+/,&:(]$/i

// "Civilisation GB" is about Great Britain.
const GREAT_BRITAIN = /(?<![-_]) GB$/
// "gpe 1 2 3".
const LIST_OF_GROUPS = /(?:^|[ -])\d$/

const isName = (text: string) =>
  /[A-Za-zÀ-ÿ]{4}/.test(
    text.replace(
      /(?<![A-Za-zÀ-ÿ])(?:STAPS|groupe|grpe|rattrapage)(?![a-zà-ÿ])/gi,
      "",
    ),
  ) && text.lastIndexOf("(") <= text.lastIndexOf(")")

const cutTitle = (title: string) => {
  let name = title
  const cuts: string[] = []
  const cut = (shape: RegExp, side: "start" | "end") => {
    const match = shape.exec(name)
    if (!match) return
    const rest = squeeze(
      side === "start"
        ? name.slice(match[0].length).replace(/^[ :,_-]+/, "")
        : name.slice(0, match.index),
    )
    if (!isName(rest) || (side === "end" && NEEDS_ITS_END.test(rest))) return
    if (
      shape === LAST_GROUP &&
      (LIST_OF_GROUPS.test(rest) || GREAT_BRITAIN.test(name))
    )
      return
    name = rest
    if (shape !== UNIT)
      cuts.push(squeeze(match[0].replace(/^[ ,.:/–_(-]+|[ .:,_)-]+$/g, "")))
  }
  cut(UNIT, "start")
  cut(LEVEL, "start")
  cut(UNIT, "start")
  cut(FIRST_KIND, "start")
  cut(UNIT, "start")
  cut(LAST_GROUP, "end")
  cut(LAST_KIND, "end")
  cut(LAST_KIND, "end")
  cut(LAST_GROUP, "end")
  return { name, cuts }
}

// "TD 05B", "Grpe A", "L2 ES G03", "TDIII": the code of a group at the end.
const CODE_OF_GROUP = /(?:0*(\d+(?:\.\d)?) ?([a-z]?)|([iv]+|[a-h]))(?: ?bis)?$/
// "L2 ES", "Master TC": a level without its group.
const LEVEL_ONLY = /^(?:[lm] ?\d|master ?\d?)(?!.*(?: g| gr) ?(?:\d|[a-c]))/

const NUMBER_OF_LEVEL =
  /(?<![a-z])(?:[lms]|master|licence|deust|semestre) ?\d{1,2}(?!\d)/g

/** The groups that only the title gives. */
const missingGroups = (cuts: string[], groups: string[]) => {
  const known = groups.map((group) =>
    fold(group)
      .replace(/([a-z.])0+(?=\d)/g, "$1")
      // The 2 of "L2" is not the 2 of "TD2".
      .replace(NUMBER_OF_LEVEL, ""),
  )
  const isKnown = (part: string) => {
    const words = fold(part)
    if (LEVEL_ONLY.test(words))
      return groups.some((group) => !SEMESTER.test(group))
    const code = CODE_OF_GROUP.exec(words)
    if (!code) return true
    // "TP 2A" is "TP Gr2 A", and in "Gr 02".
    const [, digits, letter, name] = code
    const shape = digits
      ? new RegExp(
          `(?<![\\d.])0*${digits.replace(".", "\\.")}(?!\\d)${letter ? `(?: ?${letter}(?![a-z])| *$)` : ""}`,
        )
      : new RegExp(`(?:^|[^a-z])(?:g|gr|td|tp)?\\.? ?${name}(?![a-z])`)
    return known.some((group) => shape.test(group))
  }
  return cuts.filter(
    (part) =>
      /[a-z\d]/i.test(part) &&
      // The number of a lecture is not a group of students.
      !(known.length > 0 && part.startsWith("CM")) &&
      !/^(?:CM|TD|TP)(?:[ /+&]*(?:CM|TD|TP))*$/.test(part) &&
      !isKnown(part),
  )
}

// "CC !! - AMPHI A21", "COURS ANNULE !!": the tags say it.
const SAID_BY_TAG = {
  exam: /^(?:CC|ORAUX|examen)(?![A-Za-zÀ-ÿ\d]| tiers)[ !-]*/i,
  canceled: new RegExp(
    `^(?:(?:ens(?:eignante?)? )?${ABSENT}|(?:pas (?:de )?)?cours(?: annul[ée]e?| report[ée]e?)?|[ !-])+$`,
    "i",
  ),
}

const readRemark = (
  remark: string,
  type: EventType,
  isCanceled: boolean,
  location: string,
) => {
  if (isCanceled && SAID_BY_TAG.canceled.test(remark)) return ""
  const text = squeeze(
    (type === EventType.EXAM ? remark.replace(SAID_BY_TAG.exam, "") : remark)
      // The rooms of the students with extra time.
      .replace(/(?:tiers temps(.*) )?relais handicap/i, "Tiers temps$1")
      .replace(/^[- ]+|[- ]+$/g, ""),
  )
  const rooms = new Set(wordsOf(location))
  return wordsOf(text).every((word) => rooms.has(word)) ? "" : text
}

const readTitle = (title: string, type: EventType, isCanceled: boolean) => {
  const bar = title.indexOf(" | ")
  const whole = squeeze(bar > 0 ? title.slice(0, bar) : title)
  const held = isCanceled
    ? squeeze(whole.replace(CANCELED_WORDS, " ")) || whole
    : whole
  const bare = held.replace(/^(?:\*+|\.{2,}) ?|[ *|:]+$/g, "") || held
  // A list of classes, or a test, keeps its words.
  const { name, cuts } =
    type === EventType.EXAM ? { name: bare, cuts: [] } : cutTitle(bare)
  return { name, cuts, remark: bar > 0 ? squeeze(title.slice(bar + 3)) : "" }
}

/** "Anglais" says nothing more under "ANGLAIS L3 APA". */
const usefulGroups = (groups: string[], title: string) => {
  const letters = (text: string) => fold(text).replace(/(?<=[a-z])(?=\d)/g, " ")
  const said = new Set([...wordsOf(letters(title)), "de"])
  const isSemesterOnly = groups.every((group) => SEMESTER.test(group))
  return groups.filter(
    (group) =>
      (isSemesterOnly || !SEMESTER.test(group)) &&
      ((!/[a-zà-ÿ]{4}/.test(group) && !fold(title).startsWith(fold(group))) ||
        /^(?:groupe|master|licence|semestre)/i.test(group) ||
        !wordsOf(letters(group)).every((word) => said.has(word))),
  )
}

const cleanRoom = (room: string) =>
  squeeze(
    room
      .replace(/ ACCES BADGE/, "")
      .replace(/ - \d+ pl\./, "")
      .replace(/ ?\(\d+ ?(?:pl?\.?|PC|MAC)?(?:\+ ?(?:\d+|v\.proj))?\)/, "")
      .replace(/ (?:UEO Pro|- Priorité.*)$/, "")
      .replace(/ ?-(\S[^-]*\S)-$/, " ($1)")
      .replace(/ Campus VILLEJEAN$/, " - Campus Villejean")
      .replace(/ Campus LA HARPE$/, " - Campus La Harpe"),
  )

const ONLINE =
  /(?<![a-zà-ÿ])(?:visio|distanciel|asynchrone|zoom|webinaire|clas+e virtuelle|(?:cours|qcm|travail à faire) en ligne)(?![a-zà-ÿ])/i

export const univrennes2Reader: SchoolReader = (event): Reading => {
  const people = readPeople(event.description)
  const title = squeeze(event.title)
  const type =
    people.isExam || isExam(title)
      ? EventType.EXAM
      : readType(title, people.groups)
  const canceled = CANCELED.test(event.title) && !NOT_CANCELED.test(title)
  const { name, cuts, remark } = readTitle(title, type, canceled)
  const location = unique(event.location.split(",").map(cleanRoom))
    .filter(Boolean)
    .join(", ")

  const [, fullName, shortName] = NAME_IN_REMARK.exec(remark) ?? []
  const nameInRemark = fullName ?? shortName ?? ""
  const inRemark =
    nameInRemark && !NOT_A_NAME.test(nameInRemark) ? [nameInRemark] : []

  const labels: ReadingLabel[] = []
  if (type === EventType.CLASS && MIXED.test(title)) labels.push("CM-TD")
  if (ONLINE.test(title) || /^(?:VISIO|ZOOM|CURSUS)\b/.test(event.location))
    labels.push("À distance")
  if (people.isAlone || /autonomie/i.test(title)) labels.push("En autonomie")
  if (/soutenance/i.test(title) && !/pr[ée]pa/i.test(title))
    labels.push("Soutenance")
  if (type === EventType.EXAM && /(?:^|[^a-zà-ÿ])oraux(?![a-z])/i.test(title))
    labels.push("Oral")

  return {
    title: name,
    location,
    teachers: people.teachers.length > 0 ? people.teachers : inRemark,
    type,
    labels,
    groups: [
      ...usefulGroups(people.groups, name),
      ...missingGroups(cuts, people.groups),
    ],
    canceled,
    notes: [
      readRemark(remark, type, canceled, location),
      / ACCES BADGE/.test(event.location) ? "Accès par badge" : "",
    ].filter(Boolean),
  }
}
