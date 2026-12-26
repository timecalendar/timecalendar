import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import {
  Reading,
  ReadingLabel,
  SchoolReader,
} from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import { fold, linesOf, squeeze, unique } from "modules/fetch/readers/text"

/*
 * ADE prints a free note, then one resource per line: the programmes with their
 * code, the groups, the course with its code, "GD - " and the faculty, the
 * teachers as "DUPONT Marie" and the equipment.
 */

const FACULTY = /^GD - /
const POLYTECH = /^GD - PolyTech$/i
const NOBODY = /^Enseignant\(e\) non communiqu[ée]/
const EQUIPMENT =
  /^(?:Chariot|Classe mobile|Ipad|Cardiofr|Cellules|ActiveForce|Mooky)/i
// "SPCHI1-400 - PO1 Chimie"
const PROGRAMME = /^[A-Z][A-Z0-9]{2,7}-\d{2,3}(?: ?- ?| )(?=\S)/
// "DMEDDRA1 - ECUE Droit des assurances"
const COURSE = /^([A-Z][A-Z0-9]{4,11}) ?- {1,2}(\S.*)$/
// "TD-ECUE Droit des assurances-MD-TD05", "CM-M2 Sport-MD-01"
const TYPED_GROUP =
  /^(CM|TD|TP)-(.+?)(?: ?-? ?MD)? ?- ?(?:GR )?([A-Z]{0,6}\d{0,3}[A-Z0-9]*(?:-(?:CM|TD|TP))?)$/

// Capitals that open a remark or a group, and are never a surname.
const NOT_A_SURNAME =
  /^(?:UE|ECUE|EC|TD|TP|CM|EUR|DU|DIU|BLOC|BUT|IUT|GD|ED|SAE|SAÉ|PC|LAS|PEIP|EXAM|EXAMEN|VISIO|ZOOM|COURS|GALOP|AMPHI|SALLE|STAGE|TT|DS|CC|CT|DR|PR|CASA|AMADEUS|CAMPUS|FERIE|REPORT|GROUPES?|MAM|MASTER|LICENCE|PORTAIL|ATTENTION|SUR|UCA|CHU|ANNULE|ANNULÉ|HYBRIDE|FINAL|PARCOURS|OPTION|MINEURE|PROMO|FULL|QCM)$/
const NOT_A_FIRST_NAME =
  /^(?:Team|Equipe|Groupe|Promo|Partenaire|Salle|Amphi|Visio|Examen|Etudiante?s?)$/

/**
 * Some names went through two encodings, "archÃ©ologie", and others lost a
 * character: "l?Edge", "Mettre en ?uvre".
 */
const repairAccents = (line: string): string =>
  line.includes("http")
    ? line
    : line
        .replace(/Ã([\u00a1-\u00bf])/g, (_: string, letter: string) =>
          String.fromCharCode(letter.charCodeAt(0) + 0x40),
        )
        .replace(/Ã[‰?](?=[a-z])/g, "É")
        .replace(/Ã(?= )/g, "à")
        .replace(/(?<=^| )\?uvre/g, "œuvre")
        .replace(/(?<=(?:^|[ (])[dlDL])\?(?=[A-Za-zÀ-ÿ])/g, "’")

const COHORT_GROUP =
  /-MD(?:-| - )|^(?:SI|MAM?|GB|GEA?|BAT|RO|ROBO|E|ELSE)\d ?A? ?(?:- ?|FIS[EA] )|^PPE[A-Z]{3} /
const GROUP_WORD =
  /\b(?:FISE|FISA|Promo|Promotion|Groupe|COHORTE|Mineure|PEIP|BUT ?\d?|LPE|M2E|MEEF|LAS|DIU|FLE)\b|^(?:PO[12] - |BLOC )|\b(?:TD|TP|CM|GR|Gr|GP)[ _]?[0-9A-Z]{0,2}$|^(?:SI|SP) TP|\bG(?:rp|r|p)?[ .]?\d[A-Z]?\b/
/** A remark can end like a group: "syndrome pyramidal TD2". */
const isGroup = (line: string) =>
  COHORT_GROUP.test(line) || (GROUP_WORD.test(line) && !/^[a-zß-ÿ]/.test(line))
const REMARK =
  /\[\/?url|https?:|report|d[ée]plac|annul|visio|examen|\bTT\b|code|r[ée]union|meeting/i
/** "GB4 FISE TD2 (- DUPONT & MARTIN)": the students who change group. */
const MOVED_STUDENTS = / *\((?:-|[^)]*retir[ée])[^)]*\).*$/
const EXCUSED = /\babs\w* (?:excus|justif)|\bexcus[ée]e?s? pour\b/i

const teacherOf = (line: string): string | null => {
  const text = line.replace(/_/g, " ").replace(/^(?:M\.|Mme|Mr) /, "")
  const name = splitName(text)
  return name &&
    !NOT_A_SURNAME.test(name.surnames[0]) &&
    !name.firstNames.some((word) => NOT_A_FIRST_NAME.test(word))
    ? squeeze(text)
    : null
}

/** The words that announce how many teachers a class has: "(2 enseignants)". */
const TEACHER_COUNT = /(\d+) ?(?:enseignant|intervenant|pers\b)/i
/** Days without a class, where the school lists the students of a year. */
const DAY_OFF = /^(?:vacances|jours? f[ée]ri|entreprise$)/i
/** Exams for a few students, or meetings with them. */
const FOR_SOME_STUDENTS =
  /^tiers[ -]?temps|job dating|recherche alternance|d[ée]l[ée]gu[ée]|activit[ée]s culturelles/i
const RESIT = /rattrapage/i
const ALPHABET_RUN = 6

/** Nobody lists six teachers in a row from A to Z: this is a class roll. */
const withoutRolls = (people: string[]): string[] => {
  const kept: string[] = []
  let run: string[] = []
  const endRun = () => {
    if (run.length < ALPHABET_RUN) kept.push(...run)
    run = []
  }
  for (const person of people) {
    const previous = run[run.length - 1]
    if (previous && fold(previous) > fold(person)) endRun()
    run.push(person)
  }
  endRun()
  return kept
}

/**
 * The school prints the students who have a timetable of their own like the
 * teachers, before them. At Polytech, nine classes with several people out of
 * ten have such students: only the last person is a teacher for sure, or the
 * last two of a class "(2 enseignants)". A forum or a talk has no course, and
 * then nothing tells them apart.
 */
const teachersAmong = (title: string, lines: Lines): string[] => {
  const people = unique(lines.teachers).filter(
    (person) => !lines.movedStudents.includes(person.split(" ")[0]),
  )
  if (DAY_OFF.test(title)) return []
  if (people.length < 2) return people
  if (FOR_SOME_STUDENTS.test(title)) return []
  const last = people.slice(-1)
  if (RESIT.test(title)) return last
  if (lines.isPolytechClass) {
    const count = Number(TEACHER_COUNT.exec(title)?.[1] ?? 1)
    const first = people.length - Math.max(count, 1)
    const remarks = fold(lines.notes.join("\n"))
    return people.filter(
      (person, index) => index >= first || remarks.includes(fold(person)),
    )
  }
  const isPolytechMeeting =
    lines.courses.length === 0 &&
    lines.programmes.some((name) => name.startsWith("Polytech - "))
  if (isPolytechMeeting && people.length > 2 && !/soutenance/i.test(title))
    return []
  const teachers = withoutRolls(people)
  return lines.courses.length > 0 ? unique([...teachers, ...last]) : teachers
}

const wordsOf = (text: string): string[] =>
  fold(text)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

const cleanCourse = (name: string): string =>
  squeeze(
    name
      .replace(/^(?:RES - |SAE - )?(?:(?:ECUE|UE)\b(?! *\d) *)*/, "")
      .replace(/(?<=[a-zà-ÿ\d])(?: -)? (?:CM|TD|TP)$/, ""),
  )

interface Lines {
  notes: string[]
  programmes: string[]
  groups: string[]
  courses: string[]
  teachers: string[]
  /** The types of the groups made for one course, not for a programme. */
  types: string[]
  /** The surnames of "GB4 FISE TD2 (- DUPONT & MARTIN)". */
  movedStudents: string[]
  isPolytechClass: boolean
}

const readTypedGroup = (line: string, lines: Lines): boolean => {
  const group = TYPED_GROUP.exec(line)
  if (!group) return false
  const [, type, name, number] = group
  const isOfCourse = /^(?:ECUE|UE)\b/.test(name)
  if (isOfCourse) lines.types.push(type)
  lines.groups.push(
    isOfCourse
      ? /^(?:CM|TD|TP)/.test(number)
        ? number
        : `${type} ${number}`
      : `${name} ${number}`,
  )
  return true
}

const readCourse = (line: string, lines: Lines): boolean => {
  const course = COURSE.exec(line)
  if (!course || line.startsWith("ZOOM")) return false
  const [, code, name] = course
  if (!/\d/.test(code) && !/^(?:ECUE|UE)\b/.test(name)) return false
  if (/^(?:Groupe|Promo|TD GR)/.test(name)) lines.groups.push(name)
  else lines.courses.push(cleanCourse(name))
  return true
}

const readLines = (description: string): Lines => {
  const lines: Lines = {
    notes: [],
    programmes: [],
    groups: [],
    courses: [],
    teachers: [],
    types: [],
    movedStudents: [],
    isPolytechClass: false,
  }
  // The free note comes first: after one resource, the rest are resources.
  let isResource = false
  for (const text of linesOf(description)) {
    const line = repairAccents(text)
    const teacher = teacherOf(line)
    if (POLYTECH.test(line)) lines.isPolytechClass = true
    if (FACULTY.test(line) || NOBODY.test(line)) isResource = true
    else if (PROGRAMME.test(line)) {
      lines.programmes.push(line.replace(PROGRAMME, ""))
      isResource = true
    } else if (readCourse(line, lines) || readTypedGroup(line, lines))
      isResource = true
    else if (teacher) {
      lines.teachers.push(teacher)
      isResource = true
    } else if (
      (isResource || isGroup(line)) &&
      !REMARK.test(line) &&
      !EQUIPMENT.test(line)
    ) {
      const moved = MOVED_STUDENTS.exec(line)?.[0] ?? ""
      lines.movedStudents.push(...(moved.match(/[A-ZÀ-Þ-]{3,}/g) ?? []))
      lines.groups.push(line.replace(MOVED_STUDENTS, ""))
      isResource = true
    } else if (!EQUIPMENT.test(line) && !EXCUSED.test(line))
      lines.notes.push(line)
  }
  return lines
}

// CCI is the "contrôle continu intégral" of the sciences.
const EXAM_WORD =
  /\bexam(?:en|ens|s)?\b|\bpartiels?\b|contr[oô]les? (?:continus?|termina(?:l|ux)|fina(?:l|ux))|\bgall?ops? d['’]essai|devoirs? (?:surveill|sur table)|\bQCM\b|[ée]preuves? (?:[ée]crite|orale|terminale|finale)/i
const EXAM_CODE =
  /(?:^|[ _-])(?:DST?|CC|CT|EvC|ECOS|ECN)(?:[ _-]?\d)?(?=$|[ _:,-])|^CCI ?-? ?UE/
const NOT_AN_EXAM =
  /toeic|global exam|annul|entra[iî]nement|formatif|m[ée]thodo\w* des|(?:car|apr[eè]s|avant|du|pour|(?<!p)r[ée]visions?|pr[ée]pa\w*|correction|consultation)[^\n]{0,14} (?:exam|partiel|galop|DS|soutenance)|examen (?:clinique|psychologique)|(?:ECUE|UE) (?:exam|soutenance|partiel)|techniques? d['’]examen|et soutenance|temps partiel/i
const EXAM_NOTE =
  /^(?:attention )?(?:exam(?:en|ens)?\b|DS\b|CC\b(?! ?:)|galop|contr[oô]le continu|partiel\b|[ée]valuation orale)/i

const isExamTitle = (title: string) =>
  (EXAM_WORD.test(title) || EXAM_CODE.test(title)) && !NOT_AN_EXAM.test(title)

const isDefence = (title: string, notes: string[]) =>
  (/soutenances?(?![a-z])/i.test(title) && !NOT_AN_EXAM.test(title)) ||
  notes.some((note) => /^(?:attention )?soutenances?\b/i.test(note))

const isExam = (title: string, notes: string[]) =>
  isExamTitle(title.replace(/_/g, " ")) ||
  notes.some((note) => EXAM_NOTE.test(note) && !NOT_AN_EXAM.test(note))

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}
const MIXED: Record<string, ReadingLabel> = {
  "CM/TD": "CM-TD",
  "TD/CM": "CM-TD",
  "CM/TP": "CM-TP",
  "TP/CM": "CM-TP",
  "TD/TP": "TD-TP",
  "TP/TD": "TD-TP",
}
// "TD - ", "G2TD-", "TDG3 - ", "R304_TP_"
const TYPE =
  /(?:^|[ _\-/)]|\d[A-C]?)((?:CM|TD|TP)(?:\/(?:CM|TD|TP))?)(?=(?:G?\d{0,2}[A-Ca-c]?)(?:$|[ _\-.:/]))/

/** What fills the timetable of a student and is not a class. */
const NOT_A_CLASS =
  /^(?:temps|stage|vacances|pause|travail personnel|mobilit[ée]|for - |creates -|auto-app)|entreprise(?: |_|$)(?!\d)|vacances|pause p[ée]d/i

const isClass = (title: string) => TYPE.test(title) || !NOT_A_CLASS.test(title)

const readType = (
  title: string,
  { notes, types }: Lines,
): { type?: EventType; labels: ReadingLabel[] } => {
  const isADefence = isDefence(title, notes)
  const labels: ReadingLabel[] = [
    ...(isADefence ? ["Soutenance" as const] : []),
    ...(/rattrapage|(?:seconde|2nde) chance/i.test(title)
      ? ["Rattrapage" as const]
      : []),
  ]
  if (!isADefence && isExam(title, notes))
    return {
      type: EventType.EXAM,
      labels: [
        ...labels,
        ...(/(?<![a-zà-ÿ]|langage )(?:oral|oraux)(?![a-zà-ÿ])/i.test(title)
          ? ["Oral" as const]
          : []),
        ...(/^tiers[ -]temps/i.test(title) ? ["Tiers temps" as const] : []),
      ],
    }
  if (isADefence && /projets?(?![a-z])|^SA[ÉE] ?\d/i.test(title))
    return { type: EventType.PROJECT, labels }
  if (/^(?:TP ?\d* )?heures projets?/i.test(title))
    return { type: EventType.PROJECT, labels }
  const type = TYPE.exec(title)?.[1]
  if (type && MIXED[type]) return { labels: [...labels, MIXED[type]] }
  if (type) return { type: TYPES[type], labels }
  const [typeOfGroups, ...others] = unique(types)
  return {
    type:
      typeOfGroups && others.length === 0 && isClass(title)
        ? TYPES[typeOfGroups]
        : undefined,
    labels,
  }
}

// What stands before the name of the course, and what is kept of it.
const HEADS: { pattern: RegExp; keep?: "note" | "group" }[] = [
  // "M1_M2E PE_G1_TD_ECUE_", "M2_MEEF 1D_G1 (L)_LAS - TD - ECUE "
  {
    pattern:
      /^([LM]\d_[^-]{1,30}?)[ _-]+(?:CM|TD|TP)(?:_[A-Z]{2})?[ _-]+(?:ECUE|UE)(?:[ _]|(?=\d))/,
    keep: "group",
  },
  // "M2_M2E_TD_Connaître les élèves"
  {
    pattern: /^([LM]\d_[^-]{1,30}?)_(?:CM|TD|TP)_(?=[A-ZÀ-Þ][a-zß-ÿ])/,
    keep: "group",
  },
  // "R304_TP_", "SAÉ 34_TD1_"
  {
    pattern:
      /^(R\d{3}|SA[ÉE] ?\d{2}) ?_(?: ?(?:CM|TD|TP|NE)[0-9a-zA-C]{0,2} ?_)?/,
    keep: "note",
  },
  {
    pattern: /^(R\d\.(?:[A-Z]{2}\.)?\d{2}|SA[ÉE] ?\d\.\d{2}) - /,
    keep: "note",
  },
  // "CM 513 - UE Troubles du langage"
  {
    pattern:
      /^(?:CM|TD|TP) (\d{1,3}(?:\.\d){1,2}[A-Z]?|\d{2,3}(?= ?- ?UE)) ?- ?/,
    keep: "note",
  },
  {
    pattern:
      /^(?:G\d[A-C]?|\d?[A-C])?(?:CM|TD|TP)(?:\/(?:CM|TD|TP)|_TDA|_Promotion)?(?: ?G?[A-C]?\d{0,2}[A-Ca-c]?(?: ?[A-C]?\/[A-C])?)(?: Alt)?(?:[\s_:-]+|$)/,
  },
  // "TD Groupe TD A - Béton armé", "Mineure GE CM Hydraulique"
  {
    pattern:
      /^(?:CM|TD|TP) ?-? ?([Gg]roupe (?:T[DP] ?)?(?:[A-D](?: & [A-D])?|\d{1,2}|Promotion))\s*-\s*/,
    keep: "group",
  },
  { pattern: /^(Mineure [A-Z]{2,4}) (?:CM|TD|TP) (?:- )?/, keep: "group" },
  { pattern: /^(UE ?\d{1,2})(?![\d./&+])[ :-]*/, keep: "note" },
  // "ECUE TD12 Histoire ancienne"
  { pattern: /^(?:ECUE|UE)\b[_ :-]*(?:(TD\d+) )?/, keep: "group" },
  // "SI3 FISE", "GB4/PB", "E4A"
  {
    pattern:
      /^((?:SI|MAM|GB|GE|BAT ?|BT|RO|MA|E|ELSE|PeiP|PEIP)\d[A-Z]?(?:\/[A-Z]+(?:\d[A-Z]?)?)*(?: FIS[EA](?:(?: et |\/| )FIS[EA])?)?)(?:\s*-\s*|\s+)(?!\d)/,
    keep: "group",
  },
  {
    pattern:
      /^((?:GR )?G[A-CPR]? ?\d{1,2}[A-C]?(?:\/G?\d{1,2})?)(?: FIS[EA])? (?=[A-ZÀ-Þ])/,
    keep: "group",
  },
  // "G01/G02+SI4 FISA G01/G02 Deep learning", "FISA Algorithmique"
  {
    pattern:
      /^((?:(?:(?:SI|MAM|GB|GEA?|BAT|RO)\d|FIS[EA]|G\d{1,2}(?:-?[A-C])?)(?: ?[+/] ?| et | ))+)(?=[A-ZÀ-Þ]?[a-zß-ÿ]{2})/,
    keep: "group",
  },
]
const NUMBERED =
  "(?:CM|TD|TP|G|Gr|GR|GP|Gp|gr|GRPE|GROUPE|Groupe|groupe) {0,2}(?:\\. ?)?\\d{1,2}[A-C]?"
const TAILS = [
  // "- TD-Gr.02", "- CM-Gr.A+B", "- CM"
  /\s*-\s*(?:CM|TD|TP)(?:[- ]?(Gr\.? ?[A-Z0-9+]{1,5}|G\d{1,2}))?$/,
  // "MD-TD05", "GR CM01", "Gr2A-TRAD", "GROUPE02", "G03/4", "GP3 bis"
  new RegExp(
    `[\\s_-]+(?:MD ?-? ?)?((?:GR |Gr )?${NUMBERED}(?:(?: ?(?:et|[-+/&,]) ?| )${NUMBERED})*(?:/\\d{1,2})?(?: bis)?)(?:-(?:TRAD|ALT|Anglais))?$`,
  ),
  // "CM Gr A03", "TD A/B01", "TD NUM"
  /[\s-]+(?:GR )?(?:CM|TD|TP) ((?:Gr )?[A-D](?:\/[A-D])?\d{0,2}|NUM|ART)$/,
  /\s+(Gr\.? [A-D](?: et [A-D])?|GR? ?[A-D])$/,
  /\s*\(((?:GR\d,? ?)+|Groupes? de \d+ [aà] \d+)\)$/,
  /(?:\s*-\s*|\s+)(Promo(?:tion)? enti[èe]re)$/i,
  /-(?:TRAD|ALT)$/,
  /\s+(?:GR )?(?:CM|TD|TP)$/,
  /\s+(TP[A-D])$/,
  /\s+(Gr \d{1,2} [A-Z]{2,4})$/,
  /\s+MD$/,
]
/** "Basket L1 G03 L2 G01": the years and their groups stay together. */
const YEARS_AND_GROUPS = / G\d\d L\d$/
// "SI3 Anglais SI3 FISE"
const LAST_COHORT = /(?: et)? (?:(?:SI|MAM|GB|GE|BAT|RO|MA|E|ELSE)\d )?FIS[EA]$/
// "Droit constitutionnel C05", when a group of the description ends with C05
const LAST_GROUP = / (?:(?:CM|TD) )?(?:Gr )?([A-D]\d\d)$/
const NOT_A_COURSE =
  /^(?:exam|DS|CC|CT|QCM|galop|rattrapage|soutenance|contr[oô]le (?:continu|terminal|final)|(?:partie|s[ée]ance|groupe|promo|suite|bis|fin|autonomie|et)(?![a-zß-ÿ])|&|\+|\()/i

const isCourseName = (name: string) =>
  /^(?!d(?:e|u|es) |d['’]).*[A-Za-zÀ-ÿ]{2}/.test(name) &&
  !NOT_A_COURSE.test(name)

const peelHeads = (title: string) => {
  let name = title
  const kept = { note: [] as string[], group: [] as string[] }
  for (let pass = 0; pass < 2; pass++)
    for (const { pattern, keep } of HEADS) {
      const head = pattern.exec(name)
      const rest = head ? name.slice(head[0].length).trim() : ""
      if (!head || !isCourseName(rest)) continue
      if (keep && head[1]) kept[keep].push(squeeze(head[1].replace(/_/g, " ")))
      name = rest
    }
  return {
    name,
    notes: kept.note.map((note) => (/^\d/.test(note) ? `UE ${note}` : note)),
    groups: kept.group,
  }
}

const peelTails = (title: string, { teachers, groups: known }: Lines) => {
  const group = LAST_GROUP.exec(title)
  let name =
    group && known.some((line) => line.endsWith(group[1]))
      ? title.slice(0, group.index)
      : title
  const groups: string[] = []
  // "- DUPONT" or "_DUPONT", when the description has this teacher.
  const last = /^(.+?)\s*[-_]\s*([A-Z][A-Z -]+)$/.exec(name)
  if (last && teachers.some((teacher) => teacher.startsWith(`${last[2]} `)))
    name = last[1]
  for (let pass = 0; pass < 2; pass++)
    for (const pattern of TAILS) {
      const tail = pattern.exec(name)
      const rest = tail ? name.slice(0, tail.index) : ""
      if (!tail || !isCourseName(rest) || /(?: (?:et|de|à)|[+/&])$/.test(rest))
        continue
      if (YEARS_AND_GROUPS.test(rest)) continue
      if (tail[1]) groups.push(tail[1])
      name = rest
    }
  return { name, groups }
}

/**
 * "Elec. analog. 2" is short for "Électronique analogique 2". A title of whole
 * words is not short for a longer name: what is more there is a semester.
 */
const isShortFor = (title: string, course: string): boolean => {
  const names = wordsOf(course)
  const words = wordsOf(title)
  return (
    course.length > title.length &&
    words.some((word) => word.length > 3) &&
    words.some((word) => !names.includes(word)) &&
    words.every((word) =>
      names.some((name) =>
        /\d/.test(word) ? name === word : name.startsWith(word),
      ),
    )
  )
}

const withoutNumber = (course: string) => course.replace(/^UE ?\d+ /, "")

const EXAM_HEAD =
  /^((?:exam(?:en)?s?|DST?\d?|CCI|CT|CC|galops? d['’]essai))\s*(?:-\s*|(?=(?:ECUE|UE|CM|TD|TP) ))/i
// "TD - UE 20 P.MARTIN G2": only the number tells the course.
const ONLY_A_TEACHER =
  /^(?:(?:Dr|Pr|Mme) )?(?:[A-Z]{1,2}\.? ?)?[A-Z-]{2,}(?: |$)/

/** "SI3 Bases de données SI3 FISE G02": the cohort is already read. */
const withoutCohort = (name: string, groups: string[]): string => {
  if (groups.length === 0) return name
  const rest = name.replace(LAST_COHORT, "")
  const last = / ([A-Z]{2})$/.exec(rest)?.[1]
  const isCohort =
    last !== undefined &&
    groups.some((group) => group.split("/").includes(last))
  const short = isCohort ? rest.slice(0, -3) : rest
  return isCourseName(short) ? short : name
}

const readTitle = (title: string, lines: Lines) => {
  const text = squeeze(repairAccents(title.normalize("NFC")))
  if (!isClass(text)) return { title: text, notes: [], groups: [] }
  const exam = EXAM_HEAD.exec(text)
  const head = peelHeads(exam ? text.slice(exam[0].length) : text)

  const number = head.notes.find((note) => /^UE ?\d/.test(note))
  const numbered = lines.courses.find(
    (course) => number && course.startsWith(`${number} `),
  )
  if (numbered && ONLY_A_TEACHER.test(head.name)) {
    const rest = peelTails(head.name, lines)
    const teachers = wordsOf(lines.teachers.join(" "))
    const isKnown = wordsOf(rest.name).some((word) => teachers.includes(word))
    return {
      title: withoutNumber(numbered),
      notes: isKnown ? head.notes : [...head.notes, rest.name],
      groups: rest.groups,
    }
  }

  // "Anglais/Humanités ECUE Management de projet"
  const tail = peelTails(
    head.name
      .replace(/ ?\((?:en )?autonomie\)/i, "")
      .replace(/(?: ?-)? (?:ECUE|UE) (?!\d)/, " - ")
      .replace(head.groups.length > 0 ? LAST_COHORT : "", ""),
    lines,
  )
  const name =
    lines.courses
      .map(withoutNumber)
      .find((course) => !tail.name || isShortFor(tail.name, course)) ??
    withoutCohort(tail.name, head.groups)
  return {
    title: (exam ? `${exam[1]} - ${name}` : name).replace(/_/g, " "),
    notes: head.notes,
    groups: [...head.groups, ...tail.groups],
  }
}

const numberOf = (group: string): string | undefined =>
  /0*(\d+[a-c]?)$/.exec(group)?.[1]

/** The groups of the title that no line of the description tells. */
const missingGroups = (inTitle: string[], known: string[]): string[] => {
  if (inTitle.length === 0) return []
  const all = known.map((group) => wordsOf(group).join(" "))
  const numbers = all.map(numberOf)
  return inTitle.filter((group) => {
    const text = wordsOf(group).join(" ")
    const number = numberOf(text)
    // "Groupe TD A" beside "TDA - Polytech"
    const letters = /^groupe .*[a-z]/.test(text)
      ? text.slice(7).replace(/ /g, "")
      : text
    return (
      !all.some((name) => name.includes(text)) &&
      !all.some((name) => name.replace(/ /g, "").includes(letters)) &&
      (number === undefined || !numbers.includes(number))
    )
  })
}

/** "M2 INGE Génie logiciel-MD-G07 (FI)" is the group "M2 INGE G07 (FI)". */
const cleanGroup = (group: string, names: string[]): string => {
  if (!/[ -]MD ?-/.test(group)) return group
  const folded = group.toLowerCase()
  const name = names
    .map((text) => ({ at: folded.indexOf(text.toLowerCase()), text }))
    .find(({ at, text }) => at >= 0 && text.length > 7)
  const rest = name
    ? `${group.slice(0, name.at)} ${group.slice(name.at + name.text.length)}`
    : group
  return squeeze(
    rest
      .replace(/^(?:CM|TD|TP) ?- ?|\b(?:CM|TD|TP)-ECUE\b/g, "")
      .replace(/ ?-? ?\bMD ?- ?/, " "),
  )
}

// What a course name says of the students: "Anglais SI FISE S5"
const COHORT_WORD =
  /^(?:(?:cm|td|tp)\d*|fis[ea]|alt|principal|ecc?ue|ue\d*|s\d|(?:si|gb|ge|mam|ro|bat|elsa?e?)\d?)$/

/** The same word, a typing mistake apart: "Architechture". */
const isAlike = (word: string, other: string): boolean =>
  word === other ||
  (word.length > 5 &&
    Math.abs(word.length - other.length) < 2 &&
    word.slice(0, 3) === other.slice(0, 3) &&
    word.slice(-2) === other.slice(-2))

const cleanNote = (note: string): string =>
  squeeze(
    note
      .replace(/\[url="?([^"\]]*)"?\]/g, "$1 ")
      .replace(/\[\/url\]?"?\]?/g, ""),
  )

const CANCELED_NOTE =
  /^(?:cours |CM |TD |TP )?(?:est )?annul[ée](?:e|s|es)?(?![a-zà-ÿ])/i
const CANCELED_TITLE = /^\(?annul[ée]e?s?\)?[\s:-]+|[\s(-]+annul[ée]e?s?\)?$/i

const ROOM_EQUIPMENT =
  /[ /]+(?:VP|SON|ECRAN|VISIO|VIDEO|FLIPBOARD|EIPT|LANSAD)(?:\/(?:VP|SON|ECRAN|VISIO|VIDEO|FLIPBOARD|EIPT|LANSAD))*$/
const REMOTE =
  /^(?:[aà] distance|cours en ligne|\d+\. ?formation [aà] distance)$/i

const readLocation = (location: string) => {
  const places = location.split(",").map(squeeze).filter(Boolean)
  const rooms = places
    .filter((place) => !REMOTE.test(place))
    .map((place) =>
      place
        .replace(ROOM_EQUIPMENT, "")
        .replace(/^\d\d\. ?(?=Salle [aà] attribuer)/i, ""),
    )
  const isRemote = rooms.length < places.length
  const isRoom = (room: string) => !/^salle [aà] attribuer/i.test(room)
  const real = rooms.some(isRoom) ? rooms.filter(isRoom) : rooms
  return {
    isRemote,
    location: [...unique(real), ...(isRemote ? ["À distance"] : [])].join(", "),
  }
}

export const univcotedazurReader: SchoolReader = ({
  title,
  location,
  description,
}: FetcherCalendarEvent): Reading => {
  const lines = readLines(description)
  const place = readLocation(location)
  const isCanceled =
    CANCELED_TITLE.test(title) ||
    lines.notes.some((note) => CANCELED_NOTE.test(note))
  const course = title.replace(CANCELED_TITLE, "")
  const name = readTitle(course, lines)
  const { type, labels } = readType(course, lines)
  const names = [name.title, ...lines.courses.map(withoutNumber)]
  const groups = [
    ...lines.groups.map((group) => cleanGroup(group, names)).filter(Boolean),
    ...lines.programmes,
  ]
  const titleWords = wordsOf(name.title)
  const isSaid = (text: string) =>
    wordsOf(text).every(
      (word) =>
        COHORT_WORD.test(word) ||
        titleWords.some((other) => isAlike(word, other)),
    )
  const courses = lines.courses.filter((text) => !isSaid(withoutNumber(text)))
  // "R305" when the note has "R3.05 - Transmissions"
  const isCodeOfCourse = (code: string) =>
    courses.some((text) =>
      wordsOf(text).join("").startsWith(wordsOf(code).join("")),
    )
  return {
    title: name.title,
    location: place.location,
    teachers: teachersAmong(title, lines),
    type,
    labels: [
      ...labels,
      ...(place.isRemote ? ["À distance" as const] : []),
      ...(/autonomie|^SA[ÉE] ?\d\d_NE_/i.test(title)
        ? ["En autonomie" as const]
        : []),
    ],
    groups: [...groups, ...missingGroups(name.groups, groups)],
    canceled: isCanceled || undefined,
    notes: unique([
      ...name.notes.filter((note) => !isCodeOfCourse(note)),
      ...courses,
      ...lines.notes.map(cleanNote).filter(Boolean),
    ]),
  }
}
