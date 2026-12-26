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
 * Université Paris Cité has two kinds of timetables:
 * - ADE, where the title is "Algorithmique TD04" and the description a bare
 *   list of groups and teachers;
 * - edt-soft (the law faculty), where the title is a whole sentence and the
 *   description has labels ("Intervenant : ", "Mémo : ").
 */

// ------------------------------------------------------------------- edt-soft

const LAW_LINE = /^(?:Intervenant|Mémo) : /m
const LAW_KIND =
  /^(CM|TD|TP|EX|Examen EX|Examen TD|Examen|Réunion TD|Réunion) +(?=[A-Z])/
/** "TD AB01C234_A - Droit des contrats": the kind, the code, the name. */
const LAW_COURSE =
  /^(?:(?:CM|TD|TP|EX|Examen EX|Examen TD|Examen|Réunion TD|Réunion) +)?[A-Z][A-Z\d_]+(?: \d)? - (.+)$/
const LAW_TAIL = / +\(?(CM\/TD|CM|TD)\)?$/
const LAW_BANNER = /^\*{3}.*\*{3}$/
const LAW_EXAM = /\b(?:examen|DST|galop|oraux)\b/i
const LAW_NOT_AN_EXAM = /(?<!p)r[ée]vision|correction|pr[ée]paration/i
const LAW_GROUP = /^(?:\+ ?)?(?:menu|groupe \d)/i
const LAW_MENU = /\((menus? ?[^()]*)/i
/** What the type and the labels already say. */
const LAW_KNOWN =
  /^(?:rattrapage|examen|distanciel|distanciel - rattrapage)(?: ?\(menu[^)]*\)?)?$/i

const isLaw = ({ title, description }: FetcherCalendarEvent): boolean =>
  LAW_LINE.test(description) ||
  (LAW_COURSE.test(description.split("\n", 1)[0] ?? "") &&
    / {2}(?:avec|dans|\[)/.test(title))

const readLawPlace = (location: string): string =>
  location
    .split(" + ")
    .map((room) =>
      squeeze(room)
        .replace(/ (?:Serrure à carte|Ser\.Cart)$/, "")
        .replace("_", " "),
    )
    .join(", ")

const readLawType = (kind: string, tail: string, isExam: boolean) => {
  if (isExam || /^EX$|^Examen/.test(kind)) return EventType.EXAM
  if (kind === "CM" || (!kind && tail === "CM")) return EventType.CM
  if (kind === "TD" || (!kind && tail === "TD")) return EventType.TD
  if (kind === "TP") return EventType.TP
  return undefined
}

const readLaw = (event: FetcherCalendarEvent): Reading => {
  // The feed writes its line ends twice, once as the two letters "\r".
  const lines = linesOf(event.description.replace(/\\r/g, ""))
  const banners = lines.filter((line) => LAW_BANNER.test(line))
  const rest = lines.filter((line) => !LAW_BANNER.test(line))
  const end = rest.findIndex((line) => LAW_LINE.test(line))
  const head = (end === -1 ? rest : rest.slice(0, end)).join(" ")

  const teachers: string[] = []
  const memo: string[] = []
  for (const line of end === -1 ? [] : rest.slice(end)) {
    if (line.startsWith("Intervenant : ")) {
      teachers.push(...line.slice(14).split(" + "))
    } else if (
      /\([^)]*$/.test(memo.slice(-1).join("")) ||
      line.startsWith("BILI")
    ) {
      // The line before goes on.
      memo.push(`${memo.pop() ?? ""} ${line}`)
    } else {
      memo.push(line.replace(/^Mémo : /, ""))
    }
  }

  const courses = head.split(/ \+ ?/).map(squeeze).filter(Boolean)
  const written = courses.map(
    (course) => LAW_COURSE.exec(course)?.[1] ?? course,
  )
  const names = unique(
    written.map((name) => name.replace(LAW_TAIL, "").replace(/_$/, "")),
  )
  const kind = LAW_KIND.exec(head)?.[1] ?? ""
  const tail = LAW_TAIL.exec(written[0] ?? "")?.[1] ?? ""
  const isExam = memo.some(
    (line) => LAW_EXAM.test(line) && !LAW_NOT_AN_EXAM.test(line),
  )

  const groups = memo.flatMap((line) => {
    if (LAW_GROUP.test(line)) return [line]
    const menu = LAW_MENU.exec(line)?.[1]
    return menu ? [menu] : []
  })
  const labels: ReadingLabel[] = []
  if (memo.some((line) => /rattrapage/i.test(line))) labels.push("Rattrapage")
  if (memo.some((line) => /distanciel|en ligne/i.test(line)))
    labels.push("À distance")

  return {
    title: names.join(" / ").replace(LOWER_CASE_WORD, upper),
    location: readLawPlace(event.location),
    teachers,
    type: readLawType(kind, tail, isExam),
    labels,
    groups,
    canceled: banners.some((line) => /ABSENCE|ANNUL/i.test(line)),
    notes: [
      ...memo.filter((line) => !LAW_GROUP.test(line) && !LAW_KNOWN.test(line)),
      ...(kind.startsWith("Réunion") ? ["Réunion"] : []),
    ],
  }
}

// ------------------------------------------------------------------------ ADE

/**
 * "DUPONT MARIE", "LE GOFF ANNE-LISE", "DUPONT M.", "DUPONT Marie",
 * "DUPONT - MARTIN MARIE".
 */
const PERSON = new RegExp(
  `^[${CAPITALS}]['’]?[${CAPITALS}][${CAPITALS}'’-]*n?[${CAPITALS}]*(?: -)?` +
    `(?: (?:[${CAPITALS}][${CAPITALS}'’-]*\\.?|[${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}]?[${SMALLS}]+)*)){1,5}$`,
)
/** A mark that ADE puts before a teacher whose post is temporary. */
const TEMPORARY = /^(?:\*|tmp )\s*/
const SURNAME = new RegExp(`^[${CAPITALS}][${CAPITALS}'’-]{3,}$`)

/** First words of groups, programmes and rooms. */
const NOT_A_SURNAME = new Set(
  (
    "BUT EDT DEASS DFGSO DFASO DFGSP DFASP ISIC DLPC DLPM CUPGE MDEE MIAGE GROUPE GR GRP SERIE PROMO OPTION UFR UE LICENCE MASTER LMR " +
    "TP TD CM TC BI SD AS EPC INFO INFOS MATH MATHS MATHEMATIQUES PHYSIQUE CHIMIE BIOLOGIE ANGLAIS LAS PASS STAPS EM APAS SALLE AMPHI " +
    "CHARGE NON SERVICE RESERVATION RESERVATIONS AUTRE EXAMEN EXAMENS RATTRAPAGE JURY REUNION FORMATION ATELIER SOUTENANCE SOUTENANCES"
  ).split(" "),
)
/** "CHIM ECP" is a group, "CHIM MARIE" could be a person. */
const CHEMISTRY_GROUP = new RegExp(`^CHIM [${CAPITALS}]{2,4}$`)

const readPerson = (line: string): string | null => {
  const name = line.replace(TEMPORARY, "")
  if (name !== line && SURNAME.test(name)) return name
  if (!PERSON.test(name) || CHEMISTRY_GROUP.test(name)) return null
  const first = fold(name.split(" ", 1)[0] ?? "").toUpperCase()
  return NOT_A_SURNAME.has(first) ? null : name
}

/** "UE4 4A1 Sf TP1 Name", "3A.2 UE2 ED Sf Name": the dental faculty. */
const DENTAL = /^(?:\dA\.?\d ?(UE\d+)|(UE\d+) \dA\d) /

/**
 * "DUPONT M.": a student of a small group. The school writes the first name of
 * its teachers in full, except on the timetable of the dental faculty, which
 * has titles of its own.
 */
const SHORT_NAME = / [A-Z]\.?$/
/** "DUPONT Marie", as some of these students are written too. */
const SMALL_FIRST_NAME = new RegExp(` [${CAPITALS}][${SMALLS}]`)

const keepTeachers = (people: string[], title: string): string[] => {
  if (DENTAL.test(title) || !people.some((name) => SHORT_NAME.test(name)))
    return people
  return people.filter(
    (name) => !SHORT_NAME.test(name) && !SMALL_FIRST_NAME.test(name),
  )
}

/** Copy stamps, sizes of rooms, equipment, posts that nobody holds yet. */
const NOISE =
  /^(?:\d{13}|info_capacite_\d+|\d+ personnes|Capacité \d+|Ordi\. .*|CHARGE DE COURS|NON CONNU|PRCE|DCME)$/
const EXAM_LINE = /^examens?(?:\/jury)?$/i
/** The name of the class, spelled in another way than the title. */
const ACTIVITY = / (?:CMTD|CM|TD|TP)\d\d$/
const TIMETABLE = /\bedt|emploi du temps|^bili/i
/** Lines of capitals that are neither a group nor a teacher for sure. */
const DOUBTFUL = new RegExp(
  `^(?:\\*.*|tmp .*|SERVICE SANITAIRE|RESERVATIONS? PONCTUELLES?|AUTRE RESERVATION|(?!DLP[CM]$)[${CAPITALS}'’-]{4,})$`,
)

const REMARK = /^(?:Décalage|Attention|Cours (?:décalé|reporté|avancé)) /
const keyOf = (text: string): string =>
  fold(text)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()

interface Description {
  teachers: string[]
  groups: string[]
  notes: string[]
  isExam: boolean
  isCatchUp: boolean
}

const readDescription = (lines: string[], title: string): Description => {
  const titleKey = keyOf(title)
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  let isExam = false
  let isCatchUp = false
  for (const line of lines) {
    if (NOISE.test(line)) continue
    const person = readPerson(line)
    if (EXAM_LINE.test(line)) isExam = true
    else if (/^rattrapage$/i.test(line)) isCatchUp = true
    else if (person) teachers.push(person)
    else if (DOUBTFUL.test(line) || REMARK.test(line)) notes.push(line)
    else if (
      keyOf(line) !== titleKey &&
      (!ACTIVITY.test(line) || TIMETABLE.test(line))
    )
      groups.push(line)
  }
  return {
    teachers: keepTeachers(teachers, title),
    groups,
    notes,
    isExam,
    isCatchUp,
  }
}

/** The series of students, then the kinds of classes: "Sab SE", "CM1 & CM2". */
const DENTAL_KINDS = /^(?:(?:S[a-h]{1,8}|CM|TP|ED|SE)\d* (?:& )?){1,3}(?=\S)/

const KIND =
  /(?<![\p{L}\d.'’])(CM ?[/-] ?TD|CMTD|TP-TD|CM|TDM?|TP|ED(?=\d| \p{L}{3}))(?=[\d_.]|(?![\p{L}'’]))/u
const DENTAL_KIND = / (CM|TP|ED)(?=[\d ])/
/** "Négociation Groupe BI.2TP.2": TP names the group. */
const KIND_OF_GROUP = /Groupe (?:- )?[A-Z]{1,4}[ .]?\d(?:[ .]?TP[. ]?\d)?/i

const readKind = (title: string): string =>
  (DENTAL.test(title)
    ? DENTAL_KIND.exec(title)
    : KIND.exec(title.replace(KIND_OF_GROUP, " "))
  )?.[1]?.replace(/ /g, "") ?? ""

/** "GROUPE ISIC G", "GROUPE A/ XY" (XY: a teacher), "Groupe BI.2TP.2". */
const COHORT_TAIL =
  /[ -]+GROU(?:PE|EP) +(?:- |ISIC +)?([A-Z\d]|[A-Z]{1,4}[ .]?\d(?:[ .]?TP[. ]?\d)?)(?: ?\/ ?[A-Z]{2,3})?$/i
/** "TD01, TD02 et TD05". */
const KIND_LIST_TAIL =
  /[ -]+(T[DP]\d{1,2}(?:(?:, ?| et | & | à | ?\+ ?)(?:T[DP])?\d{1,2})+)$/
const KIND_TAIL =
  /[ _-]+(CM ?[/-] ?TD|CMTD|CM|TDM?|TP)((?:[ _.]?(?:gpe|GR) ?[A-Z\d]?)?(?:[ _.]?\d{1,2}(?:[-_.]\d?[A-Z]?)?)?)$/i
/** A first word without a capital, once what came before it is gone. */
const LOWER_CASE_WORD = /^\p{Ll}(?=\p{Ll}+(?: |$))/u
const ONLINE = /(?<!\p{L})(?:zoom|visio|distanciel)(?!\p{L})/iu
const ONLINE_TAIL =
  /[ _]*[-/(]? ?(?<!\p{L})(?:en )?(?:ZOOM|DISTANCIEL|visio)\)?$/iu
const JUNK_TAIL = /[\s*~_+/:-]+$/
/** "TD2 / S4 /ND", "TD1 / S3 VM": the semester and the initials. */
const SEMESTER_TAIL =
  /([ -]+(?:CM|TD|TP)(?: ?\d)?)(?: [A-Z]{2,3})? ?\/ ?(?:[A-Z]{2,3} ?\/ ?)?S\d(?: ?[/-]? ?[A-Z]{2,3})?$/
const PLAIN_SEMESTER_TAIL = / \/ ?S\d(?: ?\/ ?[A-Z]{2,3})?$/
const GROUP_TAIL = /[ -]+(G ?\d(?:\.\d)?(?:-G\d)?)$/
const GROUPS_TAIL = / \((menus? [^()]*|[A-Z]\d-G\d+ [A-Z-]+)\)$/
const LEAD_KIND = /^(?:CM|TD|TP|ED) ?\d* (?=\p{L}{4})/u
const LEAD_TEST = /^(?:DST?|EXAMENS?|CC) ?(?:- )?(?=[\p{L}\d]{2})/u
const TAIL_TEST =
  /(?:[ _]-[ -]*|[ _]+)(?:EXAMS?|EXAMENS?|DST?|(CC ?\d?)|Rattrapages?)$/i
const THIRD_TIME = /(?: -)? 1\/3 temps$| -? ?temps major[ée]$/i
const ORAL_TAIL = /( TD\d\d) COLLE$/

const NOT_AN_EXAM =
  /(?<!p)r[ée]vision|pr[ée]pa|consult|correction|pr[ée]sentation DST|(?<!\p{L})soutenances?(?!\p{L})/iu
/** A test with no name of a course: "CC BUT 1 FI", "Rattrapage DST". */
const BARE_TEST = /^(?:Rattrapage )?(?:CC|DST?)(?: BUT .*)?$/
const MAX_BARE_TEST = 6 * 3600 * 1000
/** "DFASO1 EXAMENS PREMIÈRE SESSION" is a banner over ten hours. */
const EXAM_WEEK = /^DF[AG]S[A-Z]\d?(?!.*CSCT)/
const EXAMS = [
  /(?<!\p{L})(?:exams?|examens?|partiel|midterm)(?!\p{L})/iu,
  /^DST? |- DST?(?= |$)| DST(?: \/ ?S\d|$)|\(DST\)|^Rattrapage DST?(?: |$)/,
  /^CC(?: BUT|$)| C[Cc] ?\d?(?:[ -]*| -? ?\d+ [eé]tudiants)$|- CC /,
  /- QCM|QCM$|^rattrapage QCM|EVAL (?:ECRIT|ORAL)|- Oral$/,
  /^Eval(?:uation individuelle)?(?!\p{L})| Evaluation$|temps major[ée]$/iu,
  /(?<!\p{L})CSCT(?!\p{L})/u,
]

const isExam = (title: string, marked: boolean): boolean => {
  if (EXAM_WEEK.test(title) || NOT_AN_EXAM.test(title)) return false
  // "UE4 4A1 CM Examen exo-buccal": there an exam is about a patient.
  if (DENTAL.test(title)) return / CSCT /.test(title)
  return marked || EXAMS.some((pattern) => pattern.test(title))
}

const PROJECT =
  /(?<!\p{L})SA[EÉ](?!\p{L})|^projets?(?!\p{L})(?! personnel)|^PPD(?!\p{L})/iu

/** A long test without the name of a course says when a period of tests is. */
const isBanner = ({ title, start, end }: FetcherCalendarEvent) =>
  BARE_TEST.test(title.trim()) &&
  end.getTime() - start.getTime() > MAX_BARE_TEST

const readType = (title: string, marked: boolean): EventType | undefined => {
  if (isExam(title, marked)) return EventType.EXAM
  const kind = readKind(title)
  if (kind === "CM") return EventType.CM
  if (kind === "TP") return EventType.TP
  if (/^(?:TDM?|ED)$/.test(kind)) return EventType.TD
  if (!kind && PROJECT.test(title)) return EventType.PROJECT
  return undefined
}

const readLabels = (title: string, location: string): ReadingLabel[] => {
  const labels: ReadingLabel[] = []
  const kind = readKind(title)
  if (/^CM.*TD$/.test(kind)) labels.push("CM-TD")
  if (kind === "TP-TD") labels.push("TD-TP")
  if (ONLINE.test(title) || /_Zoom|^Zoom|zoom\.us/.test(location))
    labels.push("À distance")
  if (/(?<!pr[ée][- ]?)soutenances?(?! blanche)/i.test(title))
    labels.push("Soutenance")
  if (/(?<!\p{L})COLLE(?!\p{L})|- Oral$/u.test(title)) labels.push("Oral")
  if (/rattrap+age/i.test(title)) labels.push("Rattrapage")
  if (THIRD_TIME.test(title)) labels.push("Tiers temps")
  return labels
}

const upper = (letter: string): string => letter.toUpperCase()

interface Title {
  title: string
  groups: string[]
  notes: string[]
}

const hasName = (title: string): boolean => /\p{L}{3}/u.test(title)

const readDentalTitle = (title: string): Title => {
  const unit = DENTAL.exec(title)
  const rest = title.slice(unit?.[0].length ?? 0)
  const kinds = DENTAL_KINDS.exec(rest)?.[0] ?? ""
  const name = rest
    .slice(kinds.length)
    .replace(/^- /, "")
    .replace(ONLINE_TAIL, "")
  if (!hasName(name)) return { title, groups: [], notes: [] }
  // No tag says "SE".
  const number = /(?:CM|TP|ED|SE)\d+|\bSE\b/.exec(kinds)?.[0]
  return {
    title: name,
    groups: [],
    notes: [[unit?.[1] ?? unit?.[2], number].filter(Boolean).join(" - ")],
  }
}

/** Whether the end of a title is a teacher whom the description gives too. */
const isKnownTeacher = (tail: string, teachers: string[]): boolean => {
  const words = keyOf(tail).split(" ").filter(Boolean)
  return (
    words.some((word) => word.length > 2) &&
    teachers.some((teacher) => {
      const known = keyOf(teacher).split(" ")
      return words.every((word) =>
        known.some((other) =>
          word.length === 1 ? other.startsWith(word) : other === word,
        ),
      )
    })
  )
}

const readTitle = (written: string, teachers: string[]): Title => {
  if (DENTAL.test(written)) return readDentalTitle(written)
  if (EXAM_WEEK.test(written)) return { title: written, groups: [], notes: [] }
  const groups: string[] = []
  let title = written
  /** Takes the end of the title away, unless only a code would be left. */
  const cut = (pattern: RegExp, keep = ""): string[] | null => {
    const found = pattern.exec(title)
    if (!found) return null
    const rest = title.replace(pattern, keep)
    if (!hasName(rest)) return null
    title = rest
    return found
  }

  const notes: string[] = []
  // "Algèbre CC-" is a test: the dash alone hides it.
  cut(JUNK_TAIL)
  cut(THIRD_TIME)
  cut(ORAL_TAIL, "$1")
  cut(ONLINE_TAIL)
  const [teacher = "", name = ""] = /(?: - |_ )([^-].*)$/.exec(title) ?? []
  if (name && isKnownTeacher(name, teachers))
    title = title.slice(0, -teacher.length)
  const list = cut(GROUPS_TAIL)?.[1]
  if (list) groups.push(list)
  cut(SEMESTER_TAIL, "$1")
  cut(PLAIN_SEMESTER_TAIL)
  const test = cut(TAIL_TEST)?.[1]
  if (test && /\d/.test(test)) notes.push(test.toUpperCase())
  // "GROUPE ISIC B TD1": the number of the class can hide the group.
  const cutCohort = () => {
    // "GR B_ Anglais Groupe A": two groups with two classes.
    if (/ GR [A-Z](?![A-Z])/.test(title)) return
    const cohort = cut(COHORT_TAIL)?.[1]
    if (cohort) groups.push(`Groupe ${cohort}`)
  }
  cutCohort()
  const group = cut(GROUP_TAIL)?.[1] ?? cut(KIND_LIST_TAIL)?.[1]
  if (group) groups.push(group)
  const [, kind = "", number = ""] = cut(KIND_TAIL) ?? []
  // A course has one lecture as a rule: "CM01" says nothing more than "CM".
  if (number && !/^CM.*0?1$/i.test(kind + number))
    groups.push(kind.toUpperCase() + number.replace(/^[ _.]/, ""))
  cut(JUNK_TAIL)
  cutCohort()
  if (cut(LEAD_KIND)) cut(/_\d$/)
  cut(LEAD_TEST)
  if (title !== written) title = title.replace(LOWER_CASE_WORD, upper)
  return { title, groups, notes }
}

/** Adds "G3-G4" of the title unless "Groupe 3" and "Groupe 4" are known. */
const mergeGroups = (fromTitle: string[], written: string[]): string[] => {
  if (fromTitle.length === 0) return written
  const compact = (text: string) =>
    fold(text)
      .replace(/^(?:groupe|gr?)[ -]*(?=[a-z]{0,2}[ .]?\d)/, "")
      .replace(/[^a-z\d]/g, "")
  // "BI 2 FI 26-27- Groupe 2" is "G2" too.
  const known = new Set(
    written.flatMap((group) => [
      compact(group),
      compact(group.replace(/^.*(?=groupe )/i, "")),
    ]),
  )
  return [
    ...fromTitle.filter(
      (group) =>
        !known.has(compact(group)) &&
        !group.split("-").every((part) => known.has(compact(part))),
    ),
    ...written,
  ]
}

const FLOOR = /^(?:1er|\d+[eè]me|rdc)$/i

const nameFloor = (floor: string): string => {
  if (floor === "0") return "Rdc"
  if (floor === "1") return "1er"
  return /^\d$/.test(floor) ? `${floor}ème` : floor
}

/**
 * "room_site_seats", "room_floor_site", "room_site (30p)", "room_site-24" or
 * "site - floor - room - letter - seats".
 */
const readRoom = (written: string): [string, string] => {
  const room = written.replace(/ ?\(\d+p\)$/, "")
  if (room.startsWith("Sts Pères - ")) {
    const [site = "", floor = "", ...names] = room.split(/ ?- /)
    const name = names.filter((_, index) => index < 2).join(" ")
    return [`${name} (${nameFloor(floor)})`, site]
  }
  const [name = "", ...parts] = room.split("_").map(squeeze).filter(Boolean)
  let site = ""
  let floor = ""
  for (const part of parts) {
    if (FLOOR.test(part)) floor = part
    else if (/^\d$/.test(part) && site === "Sts Pères") floor = part
    else if (!/^(?:\d+|TP-?)$/.test(part) && !site)
      site = part.replace(/-\d+$/, "")
  }
  return [floor ? `${name} (${nameFloor(floor)})` : name, site]
}

const readPlace = (location: string): string => {
  const sites = new Map<string, string[]>()
  for (const written of location.split(",").map(squeeze).filter(Boolean)) {
    const [name, site] = readRoom(written)
    sites.set(site, unique([...(sites.get(site) ?? []), name]))
  }
  return [...sites]
    .map(([site, rooms]) => [...rooms, ...(site ? [site] : [])].join(", "))
    .join(" / ")
}

const readAde = (event: FetcherCalendarEvent): Reading => {
  // "l?ingenieur": the feed lost the quote, and the first letter of "œuvre".
  const written = squeeze(event.title)
    .replace(/(?<=(?<!\p{L})(?:[dlnsjcm]|qu))\?(?=\p{L})/giu, "'")
    .replace(/(?<!\p{L})\?(?=uvre)/u, "œ")
  const found = readDescription(linesOf(event.description), written)
  const { title, groups, notes } = readTitle(written, found.teachers)
  const type = isBanner(event) ? undefined : readType(written, found.isExam)
  const labels = readLabels(written, event.location)
  return {
    title,
    location: readPlace(event.location),
    teachers: found.teachers,
    type,
    labels: found.isCatchUp ? [...labels, "Rattrapage"] : labels,
    groups: mergeGroups(groups, found.groups),
    notes: [...notes, ...found.notes],
  }
}

export const univparisciteReader: SchoolReader = (event) =>
  isLaw(event) ? readLaw(event) : readAde(event)
