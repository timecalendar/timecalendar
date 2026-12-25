import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { isStaffName, readCategory } from "modules/fetch/readers/celcat"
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
  wordsOf,
} from "modules/fetch/readers/text"

/*
 * Nantes has two Celcat exports. The new one writes the course in the title and
 * the rest on one line, "TEACHER ; TEACHER - GROUP ; GROUP - remark", then more
 * lines of remarks. The old one writes "TD - Course, DUPONT, Marie" in the title
 * and "Matière : ", "Personnel : ", "Groupe : ", "Remarques : " lines.
 */

const NOT_IN_A_WORD = `(?<![${CAPITALS}${SMALLS}])`
const END_OF_WORD = `(?![${CAPITALS}${SMALLS}])`

const NOT_A_PERSON =
  /universit|\b(?:BU|UFR|Mat|Etudiante?s?|Association|manquant|Salle|Secr[ée]tariat|Tuteur|Jury|Equipe|NC)\b/i

// "D EXEMPLE Paul": the export loses the apostrophe.
const PARTICLE = /^[DLO] (?=[A-Z]{3,} )/

const isPerson = (name: string) =>
  isStaffName(name.replace(PARTICLE, "")) && !NOT_A_PERSON.test(name)

/** "DUPONT Marie Dr" */
const withoutDegree = (name: string) => name.replace(/ (?:Dr|Pr)$/, "")

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  // "Enseignement dirigé", in the faculties of health
  ED: EventType.TD,
  TP: EventType.TP,
}
const TYPE_WORD = new RegExp(
  `${NOT_IN_A_WORD}(?:CM|TD|TP|ED)(?=\\d{0,3}${END_OF_WORD})`,
  "g",
)
const OTHER_CLASS = new RegExp(
  `${NOT_IN_A_WORD}(?:avec|sans|avant|apr[eè]s|pas de|et|groupes? (?:de|du)|` +
    `remplace|du|le|salles?|sa) (?:CM|TD|TP|ED)${END_OF_WORD}`,
  "gi",
)

const typeOfWords = (text: string): EventType | undefined => {
  const words = text.replace(OTHER_CLASS, "").match(TYPE_WORD) ?? []
  const types = unique(words.map((word: string) => TYPES[word]))
  return types.length === 1 ? types[0] : undefined
}

// "24-0-48-0", "17h33-0-12-10h67", "14.66/14.66/0": the hours of lectures, TD
// and TP of the whole course. It is not about this class.
const HOURS_OF_COURSE =
  /(?:^|(?<=[\s(]))(\d+(?:[.,]\d+|h\d*)?)([-/])(\d+(?:[.,]\d+|h\d*)?)\2(\d+(?:[.,]\d+|h\d*)?)(?:-(\d+(?:[.,]\d+|h\d*)?))?(?=$|[\s)])/i

const isSome = (hours: string) => !/^0(?:h0*|[.,]0+)?$/i.test(hours)

/** A course that only has TD hours only has TD classes. */
const typeOfHours = (
  remark: string,
  location: string,
): EventType | undefined => {
  const hours = HOURS_OF_COURSE.exec(remark)
  if (!hours) return undefined
  const [, lecture, , second, third, fourth] = hours
  const isTd = isSome(second) || (fourth !== undefined && isSome(third))
  const isOnlyTd = isTd && !isSome(lecture) && !isSome(fourth ?? third)
  return isOnlyTd && !/amphi|TP/i.test(location) ? EventType.TD : undefined
}

const EXAM = new RegExp(
  `${NOT_IN_A_WORD}(?:exam(?:en)?s?|partiels?|galops?|QCM|` +
    "contr[oô]les? (?:continus?|termina(?:l|ux)|fina(?:l|ux)|[ée]crit|de " +
    "connaissances)|devoirs? (?:surveill[ée]s?|sur table)|[ée]preuves? " +
    "(?:[ée]crite|orale|terminale|finale)s?|(?:concours|CRPE) blancs?|" +
    `kh[oô]lles?|grand oral|dur[ée]e de l['’][ée]preuve)${END_OF_WORD}`,
  "i",
)
// "L3 CC" is a programme.
const EXAM_CODE =
  /(?:^|(?<![LM]\d)[ _:-])(?:DS|CC|ECOS)(?:[ _-]?\d)?(?=$|[ _:,+-])/
const EXTRA_TIME = /tiers?[ -]temps|\bte?m?ps sup/i
// The sciences add this group to the class where the test is.
const EXAM_GROUP = "CC"
const NOT_AN_EXAM = new RegExp(
  "consultation|copies|salles? (?:d['’])?exam|infos? exam|(?<!p)r[ée]vision|pr[ée]pa|" +
    "correction|r[ée]union|pr[ée]sentation|annul|cr[ée]neau|apr[eè]s|avant|" +
    "report|en ligne|CC PIX|suivi|bilan|positionnement|" +
    "m[ée]thodo|inscription|examens? (?:d['’]|cliniques?|et exploration|psycho|" +
    "du? |m[ée]dico)|exam(?:en)?s? de (?!rattrap)|" +
    // A test on another day: "contrôle continu le 13 mars", "CC en semaine 6"
    "(?:exam\\w*|contr[oô]les?(?: \\w+)?|CC ?\\d?|DS|partiels?)[ :]+(?:le|les|" +
    "en|du|semaine|sem|S)\\.? ?(?:semaine |lundi |mardi |mercredi |jeudi |" +
    "vendredi |samedi )?\\d|" +
    "(?:exam|contr[oô]le|CC|DS|partiel)[^\\n]{0,40} les? \\d{1,2} " +
    "(?:et \\d{1,2} )?(?:janv|f[ée]v|mars|avr|mai|juin|juil|sept|oct|nov|d[ée]c)",
  "i",
)

const isExam = (text: string) =>
  (EXAM.test(text) || EXAM_CODE.test(text) || EXTRA_TIME.test(text)) &&
  !NOT_AN_EXAM.test(text)

// "EXAMENS" from 7:30 to 22:00 closes the day, it is not one exam.
const LONGEST_EXAM = 10 * 60 * 60 * 1000

const isWholeDay = ({ start, end }: FetcherCalendarEvent) =>
  end.getTime() - start.getTime() > LONGEST_EXAM

const DEFENCE = /^(?!.*(?:pr[ée]pa|m[ée]thodo)).*\bsoutenances?\b/i
const MAKE_UP = /^(?:cours de |s[ée]ance de )?rattrapages?\b(?! fix)/i

const labelsOf = (texts: string[], exam: boolean): ReadingLabel[] => {
  const text = texts.join("\n")
  return [
    ...(/distanciel|[aà] distance|\bvisio(?:-?conf[ée]rence)?\b/i.test(text)
      ? ["À distance" as const]
      : []),
    ...(/\bautonomie\b(?! et| de)/i.test(text)
      ? ["En autonomie" as const]
      : []),
    ...(texts.some((line) => DEFENCE.test(line))
      ? ["Soutenance" as const]
      : []),
    ...(exam && /kh[oô]lle|grand oral|[ée]preuves? orale/i.test(text)
      ? ["Oral" as const]
      : []),
    ...((exam && /session ?2|rattrapage/i.test(text)) ||
    texts.some((line) => MAKE_UP.test(line))
      ? ["Rattrapage" as const]
      : []),
    ...(exam && EXTRA_TIME.test(text) ? ["Tiers temps" as const] : []),
  ]
}

const CANCELED =
  /^(?:cours |CM |TD |TP |s[ée]ance )?(?:annul[ée](?:e|s|es)?(?![a-zà-ÿ])|report[ée]e? [aà] une date ult)|^pas de cours\b(?! *(?:le|les|la|en|du|au|ce|cette|avant|apr[eè]s|sem\w*|s?\d+)\b)/i

/** Not a class: its rooms and its remarks tell no type. */
const CLOSED =
  /(?<!suite à )fermeture|campus ferm|pas de cours|vacances|f[ée]ri[ée]|\bstage\b|r[ée]union|semaine lib[ée]r|r[ée]serv|rentr[ée]e/i

// "XLG2HE070 - ", "CMS57EOM2C - ": a code that no student knows
const MODULE_CODE =
  /^(?:X[A-Z0-9]{2,8}|[A-Z]{3}\d\d[A-Z0-9]{3,6}|K(?=[A-Z]*\d)[A-Z0-9]{5,7})(?:\s+-\s+(?=\S)|$)/
const COURSE_CODES = [
  // "GA-R212-", "GA-A-S4.GCFF.02-", "TC-R2.14 ", "MP-SAÉ 3.03 "
  /^([A-Z]{2}(?:-A)?-(?:(?:SA[EÉ][ -]?|[RS])\d[\w.]*(?:\.[A-Z]+[\w.]*)?|LR\d+(?:-ENT)?|MCPC))[- ]+(?=\S)/,
  // "UE4 - ", "EC1:"
  /^((?:UEC|UE|EC)\s?\d+(?:\.\d+)?)\s*[:-]\s*(?=\S)/,
]
const SITE = /\s*\((RO|LM|AG|EC|LRY)\)$/

/** The export breaks "œ": "mise en ¿uvre". */
const repairLigature = (text: string) => text.replace(/¿(?=u|il)/g, "œ")

const readName = (title: string) => {
  let name = repairLigature(squeeze(title)).replace(MODULE_CODE, "")
  const notes: string[] = []
  for (const pattern of COURSE_CODES) {
    const code = pattern.exec(name)
    if (!code) continue
    notes.push(code[1])
    name = name.slice(code[0].length)
  }
  const site = SITE.exec(name)
  if (site) {
    name = name.slice(0, site.index)
    // The rooms of the other sites already tell where they are.
    if (site[1] === "LM" || site[1] === "AG") notes.push(`Site ${site[1]}`)
  }
  return {
    notes,
    name: name
      // "TP D'ODONTOLOGIE" would lose its first words.
      .replace(
        /^(?:CM|TD|TP)(?: \d{1,2})?(?: ?[:-])? (?!d(?:['’]|es? |u ))(?=[^\s\d]{3})/i,
        "",
      )
      .replace(/(?<=\S{3})(?: -)? (?:CM|TD|TP)$/, ""),
  }
}

/** The same course can be there several times: "Droit ; Droit (LM)". */
const readTitle = (title: string) => {
  const names = title.split(" ; ").filter(Boolean).map(readName)
  return {
    title: unique(names.map(({ name }) => name)).join(" ; "),
    notes: unique(names.flatMap(({ notes }) => notes)),
  }
}

const readRoom = (room: string): string =>
  squeeze(
    room
      .replace(/^sa (?=TD|TP)/, "Salle ")
      .replace(" (VP)", "")
      // The building is there twice: "(Bât 28) (Bât 28)".
      .replace(/( \([^()]*\))\1/g, "$1")
      .replace(/-\d{1,3}p$/, "")
      .replace(/ \d{2,3} ?(?:pl|PC)\b/, "")
      .replace(/ ?\+ ?Vp\b| VP$/i, "")
      .replace(/ ?-? ?vid[ée]o\b|[/-]+badge\b/i, ""),
  )

const readLocation = (location: string, separator: string): string =>
  unique(location.split(separator).map(readRoom))
    .filter((room) => room && !/^pas de salle$/i.test(room))
    .join(", ")

const NOISE = [
  HOURS_OF_COURSE,
  // "(58) CM de 30h", "9h TD": the students and the hours of the whole course
  /\(?\d{0,3}\)\s*(?=(?:\d+ ?h ?)?(?:CM|ED|TD))/i,
  /\b(?:CM|TD|TP) de \d+ ?h?(?![\w:])|(?<![\d:h])\d+ ?h ?(?:de )?(?:CM|TD|TP)(?![\w])/i,
  // The number of a group of the faculty of law, that the group already has.
  /\bTD \d{5}\b/,
  /\bne pas (?:modifier|d[ée]placer|changer de salle)\b/i,
  /\*{2,}/,
]

// What the planners write to each other, and what the tags already say.
const NOT_FOR_STUDENTS = new RegExp(
  "faux conflit|pas de conflit|\\bne pas (?:mettre|changer|modifier|d[ée]placer)|" +
    "[àa] reproduire|^pb s(?:alle|em)|^garder la salle|" +
    "^(?:manque|mque|mq) (?:une|\\d)|trouver (?:un )?cr[ée]neau|^voir pour |" +
    "^cr[ée]neau fix[ée]|[àa] compl[ée]ter pour|[àa] d[ée]finir$|^jetgest$|" +
    "\\d ?gr(?:oupes?)?,? \\d ?ens|^\\d ?ens\\w*,? \\d ?salles?|" +
    "^(?:grande )?salle (?:[àa]|de|:) ?\\d+ (?:pl|[ée]tu)|" +
    // The number of a group of the faculty of law
    "^\\d{5}$|" +
    "^\\(?\\d+\\)? ?[ée]tu(?:\\.|diants?)?$|^[ée]tudiants ?:$|" +
    "^annul[ée]e?s?$|^(?:\\+ ?)?tiers?[ -]temps$|" +
    "^(?:cours |enseignement |ED )?(?:en |[àa] )?dist(?:anciel|ance)$|" +
    // "TD 15h - 7x2h + 1h", "0,20,0,0", "14h": the hours of the course
    "^(?:(?:CM|TD|TP) ?)?\\(?\\d+\\)? ?h$|" +
    "^(?:(?:CM|TD|TP) )?(?=[^x+,]*[x+,])[\\d\\sh()+x,.=/-]+$",
  "i",
)
// Students. One name alone looks like "Stage MAT".
const PEOPLE = new RegExp(
  `^[${CAPITALS}][${SMALLS}-]+ [${CAPITALS}'-]{3,}` +
    `(?: [/&] [${CAPITALS}][${SMALLS}-]+ [${CAPITALS}'-]{3,})+$`,
)

const isForStudents = (note: string) =>
  note !== "" && !NOT_FOR_STUDENTS.test(note) && !PEOPLE.test(note)

const cleanNote = (note: string): string => {
  let text = repairLigature(note).replace(MODULE_CODE, "")
  for (const noise of NOISE) text = text.replace(noise, " ")
  return squeeze(text)
    .replace(/^[\s,;:/*.?-]+|[\s,;/*-]+$/g, "")
    .replace(
      /^(?:CM|TD|TP|h|promo|\d{1,2}|\(\)|\/\/|salles? ext[ée]rieures?)$/i,
      "",
    )
}

// What can follow " - " in the name of a group: "L2 LEA - Groupe 9".
const END_OF_GROUP =
  /^(?:(?:Groupe|Gpe|Grpe|Gp|Gr|Dominante|Parcours|Histoire de l'art|Arch[ée]ologie|Droit$|Promo|Sous-groupe|D[ée]butants?|Choix \d)\b)/i
const CODE_OF_GROUP =
  /^(?!(?:CM|TD|TP|ED|CC|DS|CT|UEC|UE|EC|EXAM|VISIO|S)\d{0,3}$)[A-Z]{1,5}\d{0,3}$|^[A-Z]\.[A-Z]\.[A-Z]?|^\d{5}$/

const isEndOfGroup = (part: string) =>
  END_OF_GROUP.test(part.trim()) || CODE_OF_GROUP.test(part.trim())

const REMARK =
  /^(?:Calendrier d|Visite d|UE ?\d)| : |\d (?:janvier|f[ée]vrier|mars|avril|mai|juin|septembre|octobre|novembre|d[ée]cembre)/

/** Splits "GROUP ; GROUP - Groupe 2 - remark" after the last group. */
const splitGroups = (text: string) => {
  const all = text.split(/ ;(?: |$)/)
  // A remark can have " ; " too.
  const first = all.findIndex((item) =>
    item
      .split(" - ")
      .slice(1)
      .some((part) => !isEndOfGroup(part) && REMARK.test(part.trim())),
  )
  const items = first < 0 ? all.slice(0, -1) : all.slice(0, first)
  const last = all.slice(items.length).join(" ; ").split(" - ")
  let end = 1
  while (end < last.length && isEndOfGroup(last[end])) end++
  return {
    groups: [...items, last.slice(0, end).join(" - ")],
    remark: last.slice(end).join(" - "),
  }
}

// Written in the place of a group.
const TUTOR = /^tut(?:eur|rice) - /
const CLOSURE = /^rattrapage suite/i

const readNewDescription = (description: string) => {
  const [first = "", ...others] = description.split("\n")
  const line = first.trim()
  const start = line.startsWith("- ") ? 0 : line.indexOf(" - ")
  const staff = (start < 0 ? line : line.slice(0, start)).split(" ; ")
  const after = start < 0 ? "" : line.slice(start).replace(/^ ?- /, "")
  const { groups, remark } = splitGroups(after)
  return {
    teachers: staff.map(squeeze).map(withoutDegree).filter(isPerson),
    groups: groups
      .filter((group) => !CLOSURE.test(group))
      .map((group) => squeeze(group.replace(TUTOR, "").replace(/ - ?$/, ""))),
    remarks: linesOf(
      [
        ...groups.filter((group) => CLOSURE.test(group)),
        remark,
        ...others,
        ...(groups.some((group) => TUTOR.test(group)) ? ["Tutorat"] : []),
      ].join("\n"),
    ),
  }
}

const stemsOf = (text: string) =>
  wordsOf(text)
    .filter((word) => word.length > 3)
    .map((word) => word.slice(0, 4))

/** Two names of one course: "Droits des données", "Droit des données". */
const isSameCourse = (name: string, title: string): boolean => {
  const stems = unique(stemsOf(title))
  const said = new Set(stemsOf(name))
  const common = stems.filter((stem) => said.has(stem)).length
  return common > 0 && common >= Math.min(2, stems.length)
}

// The faculty of law writes the course as a group: "Droit pénal - DPG2",
// "TD 70062 Droit pénal".
const COURSE_AS_GROUP =
  /^(?:(TD \d{5}) (?=\S))?(.{4,}?)(?: - [A-Z]{2,7}\d{0,3})?$/

/** The groups without the course, and the end of a title that was cut. */
const splitCourses = (title: string, all: string[]) => {
  let full = title
  const groups = all.flatMap((group) => {
    const [, number = "", course = ""] = COURSE_AS_GROUP.exec(group) ?? []
    const isCourse = number !== "" || group !== course
    if (!isCourse || !isSameCourse(course, title)) return [group]
    if (
      course.startsWith(title) &&
      /^[a-zà-ÿ]/.test(course.slice(title.length))
    )
      full = course
    return number ? [number] : []
  })
  return { title: full, groups }
}

/** A remark that can name an event without a title. */
const isName = (note: string) =>
  (/[a-zà-ÿ]{4}/i.test(note) || isExam(note)) &&
  !/https?:|^(?:M|Mme|[A-Z])\.? [A-Z]+$|^(?:(?:grande )?salle|groupe|avec|resp|ne pas|merci|\d+ [ée]tu)/i.test(
    note,
  )

// "Biochimie - Responsable : DUPONT Marie", "Biochimie (UE K2SM030) - Lipides"
const COURSE_NOTE = /^(.+?)(?: - Responsables? : .*$| \(UE K\w+\)(?: - | |$))/

/** What a note says after the name of the course. */
const withoutCourse = (note: string, title: string): string => {
  const course = COURSE_NOTE.exec(note)
  return course && isSameCourse(course[1], title)
    ? note.slice(course[0].length)
    : note
}

/** Alone, without a room: the rooms of a mixed class stay. */
const REMOTE = "Enseignement à distance"

const readNewExport = (event: FetcherCalendarEvent): Reading => {
  const { title, location } = event
  const { teachers, remarks, ...description } = readNewDescription(
    event.description,
  )
  const name = readTitle(title)
  const course = splitCourses(name.title, description.groups)
  const { groups } = course
  const notes = remarks
    .filter(isForStudents)
    .map((note) => withoutCourse(cleanNote(note), name.title))
    .filter(isForStudents)
  // Without a title, the first remark that is not a room or a person names it.
  const nameNote = name.title === "" ? notes.find(isName) : undefined
  const text = [title, ...remarks].join("\n")
  const exam =
    !isWholeDay(event) &&
    (groups.includes(EXAM_GROUP) || [title, ...remarks].some(isExam))
  const isClosed = CLOSED.test(text)
  const remark = remarks.join("\n")
  return {
    title: nameNote ?? course.title,
    location: readLocation(location, " ; "),
    teachers,
    type: exam
      ? EventType.EXAM
      : isClosed
        ? undefined
        : (typeOfWords(title) ??
          typeOfWords(remark) ??
          typeOfHours(remark, location)),
    labels: [
      ...labelsOf([title, ...remarks], exam),
      ...(location === REMOTE ? ["À distance" as const] : []),
    ],
    groups: groups.filter((group) => group !== EXAM_GROUP),
    canceled:
      remarks.some((note) => CANCELED.test(cleanNote(note))) || undefined,
    notes: unique([
      ...name.notes,
      ...notes.filter((note) => note !== nameNote),
    ]),
  }
}

const FIELD = /^(Matière|Personnel|Groupe|Salle|Remarques) : (.*)$/

const readFields = (description: string): Record<string, string> => {
  const fields: Record<string, string> = {}
  let last = ""
  for (const line of linesOf(description)) {
    const field = FIELD.exec(line)
    if (field) {
      last = field[1]
      fields[last] = field[2]
    } else if (last) fields[last] += `\n${line}`
  }
  return fields
}

/** "DUPONT, Marie (Enseignant), MARTIN, Paul" */
const readStaffPairs = (field: string): string[] => {
  const parts = field
    .replace(/ \([^)]*\)/g, "")
    .split(",")
    .map(squeeze)
  const names: string[] = []
  for (let i = 0; i + 1 < parts.length; i += 2)
    names.push(`${parts[i]} ${parts[i + 1]}`)
  return parts.length % 2 === 0 ? names.filter(isPerson) : []
}

const readOldExport = (
  { title, location }: FetcherCalendarEvent,
  fields: Record<string, string>,
): Reading => {
  const { Matière: course, Personnel: staff = "", Groupe: groups = "" } = fields
  const remarks = linesOf(fields.Remarques ?? "")
  const notes = remarks
    .filter(isForStudents)
    .map(cleanNote)
    .filter(isForStudents)
  const category = squeeze(
    (course ? title.split(" - ")[0] : title).replace(` - ${staff}`, ""),
  )
  const { type, labels, canceled, detail } = readCategory(category)
  const code = / \(([A-Z][A-Z0-9]{5,11})\)$/.exec(course ?? "")
  const name = readTitle(
    course ? course.slice(0, code?.index ?? course.length) : category,
  )
  const groupNames = groups.split(", ")
  const exam =
    type === EventType.EXAM ||
    groupNames.includes(EXAM_GROUP) ||
    remarks.some(isExam)
  return {
    title: name.title,
    location: readLocation(location, ", "),
    teachers: readStaffPairs(staff),
    type: exam ? EventType.EXAM : type,
    labels: [...labels, ...labelsOf(remarks, exam)],
    groups: groupNames.filter((group) => group !== EXAM_GROUP),
    canceled:
      canceled ||
      remarks.some((note) => CANCELED.test(cleanNote(note))) ||
      undefined,
    notes: unique([
      ...name.notes,
      ...(course && detail && type === EventType.CLASS ? [detail] : []),
      ...notes,
    ]),
  }
}

export const univnantesReader: SchoolReader = (event) => {
  const fields = readFields(event.description)
  return Object.keys(fields).length > 0
    ? readOldExport(event, fields)
    : readNewExport(event)
}
