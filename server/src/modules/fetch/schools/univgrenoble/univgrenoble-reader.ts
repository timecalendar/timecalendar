import { EventType } from "modules/fetch/models/event.model"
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
 * ADE, without any label. The title is free text. The description has one
 * resource per line: the groups, the name of the module, then the teachers in
 * capitals ("DUPONT MARIE"), and the remarks of the office.
 */

/** Of a folded text: its words, separated by one space. */
const keyOf = (text: string) => text.replace(/[^a-z0-9]+/g, " ").trim()

const anyOf = (patterns: RegExp[]) =>
  new RegExp(patterns.map((pattern) => pattern.source).join("|"))

// --- Teachers ---

const NAME = new RegExp(
  `^[${CAPITALS}][${CAPITALS}'’-]+(?: [${CAPITALS}'’.-]+){0,5}(?: [${CAPITALS}][${SMALLS}]+(?:[ -][${CAPITALS}][${SMALLS}]+){0,2})?$`,
)
/**
 * A name in capitals and a module in capitals look the same. These are common
 * words of modules, groups, places and offices.
 */
const NOT_A_NAME = new Set(
  (
    "et ou des pour par avec sur sous aux en dans of for the and in to on " +
    "l1 l2 l3 m1 m2 ue ec lp lpc pe cpe sae iae inspe ofc las cls ppp psd diu du but dut deust pass cm td tp cc ct ds dst fi fc fa ti mcpc kine staps svt ens " +
    "ects vac non oui a b c gr grp gpe groupe groupes option parcours semestre promo licence licences master masters magistere portail section classe annee " +
    "amphi salle campus batiment minibus gymnase reunion scolarite secretariat accueil immersion tutorat stage stages projet projets soutien soutenance " +
    "soutenances examen examens evaluation controle continu cours enseignant enseignante enseignants intervenant attente definir trouver anglais espagnol " +
    "allemand italien russe chinois japonais arabe portugais francais langue langues english french lettres litterature histoire geographie economie eco droit " +
    "fiscalite gestion finance finances comptabilite sociologie psychologie philosophie politique politiques science sciences theorie pratique pratiques " +
    "math maths mathematiques physique chimie biologie biotechnology dna cancer clinique sante publique pharmacologie anatomie kinesitherapie therapeutique " +
    "musculo squelettique maladies transmissibles biomedicaments moleculaires remise niveau introduction bases generale general aspects analyse accompagner " +
    "changement communication lasers laser simulation modelisation imagerie systemes systems signal traitement informatique bureautique numerique electronique " +
    "acoustique thermique optique mecanique genie materiaux statistique statistiques logistique linguistique didactique nucleaire nucleaires surete dechets " +
    "demantelement reacteurs neutronique risques qualite rayonnements interaction matiere champ environnement methodo methodologie rech recherche research " +
    "international internationale offre formation entreprise insertion professionnelle specialite appliquee applique sport sports ski athletisme natation"
  ).split(" "),
)
/** "NEUTRONIQUES", "INSTRUMENTATION": long words with the end of a noun. */
const NOUN_END = /^[a-z]{4,}(?:tions?|ogies?|iques|ments|ismes?|ites?s)$/

const readTeacher = (line: string): string | null => {
  const name = line
    .replace(/ (?:en attente|\([àa] v[ée]rif[^)]*\))$/i, "")
    .replace(/^[A-Z]-(?=[A-Z]{2})/, "")
  if (name.length > 45 || !name.includes(" ") || !NAME.test(name)) return null
  const words = keyOf(fold(name)).split(" ")
  return words.some((word) => word.length > 2) &&
    !words.some((word) => NOT_A_NAME.has(word) || NOUN_END.test(word))
    ? name
    : null
}

// --- Type ---

const EXAM_WORDS = anyOf([
  /(?<![a-z])exam(?:en)?s?(?![a-z])/,
  /(?<![a-z])(?:partiels?|galops?|qcm note)(?![a-z])/,
  /(?<![a-z])rattrapages? (?:du |de l['’]|de )?(?:ecrit|oral|interrogation)/,
  /(?<![a-z])tests? de positionnement/,
  /(?<![a-z])session balai/,
  /(?<![a-z])(?:2n?de?|2e|2eme|seconde|deuxieme) (?:session|chance)(?![a-z])/,
  /(?<![a-z])controles? (?:continue?|terminal|r ?\d|n°|\d)/,
  /(?<![a-z])epreuves?(?![a-z])|^r\d\.\d\d controle /,
  /(?<![a-z])(?:final test|mid-?term)(?![a-z])/,
  /(?<![a-z])evaluation (?:sae|connaissances|finale|terminale|n°|\d)/,
  /(?<![a-z])1\/3 ?t(?:em)?ps/,
  // "Tiers-temps supplémentaire": the end of an exam, for some students.
  /^tiers[ -]temps|[ -]tiers[ -]temps$/,
])
// In lower case, these are ordinary words or initials.
const EXAM_CAPITALS = anyOf([
  /(?<![A-Za-z])(?:CC|DS|C\.C\.?)\d{0,2}[a-c]?(?![A-Za-z])/,
  /^CT[ -]|(?:UE ?\d*|Examen|Evaluation)[ -]CT(?![A-Za-z])| CT$/,
  // "Evaluation FRAN 50.1". Not "Evaluation des politiques".
  /^[EÉ](?:valuation|VALUATION) (?=[A-Z]{3})/,
  /\d (?:[EÉ]valuation|[EÉ]VALUATION)$/,
])
const AROUND_AN_EXAM =
  /prepa|corrections?|corrige|consultations?|revisions?|^\W*org\w+ion|periode|examens? cliniques?|temps partiel|rapport de stage et|retour|(?<![a-z])copies(?![a-z])/

const indexOf = (text: string, pattern: RegExp) =>
  pattern.exec(text)?.index ?? Infinity

/** "Correction du CC1" is a class, "CC1 et correction" is a test. */
const isExam = (title: string, folded: string) =>
  !/soutenance/.test(folded) &&
  Math.min(indexOf(folded, EXAM_WORDS), indexOf(title, EXAM_CAPITALS)) <
    indexOf(folded, AROUND_AN_EXAM)

/** ADE stores "exam" as an activity of its own. */
const EXAM_LINE =
  /^(?:[a-z]+_)?(?:examens?(?! clinique)(?: .{0,25})?|controle continu)$/

/** "Examens S1/S3": the weeks of the exams, or the slot of one of them. */
const WITHOUT_COURSE =
  /^(?:(?:examens?|exam|sessions?|partiels?|seconde|deuxieme|2n?de|chance|rattrapages?|remplacement|sur|convocation|convoques?|etudiants?|semestres?|sem|pairs?|impairs?|fi|fa|et|du|des|de|d|en|\d+|[slm]\d+)(?: |$))+$/

/** A defence and a slot without a course are in the calendar of the exams. */
const isExamLineRight = (folded: string) =>
  indexOf(folded, AROUND_AN_EXAM) === Infinity &&
  !/soutenance/.test(folded) &&
  !WITHOUT_COURSE.test(keyOf(folded))

const readLabels = (folded: string): ReadingLabel[] => [
  ...(/soutenance/.test(folded) ? ["Soutenance" as const] : []),
  ...(/(?<![a-z])rattrapages?(?![a-z])/.test(folded)
    ? ["Rattrapage" as const]
    : []),
]

const readExamLabels = (folded: string): ReadingLabel[] => [
  ...(/(?<![a-z])ora(?:l|ux)(?![a-z])/.test(folded) ? ["Oral" as const] : []),
  ...(/rattrapage|balai|(?:2|second|deux)\S* (?:session|chance)|session 2/.test(
    folded,
  )
    ? ["Rattrapage" as const]
    : []),
  ...(/tiers[ -]?temps|1\/3 ?t(?:em)?ps/.test(folded)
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
  /(?<![A-Za-zÀ-ÿ])(?:(CTD|CM ?[/-] ?TD|CMTD)|(CM ?\/ ?TP)|(TD ?\/ ?TP))(?![A-Za-zÀ-ÿ])/
const ONE_TYPE =
  /(?<![A-Za-zÀ-ÿ])(CM|TD|TP|cm|td|tp|Td|Tp)(?=[A-Ea-e]?(?:\d|[^A-Za-zÀ-ÿ]|$))/
const PROJECT = /(?<![A-Za-zÀ-ÿ])SA[EÉé](?![A-Za-zÀ-ÿ])|^projets?(?![a-zà-ÿ])/i

const readTypeWord = (text: string): EventType | undefined =>
  TYPES[ONE_TYPE.exec(text)?.[1].toUpperCase() ?? ""]

const readKind = (title: string): Kind => {
  const two = TWO_TYPES.exec(title)
  if (two)
    return {
      type: EventType.CLASS,
      labels: [two[1] ? "CM-TD" : two[2] ? "CM-TP" : "TD-TP"],
    }
  const type = readTypeWord(title)
  if (type) return { type, labels: [] }
  if (/magistral/i.test(title)) return { type: EventType.CM, labels: [] }
  if (PROJECT.test(title)) return { type: EventType.PROJECT, labels: [] }
  // The groups do not say it: a group of labs also has meetings and stages.
  return { type: EventType.CLASS, labels: [] }
}

// --- Title ---

const MODULE_CODE = /^(?:[RP]|SA[EÉ]) ?\d\.(?:[A-Z]{1,4}\.)?\d{1,2}/
/** "R3.08 TD [B1 SB]": the name of the course is only in the description. */
const ONLY_A_CODE =
  /^((?:[RP]|SA[EÉ]) ?\d\.(?:[A-Z]{1,4}\.)?\d{1,2})[a-z]?(?: *(?:CM|TD|TP)\d*)?(?: *\[([^\] ]*)[^\]]*\])?(?: A \d{1,2}H\d{0,2})?$/
/**
 * "43-CM Droit rural -ij1j2" and "TD-08-Droit rural-e1-gr2": the number of the
 * course, then the letters of its groups, that the description explains.
 */
const NUMBERED = /^(?:TD-)?\d{2}-/
const GROUP_LETTERS =
  /(?: ?- ?(?:gr ?\d{1,2}(?: et gr ?\d)?|(?:[a-l]\d?){1,12}))+$/

const START =
  /^(?:CTD|CM ?[/-] ?T[DP]|CMTD|TD ?\/ ?TP|(CM|TD|TP)(\d{0,2}))(?: ?[:-] ?| )(?=[^\d\s[(]{3})/
const MIDDLE = / - (?:CM|TD|TP)(?= - )/
const END = /(?:[ _]*[-:]? ?(CM|TD|TP) ?(\d{0,2})| \((?:CM|TD|TP)\))$/

interface CleanTitle {
  title: string
  groups: string[]
  notes: string[]
}

/** "TP groupe 1 - Robust Control", without its type. */
const FIRST_GROUP =
  /^(g(?:pe?|rp?e?|roupe)\.? ?(?:\d{1,2}|[A-Z]))(?![A-Za-zÀ-ÿ\d/+]|\.\d)[ :-]+/i

const readTitle = (
  title: string,
  modules: string[],
  hasGroups: boolean,
): CleanTitle => {
  const only = ONLY_A_CODE.exec(title)
  if (only) {
    const name = modules.find(
      (line) => line.startsWith(only[1]) && line.length > only[1].length + 3,
    )
    return {
      title: name ?? title,
      // "[B1 SB]": the group, that also has a line, and the kind of room.
      groups: name && only[2] && !hasGroups ? [only[2]] : [],
      notes: [],
    }
  }
  const groups: string[] = []
  const notes: string[] = []
  let clean = title
  if (NUMBERED.test(title))
    clean = title
      .replace(GROUP_LETTERS, (letters) => {
        const group = /gr ?\d{1,2}(?: et gr ?\d)?/.exec(letters)
        if (group) groups.push(group[0])
        return ""
      })
      .replace(NUMBERED, "")
  const keepNumber = (_: string, word?: string, number?: string) => {
    if (word && number) notes.push(`${word}${number}`)
    return ""
  }
  clean = clean
    .replace(START, keepNumber)
    .replace(MIDDLE, "")
    .replace(END, keepNumber)
    .trim()
  const first = FIRST_GROUP.exec(clean)
  if (first && /[A-Za-zÀ-ÿ]{3}/.test(clean.slice(first[0].length))) {
    groups.push(first[1])
    clean = clean.slice(first[0].length)
  }
  return /[A-Za-zÀ-ÿ]{3}/.test(clean)
    ? { title: clean, groups, notes }
    : { title, groups: [], notes: [] }
}

// --- Location ---

const NO_ROOM = /non definie|en attente|a preciser|^pas de salles?/
const readLocation = (location: string) =>
  unique(
    location
      .split(",")
      .map((room) =>
        squeeze(
          room
            // The seats, and the video projector.
            .replace(
              / *\(\d{1,4}(?: ?(?:pl\.?|places?|pers\.?|postes?[^)]*))?\)/i,
              "",
            )
            .replace(/[ _-]*vid[eé]o ?-?(?:fixe?|proj.*)?$/i, "")
            .replace(/[ _-]*vid[eé]o ?fixe visio-?conf[eé]rence$/i, "")
            .replace(/^[ *]+/, "")
            .replace(/_/g, " "),
        ),
      )
      .filter((room) => room && !NO_ROOM.test(fold(room))),
  ).join(", ")

// --- Lines of the description ---

const NOISE = anyOf([
  /enseignant.{0,4}en attente|^\W*enseignant a definir|^\?+ ?enseignant/,
  /^nom non communique|^vac(?:ataire)? a trouver|^enseignements? en presentiel/,
  /^vac\d? a attribuer|^inspe interne$|^z fantome|^ordi \d$|^mollier$/,
  /^dlst_calendrier|^calcul du nombre d'heure|^alternant facturable|^minibus/,
])
/**
 * "PaulD" or "C. P.": one apprentice, that the office stores next to the
 * groups. It is nobody else's business.
 */
const ONE_STUDENT = /^(?:[A-Z][a-zà-ÿ]+[A-Z]{1,2}|[A-Z]\. ?[A-Z]\.)$/
/**
 * The groups of the sport students ("SHIFT 2") come with the athletes who
 * follow them. The teacher is the last name, after the group.
 */
const WITH_ATHLETES = /^SHIFT \d/m
/** "Marie DUPONT": an athlete too, the teachers have the family name first. */
const FIRST_NAME_FIRST = /^[A-Z][a-zà-ÿ-]+ [A-Z]{2}[A-Z'-]*$/
/** "5ABC0123_2026_S9_TD_G6": code, year, semester, type and group. */
const CODED = /^\w+?_\d{4}_S\d+_([A-Z]+)_(G\w+)$/
const CODED_KINDS: Record<string, Kind> = {
  CM: { type: EventType.CM, labels: [] },
  CTD: { type: EventType.CLASS, labels: ["CM-TD"] },
  TD: { type: EventType.TD, labels: [] },
  TP: { type: EventType.TP, labels: [] },
  TPG: { type: EventType.TP, labels: [] },
  EXAMEN: { type: EventType.EXAM, labels: [] },
  PROJET: { type: EventType.PROJECT, labels: [] },
}
const GROUP =
  /(?<![A-Za-zÀ-ÿ])(?:[LM][1-3]|LP|BUT ?\d?|DUT|DU|DIU|FI|FC|FA|FASP\d|FGSP\d|FGSM\d|DFGSM\w*|UELC|PASS|LAS|TC\d|G(?:pe|r(?:pe?|oupes?)?)\.? ?\d*[A-Z]?|T[DP][A-E]?\d+|CM\d+|S\d|INP|PEIP|DCG|TEDS|[1-6](?:e|è|è?me|er|ère) ann[ée]e|G(?:roupe|ROUPE) .*|GRP\d*|SECTION [A-Z])(?![A-Za-zÀ-ÿ])|^(?:TD|TP|CM)[A-E]?(?![A-Za-zÀ-ÿ])|^\d[A-Z]{1,2}(?:$|-[A-Z])|^[A-Z]{2,6}\d[A-Z0-9]{0,3}(?:-[A-Z]+)?$|^[A-Z]{2,6}BUT\d|^SHIFT \d/
/** The short names of the groups: "D2", "INFO 3", "2Ya", "TM1-2", "Etu 11". */
const SHORT_GROUP = anyOf([
  /^[A-E]\d{0,2}$|^\d[A-Z][a-z]$|^BEC-[A-Z]$|^Bat\d+$|^Etu \d+$/,
  /^(?:TM|DP)\d-\d$|^DS-\dA$|^(?:INFO|GGC|IESE|TIS|GERI|E2I|MATERIAUX)(?: \d)?$/,
  /^Alt(?: ?\d| (?:MCPC|TI))$|^GR ?\d [A-Z]+$|^[A-Z]{2,4} groupe \d$/,
  /^L\d[A-Z]+-TD|^LIC\. PRO\.|^MAT\d - Gp de TP|^M 2 [A-Z]+$/,
])
/** "R3.OPTIM.10", "UE BIO302", "R4.06 (STAB2)": a module without its name. */
const BARE_CODE = anyOf([
  /^R ?\d\.(?:[A-Z]+\.)?\d+$|^R\d\.\d\d \([A-Z0-9]+\)$|^SAE\d\.[A-Z]+\.\d+$/,
  /^UE [A-Z]{3}\d{3}$|^(?:UE )?Semestre \d+$|^x$|^1\/3(?: ?t\w*)?$/,
])
/** "CM Linguistique de corpus" is a module, "TD Anglais Groupe B" a group. */
const TYPED_MODULE = /^(?:CM|TD|TP) (?=[A-Za-zÀ-ÿ][a-zà-ÿ]{3})(.+)$/
const TYPE_AT_THE_END = /(?: ?- ?| )(?:CM|TD|TP)$/
const CANCELED = /(?<![a-z])annulee?s?(?![a-z])/

/** "Sémiotiques" and "Sémiotique" are one word. */
const stemsOf = (text: string) =>
  keyOf(fold(text))
    .split(" ")
    .filter((word) => word.length > 2 || /^\d+$/.test(word))
    .map((word) => word.replace(/(?:es|s|e)$/, ""))

/** Of a module: null when it only repeats the title. */
const readModule = (line: string, titleStems: Set<string>) => {
  const name = line.replace(TYPE_AT_THE_END, "")
  // The number at the end of "R5.01 Anglais 5" is the semester.
  const words = MODULE_CODE.test(name)
    ? name.replace(MODULE_CODE, "").replace(/ \d$/, "")
    : name
  return stemsOf(words).every((stem) => titleStems.has(stem)) ? null : name
}

/** Many remarks name the day of another class: "cours du 13/10 annulé". */
const isCanceled = (folded: string, start: Date) =>
  CANCELED.test(folded) &&
  [...folded.matchAll(/(\d{1,2})\/(\d{1,2})/g)].some(
    ([, day, month]) =>
      Number(day) === start.getUTCDate() &&
      Number(month) === start.getUTCMonth() + 1,
  )

const isGroup = (line: string) =>
  SHORT_GROUP.test(line) ||
  (!line.startsWith("- ") && GROUP.test(TYPED_MODULE.exec(line)?.[1] ?? line))

export const univgrenobleReader: SchoolReader = (event): Reading => {
  const title = squeeze(event.title.replace(/\[\/?url[^\]]*\]/g, "")).replace(
    /^[\s*.;:/]+/,
    "",
  )
  const folded = fold(title)
  const titleKey = keyOf(folded)
  const titleStems = new Set(stemsOf(title))
  const hasAthletes = WITH_ATHLETES.test(event.description)

  const teachers: string[] = []
  const groups: string[] = []
  const modules: string[] = []
  const notes: string[] = []
  let coded: Kind | undefined
  let isExamLine = false
  let isAlone = false
  let canceled = false
  for (const written of linesOf(event.description)) {
    // "x UE ABC301": the exam office marks the codes it has seen.
    const line = written.replace(/^x (?=UE )/, "")
    const text = fold(line)
    const key = keyOf(text)
    if (!key || NOISE.test(text) || ONE_STUDENT.test(line)) continue
    if (hasAthletes && FIRST_NAME_FIRST.test(line)) continue
    if (WITH_ATHLETES.test(line)) teachers.length = 0
    const code = CODED.exec(line)
    if (code) {
      coded = CODED_KINDS[code[1]]
      groups.push(code[2])
      continue
    }
    if (/^heures non encadrees$/.test(key)) {
      isAlone = true
      continue
    }
    if (EXAM_LINE.test(text)) {
      isExamLine = true
      continue
    }
    if (isCanceled(text, event.start)) canceled = true
    // The name of the module, that the title already has.
    if (` ${titleKey} `.includes(` ${key} `)) continue
    const teacher = readTeacher(line)
    if (teacher) teachers.push(teacher)
    else if (BARE_CODE.test(line)) continue
    else if (/^SAE ?\d\.\d+$/.test(line)) notes.push("SAE")
    else if (MODULE_CODE.test(line)) modules.push(line)
    else if (isGroup(line)) groups.push(line)
    else {
      const name = readModule(TYPED_MODULE.exec(line)?.[1] ?? line, titleStems)
      if (name) notes.push(name)
    }
  }

  const location = readLocation(event.location)
  const hours = (event.end.getTime() - event.start.getTime()) / 3_600_000
  const isTest =
    (isExam(title, folded) && (!WITHOUT_COURSE.test(titleKey) || hours <= 6)) ||
    (isExamLine && isExamLineRight(folded))
  const kind: Kind = isTest
    ? { type: EventType.EXAM, labels: readExamLabels(folded) }
    : (coded ?? readKind(title))
  // Two tests of one course differ by one word: their titles stay.
  const clean = isTest
    ? { title, groups: [], notes: [] }
    : readTitle(title, modules, groups.length > 0)
  return {
    title: clean.title,
    location,
    teachers: hasAthletes ? teachers.slice(-1) : teachers,
    type: kind.type,
    labels: [
      ...(isTest ? kind.labels : [...kind.labels, ...readLabels(folded)]),
      ...(isAlone ? ["En autonomie" as const] : []),
    ],
    groups: [...groups, ...clean.groups],
    canceled,
    notes: unique([
      ...clean.notes,
      ...modules.filter(
        (name) => name !== clean.title && readModule(name, titleStems),
      ),
      ...notes,
    ]),
  }
}

const HAS_SLASH_DATE = /\d{1,2}\/\d{1,2}/
univgrenobleReader.memoKey = (event) =>
  HAS_SLASH_DATE.test(event.description)
    ? `${event.start.getUTCMonth()}-${event.start.getUTCDate()}`
    : ""
