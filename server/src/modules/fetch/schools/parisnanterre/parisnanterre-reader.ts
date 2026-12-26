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
 * Two formats. The main ADE writes groups, courses and teachers as a list
 * without labels. The timetable of the IUT writes "MATIERE :", "PROF :",
 * "DUREE :" and "COMMENTAIRE :".
 */

/** "DUPONT Marie", "DE LA TOUR Jean Paul", "DUPONT - MARTIN Marie". */
const PERSON = new RegExp(
  `^[${CAPITALS}][${CAPITALS}'’-]+(?: (?:- )?[${CAPITALS}][${CAPITALS}'’-]*)* ` +
    `(?:[${CAPITALS}][${SMALLS}]+|[${CAPITALS}]\\.)` +
    `(?:[ -][${CAPITALS}]?[${SMALLS}]+)*$`,
)
/** "Marie DUPONT". */
const FIRST_NAME_FIRST = new RegExp(
  `^([${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)?) ` +
    `([${CAPITALS}]{4,})$`,
)
const MIXED_PERSON = /^[A-Z][a-z]+ [A-Z][a-z]+$/
/** "SEGMI VAC - DUPONT Marie": hired by the hour by this faculty. */
const EMPLOYER =
  /^(?:SPSE|DSP|PHILLIA|SEGMI|STAPS|SSA|LCE|SUFOM) (?:VAC|ENS)(?: ?- ?| |$)/
const CONTRACT = /(?: S\d)? \(VAC [^)]*\)$/i
const NOT_A_SURNAME =
  /^(?:EC|UE|CM[ABC]?|TD|TP|CC|DU|DL\d?|DS|DST|DFX[A-Z]?|DUCLA|ALSOC|AOD|APSA|EPS|LAP|LSF|GYM|DANSE|JUDO|LUTTE|NATATION|JB|MASTER|LICENCES?|ANGLAIS|ESPAGNOL|ALLEMAND|ITALIEN|RUSSE|CHINOIS|OG\d?|AES|HAA|NSC|ODP|TCC|TER|PIX|SPO|SPSE|SEGMI|STAPS|SSA|MI|MEEF|MIAGE|MIASHS|CRFPA|RATTRAPAGE|REPORT|EXAMENS?|EVALUATION|SEANCE|SALLE|AMPHI|DATE|COMPL|GROUPES?|OPTIONS?|PARCOURS|SPORTS?|STAGES?|PROJETS?|AU|[LM])(?=[ -]|$)/

/** What the planners write for themselves: rooms to book, seats, codes. */
const NOISE =
  /^(?:Pilotage [LM] SPSE|(?:\d+ - )?Gest\. .{1,8} - E\d+|SPSE L\d .*|Demande de salle.*|Salle plus grande.*|AMPHI \S+ SVP|Amphi .* ne pas toucher|V[ée]rifier les deux .*|Ens\. compl[ée]mentaires|EC compl[ée]mentaires|COMPL|(?:EC )?aux? choix|EC transver\.?|\d\d\/\d\d|Effectif ?: ?\d+|\d+ ?pl|A r[ée]partir .*|S\d(?: \/ S\d)?|Semestre \d)$|\b\d+ ?pl\b(?! \/)|\bmaladie\b/i

const GROUP = new RegExp(
  `^(?:${[
    "[LM][1-3](?:R|TD|ANG|DFX|DPB|DBP|H|\\b|_)",
    "DL ?[1-3]",
    "Licence [1-3]",
    "Master [12]",
    "MASTER ",
    "LAP[ _]",
    "Huma-Drt",
    "[A-R][1-3] \\((?:niveau|anglais)",
    "TD ?[A-Z0-9]{1,3}(?:\\b|$)",
    "G\\d\\d(?:\\b|$)",
    "(?:GROUPE|Groupe)(?: TD)? ?[A-Z]?\\d?(?: [AB])?$",
    "OG\\d",
    "AES ?\\d - G",
    "AES ?\\d$",
    "ANGLAIS GR\\d",
    "(?:ANGLAIS|ESPAGNOL)-[A-Z]",
    "DFX[A-Z] ",
    "CM[ABC](?:$|\\b)",
    "PARCOURS ",
  ].join("|")})`,
)
/** Written after a group: "TD03 report du 11/11". */
const REMARK =
  /rattrap|report|annul|f[ée]ri[ée]|s[ée]ance|salle|absen|confirmer|examen|partiel|\bpl\b|distanciel|visio|\d\/\d\d/i
/** Same length of a course in the list, once for each of its groups. */
const COURSE_AND_GROUP = /^(.{4,}?)[ -]+(TD ?(?:\d{1,2}|[A-R]))$/
/** "CMB - Drt Admin 2 S4", "DPA S5 (CM+TD)": the course of one cohort. */
const COHORT_COURSE = /^(.{3,}) S(?:[1-9]|10)(?: TD)?(?: \((?:CM|TD)[^)]*\))?$/i
const COHORT = /^(?:L[1-3] )?CM[ABC](?:\/CM[ABC])?(?: \(?0\d\)?)?(?= ?-)/

// The tutorials of the law faculty have a code instead of a name:
// "S5. L3DPA_G03B". The lectures of the same groups give the names.
const LAW_COURSES: Record<string, string> = {
  ANG: "Anglais",
  DBP: "Droit des biens publics",
  DIP: "Droit international public",
  DIPr: "Droit international privé",
  DPA: "Droit public des affaires",
  DPB: "Droit des biens publics",
  DUE: "Droit de l'Union européenne approfondi",
  FIN: "Droit du financement des entreprises",
  FIS: "Droit fiscal",
  LBF: "Libertés fondamentales 1",
  PCV: "Procédure civile : droit commun",
  PEN: "Procédure pénale",
  RGO: "Régime général et preuve de l'obligation",
  SOC: "Droit des sociétés",
  TRA: "Droit du travail - Rel. collectives",
  TRV: "Droit du travail - Rel. individuelles",
}
/** Short names of the first two years, after the code of the group. */
const LAW_NAMES: Record<string, string> = {
  Admin: "Droit administratif",
  "Droit Admin": "Droit administratif",
  Civil: "Droit civil",
  "Droit Civil : Resp": "Droit civil : responsabilité",
  "Droit Civ. Contrats": "Droit civil des contrats",
  Constit: "Droit constitutionnel",
  PEN: "Droit pénal",
}

/** "S5. ", "1S5 - ", "1S.8 ". */
const SEMESTER = /^1?S(?:(?:[1-9]|10)(?:\. ?| - )|\.(?:[1-9]|10) )(?=[A-Z])/
const HALF = / ([1-3]\/[23])(?= |$)/
const LAW_CODE = /^L3([A-Z][A-Za-z]{2,3})_+(.+)$/
const LAW_TUTORIAL = /^L[1-3]TD_+(.+)$/
const MASTER_TUTORIAL = /^M1TD_(\w+(?: \+ [A-Z]\w*)*)(?: ?[-|(] ?| )(.+)$/
const LEAD_COHORT =
  /^(CM[ABC](?: ?[/+] ?(?:CM)?[ABC])*(?: \([\d+]+\)| 0\d)?) (?:\(TD\) )?/
const TAIL_KIND =
  /(?:[ -]*\(?\b| ?(?<=\d))(CM ?\+ ?TD|(?:CM|TD|TP)s?(?: ?(?:\(?\d{1,2}\)?|[A-R]\d?(?:[A-R]?\d)?))?(?:(?: et |\/| ?\+ ?)(?:TD ?)?[A-R\d]\d?)?)\)?$/
const TAIL_GROUP = / (Groupe [A-R])$/
const LEAD_GROUP = /^(G\d\d) - /

interface Title {
  name: string
  groups: string[]
  notes: string[]
}

const splitGroups = (text: string) =>
  (text.includes("(") ? [text] : text.split(/ ?\+ ?|-(?=GX?\d|CPh\d)/)).map(
    (group) => group.replace(/_/g, " "),
  )

/** "A05 - Constit", "B06_PEN", "CXA03 Contract Law": the group, the name. */
const splitTutorial = (text: string): [string, string] | null => {
  const match =
    /^(\S+(?: \([^)]*\))?) ?[ -][ _]*-? ?(?=[A-Z])([^_]{3,})$/.exec(text) ??
    /^([A-Za-z]+\d+)[-_](\D{3,})$/.exec(text) ??
    /^(\S+) - ?_(PIX)$/.exec(text)
  return match && [match[1], match[2]]
}

const readLawTitle = (title: string): Title | null => {
  const code = LAW_CODE.exec(title)
  if (code && code[1] in LAW_COURSES) {
    const [group] = code[2].split(" - ")
    return {
      name: LAW_COURSES[code[1]],
      groups: splitGroups(group),
      notes: [],
    }
  }
  const tutorial = LAW_TUTORIAL.exec(title)
  const parts = tutorial && splitTutorial(tutorial[1])
  if (parts) {
    return {
      name: parts[1],
      groups: splitGroups(parts[0]),
      notes: [],
    }
  }
  const master = MASTER_TUTORIAL.exec(title)
  return (
    master && {
      name: master[2],
      groups: master[1].split(" + ").map((group) => `M1 ${group}`),
      notes: [],
    }
  )
}

const readTitle = (written: string): Title => {
  const groups: string[] = []
  const notes: string[] = []
  let name = written.replace(SEMESTER, "")
  const half = HALF.exec(name)
  if (half) {
    name = name.replace(HALF, "")
    notes.push(`Partie ${half[1]}`)
  }
  const law = readLawTitle(name)
  if (law) {
    name = law.name
    groups.push(...law.groups)
  } else {
    const cohort = LEAD_COHORT.exec(name)
    if (cohort) {
      name = name.slice(cohort[0].length)
      groups.push(cohort[1])
    }
    const lead = LEAD_GROUP.exec(name)
    if (lead) {
      name = name.slice(lead[0].length)
      groups.push(lead[1])
    }
    const tail = TAIL_KIND.exec(name) ?? TAIL_GROUP.exec(name)
    if (tail && tail.index > 2) {
      name = name.slice(0, tail.index)
      if (/^(?:CM|TD|TP|Groupe) ?\(?\w/.test(tail[1]))
        groups.push(tail[1].replace(/[()]/g, ""))
    }
    const language = /^(Anglais [ABC]\d)-(G\d+)$/.exec(name)
    if (language) {
      name = language[1]
      groups.push(language[2])
    }
    name = name.replace(/^EC ?\d?(?: -)? (?=[A-ZÉ])/, "")
  }
  name = name
    .replace(/\bDrt\b/g, "Droit")
    .replace(/\bdrt\b/g, "droit")
    .replace(/^[\s_-]+|[\s_-]+$/g, "")
  if (law || LEAD_COHORT.test(written.replace(SEMESTER, "")))
    name = LAW_NAMES[name] ?? name
  return name.length > 2
    ? { name, groups, notes }
    : { name: written, groups: [], notes: [] }
}

const COURSE_CODE =
  /^(?:AES ?\d ?- ?|UE\d+ ?|Ens\. ?|Fond(?:\.|a\.?)? ?\d? ?-? ?|S\d\.(?:\d - TD)? ?|EC ?\d?\b[ -]*)+/i
const SMALL_WORDS =
  /^(?:de|du|des|d|l|la|le|les|et|en|a|au|aux|cm|td|tp|evaluation|revisions?)$/

/** The words of a course, without its code nor its group, to compare them. */
const wordsOfCourse = (text: string) =>
  fold(text.replace(COURSE_CODE, ""))
    .replace(
      /\b(?:cm|td|tp)s?x?\b ?(?:\d{1,2}\b|\d?[a-r]\b)?(?: ?et ?\d+)?/g,
      " ",
    )
    .replace(/\bue\b/g, "union europeenne")
    .replace(/\bdrt\b/g, "droit")
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !SMALL_WORDS.test(word))

/** "socio" and "sociologie". */
const isSameWord = (one: string, other: string) =>
  one === other ||
  (Math.min(one.length, other.length) > 2 &&
    !/\d/.test(one) &&
    (one.startsWith(other) || other.startsWith(one)))

/** "Fond - Socio de l'éducation" says "Sociologie de l'éducation" again. */
const isShortened = (line: string[], course: string[]) => {
  let at = 0
  for (const word of line) {
    while (at < course.length && !isSameWord(word, course[at])) at++
    if (at++ === course.length) return false
  }
  return line.length > 0
}

const isSameCourse = (line: string, courses: string[][]) => {
  const words = wordsOfCourse(line)
  const key = words.join("")
  return courses.some((course) => {
    const other = course.join("")
    return (
      key === other ||
      (key.length > 5 && other.startsWith(key)) ||
      (other.length > 8 && key.startsWith(other)) ||
      isShortened(words, course)
    )
  })
}

const isPerson = (name: string, isTeacher: boolean) =>
  (PERSON.test(name) && !NOT_A_SURNAME.test(name)) ||
  (isTeacher && MIXED_PERSON.test(name))

/** "DL1 DROIT / HIST -> 31": the number of students. */
const cleanGroup = (text: string) =>
  squeeze(
    text
      .replace(/ ?-> ?\d+$/, "")
      .replace(/ \(V[ée]rifier [^)]*\)$/i, "")
      .replace(/ _ /, " "),
  )

/** "CMC Usage des ressources documentaires", for that same course. */
const isCohortOfCourse = (text: string, courses: string[][]) =>
  /^CM[ABC] [A-Za-z]/.test(text) && isSameCourse(text.slice(4), courses)

interface Description {
  teachers: string[]
  groups: string[]
  notes: string[]
}

/** The courses that the list repeats for several of their groups. */
const repeatedCourses = (lines: string[]) => {
  const names = lines.flatMap((line) => COURSE_AND_GROUP.exec(line)?.[1] ?? [])
  return new Set(names.filter((name, index) => names.indexOf(name) !== index))
}

const readDescription = (lines: string[], courses: string[][]): Description => {
  const repeated = repeatedCourses(lines)
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  for (const line of lines) {
    const text = line.replace(EMPLOYER, "").replace(CONTRACT, "")
    if (!text || NOISE.test(text)) continue
    if (isPerson(text, text !== line)) {
      teachers.push(text)
      continue
    }
    const reversed = FIRST_NAME_FIRST.exec(text)
    if (reversed && !/^(?:Master|Licence)$/.test(reversed[1])) {
      teachers.push(`${reversed[2]} ${reversed[1]}`)
      continue
    }
    const list = !GROUP.test(text) && COURSE_AND_GROUP.exec(text)
    if (list && repeated.has(list[1])) {
      groups.push(list[2])
      if (!isSameCourse(list[1], courses)) notes.push(list[1])
      continue
    }
    const cohort = COHORT.exec(text)
    const isCourse =
      COHORT_COURSE.test(text) &&
      !REMARK.test(text) &&
      !/^[LM][1-3] - S\d$/.test(text)
    if (isCourse) {
      if (cohort) groups.push(cohort[0])
    } else if (isCohortOfCourse(text, courses)) {
      groups.push(text.slice(0, 3))
    } else if (GROUP.test(text) && !REMARK.test(text.replace(/\(.*?\)/g, ""))) {
      groups.push(cleanGroup(text))
    } else if (isSameCourse(text, courses)) {
      const tutorial = /\b(T[DP]) ?(\d{1,2}|\d?[A-R])$/.exec(text)
      if (tutorial) groups.push(`${tutorial[1]} ${tutorial[2]}`)
    } else notes.push(text)
  }
  // "CMB" says nothing more beside "L2 CMB" or "CMB - Drt Classique".
  const cohorts = groups.filter((group) => group.includes("CM"))
  return {
    teachers,
    groups: groups.filter(
      (group) =>
        !group.startsWith("CM") ||
        !cohorts.some((other) => other !== group && other.includes(group)),
    ),
    notes,
  }
}

/** Adds the groups of the title that the description does not write. */
const mergeGroups = (fromTitle: string[], written: string[]) => {
  if (fromTitle.length === 0) return unique(written)
  const compact = (text: string) =>
    fold(text)
      .replace(/[^a-z0-9]/g, "")
      .replace(/^(t[dp]|cm)0/, "$1")
  const known = new Set(
    written.flatMap((group) => [
      compact(group),
      ...group.split(/[_ ]/).map(compact),
    ]),
  )
  // "TD 7 et 8" beside "TD 07" and "TD 08".
  const isKnownPair = (group: string) => {
    const [, one, two] = /^TD ?(\d+) et (\d+)$/.exec(group) ?? []
    return known.has(`td${one}`) && known.has(`td${two}`)
  }
  const added = fromTitle.filter(
    (group) =>
      !known.has(compact(group.replace(/^M1 /, ""))) &&
      !isKnownPair(group) &&
      !written.some((other) => other.startsWith(`${group} `)),
  )
  return unique([...added, ...written])
}

const PLACEHOLDER =
  /cr[ée]ation planning|\bDEMANDE (?:D'AMPHI|DE SALLE)|SALLE EN ATTENTE|Salle à venir/i
const ONLINE = /cours (?:à distance|en ligne)|\bdistanciel\b/i
/** "(38*-V)", "(24*-LINUX-TB-V)", "(30*EAS)": the seats, the equipment. */
const SEATS = / ?\(\d+(?:\/\d+)?\*?(?:EAS)?(-[^)]*)?\)/

const readRoom = (room: string): [string, string] => {
  const [, name, building] = /^(.*?) B[aâ]t\. (.*)$/.exec(room) ?? [
    "",
    room,
    "",
  ]
  const text = name
    .replace(SEATS, (_, equipment: string = "") => {
      const label = /-(Salle [^-]*)/.exec(equipment)
      return label ? ` (${label[1]})` : ""
    })
    .replace(/ ?\((?:LINUX|TB|V)[A-Z-]*\)/, "")
    .replace(/\bAMPHI\b/, "Amphi")
    .replace(/(?<=\S)\(/, " (")
  return [squeeze(text), building]
}

interface Place {
  location: string
  notes: string[]
  labels: ReadingLabel[]
}

const readPlace = (location: string): Place => {
  const written = location.split(",").map(squeeze).filter(Boolean)
  const known = written.filter((room) => !PLACEHOLDER.test(room))
  const buildings = new Map<string, string[]>()
  for (const room of known) {
    const [name, building] = readRoom(room)
    buildings.set(building, [...(buildings.get(building) ?? []), name])
  }
  return {
    location: [...buildings]
      .map(([building, rooms]) =>
        [...rooms, ...(building ? [`bât. ${building}`] : [])].join(", "),
      )
      .join(" / "),
    notes:
      written.length === known.length
        ? []
        : /venir ou à distance/i.test(location)
          ? ["Salle à confirmer, ou à distance"]
          : ["Salle à confirmer"],
    labels: known.some((room) => ONLINE.test(room)) ? ["À distance"] : [],
  }
}

const NOT_AN_EXAM =
  /^(?:Pratique|Pr[ée]pa|M[ée]thodo|Utiliser)|soutenance|toeic|correction|(?<!p)r[ée]vision|consultation|contr[ôo]le de gestion/i
// "Session 2 Examen" alone is a banner over twelve hours.
const EXAM_WEEK = /^Session \d(?: Examens?)?$/i
const EXAM_TITLE =
  /(?:^|[-:] ?)(?:CC|DST|EXAMENS?|Examens?|[EÉ]valuation)(?=\s*(?:[-:"]|$|M\d|ECRIT|ORAL|L\d|S\d))|^(?:EXAMEN|Examen|DST|Galop|Oral|SESSION 2|Session 2|DS)(?![\p{L}\d])| DST$|TD Evaluation$|Contr[ôo]le continu|Concours [Bb]lanc|Oral de fin/u
const EXAM_LINE =
  /^(?:EVALUATION|EXAMEN FINAL.*|pour EXAMEN|Gest\. Exam.*|Examens de fin.*|Evaluation pour le contr[ôo]le continu)$|\d ?pl (?:pour examen|(?:pour le \S+ )?partiel)(?![a-z])/i

const isExam = (title: string, lines: string[]) =>
  !NOT_AN_EXAM.test(title) &&
  !EXAM_WEEK.test(title) &&
  (EXAM_TITLE.test(title) || lines.some((line) => EXAM_LINE.test(line)))

const LAW_TUTORIAL_CODE =
  /^(?:1?S\d+\. ?)?(?:L[1-3]TD_|L3[A-Z][A-Za-z]{2,3}_|M1TD_)/
const NOT_A_LESSON =
  /conf[ée]rence|r[ée]union|rentr[ée]e|accueil|journ[ée]e|(?<!p)r[ée]vision|pr[ée]sentation|examen/i

/** Fewer than two hundred seats: some tutorials are there too. */
const isBigAmphi = (location: string) => {
  const [first, ...others] = location.match(/amphi/gi) ?? []
  const seats = /\((\d+)/.exec(location)
  return (
    Boolean(first) && others.length === 0 && Number(seats?.[1] ?? 999) > 199
  )
}

/** "Sociologie des organisations - CM" in the list, for the same course. */
const kindOfList = (lines: string[], courses: string[][]) => {
  const kinds = lines.flatMap((line) => {
    const kind = /^.{4,}[ -](CM|TD|TP)$/.exec(line)?.[1]
    return kind && !GROUP.test(line) && isSameCourse(line, courses) ? kind : []
  })
  return unique(kinds).length === 1 ? kinds[0] : ""
}

const LIST_TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}

const readType = (
  title: string,
  location: string,
  lines: string[],
  courses: string[][],
): EventType => {
  if (isExam(title, lines)) return EventType.EXAM
  if (/\bCM ?\d*\b/.test(title)) return EventType.CM
  if (LAW_TUTORIAL_CODE.test(title)) return EventType.TD
  if (/(?:\b|\d)TDs?(?: ?\d+)?\b/.test(title)) return EventType.TD
  if (/\bTP ?\d*\b|Travaux Pratiques/.test(title)) return EventType.TP
  const kind = kindOfList(lines, courses)
  if (kind in LIST_TYPES) return LIST_TYPES[kind]
  if (NOT_A_LESSON.test(title)) return EventType.CLASS
  // Titles with a semester do not follow this: half of these amphitheatres
  // have lectures mixed with tutorials.
  if (isBigAmphi(location) && !SEMESTER.test(title)) return EventType.CM
  // One tutorial group alone in an ordinary room.
  const tutorials = lines.flatMap((line) => /^TD ?\d\d\b/.exec(line) ?? [])
  if (!/amphi/i.test(location) && unique(tutorials).length === 1)
    return EventType.TD
  return EventType.CLASS
}

const readLabels = (title: string): ReadingLabel[] => [
  ...(/\bCM ?\+ ?TD\b/.test(title) ? ["CM-TD" as const] : []),
  ...(/\bsoutenances?\b/i.test(title) ? ["Soutenance" as const] : []),
  ...(/^(?:SESSION 2 \S|rattrapage\b)/i.test(title)
    ? ["Rattrapage" as const]
    : []),
]

const readAde = (title: string, location: string, lines: string[]): Reading => {
  const { name, groups: titleGroups, notes: titleNotes } = readTitle(title)
  const place = readPlace(location)
  const courses = [title.replace(SEMESTER, ""), name].map(wordsOfCourse)
  const { teachers, groups, notes } = readDescription(lines, courses)
  return {
    title: name,
    location: place.location,
    teachers,
    type: readType(title, location, lines, courses),
    labels: [...readLabels(title), ...place.labels],
    groups: mergeGroups(titleGroups, groups),
    canceled: lines.some((line) => /^S[EÉ]ANCE .*\bANNUL/i.test(line)),
    notes: unique([...titleNotes, ...place.notes, ...notes]),
  }
}

const IUT_LINE = /^(?:MATIERE|INTITULE|PROF|DUREE|COMMENTAIRE) :/
const IUT_KIND = /^(.*\S) - (CM|TD|TP|DS|AUTO)$/
const IUT_TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
  DS: EventType.EXAM,
}
const IUT_EXAM = /^(?:DS|EVAL)\d?(?= |$)|^TP\d? (?:EVAL|CONTR[OÔ]LE) /i

const readIut = (title: string, lines: string[]): Reading => {
  const teachers: string[] = []
  const notes: string[] = []
  const comments: string[] = []
  for (const line of lines) {
    const value = line.slice(line.indexOf(":") + 1).trim()
    if (line.startsWith("PROF :")) teachers.push(...value.split(" / "))
    else if (line.startsWith("COMMENTAIRE :")) comments.push(value)
    else if (!IUT_LINE.test(line)) notes.push(line)
  }
  const isOnline = comments.some((text) => /^distanciel/i.test(text))
  const remarks = comments
    .map((text) => text.replace(/^(?:pr[ée]sentiel|distanciel)(?:\. ?|$)/i, ""))
    .filter(Boolean)
  const [, name, kind = ""] = IUT_KIND.exec(title) ?? ["", title]
  const isAlone =
    kind === "AUTO" || remarks.some((text) => /^autonomie$/i.test(text))
  const isDefence = remarks.some((text) => /^soutenances?$/i.test(text))
  const isExtraTime = remarks.some((text) => /tiers[ -]temps/i.test(text))
  return {
    title: name,
    teachers: teachers.map(squeeze).filter(Boolean),
    type: remarks.some((text) => IUT_EXAM.test(text))
      ? EventType.EXAM
      : (IUT_TYPES[kind] ?? EventType.CLASS),
    labels: [
      ...(isOnline ? ["À distance" as const] : []),
      ...(isAlone ? ["En autonomie" as const] : []),
      ...(isDefence ? ["Soutenance" as const] : []),
      ...(isExtraTime ? ["Tiers temps" as const] : []),
    ],
    canceled: remarks.some((text) => / annul[ée]e?$/i.test(text)),
    notes: [...remarks.filter((text) => !/^autonomie$/i.test(text)), ...notes],
  }
}

export const parisnanterreReader: SchoolReader = ({
  title,
  location,
  description,
}: FetcherCalendarEvent) => {
  const lines = linesOf(description)
  const written = squeeze(title)
  return lines.some((line) => line.startsWith("DUREE :"))
    ? readIut(written, lines)
    : readAde(written, location, lines)
}
