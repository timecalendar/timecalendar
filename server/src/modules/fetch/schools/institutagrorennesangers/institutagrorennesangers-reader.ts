import { EventType } from "modules/fetch/models/event.model"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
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
 * Celcat, one fact per line: the name that the planner typed (sometimes), the
 * category, the modules, the room, the staff, then free notes.
 */

const CATEGORY = /^(?:RP|ACT|EDT|OSAE)_[A-Z_ -]+$/
const NOISE = /^(?:Event id: |Cr\S{1,3} : il y a |A d[ée]finir les listes)/
/** The mails about the booking of a room, pasted down to the end. */
const BOOKING = /^=-=-=|^Réservation .*\(.*\d\d-\d\d-\d{4}/

const TYPES: Record<string, EventType> = {
  RP_CM: EventType.CM,
  RP_CM_DIST: EventType.CM,
  RP_TD: EventType.TD,
  RP_TD_DIST: EventType.TD,
  RP_TP: EventType.TP,
  RP_PROJET_TUTORE: EventType.PROJECT,
  RP_EVALUATION: EventType.EXAM,
}
const LABELS: Record<string, ReadingLabel> = {
  RP_CM_DIST: "À distance",
  RP_TD_DIST: "À distance",
  RP_ETUDE_DEMANDEE: "En autonomie",
  RP_SOUTENANCE: "Soutenance",
  EDT_RATTRAPAGES: "Rattrapage",
}
/** What the category says when nobody typed a name. */
const NAMES: Record<string, string> = {
  EDT_VACANCES: "Vacances",
  EDT_JOUR_FERIE: "Jour férié",
  EDT_RATTRAPAGES: "Rattrapages",
  ACT_VIE_ETUDIANTE: "Vie étudiante",
  ACT_REUNION: "Réunion",
  ACT_COLLOQUE: "Colloque",
  "OSAE_JOURNEE_DES ALUMNIS": "Journée des alumnis",
  "OSAE_FORUM_DES METIERS": "Forum des métiers",
  RP_CM: "Cours",
  RP_TD: "Travaux dirigés",
  RP_TP: "Travaux pratiques",
  RP_TUTORAT_APPR: "Tutorat",
}
/** Kinds of class that no tag shows. */
const KINDS: Record<string, string> = {
  RP_VISITE_OR: "Visite",
  RP_VISITE_AS: "Visite",
  RP_VOYAGE_OR: "Voyage",
}
const EXAM_NAME =
  /^\W*(?:examens?|partiels?|ds|qcm|test (?:de )?niveau|(?:oral|toeic) blanc)\b|^session 2\b|\bsession 2$/
const NOT_AN_EXAM =
  /soutenance|prepa|(?<!p)revision|correction|consultation|verifier/
/** "Stage M1 S7 - Bilan carbone - Marie DUPONT": the student is private. */
const DEFENDER = new RegExp(
  `[ -]+[${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)? [${CAPITALS}][${CAPITALS}' -]+$|(?: (?:et )?[${CAPITALS}][${SMALLS}]+ [${CAPITALS}])+$`,
)

const STAFF = new RegExp(
  `^[${CAPITALS}][${CAPITALS}'’. -]+, ?[${CAPITALS}][A-Za-zÀ-ÿŒœ'’. -]*$`,
)
const isStaffLine = (line: string): boolean =>
  line.split(";").every((name) => STAFF.test(name.trim()))

const readStaff = (line: string): string[] =>
  line.split(";").map((teacher) => squeeze(teacher.replace(",", "")))

/** "Marie Dupont" typed alone under a class that has no staff. */
const FULL_NAME = new RegExp(
  `^[${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)? [${CAPITALS}][${SMALLS}]+$`,
)
const SUBJECT =
  /^(?:cours|td|tp|seance|correction|examen|evaluation|test|introduction|presentation|restitutions?|recherches?|demarches?|filiere|groupe|thematique|visite|socio|identite|projets?|soutien|formation|anglais|espagnol|allemand|italien)\b/

/** "Biochimie - AAL-L1-BIOCHIMIE-G03": the module, its code or its group. */
const MODULE = /^(.*\S) ?- (\S[^;]*)$/
const GROUP_CODE =
  /(?:^|[ -])(?:G[A-Z]?|Gr(?:oupe)?|Group|TD|TP) ?-?\d+$|[ -]0\d$|(?:Promo|Quart|Tiers|Demie?)-(?:\d+|[A-H])$|NIVEAU-[A-Z]+$|\bGroupe (?:TP\d+\b|[A-Z]{1,3}$)|^T[DP] Gr ?\d+\b|^apprentis$/i
/** "TD Démarche Stat Sixième-01": the name of the course stands before. */
const GROUP_NAME =
  /(?:^|[ /])((?:Demie?|Tiers|Quart|Sixi[eè]me|Septi[eè]me|Huiti[eè]me|Parcours \d|Niveau|GroupeS|Groupe|Gr(?= ?\d)|G(?=\d))(?![a-zà-ÿ]).*)$/i
/** The field of the modules can hold the class instead. */
const PROGRAMME =
  /^(?:ingénieur|master|bachelor|formation (?:étudiants|sciences)|spécialisation M\d|diplôme d'établissement)(?![a-zà-ÿ])/i

const moduleName = (text: string): string =>
  squeeze(MODULE.exec(text)?.[1] ?? text).replace(
    /^SAME[A-Z]*-(?:M\d-)?S\d+-(?=\S)/,
    "",
  )

const isGroup = (module: string): boolean =>
  GROUP_CODE.test(MODULE.exec(module)?.[2] ?? "")

const isClassCode = (line: string): boolean => /^[LM]\d[A-Z]$/.test(line)

const groupName = (module: string): string => {
  const group = MODULE.exec(module)?.[2] ?? ""
  // "L3A Tiers Promo-01" has no name of a course.
  const name = /^[LM]\d/.test(group) ? undefined : GROUP_NAME.exec(group)?.[1]
  return name?.replace(/^(Gr(?:oupe)? ?(?:TP)?\d+) .*$/i, "$1") ?? group
}

const courseKey = (name: string): string =>
  wordsOf(name)
    .map((word) => word.replace(/s$/, ""))
    .join(" ")

/** One module for each year or programme that follows the class. */
const courseNames = (modules: string[]): string[] => {
  const names = unique(modules.map(moduleName))
  const keys = names.map(courseKey)
  return names.filter(
    (_, index) =>
      keys.indexOf(keys[index]) === index &&
      // "Nutrition 2 Bases moléculaires de l'alimentation" holds a whole name.
      !keys.some(
        (key) =>
          key !== keys[index] &&
          key.split(" ").length > 2 &&
          ` ${keys[index]} `.includes(` ${key} `),
      ),
  )
}

/** "Gestion du pâturage - SIPA-M2-S9-RESSOUR", typed as a name. */
const moduleCodeless = (name: string): string =>
  name.replace(/ - [A-Z]{3,4}-[A-Z0-9-]{4,}$/, "")

const withoutKind = (name: string): string =>
  fold(name).replace(/^(?:ec|cm|td|tp) (?:de )?(?:- )?/, "")

/** "EC SVA - Groupe 3" says it with the short name of the course. */
const withoutCode = (name: string): string =>
  name.replace(/^EC [A-Z]{2,10}(?: \d)? - (?=\S)/, "")

/** "Analyse Stat." for "Analyse statistique de données": nothing new. */
const isShortFor = (short: string, title: string): boolean => {
  const words = wordsOf(title)
  const parts = wordsOf(withoutKind(short))
  return (
    parts.some((part) => /^[a-z]{3}/.test(part)) &&
    parts.every((part) =>
      words.some(
        (word) => word === part || (part.length > 3 && word.startsWith(part)),
      ),
    )
  )
}

/** Characters that the feed lost, "ann\ufffd\ufffde": the title may have them. */
const repair = (text: string, sources: string[]): string => {
  if (!text.includes("\ufffd")) return text
  const whole = new RegExp(
    text
      .split(/\ufffd+/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("[^\ufffd;]{1,2}"),
  )
  const source = sources.find((other) => whole.test(other)) ?? ""
  return (
    whole.exec(source)?.[0] ??
    text
      .replace(/\bIng\ufffd+nieur/g, "Ingénieur")
      .replace(/ \ufffd+tudiant/g, " étudiant")
      .replace(/ann\ufffd+e/g, "année")
  )
}

const cleanLine = (line: string, sources: string[]): string =>
  line
    .split("; ")
    .map((part) => repair(part, sources))
    .join("; ")
    .replace(/â€[™˜]/g, "’")
    .replace(/â€“/g, "–")

/** A long list of rooms is cut in the location, not in the description. */
const isRoomLine = (line: string, location: string): boolean =>
  line === location ||
  (location.length > 20 &&
    location.endsWith("...") &&
    line.startsWith(location.slice(0, -3).trimEnd()))

const readFacts = (lines: string[], location: string) => {
  const index = lines.findIndex((line) => CATEGORY.test(line))
  const [firstLine = ""] = lines
  // Without a category, the name comes first when somebody typed one.
  const start = index === -1 ? 1 : index + 1
  const rest = lines.slice(start).filter((line) => !isRoomLine(line, location))
  const hasModule =
    !isRoomLine(lines[start] ?? "", location) &&
    rest.length > 0 &&
    !isStaffLine(rest[0])
  const modules = hasModule ? (rest.shift() ?? "").split("; ") : []
  const staffIndex = rest.slice(0, 2).findIndex(isStaffLine)
  const teachers =
    staffIndex === -1 ? [] : rest.splice(staffIndex, 1).flatMap(readStaff)
  const [only = ""] = rest
  if (
    /^RP_(?:CM|TD|TP|EVALUATION)$/.test(lines[index] ?? "") &&
    teachers.length === 0 &&
    rest.length === 1 &&
    FULL_NAME.test(only) &&
    !SUBJECT.test(fold(only))
  )
    teachers.push(...rest.splice(0))
  return {
    category: lines[index] ?? "",
    name: index === -1 ? firstLine : lines.slice(0, index).join(" "),
    courses: modules.filter((text) => !PROGRAMME.test(text)),
    programmes: modules.filter((text) => PROGRAMME.test(text)),
    teachers,
    remarks: rest,
    rooms: lines.find((line) => isRoomLine(line, location)) ?? location,
  }
}

const readLines = (title: string, location: string, description: string) => {
  const all = linesOf(description)
  const lines = all
    .map((line) => {
      // The other modules of the same class can have what one of them lost.
      const parts = line.split("; ")
      const isWhole = (part: string) => !part.includes("\ufffd")
      return cleanLine(
        line,
        [location, title, ...parts, ...all].filter(isWhole),
      )
    })
    .filter((line) => !NOISE.test(line))
  const booking = lines.findIndex((line) => BOOKING.test(line))
  return booking === -1 ? lines : lines.slice(0, booking)
}

export const institutagrorennesangersReader: SchoolReader = ({
  title: rawTitle,
  location,
  description,
}) => {
  const { category, name, courses, programmes, teachers, remarks, rooms } =
    readFacts(
      readLines(rawTitle, location, description),
      squeeze(repair(location, linesOf(description))),
    )
  const names = courseNames(courses)
  const course = names.join(" / ")
  const isDefence = /soutenance/i.test(`${category} ${name}`)
  const typed = isDefence ? name.replace(DEFENDER, "") : moduleCodeless(name)
  const isClass = category.startsWith("RP_") && category !== "RP_SOUTENANCE"
  // "Ingénieur Agronome" alone is a class: the first remark names the event.
  const [remark = ""] = course ? [] : remarks
  const title =
    (isClass && names.length === 1 ? course : typed) ||
    (/^(?:EDT|OSAE)_/.test(category) ? NAMES[category] : "") ||
    (category.startsWith("RP_") ? course : "") ||
    (remark.length <= 80 ? remark : "") ||
    NAMES[category] ||
    course ||
    programmes.map(moduleName)[0] ||
    ""
  const words = fold(isClass && !course ? title : name)
  const isExam =
    !isDefence &&
    !NOT_AN_EXAM.test(words) &&
    (TYPES[category] === EventType.EXAM || EXAM_NAME.test(words))
  const label = isDefence ? "Soutenance" : LABELS[category]
  const kind = KINDS[category] ?? ""
  // "EC AGFEA" says what "AGR-L3-AGFEA" does.
  const codes = courses.flatMap((text) =>
    fold(MODULE.exec(text)?.[2] ?? "").split("-"),
  )

  const groups = [
    ...courses.filter((text) => isGroup(text)).map(groupName),
    ...programmes,
  ]

  return {
    ...(title ? { title } : {}),
    location: rooms,
    type: isExam
      ? EventType.EXAM
      : TYPES[category] === EventType.EXAM
        ? EventType.CLASS
        : (TYPES[category] ?? EventType.CLASS),
    labels: label ? [label] : [],
    teachers,
    groups: [
      ...groups,
      // "M1P", the class, under a course that names no group.
      ...(groups.length === 0 ? remarks.filter(isClassCode) : []),
    ],
    notes: [
      ...(fold([name, ...remarks].join(" ")).includes(fold(kind))
        ? []
        : [kind]),
      ...[isShortFor(typed, title) ? "" : typed, ...names, ...remarks]
        .map(withoutCode)
        .filter((note) => {
          const text = withoutKind(note).replace(/(?: - |^)evaluation$/, "")
          return (
            text &&
            text !== withoutKind(title) &&
            !codes.includes(text) &&
            !isClassCode(note)
          )
        }),
    ],
  }
}
