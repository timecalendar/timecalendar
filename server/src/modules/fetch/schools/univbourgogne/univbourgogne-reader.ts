import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { cutTeacher, readCapitalName } from "modules/fetch/readers/capital-name"
import {
  Reading,
  ReadingLabel,
  SchoolReader,
} from "modules/fetch/readers/school-reader"
import { fold, linesOf, squeeze, unique } from "modules/fetch/readers/text"

/*
 * ADE writes the description in this order, without a label: the remarks, one
 * line per group ("!L2 SVTE!" is the whole year), then one line per teacher,
 * "DUPONT MARIE".
 */

const LEVEL = /^(?:[LM][123](?![a-zà-ÿ])|[1-5][A-J](?:$|[ _-]))/
// "PC2-Groupe AB", "IE4-I23", "GE1 1a", "GM-S1-1A", "BCDEI-2-2", "EFI_2".
const CODED_GROUP =
  /^(?:[A-Z][A-Za-z]{0,4}\d\w*(?:[ +-]|$)|[A-Z][A-Z\d]{1,5}(?:[-_][A-Z\d]|-[A-Z][a-z]*-))/
const NAMED_GROUP =
  /^(?:ISAT|isat|DIU|DU|Parcours|Groupe|Grp|Gp|GP|GR|Opt\.|Option|Master|MASTER|Licence|LICENCE|Semestre|Promo|Promotion)[ \d-]|^PASS (?:Mineure|Majeure) |^Mat-Gpe\d|^IE \d$|^GM \dA S\d|^(?:CM )?AC ?\d+ S\d|^[A-Z]{3,4} TP\d|^M\d [A-Z]{2,4} [A-Z][a-z]+ : |^T[DP] ?\d*[A-Z]?\d?[a-z]?(?:$|[ -])|(?:En [Gg]roupe|Promo [Ee]nti[èe]re|Groupe [A-Za-z\d]{1,3})$/
const NOT_GROUP =
  /^(?:CM|TD|TP)[ _]?\d*\/\d+|temps|\bTT\b|\d ?h(?!\w)|\d ?mn?\b|[eé]valuation|\beval\b|examen|[eé]preuve|^CC ?\d$|^CM ?\d*$|^R\d+\b|salle|amphi|distanciel|visio|teams|annul|rattrap|[eé]tudiants?\b|(?<!^M\d [A-Z]{2,4} [A-Z][a-z]+ ):/i
// "36 étu" is a number of seats.
const NOISE = /^\W+$|^\d+(?: étu)?$|^Tut(?:eur|rice) ?:$/
const LONGEST_GROUP = 70

const readGroup = (line: string): string | null => {
  if (line.length > LONGEST_GROUP) return null
  if (line.startsWith("!")) return squeeze(line.replace(/!/g, ""))
  // "L2 H" is a group, not two hours.
  const isGroup =
    /^L[123] [A-Z]$/.test(line) ||
    ((LEVEL.test(line) || CODED_GROUP.test(line) || NAMED_GROUP.test(line)) &&
      !NOT_GROUP.test(line))
  return isGroup ? line.replace(/!$/, "") : null
}

// "+ Marie DUPONT", written by hand among the remarks.
const ADDED_TEACHER =
  /^\+ ?([A-ZÀ-Þ][a-zà-ÿ]+(?:-[A-Z][a-zà-ÿ]+)? [A-ZÀ-Þ-]{3,})$/

const readLines = (description: string) => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  for (const line of linesOf(description)) {
    if (NOISE.test(line)) continue
    const teacher = readCapitalName(line) ?? ADDED_TEACHER.exec(line)?.[1]
    const group = teacher ? null : readGroup(line)
    if (teacher) teachers.push(teacher)
    else if (group) groups.push(group)
    else notes.push(line)
  }
  return { teachers, groups: unique(groups), notes: unique(notes) }
}

// "Eval aptitudes motrices" is the name of a course.
const EXAM_CODE =
  /(?<![\p{L}\p{N}])(?:CC ?\d?|CCI|CT|DST?|QCM|(?:EVAL|Eval)(?! apt))(?![\p{L}\p{N}])/u
const EXAM_WORD =
  /(?<![a-z])(?:exam(?:em|ens?)?\d?|partiels?|rattrapages|epreuves?\d?|seconde chance)(?![a-z])|\b(?:2e|2eme|2nde|deuxieme) chance|controles? (?:terminal|terminaux|continu)|^evaluations?(?: \d)?$|^oraux\b|rattrapage (?:evaluation|examen|controle|cc)/
// "R3.02 IE1/3 DDS": an "interrogation écrite". Elsewhere "IE1" is a group.
const WRITTEN_TEST = /^R\d\.\d{2} (?:CPD )?IE ?\d(?!.*\bTP\b)/
const MOCK_EXAM =
  /^(?!.*correction).*\b(?:ecrits?|oral|oraux|concours|examens?|epreuves?|crpe|capes|toeic)(?: \d)? blancs?\b/
const NOT_AN_EXAM =
  /(?<!p)revision|correction|corrige|prepa|presentation d|resultat|bilan|reunion|resume|convention|soutien|aux examens|evaluer|consultation|temps partiel|simulation|semaine d.examens|\bsauf\b/
const EXAM_NOTE =
  /^(?:td ?\d_? ?)?(?:exam(?:ens?)?|epreuves?|(?:1ere )?evaluation|eval|cc(?!\d-)(?: ?\d)?|controle (?:continu|terminal)|rattrapage examen)(?![a-z])|^session \d examen|^\+? ?(?:1\/3|tiers)[ -]temps(?! dans)/

const EXAMS_OF_THE_DAY = /^(?:examens|controles terminaux)\b/
const HOURS_OF_A_BANNER = 6

const isExam = (
  title: string,
  notes: string[],
  { start, end }: FetcherCalendarEvent,
) => {
  const text = fold(title)
  const isBanner =
    EXAMS_OF_THE_DAY.test(text) &&
    end.getTime() - start.getTime() > HOURS_OF_A_BANNER * 3600 * 1000
  if (MOCK_EXAM.test(text)) return true
  if (isBanner || NOT_AN_EXAM.test(text)) return false
  return (
    EXAM_CODE.test(title) ||
    WRITTEN_TEST.test(title) ||
    EXAM_WORD.test(text) ||
    notes.some((note) => {
      const line = fold(note)
      return EXAM_NOTE.test(line) && !NOT_AN_EXAM.test(line)
    })
  )
}

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
  LECTURE: EventType.CM,
  TUTORIAL: EventType.TD,
  PRACTICAL: EventType.TP,
}
// "TD5", "TPB", "_CM_", "(Lecture)". "(C)" is a group, not a lecture.
const TYPE =
  /(?<![\p{L}\p{N}]|salle )(?:(CM|TD|TP)(?=\d|[^\p{L}\p{N}]|[a-zA-Z]\d?(?![\p{L}\p{N}])|$)|\((Lecture|Tutorial|Practical)s?\))/gu
const COUNTER = /^(CM|TD|TP)[ _]\d+\/\d+$/
// "IT3-TD1", "M2 MEEF - TD4": the hyphen makes it the type, "L3 ES TP-X2" is
// only the name of a group. Lone groups "GM-S1-CM" and "MDD3-TDB" have classes
// of all types.
const TYPE_OF_GROUP = /- ?(?:Gr )?(?:(TD) ?\d|(TP) ?\d?)[a-zA-Z]?\d?$/
const PROJECT =
  /^(?:sae|p tutores|projets?)(?![a-z])|projets? tut(?:eu|o)r|_sae$/

const typesIn = (title: string) =>
  unique(
    [...title.matchAll(TYPE)].map(
      (match) => TYPES[(match[1] ?? match[2]).toUpperCase()],
    ),
  )

const readType = (
  title: string,
  groups: string[],
  notes: string[],
  event: FetcherCalendarEvent,
): EventType => {
  if (isExam(title, notes, event)) return EventType.EXAM
  const types = typesIn(title)
  if (types.length > 0) return types.length === 1 ? types[0] : EventType.CLASS

  const counter = notes.map((note) => COUNTER.exec(note)?.[1]).find(Boolean)
  if (counter) return TYPES[counter]
  if (PROJECT.test(fold(title))) return EventType.PROJECT

  const typesOfGroups = unique(
    groups.map((group) => {
      const match = TYPE_OF_GROUP.exec(group)
      return match?.[1] ?? match?.[2] ?? ""
    }),
  )
  return typesOfGroups.length === 1 && typesOfGroups[0]
    ? TYPES[typesOfGroups[0]]
    : EventType.CLASS
}

// "[TP1a_20 étu]", "(Gpe TD4 2D)", "(TP05 bis)", "[24]".
const BRACKET =
  /[[(](?:Gpe |Gr )?(?:CM|TD|TP)\d*[a-z]?(?:[ _]?2D| bis)?(?:_? ?\d+ étu)?[\])]|\[\d+(?: étu)?\]/
// Without the room "TP 123A". The hyphen of "LI5 TD1-Bases" goes too.
const TYPE_IN_TITLE =
  /(?:^|[\s_:-])(?<!salle )(?:CM|TD|TP)(?: ?\d{1,2}[a-zA-Z]?|[a-zA-Z]\d?)?(?=$|[\s_:)-])(?!-[A-Z](?![A-Za-zÀ-ÿ]))(?:-(?=\s?\S))?/
const EC = "(?:M\\d )?E[Cc] ?\\d+(?:\\.\\d)*(?:\\.?[a-dA-D])?(?:\\.\\d)?"
const UE = "UE ?\\d+(?: ?[A-D])?(?:\\.\\d)?"
// Four signs or more that mix capitals and digits: "L3M6D", "5B3.A",
// "MIGS1-S1", "ITC312_1".
const MIXED =
  "(?!SA[EÉ])(?=[A-Z.\\d-]*\\d)(?=[\\d.-]*[A-Z])[A-Z\\d](?:[A-Z\\d]|[.-](?=[A-Z\\d])|[a-d](?![a-z])){3,}(?:_\\d)?"
const CODE_IN_FRONT = new RegExp(
  `^(?:(?:${EC}|${UE}|R\\d\\.\\d{2}|${MIXED})(?:\\s*[-:]+\\s+|:|_|\\s+)|[A-Z]{2,4}[ -]\\d{3}\\s?[-:]\\s|[A-Z]\\d[A-Z]\\s?[-:]\\s)(?=\\S)`,
)
// A number of the timetable office. Students know "UE4", "R1.15" and "BEE-103".
const INTERNAL_CODE =
  /^(?!UE|R\d\.|[A-Z]{2,4}[ -]\d{3}$)[A-Za-z\d][\w. -]*\d[\w. -]*$/
const CODE_AT_THE_END = /\s*\((?:UE ?\d+|[A-Z]{2,4}-\d{3})\)$/
const GROUP_AT_THE_END =
  / +(?:Gr(?:oupe|pe?)?|Gp[e.]?) ?(?:\d{1,2}|[A-Z]\d?|[A-Z]{2})$/
// "Statistiques G", "Natation F+G", "Anglais Y1", "Bases GPE 2"
const LETTERS_AT_THE_END =
  / (?:(?:Gpe|GPE|GPË|gr|Gr) )?((?:[A-H]|[GXY]\d{1,2})(?:\+[A-H])*|\d)$/
const NAME = /[a-zà-ÿ]{3}|[A-ZÀ-Þ]{4}/
const NOT_A_START = /^(?:et|ou)(?![a-zà-ÿ])|^[&+/)(]/i
const CUT_SHORT =
  /(?:\b(?:et|en|de|du|des|ou|aux?|les?|la|gr|g[pr]e?)|[&+/(])$/i

const trimEnds = (text: string) =>
  squeeze(text.replace(/^[\s_:-]+|[\s_:-]+$/g, ""))

const compact = (text: string) => fold(text).replace(/[^a-z0-9]/g, "")

const canName = (text: string) =>
  NAME.test(text) && !NOT_A_START.test(text) && !CUT_SHORT.test(text)

/** "Natation F+G", when the groups are "L2 F" and "L2 G". */
const isGroupOfTheEnd = (title: string, groups: string[]): boolean => {
  const end = LETTERS_AT_THE_END.exec(title)?.[1]
  // "Histoire 1" is the first of two courses.
  if (!end || /(?<!g[pr]e?| gpë) \d$/i.test(title)) return false
  const known = groups.flatMap((group) => [
    group.split(/[ -]/).pop(),
    group.replace(/^.*Groupe |^.*TD(?=\d)/, "").split(" ")[0],
    group.replace(/^.*Groupe (?=\d)/, "G"),
  ])
  return end.split("+").every((letter) => known.includes(letter))
}

/** "Biologie S Dupont exposés", when the teacher is "DUPONT SOPHIE". */
const withoutInitials = (title: string, teachers: string[]): string =>
  title.replace(
    /(?<=\S ?)(?<![\p{L}\p{N}])([A-Z])(?:\. ?| )([A-ZÀ-Þ][a-zà-ÿ]{2,})(?![\p{L}\p{N}])/u,
    (text, initial: string, surname: string) => {
      const isTeacher = teachers.some((teacher) => {
        const words = fold(teacher).split(" ")
        return (
          words.includes(fold(surname)) &&
          words.slice(1).some((word) => word.startsWith(initial.toLowerCase()))
        )
      })
      return isTeacher ? "" : text
    },
  )

const readTitle = (
  title: string,
  isTyped: boolean,
  groups: string[],
  teachers: string[],
) => {
  const removed: string[] = []
  const cut = (text: string, piece: RegExp): string => {
    const rest = trimEnds(text.replace(piece, " "))
    if (!canName(rest)) return text
    const found = piece.exec(text)
    const isCode = piece === CODE_IN_FRONT || piece === CODE_AT_THE_END
    if (found && !(isCode && INTERNAL_CODE.test(trimEnds(found[0]))))
      removed.push(found[0])
    return rest
  }
  const unnamed = squeeze(
    withoutInitials(cutTeacher(title, teachers), teachers),
  )
  let name = cut(canName(unnamed) ? unnamed : title, BRACKET)
  name = cut(name, CODE_IN_FRONT)
  if (isTyped) name = cut(name, TYPE_IN_TITLE)
  // "TD4 TD Communication"
  if (isTyped) name = cut(name, /^(?:CM|TD|TP) (?=\S)/)
  name = cut(name, CODE_AT_THE_END)
  if (isGroupOfTheEnd(name, groups)) {
    const rest = name.replace(LETTERS_AT_THE_END, "")
    if (canName(rest)) name = trimEnds(rest)
  }
  name = cut(name, GROUP_AT_THE_END)
  // "Projet DUPONT GPE 2"
  const alone = cutTeacher(name, teachers)
  if (canName(alone)) name = alone

  const known = compact(groups.join(" ")).replace(/groupe/g, "gr")
  const isNew = (piece: string) => {
    const label = compact(piece)
      .replace(/^gr?p?e?(?=cm|td|tp)/, "")
      .replace(/^(?:groupe|gr?pe?)(?=[a-z]{0,2}$)/, "gr")
      .replace(/^(?:cm|td|tp)(?!\w*\d)/, "")
    return !/^\d*$/.test(label) && !known.includes(label)
  }
  return {
    name,
    removed: removed
      .map((piece) => trimEnds(piece.replace(/[()[\]]|_? ?\d+ étu/g, "")))
      .filter(isNew)
      .join(" - "),
  }
}

const WAITING = /en attente|^salle tampon/i
// "SCOLARITE->PLANNING en attente": a request between two offices.
const REQUEST = /^.*->.*en attente.*$|^salle en attente.*->.*$/i

/** Without the seats: "GR02 (64)", "GR06 (p.32)". */
const readLocation = (location: string) => {
  const rooms = unique(
    location
      .split(",")
      .map((room) =>
        squeeze(
          room
            .replace(/ ?\((?:p\. ?)?\d+\)/g, "")
            .replace(/ ?\(nombre de postes info\)/g, "")
            .replace(REQUEST, "Salle en attente"),
        ),
      )
      .filter(Boolean),
  )
  const known = rooms.filter((room) => !WAITING.test(room))
  return (known.length > 0 ? known : rooms).join(", ")
}

// In the middle of a sentence, the word stays.
const CANCELED =
  /^(?:(?:cours|td|tp|cm) )?annul[ée]e?s?(?![a-zà-ÿ])[\s!:-]*|[\s!:-]*(?<![a-zà-ÿ])annul[ée]e?s?[\s!]*$/i
const IS_CANCELED = /(?<![a-zà-ÿ])annul[ée]e?s?(?![a-zà-ÿ])/i
const CANCELED_NOTE = /^(?:(?:td|tp|cm|cours) )?annul[eé]e?s?[ !.]*$/i

const ONLINE_ROOM = /distanciel|à distance|(?<!salle de )\bvisio\b/i
const ONLINE_NOTE =
  /^(?:cours )?(?:en |maintenu en )?(?:distanciel|visio(?:conf[ée]rence)?)\b|^(?:cours )?à distance\b|https:\/\/\S*(?:zoom|teams|webex|meet\.google)/i

// The label says it.
const ONLY_ONLINE =
  /^(?:cours à distance|visio-?conf[ée]rence|(?:en )?(?:visio|distanciel))$/i

const readLabels = (
  { title, location }: FetcherCalendarEvent,
  isTest: boolean,
  notes: string[],
): ReadingLabel[] => {
  const labels: ReadingLabel[] = []
  if (/\bCM ?[/+&-] ?TD\b/.test(title)) labels.push("CM-TD")
  if (/\bTD ?[/+&-] ?TP\b/.test(title)) labels.push("TD-TP")
  if (
    ONLINE_ROOM.test(location) ||
    /\((?:en )?(?:distanciel|visio)\)/i.test(title) ||
    notes.some((note) => ONLINE_NOTE.test(note))
  )
    labels.push("À distance")
  if (/soutenance/i.test(title)) labels.push("Soutenance")
  if (/rattrapage|(?:seconde|2[eè]?m?e|2nde) chance|session 2/i.test(title))
    labels.push("Rattrapage")
  if (!isTest) return labels
  if (/\b(?:oral|oraux)\b/i.test(title)) labels.push("Oral")
  if (/^(?:tiers[ -]?temps|1\/3 temps)|(?:tiers[ -]?temps|\bTT)$/i.test(title))
    labels.push("Tiers temps")
  return labels
}

// "Anglais (S Dupont)", "Mécanique - S. Dupont", when no line names a teacher
const TEACHER_AT_THE_END =
  /(?<=[A-Za-zÀ-ÿ)]{2}) (?:- )?(?:\(([A-Z]\.? ?[A-Z][a-zà-ÿ]{2,})\)|([A-Z]\. ?[A-Z][a-zà-ÿ]{2,}))$/

export const univbourgogneReader: SchoolReader = (given): Reading => {
  const { teachers: listed, groups, notes } = readLines(given.description)
  const signed = listed.length > 0 ? null : TEACHER_AT_THE_END.exec(given.title)
  const event = signed
    ? { ...given, title: given.title.slice(0, signed.index) }
    : given
  const teachers = signed
    ? [(signed[1] ?? signed[2]).replace(/\. ?/, ". ")]
    : listed
  const isTitleCanceled = IS_CANCELED.test(event.title)
  const title = squeeze(event.title.replace(CANCELED, " ")).replace(
    /^\*+ ?(?=\S)/,
    "",
  )
  const type = readType(title, groups, notes, event)
  const isTest = type === EventType.EXAM
  const isTyped =
    type === EventType.CM || type === EventType.TD || type === EventType.TP
  const { name, removed } = isTest
    ? { name: title, removed: "" }
    : readTitle(title, isTyped, groups, teachers)

  const known = compact(name)
  return {
    title: name,
    location: readLocation(event.location),
    teachers,
    type,
    labels: readLabels(event, isTest, notes),
    groups,
    ...(isTitleCanceled || notes.some((note) => CANCELED_NOTE.test(note))
      ? { canceled: true }
      : {}),
    notes: [
      ...(removed ? [removed] : []),
      ...notes.filter(
        (note) =>
          compact(note.replace(/^UE /, "")) !== known &&
          !ONLY_ONLINE.test(note),
      ),
    ],
  }
}
