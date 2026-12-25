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
 * Two feeds publish the same timetable. One writes "Enseignant(s): A, B",
 * "Module: X" and "Groupes: G1, G2". The other writes bare lines: some notes,
 * the groups, then the module and the teachers in any order.
 */

const LABELLED = /^(Enseignant\(s\)|Module|Groupes) ?: (.*)$/

const DEPARTMENT =
  "DMA|E&T|EII|GCU|GMA|GPM|HUMA|INFO|SPIR|STPI|MIE|ELE|SGM|SRC|FISP|FIRE|DET"
const GROUP_SHAPES = [
  /^S ?\d{1,2} ?-/, // S2-STPI-A, S2 - Grp TP C3-1
  /^S ?\d{1,2}(?: (?:EII|ELE)\b|$)/,
  /-S\d{1,2}-[A-Z]{3,4}$/, // A7-S6-GCU
  /^-?Gr(?:ou)?pe?\b/i, // groupe A2, grp-A1
  new RegExp(`^(?:${DEPARTMENT})(?:\\d\\d)?(?:-[A-Z0-9]{1,14})?$`),
  /^(?:masters?\b|SUMMER SCHOOL|EUROMED|ADS )/i,
  /^PTP-/,
  /^(?:ARTS-ETUDES|MUSIQUE-CLASSIQUE|ENTRANTS EXTERIEURS|(?:non )?franco(?:phone)?|global test)$/i,
  // Language levels.
  /^(?:ALL|ANGL|CHIN|ESP|ITA|JAP|RUS|POR|TOEIC) ?- ?(?:\d$|d[ée]butant|niveau|gp|conversation|inter)/i,
  /^[IJ]- ?FLE [ABC]\d$/,
  /^FL?E [AB]$/,
  /^[A-L]$/,
]
const isGroup = (line: string) =>
  !line.includes(":") && GROUP_SHAPES.some((shape) => shape.test(line))

/** DUPONT MARIE, LE GALL Marie, "$$ - DUPONT MARIE" for one paid by the hour. */
const PERSON = new RegExp(
  `^(?:\\$\\$ ?- ?)?((?:[${CAPITALS}][${CAPITALS}'’*-]* ){1,5}[${CAPITALS}][${CAPITALS}${SMALLS}'’-]+(?: [${CAPITALS}][${CAPITALS}${SMALLS}'’-]+)?)$`,
)
const NOT_A_PERSON =
  /(?:^|[ -])(?:PROJETS?|SOUTIEN|SALLE|AMPHI|TEMPS|FORMATION|COURS|GROUPE|FILIERE|PLAN|SCHOOL|ENTRANTS|INSA|HALLE|LABO|BUREAU|TP|TD|CM|DS|TOP|OUTILS|WEB|IA|IHM|FISP|FISA|FIRE|FLE|ET|DE LA|DES|DU|POUR)(?=[ -]|$)/

/**
 * "Autres enseignants  EII -1-" holds a place. It can also hide a name:
 * "Autres enseignants  EII - Marie DUPONT".
 */
const PLACEHOLDER =
  /^(?:autres?|pas)[ _]*(?:pas d['’ ])?ense[a-z]*(?:[ _-]+(?:"[A-Z]+"|[A-Z&]{2,}(?=[ _-])))?[ _-]*/i
const HIDDEN_NAME = new RegExp(
  `^(?:(?:[${CAPITALS}][${SMALLS}-]+ ){1,2}(?:[${CAPITALS}]{3,}|[${CAPITALS}][${SMALLS}-]+)|(?:[${CAPITALS}]{3,} )+[${CAPITALS}][${SMALLS}-]+)$`,
)

const readPerson = (line: string): string | null => {
  const placeholder = PLACEHOLDER.exec(line)
  if (placeholder) {
    const name = line.slice(placeholder[0].length).replace(/[ -]+$/, "")
    return HIDDEN_NAME.test(name) ? name : null
  }
  const name = PERSON.exec(line)?.[1]
  if (!name || name.length > 40 || NOT_A_PERSON.test(name)) return null
  return /\p{L}{3}/u.test(name)
    ? squeeze(name.replace(/\*/g, "").replace(/-XX\b/g, ""))
    : null
}

/** Module names have no accents and stop at 50 characters. */
const MODULE = /^[A-Z0-9][\x20-\x7e]{2,49}$/
const NOT_A_MODULE = /^(?:Salle|Intervenant|Bureau|Lieu)|https?:|1\/3|temps/i
const NOTHING = /^(?:[\s.\-_*]*|x)$/i
/** What follows is a list of students, typed by hand. */
const STUDENT_LIST = /[ée]tudiant.*concern[ée]/i
const isStudent = (line: string) =>
  line.startsWith("-") || /^[A-ZÀ-Þ' -]{3,}$/.test(line) || PERSON.test(line)

interface Description {
  groups: string[]
  modules: string[]
  teachers: string[]
  notes: string[]
}

const readLabelled = (lines: string[]): Description => {
  const values = (label: string) =>
    lines.flatMap((line) => {
      const labelled = LABELLED.exec(line)
      return labelled?.[1] === label
        ? labelled[2].split(",").map(squeeze).filter(Boolean)
        : []
    })
  return {
    groups: values("Groupes"),
    modules: values("Module"),
    teachers: values("Enseignant(s)")
      .map(readPerson)
      .filter((name) => name !== null),
    notes: lines.filter((line) => !LABELLED.test(line)),
  }
}

const readBare = (lines: string[]): Description => {
  const found: Description = {
    groups: [],
    modules: [],
    teachers: [],
    notes: [],
  }
  let isStudentList = false
  for (const line of lines) {
    if (isGroup(line)) {
      isStudentList = false
      found.groups.push(line)
      continue
    }
    if (STUDENT_LIST.test(line)) isStudentList = true
    if (NOTHING.test(line) || (isStudentList && isStudent(line))) continue
    const person = readPerson(line)
    if (person) found.teachers.push(person)
    else if (PLACEHOLDER.test(line)) continue
    else if (
      found.groups.length > 0 &&
      MODULE.test(line) &&
      !NOT_A_MODULE.test(line)
    )
      found.modules.push(line)
    else if (!STUDENT_LIST.test(line)) found.notes.push(line)
  }
  return found
}

const readDescription = (description: string): Description => {
  const lines = linesOf(description)
  const found = lines.some((line) => LABELLED.test(line))
    ? readLabelled(lines)
    : readBare(lines)
  const modules = unique(found.modules)
  return {
    ...found,
    groups: unique(found.groups.map((group) => group.replace(/^-|-$/g, ""))),
    // "Analyse 1, Analyse 1 FIRE, Analyse 1 FISP EMIR": the first one says it.
    // "Espagnol 2, Espagnol 2 - LV3": the second one does.
    modules: modules
      .filter((name) => !modules.some((other) => name.startsWith(`${other} F`)))
      .filter(
        (name, _, kept) => !kept.some((other) => other.startsWith(`${name} `)),
      ),
    teachers: unique(found.teachers),
  }
}

/** "S2 - Grp TP C3-1" is known as C, C3, C1 and C3-1. */
const readMarks = (groups: string[]) => {
  const marks = new Set<string>()
  const letters = new Set<string>()
  for (const group of groups.map((name) => name.toUpperCase())) {
    for (const mark of group.split(/[^A-Z0-9&]+/)) {
      marks.add(mark)
      if (/^[A-L]\d{0,2}$/.test(mark)) letters.add(mark[0])
    }
    const half = /([A-L])(\d) ?-(\d)$/.exec(group)
    if (half)
      marks.add(`${half[1]}${half[3]}`).add(`${half[1]}${half[2]}-${half[3]}`)
    const labelled =
      /(?:TP|TD|GR(?:OU)?P?E?|-G) ?-? ?([A-L]?\d{0,2}(?:\.\d)?)$/.exec(group)
    if (labelled) marks.add(labelled[1])
    // Only the GCU department names its groups "grp-A1".
    if (/^-?GRP-[A-C]\d$/.test(group)) marks.add("GCU")
    if (group.endsWith("FILIERE INTER")) for (const x of "IJ") letters.add(x)
    if (group.endsWith("FILIERE CLASSIQUE"))
      for (const x of "ABCDEFGHKL") letters.add(x)
  }
  return { marks, letters }
}
type Marks = ReturnType<typeof readMarks>

const isLetterRun = (text: string) =>
  [...text].every((letter, at) => at === 0 || letter > text[at - 1])

const isKnownGroup = (text: string, { marks, letters }: Marks) => {
  const mark = text.toUpperCase()
  if (/^[A-L]+$/.test(mark))
    return isLetterRun(mark) && [...mark].every((letter) => letters.has(letter))
  return marks.has(mark) || mark.split(/[.+/]/).every((part) => marks.has(part))
}

const COUNT = "(?: ?(?:n?° ?)?(\\d{1,2}(?:/\\d{1,2})?))?"
const BOTH = "C ?/ ?TD|CM ?[/-] ?T[DP]|Cours ?[ /-] ?TD"
const HEAD = new RegExp(
  `^(?:(${BOTH})|(CM|TD|TP|(?:DS|CC)(?! ?1/3))${COUNT}|(Cours))(?=$|[ _:-])[ _:-]*`,
  "i",
)
const TAIL_KIND = new RegExp(
  `[ _-]+[(]?(?:(${BOTH})|(CM|TD|TP|(?:DS|CC)(?! ?1/3))${COUNT}|(Cours|EVAL))[)]?$`,
  "i",
)
const SUBSTITUTE =
  /^(?:DS|[ée]preuves?) (?:de )?substitution[ -]+|[ -]+(?:ep\.|[ée]preuve) (?:de )?substitution$/i
/** "_ABCDE", " - K", "_A1.A2", "TPA". */
const TAIL_MARK =
  /[ _-]+(?:(?:TP|TD)-?([A-L]|\d)|(?:(?:TP|TD)-?)?([A-L]{1,12}|[A-L]\d(?:-\d)?(?:[.+/][A-L]\d{1,2})*))$|_([a-l]{1,7})$/
/** " Gr B", " G2.1 et G2.2". */
const TAIL_NAMED_GROUP =
  /[ _-]+(?:Gr(?:oupe|p)?|G)\.? ?([A-L]\d?|\d(?:\.\d)?)(?: et (?:Gr(?:oupe|p)?|G)?\.? ?([A-L]\d?|\d(?:\.\d)?))?$/i
/** "-FISA1", " FISP MICA". */
const TAIL_TRACK = /[ _-]+(FISP(?: MICA| EMIR)?|FISA)[ -]?(\d)?$/
/** "_GCU", but not the year of "2 STPI". */
const TAIL_DEPARTMENT = new RegExp(`(?<!(?:^| )\\d)[ _-]+(${DEPARTMENT})$`)
/** "/EII/E&T", " S7 MA + E&T": some departments have a second name here. */
const OTHER_NAMES: Record<string, string> = { MA: "DMA", GM: "GMA", SGM: "GPM" }
const ANY_DEPARTMENT = `(?:${DEPARTMENT}|MA|GM|SGM)`
const TAIL_DEPARTMENTS = new RegExp(
  `(?:[ _-]+S\\d{1,2})?[ _-]+(${ANY_DEPARTMENT}(?: ?[+/ ]+ ?${ANY_DEPARTMENT})+)$`,
)
/** "EPS-4GMA" */
const TAIL_YEAR = new RegExp(`[_-]+\\d(${ANY_DEPARTMENT})$`)
const TAIL_THIRD_TIME = /[ _+(-]+(?:1\/3|tiers)(?:[ -]*t(?:em)?ps|t)?\)?$/i

const DURATION = "\\d{1,2} ?h(?:\\d\\d)?"
const HEAD_DURATION = new RegExp(`^(${DURATION}) (?=\\S)`, "i")
/** "_1h", "(3h)", "2h + 40min" */
const TAIL_DURATION = new RegExp(
  `(?<!\\d)[ _-]+[(]?(${DURATION}(?: ?[+] ?\\d+ ?(?:min|h))?)[)]?$`,
  "i",
)

const HEAD_THIRD_TIME =
  /^(?:(?:DS|CC) ?(\d*) *)?(?:1\/3|tiers)(?:[ -]*t(?:em)?ps)?[ _:-]+(?=\S)/i

const trimMarks = (text: string) =>
  text
    .replace(/^[\s_:,/-]+/, "")
    .replace(/(?:[\s_:,/(-]| [+&]| et(?= *$))+$/, "")

const LINK_WORD =
  /(?:^|[ _])(?:en|de|du|des|et|pour|à|au|aux|la|le|les|niveau|langage|prog)$/i
/** "SCOP x GCU", but not "Rayons X". */
const CROSS = / x$/

/** "Espagnol A1": a level, even when the class has a group A1. */
const LANGUAGE =
  /LV\d|(?<!\p{L})(?:FLE|anglais|espagnol|allemand|italien|chinois|japonais|portugais|russe)/iu

/** Where the group at the end of a title starts, when the class has it. */
const findGroupTail = (
  title: string,
  groups: string[],
  marks: Marks,
): number | null => {
  const departments = TAIL_DEPARTMENTS.exec(title) ?? TAIL_YEAR.exec(title)
  if (
    departments?.[1]
      .split(/[+/ ]+/)
      .every((name) => marks.marks.has(OTHER_NAMES[name] ?? name))
  )
    return departments.index
  const track = TAIL_TRACK.exec(title)
  if (track)
    return groups.some(
      (group) =>
        group.includes(track[1]) && (!track[2] || group.endsWith(track[2])),
    )
      ? track.index
      : null
  const department = TAIL_DEPARTMENT.exec(title)
  if (department)
    return marks.marks.has(department[1]) ? department.index : null
  const tail = TAIL_NAMED_GROUP.exec(title) ?? TAIL_MARK.exec(title)
  if (tail && LANGUAGE.test(title) && /[ABC][12]$/.test(tail[0])) return null
  return tail
    ?.slice(1)
    .filter(Boolean)
    .every((mark) => isKnownGroup(mark, marks))
    ? tail.index
    : null
}

const NOT_A_NAME = new RegExp(
  `^(?:CM|TD|TP|DS|CC|EVAL|Cours|temps|tps|(?!INFO)(?:${DEPARTMENT})|[A-L]\\d?)$`,
  "i",
)
/** A name that stands alone: not a bare "DS", nor "CHIMIE 3 (DS et". */
const isName = (text: string) =>
  /\p{L}.*\p{L}/u.test(text) &&
  !NOT_A_NAME.test(text) &&
  text.lastIndexOf("(") <= text.lastIndexOf(")")

/** "(Marie)", " avec Marie DUPONT": names of the teacher of the class. */
const cutTeacherNames = (title: string, teachers: string[]) => {
  const names = teachers.map((teacher) => fold(teacher).split(/[ -]+/))
  for (const count of [4, 3, 2, 1]) {
    const tail = new RegExp(
      `[ _(-]+(\\p{L}+(?:[ -]\\p{L}+){${count - 1}})\\)?$`,
      "u",
    ).exec(title)
    const words = tail ? fold(tail[1]).split(/[ -]+/) : []
    if (
      tail &&
      words.some((word) => word.length > 3) &&
      names.some((name) => words.every((word) => name.includes(word)))
    )
      return title
        .slice(0, tail.index)
        .replace(
          /[ -]+(?:avec|av|par|intervenante?)(?: \p{Lu}\p{L}?\.?){0,2}$/iu,
          "",
        )
  }
  // "Cours-TD MD", "(DM)"
  const initials =
    /(?:[ _]*\(|(?<=(?:TD|TP|CM|DS|Gr ?\d|\d\dh\d\d))[ _-]+)([A-Z])([A-Z])\)?$/.exec(
      title,
    )
  return initials &&
    names.some((name) => {
      const first = name.map((word) => word[0].toUpperCase())
      return (
        initials.slice(1).sort().join() ===
        [first[0], first[first.length - 1]].sort().join()
      )
    })
    ? title.slice(0, initials.index)
    : title
}

/** "LV2_G_Espagnol", "Mécanique 4-H_MDF", "PPI_GCU_A_simulation" */
const GROUP_INSIDE = new RegExp(
  `(?<=^LV\\d)[ _-]+([A-L]{1,4})[ _-]+(?=\\p{L}{4})|- ?([A-L])(?:_| (?=\\())|_(?:(?:${DEPARTMENT})_)?([A-L])_(?=\\p{L}{3})`,
  "u",
)
const EPS_GROUPS = /^(EPS)[ _-]+([A-L]+)$/

/** Takes out the groups of the class that stand inside a title. */
const cutInside = (title: string, marks: Marks) => {
  const eps = EPS_GROUPS.exec(title)
  if (eps && [...eps[2]].every((letter) => marks.letters.has(letter)))
    return eps[1]
  const inside = GROUP_INSIDE.exec(title)
  const group = inside?.slice(1).find(Boolean)
  return inside && group && isKnownGroup(group, marks)
    ? title.replace(inside[0], " ")
    : title
}

const cutTeacher = (title: string, teachers: string[]) => {
  const signed =
    /(?:[ -]+(?:avec|av|par))?[ _/(-]+(?:Mme|M\.|[A-Z]\.(?:-?[A-Z]\.)?) ?(\p{L}[\p{L}' -]+)\)?$/u.exec(
      title,
    )
  if (!signed || signed.index < 3) return title
  const name = fold(signed[1])
  return teachers.some((teacher) => fold(teacher).startsWith(name))
    ? title.slice(0, signed.index)
    : title
}

const minutesOf = (duration: string): number => {
  const [, hours, minutes] = /^(\d+) ?h(\d*)$/i.exec(duration) ?? []
  return Number(hours) * 60 + Number(minutes)
}

/** Takes the type, the groups, the teacher and the duration off a title. */
const cleanTitle = (
  title: string,
  { groups, teachers }: Description,
  minutes: number,
  isExam: boolean,
) => {
  const marks = readMarks(groups)
  const notes: string[] = []
  let name = title
  const cut = (rest: string, note?: string) => {
    const text = trimMarks(rest)
    if (!isName(text)) return false
    name = text
    if (note) notes.push(note)
    return true
  }
  /** With the extra time, an exam lasts longer than it says. */
  const cutDuration = (pattern: RegExp) => {
    const duration = pattern.exec(name)
    if (!duration) return false
    const isSame = minutesOf(duration[1]) === minutes
    return (
      (isSame || isExam) &&
      cut(
        name.replace(pattern, ""),
        isSame ? undefined : `Durée : ${duration[1]}`,
      )
    )
  }

  cut(name)
  cut(cutTeacher(name, teachers))
  cut(cutTeacherNames(name, teachers))
  cut(cutInside(name, marks))
  // "CM Optique (3)" is the third one.
  const session = /^(CM|TD|TP)\b.* \((\d{1,2})\)$/.exec(name)
  if (session) cut(name.replace(/ \(\d+\)$/, ""), `${session[1]} ${session[2]}`)
  const substitute = SUBSTITUTE.exec(name)
  if (substitute) cut(name.replace(SUBSTITUTE, ""), "Épreuve de substitution")

  let tailKind: string | null = null
  for (let turn = 0; turn < 6; turn++) {
    const thirdTime = TAIL_THIRD_TIME.exec(name)
    if (thirdTime) {
      const isAlso = /[+&/] ?\(?(?:1|tiers)/i.test(
        name.slice(thirdTime.index - 2),
      )
      if (
        cut(
          name.slice(0, thirdTime.index).replace(/[+&/ ]+$/, ""),
          isAlso ? "Avec les étudiants en 1/3 temps" : undefined,
        )
      )
        continue
    }
    if (cutDuration(TAIL_DURATION)) continue
    const kind: RegExpExecArray | null =
      tailKind === null ? TAIL_KIND.exec(name) : null
    if (
      kind &&
      !/(?:[+/]| salle| contr[oô]le) ?$/i.test(name.slice(0, kind.index))
    ) {
      tailKind = (kind[2] ?? "").toUpperCase()
      const note = kind[3] ? `${kind[2].toUpperCase()} ${kind[3]}` : undefined
      if (cut(name.slice(0, kind.index), note)) continue
    }
    const group = findGroupTail(name, groups, marks)
    // "Mobilité Internationale en E&T" and "ANGLAIS_I ET J" need the last word.
    if (
      group === null ||
      LINK_WORD.test(name.slice(0, group)) ||
      CROSS.test(name.slice(0, group)) ||
      !cut(name.slice(0, group))
    )
      break
  }

  const testNumber = HEAD_THIRD_TIME.exec(name)?.[1]
  cut(
    name.replace(HEAD_THIRD_TIME, ""),
    testNumber ? `DS ${testNumber}` : undefined,
  )
  const head = HEAD.exec(name)
  const headKind = (head?.[2] ?? "").toUpperCase()
  if (
    head &&
    (tailKind === null || tailKind === headKind || /^(?:DS|CC)$/.test(headKind))
  ) {
    const note = head[3] ? `${head[2].toUpperCase()} ${head[3]}` : undefined
    const rest = name.slice(head[0].length)
    // "TP-B ALS": the group of the class stands behind its type.
    const group = /^([A-L]\d?)[ _-]+(?=\S{3})/.exec(rest)
    cut(
      group && isKnownGroup(group[1], marks)
        ? rest.slice(group[0].length)
        : rest,
      note,
    )
  }
  cut(name.replace(HEAD_THIRD_TIME, ""))
  cutDuration(HEAD_DURATION)
  return { name: trimMarks(name.replace(/_+/g, " ")), notes }
}

/** MMC, RDM2, MecaSolsI: letters picked in the name of the module. */
const CODE = /^(?=.*(?:[A-Z][A-Z]|[a-z][A-Z]))[A-Za-z]{2,12}\d?$/

const expandCode = (name: string, modules: string[]): string | null => {
  if (!CODE.test(name) || modules.length !== 1) return null
  const [module] = modules
  // Cut in the middle of a word.
  if (module.length >= 49 || !/[a-z]{4}/.test(module)) return null
  const full = fold(module)
  const letters = fold(name.replace(/\d$/, ""))
  if (letters[0] !== full[0] || full.startsWith(`${letters} `)) return null
  if (full === letters) return null
  let at = 0
  for (const letter of letters) {
    at = full.indexOf(letter, at) + 1
    if (at === 0) return null
  }
  const digit = /\d$/.exec(name)?.[0]
  const isSameNumber =
    !digit ||
    module.startsWith(name) ||
    module.split(/[^A-Za-z0-9]/).some((word) => word === digit) ||
    module.endsWith(` ${"I".repeat(Number(digit))}`)
  return isSameNumber ? module.replace(/ S\d$/, "") : null
}

const EXAM =
  /^controle (?!de |des |du |non |qualite)|(?:^| )(?:ds ?\d*|cc ?\d*|exam(?:ens?)?|partiels?|oraux|oral|interro|qcm|eval(?:pm)?|evaluee?s?|evaluations?|epreuves?|\/?substitution|toeic blanc|tp ?\d* note|controle (?:continu|tp)|1\/3 ?t(?:emps|ps)?|tiers temps)(?= |$)/
const NOT_AN_EXAM =
  /soutenance|consultation|correction|preparation|prepa (?:ds|cc|exam|partiel)|(?<!p)revision|evaluations? des ens|sujet|presentation|remediation|soutien/
/** "PAS DE COURS", "COURS EPS" */
const NOT_A_LECTURE = /^pas de |(?:^| )cours eps(?= |$)/
const PROJECT = /(?:^| )(?:projets?|proj)(?= |$)/
const PROJECT_TOPIC = /(?:gestion|management|conduite) (?:de |des )?projets?/
const KIND =
  /(?:^| )(?:(tp) ?[a-l]?\d*[a-l]?(?:\/\d+)?|(td) ?[a-l]?\d*|(cm ?\/ ?t[dp]|c ?\/ ?td|cours ?\/? ?td)|(cm) ?\d*|(cours))(?= |$)/

const readType = (words: string, { modules }: Description) => {
  if (EXAM.test(words) && !NOT_AN_EXAM.test(words)) return EventType.EXAM
  if (NOT_A_LECTURE.test(words)) return EventType.CLASS
  const kind = KIND.exec(words)
  if (kind) {
    if (kind[1]) return EventType.TP
    return kind[2] ? EventType.TD : EventType.CM
  }
  if (PROJECT.test(words) && !PROJECT_TOPIC.test(words))
    return EventType.PROJECT
  return modules.length > 0 &&
    modules.every((name) => /^(?:TP |Travaux pratiques)/i.test(name))
    ? EventType.TP
    : EventType.CLASS
}

const readLabels = (
  words: string,
  location: string,
  type: EventType,
): ReadingLabel[] => {
  const isExam = type === EventType.EXAM
  const place = fold(location)
  const labels: [ReadingLabel, boolean][] = [
    [
      "CM-TD",
      type === EventType.CM &&
        /(?:^| )(?:cm?|cours) ?\/? ?td(?= |$)/.test(words),
    ],
    ["CM-TP", type === EventType.CM && /(?:^| )cm ?\/ ?tp(?= |$)/.test(words)],
    [
      "À distance",
      /distanciel|a distance/.test(words) ||
        // A class may have a room and its virtual room.
        place
          .split(",")
          .every((room) => /a distance|classe virtuelle|\bzoom\b/.test(room)),
    ],
    [
      "En autonomie",
      /autonomie/.test(words) || /travail en autonomie/.test(place),
    ],
    [
      "Soutenance",
      /soutenance/.test(words) && !/preparation|presentation/.test(words),
    ],
    ["Oral", isExam && /(?:^| )ora(?:l|ux)(?= |$)/.test(words)],
    ["Rattrapage", /rattrapage/.test(words)],
    // "DS + 1/3 temps" is for everybody.
    [
      "Tiers temps",
      isExam && /(?:^|[^+&] )(?:1\/3|tiers)(?= |t|$)/.test(words),
    ],
  ]
  return labels.filter(([, isTrue]) => isTrue).map(([label]) => label)
}

const EQUIPMENT =
  /\*|\((?:V|VPI)\)|- ?VPI$|\bv(?=\(\d+p\))|\(\d+p\)|-?\bco-modal\b|-modal-| \d+ places\b/g

const readRoom = (raw: string) => {
  const room = squeeze(raw.replace(/&gt;/g, ">"))
  if (room.startsWith("..a ")) {
    const text = room.slice(4).replace(/-$/, "")
    return text === "distance" ? "À distance" : text
  }
  if (room.startsWith(".ENSEIGNEMENT A L EXT")) return "Hors de l'INSA"
  if (room === "AUTRE SALLE") return "Autre salle"
  const text = squeeze(
    room
      .replace(EQUIPMENT, " ")
      .replace(/ *: ?(\d+)/, " ($1)")
      .replace(/ -(\d+)-$/, " ($1)")
      .replace(
        / ?-? ?\bb[aâ]t ?(\d+)(-1er etage)?[ -]*/i,
        (_, building: string, floor?: string) =>
          ` (bât. ${building}${floor ? ", 1er étage" : ""}) `,
      ),
  )
    .replace(/^n° ?/i, "")
    .replace(/[ -]+$/, "")
  // "241 salle MA"
  const named = /^(\d+) salle (\w+)$/i.exec(text)
  if (named) return `Salle ${named[1]} (${named[2]})`
  return /^\d/.test(text) && !/salle/i.test(text) ? `Salle ${text}` : text
}

const RANK = /^RANG (\d+) de (\d+) à (\d+)$/

/** "RANG 05 de 121 à 150,RANG 06 de 151 à 180" are rows of one exam hall. */
const readRanks = (rooms: string[]) => {
  const ranks = rooms
    .map((room) => RANK.exec(room)?.slice(1).map(Number))
    .filter((rank) => rank !== undefined)
    .sort((a, b) => a[0] - b[0])
  if (ranks.length === 0 || ranks.length !== rooms.length) return null
  const last = ranks[ranks.length - 1]
  const [first, from] = ranks[0]
  if (ranks.length === 1) return `Rang ${first}, places ${from} à ${last[2]}`
  return last[0] - first === ranks.length - 1
    ? `Rangs ${first} à ${last[0]}, places ${from} à ${last[2]}`
    : null
}

const readLocation = (location: string) => {
  const rooms = location.split(",").map(squeeze).filter(Boolean)
  return readRanks(rooms) ?? unique(rooms.map(readRoom)).join(", ")
}

/**
 * The names of the students who have more time are private, and so is
 * "Salle 110 - Paul" below "Salle 102 - Étudiants 1/3 temps".
 */
const isAboutStudents = (note: string, _: number, notes: string[]) =>
  /1\/3|tiers/i.test(note)
    ? /\([^()]*\b[A-Z]\. ?\p{L}{3}/u.test(note)
    : /^Salle \S+ ?- ?\p{Lu}\p{Ll}+$/u.test(note) &&
      notes.some((other) => /1\/3|tiers/i.test(other))

const NUMBERS: Record<string, string> = { i: "1", ii: "2", iii: "3" }
const LITTLE_WORDS = /^(?:de|des|du|d|la|le|les|l|et|en|a|au|aux|pour)$/
const courseWords = (text: string) =>
  fold(text)
    .replace(/ (?:s\d|fire|fisp.*)$/, "")
    // "Ondes (Vibrations and Waves)", "Algebre 3 (Algebra)": the English name.
    .replace(/ \((?:algebra|[^)]* and [^)]*)\)?(?: |$)/, " ")
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !LITTLE_WORDS.test(word))
    .map((word) => NUMBERS[word] ?? word)

const isSameWord = (one: string, other: string) => {
  const [short, long] = [one, other].sort((a, b) => a.length - b.length)
  return (
    short === long ||
    (short.length > 3 && (long === `${short}s` || long === `${short}x`))
  )
}

/** "Théorie des Poutres 1" says "Theorie des Poutres I", but "Proba" does not. */
const saysCourse = (title: string[], course: string[]) =>
  course.every((word) => title.some((other) => isSameWord(word, other)))

export const insarennesReader: SchoolReader = ({
  title: rawTitle,
  location,
  description,
  start,
  end,
}: FetcherCalendarEvent): Reading => {
  const title = squeeze(rawTitle.replace(/^(?:[\s#*&_\u26a0]|\ufe0f)+|\*/g, ""))
  const words = squeeze(fold(title).replace(/[^a-z0-9/&+]+/g, " "))
  const found = readDescription(description)
  const type = readType(words, found)
  const { name, notes } = words.startsWith("pas de ")
    ? { name: title, notes: [] }
    : cleanTitle(
        title,
        found,
        (end.getTime() - start.getTime()) / 60_000,
        type === EventType.EXAM,
      )
  const fullName = expandCode(name, found.modules)

  const shown = courseWords(fullName ?? name)
  return {
    title: fullName ?? name.replace(/^\p{Ll}/u, (first) => first.toUpperCase()),
    location: readLocation(location),
    // The staff of a meeting or of an exam: the school calls them "Enseignant(s)".
    teachers: found.teachers,
    type,
    labels: readLabels(words, location, type),
    groups: found.groups,
    notes: unique([
      ...notes,
      ...found.modules
        .filter((module) => !saysCourse(shown, courseWords(module)))
        .map((module) => (module.length === 50 ? `${module}…` : module)),
      ...found.notes.filter((...line) => !isAboutStudents(...line)),
    ]),
  }
}
