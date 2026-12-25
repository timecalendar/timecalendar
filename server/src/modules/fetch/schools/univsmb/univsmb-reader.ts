import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import {
  Reading,
  ReadingLabel,
  SchoolReader,
} from "modules/fetch/readers/school-reader"
import { CAPITALS, fold, SMALLS, squeeze } from "modules/fetch/readers/text"

/*
 * ADE writes the description in this order: "Name (KIND)", an empty line, one
 * resource per line (groups, the timetable secretary, teachers), empty lines,
 * a remark, then "Name , CODE , S1".
 */

// Words of the names of groups, options, rooms and services, that no name of a
// person has here.
const GROUP_WORDS = new Set(
  (
    "a b c d e f g h td tp cm tpa tpb tpc tda tdb l lp but licence licences lpro master masters m mention metiers double diu du dut prepa prepas concours option options opt promo " +
    "groupe groupes group grp grpe gr annee alternance alternants alt fi fa fisa fise cmi bat ener eit mispi ispi spi svt sv st pc stid qlio gmp geii gaco mmi rt info infocom " +
    "ecole ecoles the bci be em espm es apa staps lettres hist his histoire archeo archeologie droit aes eg spd llce llcer ang anglais esp espagnol ital ita italien all allemand allemands " +
    "chinois japonais arabe portugais fle erasmus module modules specialite specialites pratique theorie valise equipe pec ce international int tourisme management commerce " +
    "finance finances compta comptabilite gestion marketing patrimoine sante las pass meef inspe etudiants etudiant immersion immersions apprentis salle amphi jeu kit milieu mondes " +
    "tutorat departement dept service maintenance radio enseignements activites egalites reunion permanents projet projets stage stages forets monts filles garcons et ou pour sur aux avec sans crfpa crpe capes " +
    "transversal niveau semestre parcours profs prof bibliotheque bu csp mph mde ac aoste ints notariat geo geog geographie sciences socio psycho psy philo math maths physique chimie bio biologie info informatique iut iae polytech fd llsh scem usmb savoie annecy chambery bourget jury conference club pros"
  ).split(" "),
)
const GROUP_CODE =
  /^(?:bat|fisa|fise|eit|cmi|staps|ener|alt|opt|but|psy|lea|edt|info)$/i
const NOBODY =
  /enseignant|surveillant|^personne|intervenant|autonomie|^pas de prof|d[ée]doublement|^equipe|d[ée]finir/i
const NAME_MARK =
  /[\s_-]*(?:\((?:prov|provisoire|surv|tuteur|tutorat|itii)\)|\b(?:temp|tetras|prov)|_temp)\s*$/i
const PARTICLE = /^(?:de|du|des|la|le|da|di|van|von|del|dit|DE|DU|DES|LA|LE)$/
const UPPER = new RegExp(`^(?:[dl]['’])?[${CAPITALS}][${CAPITALS}'’.-]*$`)
const CAPITALIZED = new RegExp(
  `^[${CAPITALS}][${SMALLS}]+(?:[-'’][${CAPITALS}${SMALLS}]+)*$`,
)

const isGroupWord = (word: string) =>
  GROUP_WORDS.has(fold(word).replace(/[.'’]/g, "")) ||
  word.split("-").some((part) => part.length > 1 && GROUP_CODE.test(part))

/**
 * "LAST FIRST" or "LAST First". "First Last" could be a group, so it needs a
 * proof: a mark such as "(prov)", or the line of the secretary just before.
 */
const readTeacher = (line: string, isAfterSecretary: boolean) => {
  if (/\d/.test(line) || line.length > 60 || NOBODY.test(line)) return null
  const mark = NAME_MARK.exec(line)
  const name = squeeze(mark ? line.slice(0, mark.index) : line)
  if (/["(){}/:&+~=]/.test(name)) return null

  const words = name.split(" ")
  if (words.length < 2 || words.length > 7) return null
  const nameWords = words.filter((word) => !PARTICLE.test(word))
  if (nameWords.some(isGroupWord)) return null
  const upper = nameWords.filter((word) => UPPER.test(word)).length
  const capitalized = nameWords.filter(
    (word) => !UPPER.test(word) && CAPITALIZED.test(word),
  ).length
  if (upper + capitalized !== nameWords.length || nameWords.length < 2)
    return null
  if (!nameWords.some((word) => word.length >= 3)) return null
  return upper > 0 || mark || isAfterSecretary ? name : null
}

const readKind = (kind: string): EventType | null => {
  const text = fold(kind)
  if (!text) return null
  if (/^examen|^(?:ct|oraux|concours|certification)$|^evaluation/.test(text))
    return EventType.EXAM
  if (/^cm\b/.test(text)) return EventType.CM
  if (/^td\b/.test(text)) return EventType.TD
  if (/^tp\b/.test(text)) return EventType.TP
  if (text === "projet") return EventType.PROJECT
  return EventType.CLASS
}

const KIND_LABELS: Record<string, ReadingLabel> = {
  "COURS EN AUTONOMIE": "En autonomie",
  SOUTENANCE: "Soutenance",
  ORAUX: "Oral",
  "EXAMEN SESSION 2": "Rattrapage",
  "EXAMEN 2nde CHANCE": "Rattrapage",
}

const LETTER_TYPES: Record<string, EventType> = {
  C: EventType.CM,
  D: EventType.TD,
  P: EventType.TP,
}
const WORD_TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
}

/**
 * "MATH302C2_SPI": the C is for CM. Else the words CM and TD. "TPB" is a group
 * here: one class in ten with this word is a TD.
 */
const readTypeOfTitle = (title: string): EventType | null => {
  const letter = /\b[A-Z]{3,5}\d{2,4}([CDP])\d(?=[_\s]|$)/.exec(title)
  if (letter) return LETTER_TYPES[letter[1]]
  const words = title.match(
    /(?:^|[\s_-])(?:CM|TD|TP)(?=[\s_-]|[A-D]?\d?(?:[\s_-]|$)|$)/g,
  )
  if (!words) return null
  const types = new Set(words.map((word) => word.slice(-2)))
  return types.size === 1 ? (WORD_TYPES[[...types][0]] ?? null) : null
}

// CT is the final test here, CC, CCI, CI and DS the others. Never in brackets:
// "(CC)" is the initials of a teacher.
const EXAM_WORD =
  /(?:^|[\s_-])(?:CTA?|CCI?|cc(?=\d)|CI|DS|[Cc]trl|CTRL|[Ee]xam(?:en)?s?|EXAM(?:EN)?S?|[Pp]artiels?|PARTIELS?)(?:[\s_]?\d+(?:-\d+)?)?(?=$|[\s_:.-])/
const EXAM_TITLE =
  /(?:^|[\s_(-])(?:CTA?|CCI?|CI|CTRL|DS|TEST|EVAL|EXAM(?:EN)?S?|PARTIELS?|RATTRAPAGES?|TIERS[\s_-]*TEMPS|1\/3[\s_-]*(?:TPS|TEMPS))(?:\d+)?(?=$|[\s_):-])/i
const EXAM_NAME = /^(?:EXAMEN|CC[I\d]|CI\b|CTA?\b)|\sCC\d(?=\s|$)/
const AROUND_AN_EXAM =
  /pr[ée]pa|correction|(?<!p)r[ée]vision|retour|consultation|blocage|absence|inscription|assister/i
const DEFENCE = /soutenances?(?![a-zà-ÿ])/i
/** "EXAMENS L2 - S4": the exams of a period, without the name of a course. */
const SEVERAL_EXAMS = /(?<![a-zà-ÿ])(?:examens|[ée]preuves)(?![a-zà-ÿ])/i
const LONGEST_EXAM = 6 * 60 * 60 * 1000
const THIRD_TIME = /1\s?\/\s?3[\s_-]*(?:tps|temps)|tiers?[\s_-]*(?:temps|tps)/i
const NOT_A_CLASS = /^(?:INDISPONIBILITE|REUNION|ACCUEIL)/

const isPeriod = ({ title, start, end }: FetcherCalendarEvent) =>
  SEVERAL_EXAMS.test(title) && end.getTime() - start.getTime() > LONGEST_EXAM

const readType = (
  event: FetcherCalendarEvent,
  name: string,
  kind: string,
): EventType => {
  const { title } = event
  const type = readKind(kind) ?? readTypeOfTitle(title) ?? EventType.CLASS
  if (
    AROUND_AN_EXAM.test(title) ||
    DEFENCE.test(title) ||
    /^pas de cours/i.test(name) ||
    isPeriod(event)
  )
    return type === EventType.EXAM ? EventType.CLASS : type
  const isExam =
    !NOT_A_CLASS.test(kind) &&
    (THIRD_TIME.test(title) || EXAM_WORD.test(title) || EXAM_NAME.test(name))
  return isExam ? EventType.EXAM : type
}

const CODE =
  /^((?:[A-Z]{2,5}\d{2,4}|[A-Z]{3}\d[A-Z0-9]{2,3}(?=_TRANS)|SAE ?\d{3}|RES\d{3}R?|[RS]\d(?:\.[A-Z]+)*\.\d{2}|[RS]\d{3}))([CDP]\d)?(?=$|[_\s])/
const ONLY_A_CODE = /^[A-Z0-9_.]{4,12}$/

/** "GECH780 Physique du Bâtiment - TD - G2" gives "Physique du Bâtiment". */
const cleanName = (name: string) =>
  squeeze(name)
    .replace(/^(?:CM|TD|TP)[\s-]+(?=\S{3})/, "")
    .replace(/^[A-Z]{2,5}\d{3}R?(?:_[A-Z]+)?(?:\s*:\s*|[\s_]+)(?=\S{3})/, "")
    .replace(/\s*-\s*(?:amphi|salle)\b.*$/i, "")
    .replace(
      /[\s-]+(?:CM|TD|TP)(?:[\s-]+(?:AE|BCI |THE |PEF )?(?:G|GP|GR|GPE|Groupe|Gpe)S?\s?\.?[A-Z0-9]{1,2})?(?:\s-\s[AB])?$/i,
      "",
    )
    .replace(/\s+-\s+(?:G|GP|GR|Groupe )\s?\d+$/i, "")
    .replace(/[\s-]+(?:CM|TD|TP)(?:\s\d{1,2})?$/, "")
    .replace(/[\s-]+$/, "")

/** "Anglais - TD - G1 - A": the group, when no line says the same. */
const groupOfName = (name: string, groups: string[]): string[] => {
  const group = /[\s-]((?:Groupe|Gpe|GPE|GR|GP|G) ?\d{1,2}(?: - [AB])?)$/.exec(
    name,
  )?.[1]
  if (!group) return []
  const known = new Set(
    groups.flatMap((line) => fold(line).match(/[a-z]+|\d+/g) ?? []).map(asId),
  )
  const ids = fold(group).match(/\d+|[ab]$/g) ?? []
  return ids.every((id) => known.has(asId(id))) ? [] : [group]
}
const asId = (text: string) => text.replace(/^0+(?=\d)/, "")

/** "Anglais TD L2 EG": the lines have the group "L2 EG" already. */
const withoutGroup = (name: string, lines: string[]) => {
  const tail =
    /[\s-]+(?:(?:Gpe|Grpe?|Groupe)\s+)?(?:CM|TD|TP)(?=[\s-])(.{2,40})$/.exec(
      name,
    )
  if (!tail || tail.index < 4) return name
  const known = new Set(lines.flatMap((line) => fold(line).split(/[^a-z\d]+/)))
  return fold(tail[1])
    .split(/[^a-z\d]+/)
    .every(
      (word) => known.has(word) || /^(?:|gpe|grpe?|groupes?|et)$/.test(word),
    )
    ? name.slice(0, tail.index)
    : name
}

/** What the title says after its code, without the groups and the type. */
const remarkOfTitle = (title: string, code: string) =>
  title
    .slice(code.length)
    .replace(/^[CDP]\d(?=$|[_\s])/, "")
    .replace(/^(?:_[A-Z0-9]+)+(?=$|[\s_-])/, "")
    .replace(/\([A-Z]{2,3}(?:[ /+&-][A-Z]{2,3})*\)/g, " ")
    .replace(/[\s_]\d(?:\.\d)?(?=$|\s)/g, " ")
    .replace(
      /(^|[\s_-])(?:(?:[Gg]roupes?|GRPE?|GRP?|GPE?|G|TD|TP|CM)[\s._-]?[A-Z]?\d{0,2}|[A-Z]?\d{1,2}|[A-Z])(?=$|[\s_-])/g,
      "$1",
    )
    .replace(/(^|[\s_-])(?:TD|TP|CM)[A-Z]?\d?(?=$|[\s_-])/g, "$1")
    .replace(/[\s_+*-]+/g, " ")
    .replace(/^[\s:.&]+|[\s:.&]+$/g, "")

/** "DPUB501C1_DPUB Droit public CM" says no more than "DPUB501C1_DPUB". */
const withoutName = (title: string, name: string) => {
  const at = fold(title).indexOf(fold(name))
  if (at <= 0 || fold(title).length !== title.length) return title
  const before = title.slice(0, at).replace(/[\s_-]+$/, "")
  const after = title
    .slice(at + name.length)
    .replace(/[\s_-]+(?:CM|TD|TP)$/, "")
    .replace(/^[\s_-]+/, "")
  return squeeze(`${before} ${after}`)
}

const saysTheSame = (a: string, b: string) =>
  fold(a).includes(fold(b)) || fold(b).includes(fold(a))

/**
 * The name of the course, when the title is only its code. A title that says
 * something more ("CT", a remark) is kept.
 */
const readTitle = (
  title: string,
  name: string,
  lines: string[],
): string | null => {
  const code = CODE.exec(title)
  if (!code || EXAM_TITLE.test(title)) return null
  const clean = withoutGroup(cleanName(name), lines)
    // "Management CM - stratégie et entrepreneuriat".
    .replace(/(?:\s+-)?\s+(?:CM|TD|TP)(?=\s+-\s\S{3})/, "")
  if (
    clean.length < 3 ||
    ONLY_A_CODE.test(clean) ||
    !/[a-zà-ÿ]{3}/i.test(clean) ||
    clean.includes("?") ||
    clean.startsWith("LLSH") ||
    /distanciel|asynchrone/i.test(clean) ||
    EXAM_TITLE.test(clean)
  )
    return null
  const remark = remarkOfTitle(title, code[1])
  return !remark || saysTheSame(remark, clean) ? clean : null
}

/** "H318 (30pl.),04C-28 ENT (40pl.)VP-TN&TB" gives "H318, 04C-28 ENT". */
const readLocation = (location: string) =>
  location
    .split(",")
    .map((room) =>
      squeeze(
        room
          .replace(
            /\s*\(\s*\d+(?:\s*\+\s*\d+)?\s*(?:pl|places|PC|projet)?[^)]*\)\s*(?:(?:VP|TN|TB|\+?\d* ?PC)[^,]*)?/i,
            " ",
          )
          // "Salle TP Info.+15 PC-VP interactif", "504 - Interactive"
          .replace(
            /[ .]*[+-] ?\d+ ?PC\b.*$|[ +-]+(?:VP )?interacti(?:f|ve)$/i,
            "",
          ),
      ),
    )
    .filter((room) => room && !/^(?:\.|VP|TP|TN|TB|Enceintes)$/.test(room))
    .join(", ")

const SECRETARY = /^J[ -]EDT\b/
const NO_TEACHER_YET = /^(?:.*enseignant.*|X|~+|en autonomie|[\W_]+)$/i

/** "Kit d'évaluation", "VALISE A-2": what the class borrows. */
const NOT_A_GROUP =
  /^(?:kit|valise|scolarit[ée]|speechi|pas de prof)(?![a-zà-ÿ])|sans boitier$/i
// Not "LE GOFF de KERVAL ANNE", who is one person.
const TWO_PEOPLE = new RegExp(
  `^(?!L[EA] \\S+ d)([${CAPITALS} '’-]+ [${CAPITALS}]{3,}) ((?:de|du|d['’]) ?[${CAPITALS}]{2,}.*)$`,
)

/** The name of the course, with "?" for the letters that ADE has lost. */
const isLostName = (name: string, title: string) =>
  name.includes("?") &&
  new RegExp(
    name.replace(/[.*+^${}()|[\]\\]/g, "\\$&").replace(/\?/g, ".{1,2}"),
    "i",
  ).test(title)

const readPeople = (lines: string[]) => {
  const groups: string[] = []
  const teachers: string[] = []
  let isAfterSecretary = false
  for (const line of lines.map(squeeze)) {
    if (SECRETARY.test(line)) {
      isAfterSecretary = true
      continue
    }
    if (NO_TEACHER_YET.test(line) || NOT_A_GROUP.test(line)) continue
    const teacher = readTeacher(line, isAfterSecretary)
    // "MARTIN PAUL de SAINT JEAN MARIE": two people on one line.
    if (teacher)
      teachers.push(...(TWO_PEOPLE.exec(teacher)?.slice(1) ?? [teacher]))
    else groups.push(line)
  }
  return { groups, teachers }
}

const readAde = (event: FetcherCalendarEvent): Reading => {
  const { title, location, description } = event
  const lines = description.split("\n")
  const head = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(lines[0])
  if (!head) return { location: readLocation(location) }
  const [, name, kind] = head

  const hasFooter = /^.* , [^,]* ,\s*[^,]*$/.test(lines[lines.length - 1])
  const body = lines.slice(1, hasFooter ? -1 : undefined)
  const start = body.findIndex((line) => line.trim())
  const rest = start < 0 ? [] : body.slice(start)
  const end = rest.findIndex((line) => !line.trim())
  const people = end < 0 ? rest : rest.slice(0, end)
  const { groups, teachers } = readPeople(people)
  const remarks = (end < 0 ? [] : rest.slice(end))
    .map((line) => line.trim().replace(/'{2,}/g, "'"))
    .filter(
      (line) => line && !/^\d{13}$/.test(line) && !/\.{3}.*\.{3}/.test(line),
    )
  // The person who replaces "B-Enseignant_X" is in the remark.
  if (
    teachers.length === 0 &&
    people.some((line) => /enseignant_x/i.test(line))
  )
    teachers.push(
      ...remarks
        .filter((line) => readTeacher(line, false))
        .map((line) => line.replace(/^CCI /, "")),
    )

  const type = readType(event, name, kind)
  const cleanTitle =
    readTitle(title, name, people) ??
    (title.trim()
      ? undefined
      : cleanName(name) || (type === EventType.EXAM ? "Examen" : undefined))
  const other =
    cleanTitle && title.trim() ? withoutName(title, cleanTitle) : name
  const isCut = !cleanTitle && name.length > 70 && title.startsWith(name)

  return {
    title: cleanTitle,
    location: readLocation(location),
    groups: [
      ...groups,
      ...(cleanTitle && title.trim() ? groupOfName(name, groups) : []),
    ],
    teachers,
    type,
    labels: [
      ...(/distance/i.test(kind) ? ["À distance" as const] : []),
      ...(KIND_LABELS[kind] ? [KIND_LABELS[kind]] : []),
      ...(kind !== "SOUTENANCE" &&
      DEFENCE.test(title) &&
      !AROUND_AN_EXAM.test(title)
        ? ["Soutenance" as const]
        : []),
      ...(THIRD_TIME.test(title) ? ["Tiers temps" as const] : []),
    ],
    notes: [
      ...(other &&
      !isCut &&
      fold(other) !== fold(cleanTitle ?? title) &&
      !isLostName(other, title)
        ? [other]
        : []),
      ...remarks,
    ],
  }
}

/** The sports service: "Escalade - Cours - Session n°12". */
const SPORT = /^(.*?) - Cours - Session n°(\d+)$/

export const univsmbReader: SchoolReader = (event) => {
  const sport = SPORT.exec(event.title)
  return sport
    ? { title: sport[1], notes: [`Séance n°${sport[2]}`] }
    : readAde(event)
}
