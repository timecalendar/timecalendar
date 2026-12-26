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
 * ADE, without any label. The title is free text, with "_" between its parts
 * in some faculties. The description has one resource per line: the groups,
 * the teachers in capitals ("DUPONT MARIE"), then the software of the room.
 */

const anyOf = (patterns: RegExp[]) =>
  new RegExp(patterns.map((pattern) => pattern.source).join("|"))

/** "Gr 2", "gr2" and "Groupe 2" have the same key. */
const keyOf = (text: string) =>
  fold(text)
    .replace(/[^a-z0-9]+/g, "")
    .replace(/groupe/g, "gr")

// --- People ---

const NAME = new RegExp(
  `^(?:[DMN] )?([${CAPITALS}][${CAPITALS}'’-]+(?: [${CAPITALS}'’.-]+){1,6})$`,
)
/**
 * "DUPONT Marie" or "Marie DUPONT": a student that the office stores next to
 * the groups, to give an exchange student a timetable. The staff is in
 * capitals.
 */
const ONE_STUDENT = new RegExp(
  `^(?:[${CAPITALS}][${CAPITALS}'’-]+(?: [${CAPITALS}'’-]{2,}){0,3} [${CAPITALS}][${SMALLS}]+(?:[ -][${CAPITALS}${SMALLS}][${SMALLS}]+)?|[${CAPITALS}][${SMALLS}]+ [${CAPITALS}]{4,})$`,
)
/**
 * A name in capitals and a group in capitals look the same. These are common
 * words of groups, courses, places and offices.
 */
const NOT_A_NAME = new Set(
  (
    "et ou des pour par avec sur sous aux en dans of for the and in to on un une " +
    "l1 l2 l3 m1 m2 ue ec fisa fise lp lpc las cm cms td tp bc mp mi cc ct ds diu du but dut deust pe ppp ran pass peip pin pim sde sdl sdm llcer eei " +
    "ue cst vm mir gb gc gp ge imds mgo gpli depe arh bmit mac inspe staps iut capes crpe cpe ects gr grp grpe groupe groupes complet double option parcours " +
    "semestre promo promotion licence licences master masters portail mineure majeure module cert section classe annee apprenti apprentis alternants " +
    "etudiants erasmus campus salle amphi grand reunion scolarite secretariat accueil immersion tutorat stage stages projet projets soutien soutenance " +
    "soutenances examen examens evaluation controle continu cours travail intervenant enseignant enseignants definir preciser studio comsol prepa formation " +
    "anglais espagnol allemand italien russe chinois japonais arabe portugais francais langue langues english lettres litterature histoire geographie geo " +
    "economie droit gestion finance finances comptabilite sociologie psychologie philosophie politique science sciences theorie pratique math maths " +
    "mathematiques physique chimie biologie geologie phonetique pharma pharmacologie anatomie clinique sante publique medecine sigma people introduction " +
    "general generale analyse communication modelisation informatique numerique electronique mecanique genie materiaux statistiques linguistique didactique " +
    "environnement management marketing logistique qualite energie recherche international internationale entreprise sport sports natation"
  ).split(" "),
)
/** "INSTRUMENTATION", "ROBOTIQUES": long words with the end of a noun. */
const NOUN_END = /^[a-z]{4,}(?:tions?|ogies?|iques|ments|ismes?|ites?s)$/

const hasCommonWord = (folded: string) =>
  folded
    // A department of languages, and also a first name, always the last word.
    .replace(/ lea$/, "")
    .split(/[^a-z]+/)
    .some(
      (word) => word === "lea" || NOT_A_NAME.has(word) || NOUN_END.test(word),
    )

const readTeacher = (line: string, folded: string): string | null => {
  const name = line.length > 45 ? undefined : NAME.exec(line)?.[1]
  return name && /[^ ]{3}/.test(name) && !hasCommonWord(folded) ? name : null
}

// --- Type ---

const EXAM_WORDS = anyOf([
  /(?<!en |[a-z])exam(?:en)?s?(?![a-z])/,
  /(?<![a-z])(?:partiels?|ev[ct]\d?)(?![a-z])/,
  /(?<![a-z])(?:2n?de?|2e|2eme|seconde|deuxieme) (?:session|chance)(?![a-z])/,
  /(?<![a-z])controles? (?:continue?|terminal|\d|de substitution)/,
  // The title of a class is "Contrôle de gestion" or "Contrôle interne".
  /^controle (?:algo|bases? de|intro|logiciels?|statistiques|gestion fin)/,
  /\(controle\)$/,
  /(?<![a-z])epreuves?(?![a-z])|^qcm(?![a-z])/,
  // "Rattrapage" alone is also a class that takes place later.
  /rattrap\w+ (?:cc|cts?(?![a-z])|exam|partiel|controle)/,
  /(?<![a-z])(?:concours|capes|crpe|ecrits?|ora(?:l|ux)) blancs?(?![a-z])/,
  /^evaluations? (?:ue|m[12]|s\d|sur table|oral|cc|rattrapage|2e|ppp)(?![a-z])/,
  /(?:ue ?\d+\w?|ec ?\d)[ -]+evaluation(?=$| g\d| oral| sur table| - )/,
  /^eval(?![a-z])/,
  // "Oral projet tutoré". Not "Expression orale".
  /^ora(?:l|ux)(?![a-z])/,
])
// In lower case, these are ordinary words or initials.
const EXAM_CAPITALS = anyOf([
  /(?<![A-Za-z(]|liaison )CC ?\d?(?![A-Za-z)])/,
  // Not the master "M2 DS", not the initials in "(P6 DS)" and in "DS-MA".
  /(?<![A-Za-z(]|M\d |\(P[\d.]{1,4} )DS\d?(?![A-Za-z)-])/,
  /(?<![A-Za-z(])CTs?\d?(?![A-Za-z)-])/,
  /(?<![A-Za-z])[EÉ]VALUATIONS?(?! (?:DE|DES|DU|ET|EN|D')(?![A-Z]))(?![A-Z])/,
  /(?<=[ _])(?:ORAL(?![A-Z])|Oral$)/,
])
const AROUND_AN_EXAM = anyOf([
  /(?<![a-z])(?:prepa|corrections?|corrige|consultations?|revisions?)/,
  /^\W*(?:reunion|informations?|presentation|semaine|periode)/,
  /temps partiel|presentation de l|restitution/,
])
const DEFENCE = /(?<![a-z])soutenances?(?![a-z])/
const LATER = /(?<![a-z])rattrap/

/** "Examens Semestre 1": the exams of a period, without a course. */
const EXAMS_OF_A_PERIOD =
  /^\W*(?:(?:examens?|partiels?|evaluations?|semestres?|sessions?|chance|2e|2eme|[lms]?\d)(?![a-z\d])\W*)+$/
const LONGEST_EXAM = 6 * 60 * 60 * 1000

const isPeriod = (event: FetcherCalendarEvent, folded: string) => {
  const isLong = event.end.getTime() - event.start.getTime() > LONGEST_EXAM
  return (
    isLong &&
    (/(?<![a-z])(?:examens|partiels|evaluations)/.test(folded) ||
      EXAMS_OF_A_PERIOD.test(folded))
  )
}

const indexOf = (text: string, pattern: RegExp) =>
  pattern.exec(text)?.index ?? Infinity

/** "Correction Partiel" is a class, "CC1 et correction" is a test. */
const isExam = (title: string, folded: string) =>
  !DEFENCE.test(folded) &&
  Math.min(indexOf(folded, EXAM_WORDS), indexOf(title, EXAM_CAPITALS)) <
    indexOf(folded, AROUND_AN_EXAM)

/** Also for a class: a defence, or a class that takes place later. */
const readClassLabels = (folded: string): ReadingLabel[] => [
  ...(DEFENCE.test(folded) && !AROUND_AN_EXAM.test(folded)
    ? ["Soutenance" as const]
    : []),
  ...(LATER.test(folded) ? ["Rattrapage" as const] : []),
]

const readExamLabels = (folded: string): ReadingLabel[] => [
  ...(/(?<![a-z])ora(?:l|ux)(?![a-z])/.test(folded) ? ["Oral" as const] : []),
  ...(/(?<![a-z])(?:2|second|deux)\S* (?:session|chance)/.test(folded) &&
  !LATER.test(folded)
    ? ["Rattrapage" as const]
    : []),
  // The sitting of the students who have more time. "(1h30 + 30 min tiers
  // temps)" is the sitting of everybody.
  ...(/amenagements?(?: e?examens?|$)|^(?:1\/3|tiers) temps|- 1\/3 temps$/.test(
    folded,
  )
    ? ["Tiers temps" as const]
    : []),
]

interface Kind {
  type: EventType
  labels: ReadingLabel[]
}

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}
const TWO_TYPES =
  /(?<![A-Za-zÀ-ÿ])(?:(CM ?(?:[/+-]|ou) ?TD)|(CM ?[/+] ?TP)|(T[DP] ?[/+] ?T[DP]))(?![A-Za-zÀ-ÿ])/
const ONE_TYPE =
  /(?<![A-Za-zÀ-ÿ])(CM|TD|TP|cm|td|tp|Td|Tp)(?=[A-Ea-e]?(?:\d|[^A-Za-zÀ-ÿ]|$))/
const PROJECT =
  /(?<![A-Za-zÀ-ÿ])SA[EÉé](?![A-Za-zÀ-ÿ])|^projet(?![a-zà-ÿ])|^projets tutor/i

const readKind = (title: string): Kind => {
  // "C_CM_SO": a class about metal ("construction métallique").
  if (/^S?C_/.test(title)) return { type: EventType.CLASS, labels: [] }
  const two = TWO_TYPES.exec(title)
  if (two)
    return {
      type: EventType.CLASS,
      labels: [two[1] ? "CM-TD" : two[2] ? "CM-TP" : "TD-TP"],
    }
  const type = TYPES[ONE_TYPE.exec(title)?.[1].toUpperCase() ?? ""]
  if (type) return { type, labels: [] }
  // The groups do not say it: a group of labs also has meetings.
  return {
    type: PROJECT.test(title) ? EventType.PROJECT : EventType.CLASS,
    labels: [],
  }
}

const isRemote = (folded: string) =>
  /distanciel|asynchrone|a distance$|\((?:en )?visio(?: uniquement)?\)|en visio(?![a-z])/.test(
    folded,
  )
const isAlone = (folded: string) =>
  /travail (?:en )?autonomie|\(autonomie\)|- autonomie$/.test(folded)

// --- Title ---

/** "G04-H-L3CFI-Fiscalité": the group, that the description has in full. */
const GROUP_START = /^([A-Z])0?(\d{1,2})-(?:[A-Z]-)?(?:L3(?:CFI|MGT)-)?(?=.{3})/
const TYPE_START =
  /^(?:C_|(?:CM ?[/+-] ?T[DP]|T[DP] ?[/+] ?T[DP]|(CM|TD|TP)(\d{0,2}))[ _:-]+(?=[A-ZÀ-Þ][A-Za-zÀ-ÿ]|R ?\d))/
const TYPE_END =
  /(?:[ _:-]+|[ _:-]*\()(?:CM ?[/+-] ?TD|(CM|TD|TP|td|tp)(?: ?(\d{1,2}(?:[a-dA-D](?:\d[a-d])?)?))?)\)?[ -]?$/
/** "GRC" is a course, "GrC" is a group. */
const GROUP_WORD = "(?:[Gg]r ?|GR(?=[ \\d]) ?|(?:[Gg]roupe|GROUPE) )"
const NAMED_GROUP = "(\\d{1,2}(?:\\.\\d)?(?:[+-][\\d.]+)?|[A-K](?:[+-][A-K])?)"
/** "UE 11 TD Géographie": the type, after the code of the course. */
const TYPE_AFTER_CODE =
  /^(UE[ -]?\d{1,3}(?: ?- ?EC)?(?: -)?|R ?\d\.(?:[A-Z]{2,4}\.)?\d{1,2}(?: ?DN)?) (?:CM|TD|TP) (?=[A-ZÀ-Þ][A-Za-zÀ-ÿ])/
const NAMED_GROUP_START = new RegExp(
  `^${GROUP_WORD}${NAMED_GROUP}[ _:-]+(?=\\S*[A-Za-zÀ-ÿ]{2})`,
)
const NAMED_GROUP_END = new RegExp(
  `[ _:-]+(?:\\( ?)?${GROUP_WORD}${NAMED_GROUP}\\)?$`,
)

/** "SOA_RdM" with the line "SO_TDA", "IA1_PATHO" with "IA_TD1". */
const SHORT_GROUP_START = /^([A-Z]{2})([A-D]|\d)_(?=[A-Za-zÀ-ÿ]{3})/
/** "Gr MV - Climat" with the line "M1 STPE MV". */
const LETTERS_START = /^Gr ([A-Z]{2,3}) - (?=[A-Za-zÀ-ÿ]{3})/

const withoutShortGroup = (title: string, lines: string[]): string => {
  const [all = "", promotion, group] = SHORT_GROUP_START.exec(title) ?? []
  const written = new RegExp(`^${promotion}_T[DP](?:-T[DP])?${group}$`)
  if (all && lines.some((line) => written.test(line)))
    return title.slice(all.length)
  const [start = "", letters] = LETTERS_START.exec(title) ?? []
  return start && lines.some((line) => line.endsWith(` ${letters}`))
    ? title.slice(start.length)
    : title
}

/** What "Anglais Gr1 et Gr2" would leave. */
const DANGLING = /(?: (?:et|ou|de|en)| - T[DP]| ?[+,&(]|[/-])$/

interface CleanTitle {
  title: string
  groups: string[]
  notes: string[]
}

/** The number of "TP3b" is a group when a line is "3b", "TP3b" or "DN1_3b". */
const isGroupNumber = (number: string, lines: string[]) => {
  const after = /[a-z]$/i.test(number) ? "^|t[dp] ?|[_-]" : "^|t[dp] ?"
  const pattern = new RegExp(`(?:${after})${number}$`, "i")
  return lines.some((line) => pattern.test(line))
}

const readTitle = (title: string, lines: string[]): CleanTitle => {
  const keys = lines.map(keyOf)
  const hasType = TYPE_START.test(title)
  const groups: string[] = []
  const notes: string[] = []
  const dropType = (_: string, word?: string, number?: string) => {
    if (word && number && !isGroupNumber(number, lines))
      notes.push(`${word.toUpperCase()}${number}`)
    return ""
  }
  const dropGroup = (_: string, name: string) => {
    if (!keys.some((key) => key.includes(keyOf(`gr${name}`))))
      groups.push(`Gr ${name}`)
    return ""
  }
  const code = GROUP_START.exec(title)
  let clean =
    code &&
    lines.some((line) => new RegExp(`^${code[1]}0?${code[2]}\\D`).test(line))
      ? title.slice(code[0].length)
      : title
  clean = clean
    .replace(TYPE_START, dropType)
    .replace(TYPE_AFTER_CODE, "$1 ")
    .replace(NAMED_GROUP_START, dropGroup)
  clean = withoutShortGroup(clean, lines)
  for (let part = 0; part < 3; part++) {
    const before = clean
    clean = clean.replace(NAMED_GROUP_END, dropGroup)
    // "TD_SOA_CM": this CM is a subject, the class has its type already.
    if (!hasType) clean = clean.replace(TYPE_END, dropType)
    // "TD_Droit_GC4A": the description has the group "GC4A".
    const last = /[^_]_+([^_]+)$/.exec(clean)
    if (
      last &&
      (keys.includes(keyOf(last[1])) ||
        // "TD_MECA_7" with the line "Gr_7".
        (/^\d{1,2}$/.test(last[1]) && keys.includes(`gr${last[1]}`)))
    )
      clean = clean.slice(0, last.index + 1)
    if (clean === before) break
  }
  clean = squeeze(clean.replace(/_/g, " ")).replace(/[ :-]+$/, "")
  return /[A-Za-zÀ-ÿ]{3}/.test(clean) && !DANGLING.test(clean)
    ? { title: clean, groups, notes }
    : { title: squeeze(title.replace(/_/g, " ")), groups: [], notes: [] }
}

// --- Location ---

const readLocation = (location: string) =>
  unique(
    location
      .split(",")
      .map((room) =>
        squeeze(
          room
            // The screen, the camera and the size of the room.
            .replace(/(?:[_+-](?:TV|VP|TC(?:\/COMODAL)?(?:-PMR)?))$/i, "")
            .replace(/[-+]TB[/_]ECRAN(?:\/COMODAL)?$|\+\+TB$| ECRAN$/i, "")
            .replace(/ ?\/ ?(?:salle gradin[ée]e|multim[ée]dia)$/i, "")
            .replace(/_/g, " "),
        ),
      )
      .filter((room) => room && !/^\W*salle a preciser/.test(fold(room))),
  ).join(", ")

// --- Lines of the description ---

const NOISE =
  /^\(updated ?:|^intervenant a preciser$|^\d{10,}$|^[\W_]+$|^(?:autre|divers|xxxx|supprimer|merci|manifestation|cm|td|tp)$/
const SOFTWARE =
  /^(?:linux|windows|python|idle|pyzo|matlab|r|rstudio|git|gcc|langage c(?:\+\+)?|comsol.*|cst studio.*|sqlite3?|excel|microsoft office|libre ?office|envi \(.*|vm .*|chimera|avogadro.*|booking|docker|java|qt|solidworks|catia|labview|abaqus|qgis|kinovea)$/
/** Also one word in capitals: a subject, or a name without its first name. */
const REMARK =
  /^intervenant|^(?:amphi|salle|chariot) |^module optionnel$|^sans stage$/
const ONE_WORD = new RegExp(`^[${CAPITALS}]{6,}$`)

/** "REPORTÉ SUITE À LA GRÈVE _ TP Imagerie" */
const CANCELED =
  /^\W*(?:ANNUL[EÉ]E?S?|Annul[eé]e?s?|REPORT[EÉ]E?S?|Report[eé]e?s?)(?![A-Za-zÀ-ÿ])[^_:-]*[_:-]* *|[ _(-]+(?:ANNUL[EÉ]E?|annul[eé]e?)\)?$/

/** "REPORTÉ SUITE À LA GRÈVE": why, or that the class takes place later. */
const whyCanceled = (title: string) => {
  const words = squeeze(
    (CANCELED.exec(title)?.[0] ?? "").replace(/^[\W_]+|[\s_:(-]+$/g, ""),
  )
  return / |^report/i.test(words) ? [words] : []
}

/** "Droit des successions - M. DUPONT", "PPP (Mme Dupont)" */
const NAMED_AT_THE_END = new RegExp(
  `(?<! de| du| des| avec| par| et|cf)[ _(-]+((?:M\\.|Mr\\.?|Mme|MME) ?((?:D[aeiu] |DE |LE )?[${CAPITALS}][${CAPITALS}${SMALLS}'’-]{2,}))\\)?$`,
)

/** The title names the teacher when no line does, or repeats a line. */
const takeTeacherOfTitle = (title: string, teachers: string[]) => {
  const found = NAMED_AT_THE_END.exec(title)
  if (!found || found.index < 3) return { title, teachers }
  const isKnown = teachers.some((name) => fold(name).includes(fold(found[2])))
  if (teachers.length > 0 && !isKnown) return { title, teachers }
  return {
    title: title.slice(0, found.index).replace(/\s*\/\s*$/, ""),
    teachers: isKnown ? teachers : [found[1]],
  }
}

/** The office also stores the name of the course between the groups. */
const isCourse = (line: string, folded: string) =>
  /^[^\d_]{4,} [^\d_]{4,}$/.test(line) && folded.includes(fold(line))

export const univclermontReader: SchoolReader = (event): Reading => {
  const written = squeeze(event.title)
  const wholeTitle =
    written
      .replace(CANCELED, "")
      .replace(/^[\s*.;:/]+/, "")
      .replace(/[\s*]+$/, "") || written
  // "_" is a space for the words of an exam.
  const spaced = fold(wholeTitle).replace(/_/g, " ")

  const listed: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  let hasMoreTime = false
  for (const line of linesOf(event.description)) {
    const text = fold(line)
    if (NOISE.test(text)) continue
    if (/^tiers[ -]temps$/.test(text)) {
      hasMoreTime = true
      continue
    }
    const teacher = readTeacher(line, text)
    if (teacher) listed.push(teacher)
    else if (ONE_STUDENT.test(line) && !hasCommonWord(text)) continue
    else if (isCourse(line, spaced)) continue
    else if (SOFTWARE.test(text) || REMARK.test(text) || ONE_WORD.test(line))
      notes.push(line)
    else groups.push(line)
  }

  const { title, teachers } = takeTeacherOfTitle(wholeTitle, listed)
  const isTest = isExam(title, spaced) && !isPeriod(event, spaced)
  const kind: Kind = isTest
    ? { type: EventType.EXAM, labels: readExamLabels(spaced) }
    : readKind(title)
  // Two tests of one course differ by one word: their titles stay.
  const clean = isTest
    ? { title: squeeze(title.replace(/_/g, " ")), groups: [], notes: [] }
    : readTitle(title, groups)
  return {
    title: clean.title,
    location: readLocation(event.location),
    teachers,
    type: kind.type,
    labels: [
      ...kind.labels,
      ...readClassLabels(spaced),
      ...(isTest && hasMoreTime ? ["Tiers temps" as const] : []),
      ...(isRemote(spaced) ? ["À distance" as const] : []),
      ...(isAlone(spaced) ? ["En autonomie" as const] : []),
    ],
    groups: [...groups, ...clean.groups],
    canceled: CANCELED.test(written),
    notes: unique([
      ...whyCanceled(written),
      ...clean.notes,
      // Some classes have the surname of the teacher as a group.
      ...notes.filter((note) => !teachers.some((name) => name.includes(note))),
    ]),
  }
}
