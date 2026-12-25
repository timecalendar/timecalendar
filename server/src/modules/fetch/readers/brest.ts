import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { ReadingLabel } from "modules/fetch/readers/school-reader"
import {
  CAPITALS,
  fold,
  SMALLS,
  squeeze,
  unique,
} from "modules/fetch/readers/text"

/*
 * The University of Brest (UBO) and the teacher training college of Brittany
 * (INSPE) share their students and their habits: titles such as
 * "UE1.1 EC1 TD2 Maths" or "TD4 Droit du travail CC1 le 23/10/2026", and
 * teachers as "DUPONT Marie".
 */

// People

const SURNAME = new RegExp(`^[${CAPITALS}]+(?:['’-][${CAPITALS}]+)*-?$`)
const GIVEN_NAME = new RegExp(
  `^[${CAPITALS}][${SMALLS}]+(?:['’-][${CAPITALS}]?[${SMALLS}]+)*$`,
)
// What a group, a course or a place starts with here.
const NOT_A_SURNAME = new Set(
  (
    "CM TD TP TDA TDB TDU DIU DU UE EC PE PLC PLP BUT IUT IUEM UFR DUT LEA AES SPI PVP PEMF PINSPE FSTG CAPES CAPEPS CRPE LP LCE CPES DEUST PASS IAE INSPE UBO SUAPS CC CP BU EPS LV LV2 AEFE TES MAIF CAPPEI CAPEFE " +
    "LICENCE MASTER GROUPE GROUPES PARCOURS OPTION OPTIONS MAJEURE PORTAIL PROMO STAGE ANGLAIS ESPAGNOL ALLEMAND ITALIEN CHINOIS LETTRES HISTOIRE HISTOIRE-GEO GEOGRAPHIE PHYSIQUE CHIMIE BIOLOGIE GEOLOGIE MATHS MATHEMATIQUES INFORMATIQUE DROIT ECONOMIE GESTION SCIENCES MUSIQUE ARTS SPORT " +
    "PREPA PREVOIR LIGUE SALLE AMPHI BATIMENT GYMNASE LABO LABORATOIRE BIBLIOTHEQUE VISITE COURS SEANCE REUNION EXAMEN ENTREPRISE ASSOCIATION"
  ).split(" "),
)
const NOT_A_GIVEN_NAME =
  /^(?:Fonctionnaires?|Stagiaires?|Etudiante?s?|Droit|Groupes?|Tronc|Commune?s?|Enseignante?s?|Licence|Master|Parcours|Option|Promo|Voir|Salle|Amphi|Semestre|Mme|M|Filles?|Garçons?)$/i
const PARTICLE = /^(?:LE|LA|DE|DU|DES)$/
// "KONE Jean De Paul"
const GIVEN_PARTICLE = /^De$/

const lettersOf = (text: string) => text.replace(/[^\p{L}]/gu, "")

/**
 * "DUPONT Marie", "LE GALL - MARTIN Jean - Paul", "DUPONT Paul (CPD Breton)".
 * Anything that is not surely one person gives null.
 */
export const readBrestTeacher = (line: string): string | null => {
  if (line.length < 5 || line.length > 60) return null
  const words = line
    .replace(/^"+|"+$/g, "")
    .replace(/\s*\([^()]*\)$/, "")
    // "LE GALL - MARTIN" is one surname, and "Jean - Paul" one given name.
    .replace(/ - |- /g, "-")
    .trim()
    .split(/ +/)

  const surname: string[] = []
  const given: string[] = []
  for (const word of words) {
    const isSurname =
      (word.length > 1 && SURNAME.test(word)) ||
      (/^d[eu]$/.test(word) && surname.length > 0)
    if (given.length === 0 && isSurname) surname.push(word)
    else if (GIVEN_NAME.test(word) && !NOT_A_GIVEN_NAME.test(word))
      given.push(word)
    else return null
  }
  // "DUPONT Marie Martin Anne-Lise" is two people in one.
  const names = given.filter((word) => !GIVEN_PARTICLE.test(word))
  if (names.length === 0) return null
  if (names.length > (names.length < given.length ? 3 : 2)) return null
  if (surname.length === 0 || surname.length > 4) return null
  if (surname.some((word) => NOT_A_SURNAME.has(word) && word !== "DU"))
    return null
  // "DU Criminologie" is a diploma.
  if (surname[0] === "DU") return null
  const isReal = surname.some(
    (word) => lettersOf(word).length > 1 && !PARTICLE.test(word),
  )
  // "LE DU Marie": two particles are a surname, one is not.
  return isReal || surname.length > 1 ? words.join(" ") : null
}

// Exams

const EDGE = "(?:^|[^\\p{L}\\d])"
const END = "(?![\\p{L}\\d])"
// Whatever the title starts with, this is not a test.
const NEVER_AN_EXAM =
  /(?<!p)r[ée]vision|correction|r[ée]sultats|consultation|^\W*r[ée]union|bilan des|semaine|p[ée]riode|date limite|ne pas placer|blocage|examens de pr[ée]vention|soutenance|dernier jour/iu
const AROUND_AN_EXAM =
  /pr[ée]para?tion|pr[ée]pa(?![\p{L}])|entra[iî]nement|remise d|retour (?:sur|du|des|de|mcc)|perman?[ea]nce|vue? de l'examen|valider avant|calendrier|fonctionnement des|entretien avec le jury|m[ée]thodologie|pr[ée]sentation|assister|l['’][ée]valuation|global exam/iu
const STARTS_AS_EXAM =
  /^[^\p{L}\d]*(?:examens?|exams?|ctrl|partiel|galop|contr[oô]le (?:continu|ponctuel)|rattrapages?[ _]+(?:CC|CP|contr[oô]le))(?![\p{L}])/iu
const EXAM_WORDS = new RegExp(
  [
    `${EDGE}(?:examens?|exams?)${END}(?! (?:clinique|neuro|compl[ée]mentaire))`,
    `${EDGE}(?:partiels?|galops?|oraux|concours blancs?|ctrl)${END}`,
    `${EDGE}contr[oô]les? (?:continue?s?|ponctuels?|interm[ée]diaires?|terminal|terminaux|final|[ée]crit|de connaissances?)(?![\\p{L}])`,
    `${EDGE}[ée]preuves? (?:pratiques?|[ée]crites?|orales?|de substitution|du tronc commun|d['’]application)${END}`,
    `${EDGE}devoirs? (?:sur table|surveill[ée]s?)${END}`,
    // "Session 2" alone may count the sessions of a class.
    `S\\d{1,2} ?[- ] ?session ?\\d|session ?\\d (?:du )?S\\d|semestre ?\\d ?[-( ]+session`,
    `^(?:session ?2|(?:2[èe]me|2e|seconde) session|session (?:de )?remplacement)${END}`,
    `[ -]session ?2$|^oral session ?\\d|session (?:de )?(?:redoublement|rdbt)`,
    `^[ée]crit (?!et |pour |universitaire|professionnel|scientifique|r[ée]flexif)`,
    `^(?:grand oral|test de rentr[ée]e|devoirs? (?:de )?(?:maths|fran[çc]ais|anglais|physique|chimie))${END}`,
    // "Evaluation de l'UE2", "UE1 Evaluation" and "Évaluation SAE 1".
    `^[ée]valuation (?:de l['’])?(?:UE|SA[ÉE]) ?\\d|^UE ?\\d [ée]valuation$`,
    `(?:^|- )[ée]valuations? (?:pratiques?|orales?|[ée]crites?|finale|\\(QCM\\)|- S\\d)`,
    `rattrapages?[ _]+(?:C\\.?C|CP)(?![\\p{L}])|^rattrapages?(?! TD| cours| du ).{0,60}[ _+](?:CC|CP)(?![\\p{L}])|^rattrapage.*absences justifi`,
  ].join("|"),
  "iu",
)
// "CC M1" is a common course of the INSPE, never a test.
const SHORT_EXAM =
  /^[^\p{L}\d]*(?:CC ?\d?|CP|DS ?\d?|QCM)(?=[ :_-])(?! ?-? ?M[12](?![\p{L}\d]))(?! bilingue)|(?<![\p{L}\d])CC ?\d(?![\d/.])|[ -]CC ?\d?\s*(?:\([^)]*\))?$|[-–:] ?EVALUATION$/u
/** "Salle 04 Gymnase EXAMENS": the gymnasium only opens for the exams. */
const EXAM_ROOM = /(?<![\p{L}])EXAMENS$/u
// "Chimie marine écrit" and "Biosphère - Oral" are the two tests of one course.
// Behind a code or a type, "Écrit 1" and "Oral 2" are courses of the INSPE.
const TRAILING_TEST = new RegExp(
  `^(?!.*(?:${EDGE}(?:UE|EC|CM|T[DP]|SA[ÉE])[A-H]?[ \\d.]|pr[ée]pa|conduite|compr[ée]hension|expression|[àa] l['’])|.*(?:une|la|les|en|son|leur) (?:[ée]crit|oral|[ée]valuation)$)[^:]{4,}[ -](?:[ée]crit|oral|[ée]valuation)$`,
  "iu",
)
const RETAKE = /rattrapage|session ?2|(?:2[èe]me|seconde) session|substitution/i

// "(CC1 le 19/10, CC2 le 26/11)" is written on every class of the series: it
// says when the tests are, not that this class is one. On the day itself, the
// test is sometimes an event of its own, beside the class.
const TEST_NAME =
  "(?:C\\.? ?C\\.?|C\\.?P\\.?|QCM|[ÉEée]valuations?|[Oo]ral|[ÉEée]crit|TP not[ée])"
const MONTH =
  "(?:[Jj]anv|[Ff][ée]v|[Mm]ars|[Aa]vril|[Mm]ai|[Jj]uin|[Ss]ept|[Oo]ct|[Nn]ov|[Dd][ée]c)"
const ANNOUNCE = new RegExp(
  `(?:^|[^A-Za-zÀ-ÿ])${TEST_NAME}[^\\d]{0,30}\\d{0,2}(?: \\d{1,3} ?mn)?[^\\d]{0,25}(?:` +
    `\\d{2} ?[/.] ?\\d{1,2}|\\d ?[/.] ?\\d{2}|\\d{1,2}(?:,? \\d{1,2})* ${MONTH}|s[ée]ance \\d)`,
)

// Kinds of class

const KIND =
  /(?<![\p{L}\d])(CM|TD|TP)(?:\d{1,2}[A-Ha-h]?(?:bis)?|[A-H]\d?|s)?(?![\p{L}\d])/gu
// "Lire en CM2" and "préparation aux TP".
const NOT_A_KIND =
  /(?:(?:^|[^\p{L}])(?:en|au|aux|du|des|les|avec|sans)|classe de|cycle \d) $/iu
const PRIMARY_SCHOOL = /(?<![\p{L}\d])(?:CP|CE[12])(?![\p{L}\d])/u
const PROJECT = /(?<![\p{L}])(?:SA[ÉE]|projets? tutor[ée]s?)(?![\p{L}])/u

const readKind = (title: string): { type: EventType; label?: ReadingLabel } => {
  const both =
    /(?<![\p{L}\d])(CM|TD) ?\/ ?(TD|TP)(?![\p{L}\d])/u.exec(title) ??
    /(?<![\p{L}\d])C(TD)(?![\p{L}])/u.exec(title)
  if (both) {
    const label =
      both[2] === "TP" ? (both[1] === "CM" ? "CM-TP" : "TD-TP") : "CM-TD"
    return { type: EventType.CLASS, label }
  }

  const inBrackets = /\((CM|TD|TP)\)/i.exec(title)?.[1]
  const written = [...title.matchAll(KIND)].find(
    (match) =>
      !NOT_A_KIND.test(
        title.slice(Math.max(0, match.index - 14), match.index),
      ) && !(/^CM[12]$/.test(match[0]) && PRIMARY_SCHOOL.test(title)),
  )?.[1]
  const last = /[ -](cm|td|tp)$/.exec(title)?.[1]
  switch ((inBrackets ?? written ?? last)?.toUpperCase()) {
    case "CM":
      return { type: EventType.CM }
    case "TD":
      return { type: EventType.TD }
    case "TP":
      return { type: EventType.TP }
  }
  return { type: PROJECT.test(title) ? EventType.PROJECT : EventType.CLASS }
}

// Titles

const SEPARATOR = "[\\s\\-–:/.,_*]*"
const CODE = new RegExp(
  `^(?:${[
    "U\\.?E\\.? ?\\d+(?:[.-]\\d+)*(?![\\p{L}]|\\.?\\d)",
    "UE ?[A-I](?= ?[-:/ ])",
    "UE\\d+(?:\\.\\d+)*[-/ .]*EC ?\\d+(?:\\.\\d+)*(?![\\p{L}\\d])",
    "EC ?\\d+(?:\\.\\d+)*(?![\\p{L}])",
    "U\\d{1,3}(?:[.-]\\d+)?(?![\\p{L}\\d])",
    "R\\d\\.\\d\\d(?!\\d)",
  ].join("|")})${SEPARATOR}`,
  "u",
)
const SEMESTER = new RegExp(
  `^\\(?S(?:0?[1-9]|0?10)\\)?(?![\\p{L}\\d'’])${SEPARATOR}`,
  "u",
)
const LEADING_KIND = new RegExp(
  `^(?:\\((?:CM|TD|TP)\\)|(?:CM|TD|TP)(?:\\d{1,2}[A-Ha-h]?(?:bis)?|[A-H]\\d?)?(?![\\p{L}\\d]))\\*?` +
    `(?: ?(?:n° ?)?(?:\\d{1,2}[A-Ha-h]?|[A-H]\\d?)(?![\\p{L}\\d'’]|-[\\p{L}]))?(?! ?/ ?\\d)${SEPARATOR}`,
  "u",
)
const LEADING_GROUP = new RegExp(
  `^\\(?(?:[Gg]rp?|GR|[Gg]pe?|[Gg]roupes?)\\.? ?(?:\\d{1,2} ?[A-H]?|[A-Z]\\d?)(?![\\p{L}\\d'’+])\\)?${SEPARATOR}`,
  "u",
)
const LEADING_YEAR =
  /^(?:CC )?(?:L[123]|M[12]|LEA ?\d)(?: ?(?:APAS|MEEF|EOPS|SPES|STAPS|AES|EDM|ES|EM|MAN|PPPE|SE[-/]PPPE|SE|MS))*\s*[-–:][\s–:-]*/
// Sport: "TD L1 gr 10 : Anglais". INSPE: "CC M1 TD - gr. TD 1a : TD : Évaluer".
const LEADING_SERIES =
  /^(?:CC M[12] (?:TD|CM)(?![\p{L}])[^:]{0,40}|(?:CM|TD|TP) (?:L[123]|M[12])[^:]{0,45}?)\s*:\s*(?=\S)|^(?:TD|TP) L[123](?: [A-Z]{2,4})? [Gg][Rr] ?\d{1,2}\s*[-:]\s*(?=\S{3})/u
// "HG TPB parcours citoyen", "EPS : CM Sports": the subject, then the kind.
const KIND_AFTER_SUBJECT =
  /^(?!CC|CM|TD|TP|UE|EC)([A-Z]{2,4}(?: ?[:-])? ?)(?<=\W)((?:CM|TD|TP)(?: ?[A-H]\d?)?)(?![\p{L}\d])[ :-]*(?=(?!(?:par|ou|et|en) |gr)\p{L}{2})/u
const TRAILING_GROUPS = [
  /[\s–:/-]+\(?(?:TD |TP )?(?:gr|grp|gpe|gp|groupe)\.? ?(?:T[DP] ?)?(?:\d{1,2}[A-H]?|[A-H]\d?)(?: ?[/&,-] ?\d)*\)?$/i,
  /[\s–:/-]+\(?(?:CM|TD|TP)(?: ?\d{1,2}[A-Ha-h]?| ?[A-H]\d?)?\)?$/,
]
const TRAILING_SEMESTER =
  /[\s–:/-]*\(S(?:0?\d|0?10)\)$|[\s–:/-]+S(?:0?\d|0?10)\)?$/i

const DANGLING =
  /^(?:et|ou|du|de|des|la|le|avec) | (?:et|ou|du|de|des|la|le|les|avec|en|pour|par|groupes?|grp?|n°|\+)$/i

// "Séance 7", "Optionnelle" and "Voir planning" are no name without what stands before.
const NOT_A_COURSE =
  /^(?:s[ée]ance|cours|groupe)s?(?: ?\d+)?$|^voir |^optionnel(?:le)?s?(?![\p{L}])/iu

const isCourse = (text: string) =>
  lettersOf(text).length >= 3 &&
  !DANGLING.test(text) &&
  !NOT_A_COURSE.test(text)

const trimMarks = (text: string) =>
  text.replace(/^[\s\-–:/.,_)>+$*!?]+|[\s\-–:/,_(*]+$/g, "")

/** "TD04", "gr. 4" and "Gr 04 A" hold the number 4: the same group. */
const keysOf = (group: string): string[] =>
  [
    ...fold(group).matchAll(
      /(?<![a-z\d])(?:(?:groupes?|grp?|gpe?|tdu?|tp|cm)\.? ?)+0*(\d{1,2} ?[a-h]?|[a-z]\d?)(?![a-z\d])|(?<![a-z\d])0*(\d{1,2}[a-h]?|[a-h]\d?|[a-z]$)(?![a-z\d])/g,
    ),
  ].map((match) => (match[1] ?? match[2]).replace(" ", ""))

/** "2a" and "2b" look the same, "2a" and "1" do not. */
const shapeOf = (key: string) => key.replace(/\d+/, "0").replace(/[a-z]/, "a")

const isSaid = (group: string, groups: string[]) => {
  const keys = keysOf(group)
  const said = groups.flatMap(keysOf)
  // "Gr 10 A" is a part of the group 10.
  const isPart = (key: string, of: string) =>
    key === of || key.replace(/(?<=\d)[a-h]$/, "") === of
  // "TP2A" says more than the groups "TP2A TP2B": one of them only.
  if (keys.length > 0)
    return (
      keys.every((key) => said.some((other) => isPart(other, key))) &&
      said.every((other) =>
        keys.some(
          (key) => isPart(other, key) || shapeOf(key) !== shapeOf(other),
        ),
      )
    )
  const word = fold(group)
  return groups.some((other) => fold(other).includes(word))
}

/** "U.E. 1.1 - " and "UE1.1" are the same code. */
const codeOf = (text: string) =>
  text
    .replace(/[\s\-–:/.,_*]+$/, "")
    .replace(/U\.?E\.? ?(?=[\dA-I])/, "UE")
    .replace(/EC (?=\d)/, "EC")

// "Arts TP2 A1" for the group "L1 PE Gr. A1".
const withoutLastGroup = (text: string, groups: string[]) => {
  const last = /(?<!(?:gr|grp|gpe|gp|groupe)\.?) ([A-H]\d)$/i.exec(text)?.[1]
  return last && groups.length > 0 && isSaid(last, groups)
    ? text.slice(0, -3)
    : text
}

const cleanTitle = (title: string, groups: string[]) => {
  const announced: string[] = []
  const codes: string[] = []
  const removed: string[] = []

  let text = title.replace(/ ?\(([^()]*)\)/g, (whole, inside: string) => {
    if (!ANNOUNCE.test(inside)) return whole
    announced.push(inside)
    return ""
  })
  const at = ANNOUNCE.exec(text)?.index ?? 0
  if (at > 5) {
    // "05/11/2026 - CC2 le 27/11": the name of the first test was forgotten.
    const start =
      / \d\d\/\d\d\/\d{4}[\s-]*$/.exec(text.slice(0, at))?.index ?? at
    announced.push(text.slice(start).replace(/^[\s\-–:,;(]+/, ""))
    text = text.slice(0, start).replace(/[\s\-–:,;(&]+$/, "")
  }
  text = text.replace(/^[*?!]+ ?/, "")
  const whole = text

  const series = LEADING_SERIES.exec(text)?.[0]
  if (series) {
    removed.push(series)
    text = text.slice(series.length)
  }
  for (let turn = 0; turn < 8; turn++) {
    const code = CODE.exec(text)?.[0]
    const semester = SEMESTER.exec(text)?.[0]
    const group =
      LEADING_KIND.exec(text)?.[0] ??
      LEADING_GROUP.exec(text)?.[0] ??
      LEADING_YEAR.exec(text)?.[0]
    const found = code ?? semester ?? group
    if (!found) break
    if (code) codes.push(codeOf(code))
    else if (!semester && group) removed.push(group)
    text = text.slice(found.length)
    // "UE5 EC Anglais": the number of the EC was forgotten.
    if (code) text = text.replace(/^EC (?=\p{L}{3})/u, "")
  }
  const subject = KIND_AFTER_SUBJECT.exec(text)
  if (subject) {
    removed.push(subject[2])
    text = subject[1] + text.slice(subject[0].length)
  }
  for (let turn = 0; turn < 4; turn++) {
    const before = text
    text = text.replace(TRAILING_SEMESTER, "")
    for (const pattern of TRAILING_GROUPS)
      text = text.replace(pattern, (found) => {
        removed.push(found)
        return ""
      })
    text = withoutLastGroup(text, groups)
    if (text === before) break
  }
  // Law: "TD Anglais 06" is the group 6.
  const lawGroup = /^\W*TD/.test(whole) && / ((?:0|1)\d)$/.exec(text)?.[1]
  if (lawGroup && isCourse(text.slice(0, -3))) {
    removed.push(`TD ${lawGroup}`)
    text = text.slice(0, -3)
  }
  text = trimMarks(text.replace(/^n°\s?\d+\s*/i, ""))

  if (!isCourse(text))
    return { title: trimMarks(whole), announced, groups: [], notes: [] }

  // "TD 1a" is a group. "TP2" may be the second class of a series: a note.
  const left = unique(
    removed
      .map((part) => trimMarks(part.replace(/[()]/g, "")))
      // "TD L2 gr K" is the group K of the second year.
      .map((part) => part.replace(/^(?:CM|TD|TP) (?=[LM]\d)/, ""))
      .filter((part) => !(groups.length > 0 && /^[LM]\d$/.test(part)))
      .filter((part) => !/^(?:CM|TD|TP)?$/.test(part))
      .filter((part) => !isSaid(part.replace(/^CC M/, "M"), groups)),
  )
  const isGroup = (part: string) => !/^(?:CM|TD|TP) ?(?:n° ?)?\d*$/.test(part)
  return {
    title: text.startsWith("µ") ? text : text[0].toUpperCase() + text.slice(1),
    announced,
    groups: left.filter(isGroup),
    notes: [
      ...(codes.length > 0 ? [unique(codes).join(" ")] : []),
      ...left.filter((part) => !isGroup(part)),
    ],
  }
}

// The class

// "ANNULATION DU CM : Biologie", never "Annulation des contrats".
const CANCELED =
  /^(?:annulation(?:(?: d[ue])? (?:cours|CM|TD|TP)(?![\p{L}\d])|(?=\s*(?:[:-]|$)))|annul[ée]e?s?(?![\p{L}\d]))[\s:-]*/iu
const ONLINE =
  /distanciel|en ligne|(?<!\p{L})visio(?! ?\))|e.?learning|a?synchrone/iu

// "Du mémoire à la soutenance" is a class about it.
const isDefence = (title: string) =>
  /soutenance/i.test(title) &&
  !AROUND_AN_EXAM.test(title) &&
  !/ (?:[àa]|de|pour) (?:la |une )?soutenance/i.test(title) &&
  [EventType.CLASS, EventType.PROJECT].includes(readKind(title).type)

const readLabels = (
  title: string,
  rooms: string[],
  exam: boolean,
): ReadingLabel[] => [
  ...(ONLINE.test(title) ||
  (rooms.length > 0 && rooms.every((room) => ONLINE.test(room)))
    ? ["À distance" as const]
    : []),
  ...(/en autonomie|travail autonome/i.test(title)
    ? ["En autonomie" as const]
    : []),
  ...(isDefence(title) ? ["Soutenance" as const] : []),
  ...(exam && /(?<!\p{L})ora(?:l|ux)(?!\p{L})|orale/iu.test(title)
    ? ["Oral" as const]
    : []),
  ...((exam && RETAKE.test(title)) ||
  (/rattrapage/i.test(title) && !/(?<!p)r[ée]vision/i.test(title))
    ? ["Rattrapage" as const]
    : []),
  ...(/\((?:tiers[ -]temps|1\/3 temps)\)$/i.test(title)
    ? ["Tiers temps" as const]
    : []),
]

const isPerson = (text: string) =>
  readBrestTeacher(text) !== null ||
  readBrestTeacher(text.replace(/^(\S+) (.+)$/, "$2 $1")) !== null ||
  // A surname alone, or "Anne-Lise Martin".
  (SURNAME.test(text) && text.length > 4) ||
  (GIVEN_NAME.test(text.replace(" ", "-")) && /^\S+-\S+ \S+$/.test(text))

/** The defence and the second chance of one student: nobody needs the name. */
const hideStudent = (title: string) => {
  const defence = /^((?:visio )?soutenance) (.+)$/i.exec(title)
  if (defence && isPerson(defence[2].split(" - ")[0])) return defence[1]
  const [, exam, student] =
    /^(session (?:de )?remplacement.*[^\p{L}]) ?(\p{L}+ \p{Lu}{3,})$/iu.exec(
      title,
    ) ?? []
  return student && isPerson(student) ? exam.trim() : title
}

/** What the title says, once the groups and the rooms are known. */
export const readBrestTitle = (
  event: FetcherCalendarEvent,
  groups: string[],
  rooms: string[],
) => {
  const written = squeeze(event.title.replace(/\/!\\/g, " "))
  const canceled = CANCELED.test(written)
  const title = hideStudent(written.replace(CANCELED, "") || written)
  const clean = cleanTitle(title, groups)
  // The dates of the tests are out: what is left says if the class is one. But
  // "Rattrapage Algèbre CC1 le 02/12" is the test, never a class.
  const left =
    clean.announced.length > 0 && !/^rattrapage/i.test(title)
      ? clean.title
      : title
  const kind = readKind(title)
  const exam =
    !NEVER_AN_EXAM.test(left) &&
    (STARTS_AS_EXAM.test(left) ||
      (kind.type === EventType.CLASS &&
        rooms.some((room) => EXAM_ROOM.test(room.trim()))) ||
      TRAILING_TEST.test(left) ||
      ((EXAM_WORDS.test(left) || SHORT_EXAM.test(left)) &&
        !AROUND_AN_EXAM.test(left)))

  return {
    // The title of an exam says its year, its session and its room.
    title: exam ? trimMarks(title) : clean.title,
    canceled,
    type: exam ? EventType.EXAM : kind.type,
    labels: [
      ...(kind.label && !exam ? [kind.label] : []),
      ...readLabels(left, rooms, exam),
    ],
    groups: exam ? [] : clean.groups,
    notes: exam ? [] : [...clean.announced, ...clean.notes],
  }
}

// Rooms

const NO_ROOM =
  /^(?:-|[àa] d[ée]finir|salle (?:non encore d[ée]finie|[àa] d[ée]finir))$/i

const NO_LIFT = / ?\(?(?:inaccess(?:\.|ible)|non accessible) PMR\)?/i

/** Who uses a wheelchair must know: it goes in the notes. */
export const readBrestAccess = (rooms: string[]): string[] =>
  rooms
    .filter((room) => NO_LIFT.test(room))
    .map((room) => `${readBrestRooms([room])[0]} : non accessible PMR`)

/** "Salle B02 (cap.39)", "B013 (DEG- priorité handiversité)" and "B 35**". */
export const readBrestRooms = (rooms: string[]): string[] =>
  unique(
    rooms
      .map((room) =>
        squeeze(
          squeeze(room)
            .replace(
              /\((?:cap\. ?\d+[^)]*|\d+ (?:places|pl?\.?)|\d+)\)|-- ?\d+ places/gi,
              " ",
            )
            .replace(
              /\([^()]*(?:priorit|prioirit|handiversit|commodale|[ée]cran|UFR DEG|clef|tel \d|piano)[^()]*\)+/gi,
              " ",
            )
            .replace(NO_LIFT, "")
            .replace(/\)\)$/, ")")
            .replace(/[\s*-]+$/, ""),
        ),
      )
      .filter((room) => room && !NO_ROOM.test(room)),
  )
