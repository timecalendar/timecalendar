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
 * ADE writes the description in this order: a remark, then one resource per
 * line without a label (groups, module, teachers as "DUPONT MARIE"), then
 * "(Updated :date)".
 */

const NOISE =
  /^(?:\(Updated :.*\)|\d_Enseignant-non-renseign.*|Ressource-non-affect.e.*|Groupe non renseign.*|Attribution-Salles-Projets|UE L\dBio-.*|\d{0,2}|[a-z]{2})$/i

const GROUP =
  /^\*?(?:[LM]\d|BUT ?\d?\b|Master \d|MEEF|FS-|D[PU]\d? |DFGSM|DFASM|GEA |GMP |QLiO|TC A|TD|TP|Tp ?\d|CM$|CM |CH-|Groupe |Gr |GR ?\d|GR-?\w|Ent\. \(|EF ?\d|\d+[èe](?:re|me) AO|MedPhar|Promo |IPA |G[A-J\d]-L|LAS\b|[EeÉé]tudiants? |UC - |parcours |Classe ATS|(?:EE|GE|IB|EM|CMI|LAP)$|Sages-|1ere AO|(?:Non )?Alternant |M[ée]d\. \d|Toutes les +LAS|SST-F|D(?:EUST|eust)|LPro |S\d[ -].*(?:Promo$|-T[DP]\d)|S\d (?:MT2E|GMP|L\d|M\d)|PEES[ -]|MAM\d|DI A\d|FD - |Divers L\d|CC L\d|(?:Pr[ée]-?)?Colles? L\d|LI |Anglais Renf|GR [A-Z]|etudiant\(e\)s_|(?:M\d )?UE(?: |- )[A-Z][a-z])/
const NOT_GROUP = /\bUE ?\d.*:|^M\d (?:IdlS S\d|UE)|https?:|\d ?h\d|examens?\b/i
const MODULE = /^(?:S\d-M\d BS-IdlS |S\d+- ?|M\d IdlS S\d )(?=\S)/
// "S2-REG 2 [Régulation de l'expression des gènes 2]".
const MODULE_AND_CODE = /^S\d- ?([A-Z][A-Z\d ]*) \[([^\]]*)\]$/
const LINK = /<a href='([^']*)'[^>]*>([^<]*)<\/a>/

const isGroup = (line: string) =>
  line.length < 90 && GROUP.test(line) && !NOT_GROUP.test(line)

/** "M1 GPhy-Imag (12)" and "Campus de Niort**" lose the count and the stars. */
const cleanGroup = (line: string) =>
  line
    .replace(/^\*/, "")
    .replace(/ ?\(\d+\)$/, "")
    .replace(/ ?\*+$/, "")
    .replace(/ sans v[ée]rification contrainte$/, "")
    .replace(/^etudiant\(e\)s_/, "Etudiants ")

/** "Dr Marie DUPONT", "Pr MARTIN -": the guests of the medical faculty. */
const NAME_WITH_RANK =
  /^(?:D[rR]|Pr)\.? ([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’-]+(?: [A-ZÀ-Þ][A-Za-zÀ-ÿ'’-]+){0,3})(?: -)?$/

const readLines = (description: string) => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  for (const line of linesOf(description)) {
    if (NOISE.test(line)) continue
    const teacher = NAME_WITH_RANK.exec(line)?.[1] ?? readCapitalName(line)
    if (teacher) teachers.push(teacher)
    else if (isGroup(line)) groups.push(cleanGroup(line))
    else notes.push(line.replace(LINK, "$2 : $1"))
  }
  return { teachers, groups: unique(groups), notes }
}

// CC is a graded test in class, CCR its replacement, CT, ET and EX the final
// test. "ET" is also "and" in capitals, so it only counts in front.
const EXAM_CODE =
  /(?:^\*?|[\s_/(+-])(?:CCR?[ -]?\d?(?:\.?[a-c])?|CCRemplacement|CTRL|DS(?:TP)?\d?|QCM|ECOS)(?=$|[\s_:/()+,'*-])|^\*?CT |\bCT$|^(?:S\d - )?ET\d?(?= ?- ?| [A-Z])|^EX [A-Z]|^(?:S\d ?-? ?)?UE ?[\d.]+ EVALUATION [A-ZÀ-Þ][a-zà-ÿ]/
const EXAM_WORD =
  /(?:^|[^a-z])(?:exam|examens?|partiels?|galop|oraux)(?![a-z])|^oral\b|\boral blanc|^devoirs? (?!maison)|^devoirs?$|controles? (?:continus?|terminal|qcm)|\b(?:session|epreuves?) de (?:remplacement|rattrapage)|concours blanc|epreuves? (?:ecrite|orale)|\brattrapages? (?:cc|controles?|colle|oral|ctrl|devoirs|-)/
const EXAM_LINE = /^(?:evaluation|devoir|epreuve orale|oral blanc|examen)$/
// "Evaluation" alone is also the name of courses.
const EVALUATION =
  /^certification pix|^evaluations? (?:session|:|sae|colle)|^eval(?=[ \d]|$)|[ -]eval$|\bevaluation ?- ?2eme session|\beval (?:orale|td|tp)|(?<!\b(?:de|et|en) |d['’ ]|l['’ ])\bevaluation(?: ?t[dp] ?\d?| ct)?$/
// Sports write "EVALUATION Course d'orientation", never in small letters.
const EVALUATION_OF = /^\*?EVALUATION (?:- )?(?!DES? |ET )[A-ZÀ-Þ]/
const AROUND_AN_EXAM =
  /\bprepa|correction|corriges?\b|(?<!p)revision|consultation|debrief|\bretour|initiation (?:aux?|a l)|presentation (?:des?|du|epreuves?)\b|creneaux? (?:su|pouvant)|^periodes?\b|\bcopies\b|informations?\b|reunion d|resultats?\b|reglements? (?:des )?examens?|deliberation|remise|\(controle continu\)|tirage au sort|\bcours de rattrapage/
const MEDICAL_EXAM =
  /examens? (?:complementaire|clinique|para|medico|neuro|de la |de l|et suivi)/
const IS_A_DEFENCE = /soutenance|\bora(?:l|ux) +projets?\d?\b/
const PARTIAL = /(?:temps|autonomie) partiel/
const EXAMS_OF_THE_DAY = /^(?:examens?|partiels|session de)\b/i
const HOURS_OF_A_BANNER = 6

const isExam = (
  { title, start, end }: FetcherCalendarEvent,
  notes: string[],
) => {
  const text = fold(squeeze(title))
  const hasCode = EXAM_CODE.test(title)
  if (
    (IS_A_DEFENCE.test(text) && !hasCode) ||
    AROUND_AN_EXAM.test(text) ||
    MEDICAL_EXAM.test(text) ||
    PARTIAL.test(text)
  )
    return false
  const isBanner =
    EXAMS_OF_THE_DAY.test(title) &&
    end.getTime() - start.getTime() > HOURS_OF_A_BANNER * 3600 * 1000
  return (
    !isBanner &&
    (hasCode ||
      EXAM_WORD.test(text) ||
      EVALUATION.test(text) ||
      EVALUATION_OF.test(title) ||
      notes.some((note) => EXAM_LINE.test(fold(note))))
  )
}

const THIRD_TIME = /1\/3[\s-]*(?:temps|tps|ts\b)|tiers[\s-]*temps|\bTT\b/i

// CMI is a degree and TDAH an illness.
const TYPE_WORD =
  /(?:^|[^A-Za-zÀ-ÿ])(CM(?![A-Za-zà-ÿ])|T[DP](?!AH)(?![a-zà-ÿ])|T[dp](?![a-zà-ÿ]))/g
const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}
const typesIn = (text: string) =>
  unique([...text.matchAll(TYPE_WORD)].map((match) => match[1].toUpperCase()))

const PROJECT =
  /^(?:projets?|sae)(?![a-z])|\bprojet (?:tut|annuel|transverse|scientifique)/
const NOT_A_LESSON =
  /\b(?:stages?|entreprises?|autonomie|restauration|reunion|pause|vacances|ferie|tutorats?|rentree|creneaux?|edt|alternan\w+|apprentis\w*|reserv\w+|forum|accueil|conferences?|presentations?|soiree|informations?|conseil|ceremonie|journees?|webinaire|fete|consultations?|remise|(?:pre-?)?colles?|tiers[ -]temps|rencontres?|soutien|examens?|evaluations?|devoirs?|concours|permanence)(?![a-z])/

const LECTURE_GROUP = /promo|(?<![A-Za-z])CM(?![A-Za-z])/i
// Half a group, as "TD9a", has labs under the name of its TD.
const HALF_GROUP = /\d[a-d](?![a-z])/i
const LAB = /TP|labo|paillasse/i

/**
 * The title says the type of one class out of three. Else a whole year in a
 * lecture theatre is a lecture, and one lone group of TD in a room is a TD.
 */
const readType = (
  event: FetcherCalendarEvent,
  groups: string[],
  notes: string[],
): EventType => {
  if (isExam(event, notes)) return EventType.EXAM
  const types = typesIn(event.title.replace(THIRD_TIME, ""))
  if (types.length > 0)
    return types.length === 1 ? TYPES[types[0]] : EventType.CLASS
  const text = fold(event.title)
  if (/^ed \d/.test(text)) return EventType.TD
  if (PROJECT.test(text)) return EventType.PROJECT
  if (NOT_A_LESSON.test(text)) return EventType.CLASS

  const typesOfGroups = groups.flatMap(typesIn)
  if (/\bamphi/i.test(event.location))
    return typesOfGroups.every((type) => type === "CM") &&
      groups.some((group) => LECTURE_GROUP.test(group))
      ? EventType.CM
      : EventType.CLASS
  return groups.length === 1 &&
    typesOfGroups.length === 1 &&
    typesOfGroups[0] === "TD" &&
    !HALF_GROUP.test(groups[0]) &&
    !LAB.test(event.location)
    ? EventType.TD
    : EventType.CLASS
}

const TYPE_IN_FRONT =
  /^(?:CM|T[DP]|T[dp])\s?(?:\d{1,2}(?:\/\d{1,2})?)?(?:\s*[-:_]\s*|\s)(?=\S)/
const CODE_IN_FRONT =
  /^(?:(?:S\d\s?-?\s?)?UE\s?\d+(?:\.\d+)?(?:\s?-?\s?EC\s?\d+)?|R\d\.(?:[A-Z]{2,5}\.)?\d{2})(?:\s*[-:_]+\s*|\s)(?=\S)/
// "TD4", "TDB CB" (the initials of a teacher), "TD1EM L2", "TP8 BDMRC".
const TYPE_AT_THE_END =
  /(?<!1\/3)[\s_-]+(?:CM|T[DP]S?(?!AH)[A-Z]{0,3}a?)(?:[ -]?\d{1,2}(?:\.\d)?(?:EM|ES|PL)?)?\*?(?: [A-Z]{2,5}\d?(?:[+/][A-Z]{2,5}\d?)*\*?| [A-D]\d?| L\d)*$/
const GROUP_AT_THE_END =
  /[\s_,-]+(?:(?:[Gg]r(?:oupe|pe?)?|G(?:R(?:OUPE)?|[Pp]e?)|gpe?)\.?(?: ?\d{1,2}[A-Z]?| (?:[A-Z]|F[IA][AB12]?))|G ?\d{1,2}[A-Z]?)$/
const ENOUGH_TO_NAME = /[a-zà-ÿ]{3}|^SA[EÉ] ?\d|[A-ZÀ-Þ]{4}/
const OTHER_CODE = /\b(?:R\d\.\w|UE ?\d)|^(?:et|ou)\s|^[&+/]/i
const CUT_SHORT = /(?:\b(?:et|en|de|du|des|ou|aux?|les?|la)|[&+/:(])$/i

const cut = (title: string, piece: RegExp): [string, string] => {
  const match = piece.exec(title)
  if (!match) return [title, ""]
  const rest = title.replace(piece, "")
  return ENOUGH_TO_NAME.test(rest) && !CUT_SHORT.test(rest)
    ? [rest, match[0].replace(/^[\s_,:-]+|[\s_,:-]+$/g, "")]
    : [title, ""]
}

const cutCode = (title: string): [string, string] => {
  const [rest, code] = cut(title, CODE_IN_FRONT)
  return OTHER_CODE.test(rest) ? [title, ""] : [rest, code]
}

const compact = (text: string) => fold(text).replace(/[^a-z0-9]/g, "")

const isInitialsOf = (code: string, name: string) =>
  name
    .split(/[^A-Za-zÀ-ÿ]+/)
    .filter((word) => word.length > 2)
    .map((word) => fold(word)[0])
    .join("")
    .startsWith(code.toLowerCase())

const ACRONYM = /(?<![A-Z][-/+&]?)[A-Z]{3,6}(?![-/+&]?[A-Z\d])/g
/**
 * "PVA - CM" with "S1-PVA [Pathogènes, virulence et antimicrobiens]" below
 * gives "Pathogènes, virulence et antimicrobiens (PVA) - CM".
 */
const expandCode = (title: string, notes: string[]) => {
  if (/[a-zà-ÿ]{3}/.test(title.replace(/groupe/i, ""))) return title
  for (const note of notes) {
    const [, code, bracketed] = MODULE_AND_CODE.exec(note) ?? []
    if (code) {
      const written = new RegExp(
        `(?<![A-Z][-/+&]?)${code.replace(/ ?(?=\d)/, " ?")}(?![-/+&]?[A-Z\\d])\\*?`,
      )
      if (compact(code) !== compact(bracketed) && written.test(title))
        return title.replace(written, () => `${bracketed.trim()} (${code})`)
    }
    const name = note.replace(MODULE, "")
    const word = (title.match(ACRONYM) ?? []).find(
      (candidate) => /[a-z]{4}/.test(name) && isInitialsOf(candidate, name),
    )
    if (word) return title.replace(word, () => `${name} (${word})`)
  }
  return title
}

/** The name in brackets is the full one. */
const nameOfModule = (note: string) =>
  note
    .replace(/^(?:S\d-M\d BS-IdlS|M\d IdlS S\d) (?=\S)/, "")
    .replace(MODULE_AND_CODE, (_, code: string, name: string) =>
      compact(code) === compact(name) ? name : `${name.trim()} (${code})`,
    )

/** "DM" or "MDU" for DUPONT MARIE: the teacher of the class, shown apart. */
const isInitialsOfTeacher = (initials: string, teachers: string[]) =>
  teachers.some((teacher) => {
    const words = fold(teacher).split(/[^a-z]+/)
    const [first, ...others] = fold(initials)
    return words.some(
      (word, index) =>
        word[0] === first &&
        words.some(
          (other, position) =>
            position !== index && other.startsWith(others.join("")),
        ),
    )
  })

/**
 * "GP1" is known when a group is "L1 HAA TD-1", but "TD1" is not when the
 * only number is the one of "TP1", of a year or of a semester.
 */
const isKnownGroup = (label: string, groups: string[]) => {
  const [, kind, number] =
    /^(TD|G(?:r(?:oupe|pe?)?|R(?:OUPE)?|[Pp]e?)?)\.? ?0?(\d{1,2}|[A-Z])$/i.exec(
      label,
    ) ?? []
  if (!number) return false
  const before = kind.toUpperCase() === "TD" ? "TD" : "TD|TP|G[RP]?|SV|ST|Ang"
  const end = /\d/.test(number)
    ? new RegExp(`(?:${before})[ _-]?0?${number}(?![\\d.])`, "i")
    : new RegExp(`[ -]${number}$`)
  return groups.some((group) => end.test(group))
}

/** "S4-UE1 Sociologie TD4" gives "Sociologie", and the rest for the notes. */
const readTitle = (title: string, groups: string[], teachers: string[]) => {
  const unnamed = cutTeacher(title, teachers)
  const [first, front] = cut(
    ENOUGH_TO_NAME.test(unnamed) && !CUT_SHORT.test(unnamed) ? unnamed : title,
    TYPE_IN_FRONT,
  )
  const [second, code] = cutCode(first)
  const [third, group] = cut(second, GROUP_AT_THE_END)
  const [name, end] = cut(third, TYPE_AT_THE_END)

  const known = compact(groups.join(" "))
  const newPart = (piece: string) => {
    const [, start, initials] = /^(.*?) ?([A-Z]{2,3})?\*?$/.exec(piece) ?? []
    const label = (
      initials && isInitialsOfTeacher(initials, teachers) ? start : piece
    ).replace(/^(?:CM|T[DP]|T[dp])(?: (?=\D)|$)/, "")
    return known.includes(compact(label)) || isKnownGroup(label, groups)
      ? ""
      : label
  }
  const removed = [code, front, end, group].map(newPart).filter(Boolean)
  return { name, removed: removed.join(" - ") }
}

const readLocation = (location: string) =>
  unique(
    location
      .split(",")
      .map((room) => squeeze(room.trim().replace(/^\*/, "")))
      .filter((room) => room && !/non-renseign/i.test(room)),
  ).join(", ")

// In the middle of a sentence, the word stays.
const CANCELED =
  /^annul[ée]e?s?(?![a-zà-ÿ])[\s!:-]*|[\s!:-]*(?<![a-zà-ÿ])annul[ée]e?s?[\s!]*$/gi
const IS_CANCELED = /(?<![a-zà-ÿ])annul[ée]e?s?(?![a-zà-ÿ])/i
const CANCELED_NOTE =
  /^(?:(?:cours|s[ée]ance|cm|td|tp)\s+)?annul[ée]e?s?(?![a-zà-ÿ])/i

const ONLINE_ROOM = /distanc/i
const ONLINE_TITLE = /(?<!groupe |apr[èe]s )\bdistanciel\b|\ben visio\b/i
const ONLINE_NOTE =
  /^(?:en )?(?:visio|distanciel)\b|https:\/\/\S*(?:meet\.google|webex|zoom|teams|visio)/i

// "CC4 (+ créneau 1/3 temps)" is for everybody.
const NOT_ONLY_THIRD_TIME = /\+|avec|compris|sauf/i

const CATCH_UP_TEST = /\bCCR|remplacement|rattrapage|session 2|2[eè]me session/i
const CATCH_UP =
  /rattrapage|session (?:de remplacement|2(?!\d))|2[eè]me session/i

const readLabels = (
  { title, location }: FetcherCalendarEvent,
  isTest: boolean,
  notes: string[],
): ReadingLabel[] => {
  const labels: ReadingLabel[] = []
  if (
    /(?<!pr[ée])soutenance/i.test(title) &&
    !/prepa|reunion/.test(fold(title))
  )
    labels.push("Soutenance")
  if (/\bCM ?[/+&-] ?TD\b/.test(title)) labels.push("CM-TD")
  if (
    ONLINE_ROOM.test(location) ||
    ONLINE_TITLE.test(title) ||
    notes.some((note) => ONLINE_NOTE.test(note))
  )
    labels.push("À distance")
  if (isTest ? CATCH_UP_TEST.test(title) : CATCH_UP.test(title))
    labels.push("Rattrapage")
  if (!isTest) return labels
  if (/\b(?:oral|oraux)\b/i.test(title)) labels.push("Oral")
  if (THIRD_TIME.test(title) && !NOT_ONLY_THIRD_TIME.test(title))
    labels.push("Tiers temps")
  return labels
}

/** "RFM M1 Etu": one student meets two teachers, and all three are listed. */
const MEETING_OF_A_STUDENT = /\bM\d Etu\b/

export const univpoitiersReader: SchoolReader = (event): Reading => {
  const { teachers, groups, notes } = readLines(event.description)
  const isStudentListed = MEETING_OF_A_STUDENT.test(event.title)
  const type = readType(event, groups, notes)
  const isTest = type === EventType.EXAM

  const isTitleCanceled = IS_CANCELED.test(event.title)
  const title = squeeze(event.title.replace(CANCELED, " "))
    .replace(/^[*!.]+\s*(?=\S)/, "")
    .replace(/(?<=\S) ?\*$/, "")
  // The code of a test often says which one it is.
  const { name, removed } = isTest
    ? { name: title, removed: "" }
    : readTitle(expandCode(title, notes), groups, teachers)

  const known = compact(name)
  const isNewNote = (note: string) =>
    !known.includes(compact(note.replace(MODULE, ""))) || /https?:/.test(note)

  return {
    title: name,
    location: readLocation(event.location),
    teachers: isStudentListed ? [] : teachers,
    type,
    labels: readLabels(event, isTest, notes),
    groups,
    ...(isTitleCanceled || notes.some((note) => CANCELED_NOTE.test(note))
      ? { canceled: true }
      : {}),
    notes: [
      ...(removed ? [removed] : []),
      ...notes.map(nameOfModule).filter(isNewNote),
    ],
  }
}
