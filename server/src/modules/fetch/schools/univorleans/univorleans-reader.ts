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
 * ADE writes the description without labels: a stamp of 13 digits, the
 * remarks, the groups, "Enzymologie G13 SAL3BIO2TP" (name, group, code and
 * type), the name of the course once per programme, the programmes, the
 * teachers as a surname alone in capitals, and sometimes the word "oui".
 */

const NOISE =
  /^(?:\d{13}|oui|non|CHECK|\W+|a d[ée](?:terminer|finir)(?: \d)?|a venir|\*?(?:enseignant|intervenant|prof)s?(?: (?:à|a) d[ée].*)?|(?:ater|doctorante?)(?:[ _].*)?|x{2,})$/i

const words = (text: string) =>
  fold(text)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()

/** "Dt des Stés 1" and "Dt. des Stés - 1" are the same course. */
const compact = (text: string) => fold(text).replace(/[^a-z0-9]/g, "")

// --- Teachers ---------------------------------------------------------------

const SURNAME = /^[A-Z][A-Z'-]*(?: [A-Z][A-Z'-]*){0,4}\*{0,2}$/
const LABELLED =
  /^\[(?:AS|TMP|ADM|tmp)\] ?(.+)$|^enseignante? (?:Mme |M\.? )?(.+)$/i
const LONGEST_SURNAME = 35

// One of these words in the line, and it is not a person.
const NOT_A_PERSON = new Set(
  // Programmes and groups.
  (
    "LP BUT LICENCE MASTER CES GR GRP GROUPE GROUPES CM TD TP CC DS CTD PASS LAS PREPA CRPE CAPES DIU UFR IUT INSPE DEPARTEMENT MINERVE UTL PORTAIL PARCOURS " +
    "SPECIALITE POLYVALENCE POLYTECH ERASM ERASMUS CMI FC FI APP INI TT PPP UE EC UEO UEL RVH GPRH GEMA GCFF CGPP GEA GEII GMP QLIO MLT STAPS APAS EOPS PEMF GUIDE COLLECTIVITES " +
    // Services of the university.
    "ASUB DEG DEM'O EUK IFUO LLSH OSUC SEFCO SUAPS SUAPSE BREI CFMI AESM BU ACCUEIL " +
    // Subjects.
    "ANGLAIS ESPAGNOL ALLEMAND JAPONAIS CHINOIS ITALIEN FRANCAIS LATIN MATHS SVT EPS DROIT SQL RSE RGPD GEPP GRH AMESIM ANALYSE ALGEBRE CALCUL FORMEL PROBABILITES GEOMETRIE " +
    "PLASMAS LASERS ENERGIES ENERG PROCEDES MATERIAUX CAPTEURS SURETE RISQUES INDUS SOCIO COM MANA CONF PRESENTATION QUALITE GESTION HISTOIRE CHIMIE BIOLOGIE SPORT TERRAIN " +
    // The rest.
    "EVALUATION EXAMEN EXAMENS PARTIEL SOUTENANCE PROJET PROJETS STAGE REUNION COURS SALLE AMPHI SEANCE TRAVAIL AUTONOMIE VISIO DISTANCIEL TEAMS ANNULE REPORTE OBLIGATOIRE FACULTATIF " +
    "DETERMINER DEFINIR VENIR ET EN AU AUX POUR AVEC SANS SUR CHOIX OPTION SESSION SEMESTRE PROMO II III INSUFFISANCE OBESITE NC HTA TROUBLES CAUSES SYNDROME ADENOMES GYNECOMASTIE"
  ).split(" "),
)
const ENDING_OF_A_SUBJECT =
  /(?:[ACIS]TIONS?|LOGIES?|METRIES?|ISMES?|MATIQUES?|ISTIQUES?|LOGIQUES?)$/

const isPerson = (name: string) =>
  name.length <= LONGEST_SURNAME &&
  /[AEIOUY]/.test(name) &&
  !name.includes(" - ") &&
  !/^(?:DU|DE|LE|LA|DES)$/.test(name) &&
  !/^DU (?:CMI|COLL|GUIDE)/.test(name) &&
  !name
    .split(" ")
    .some((word) => NOT_A_PERSON.has(word) || ENDING_OF_A_SUBJECT.test(word))

/** "RISQUES INDUS ET ENV" in "Risques industriels et environnementaux". */
const isCutTitle = (name: string, title: string) => {
  const wanted = words(name).split(" ")
  if (wanted.length < 2) return false
  let found = 0
  for (const word of title.split(" "))
    if (found < wanted.length && word.startsWith(wanted[found])) found++
  return found === wanted.length
}

const PARTICLES =
  /^(?:(?:D|DA|DE|DEL|DES|DI|DO|DU|EL|LA|LE|MC|VAN|VON|DER|DEN|BEN|SAINT|AIT|ED) )+/
const FEWEST_STUDENTS = 3

/**
 * Teachers have no first name here: three lines or more with one, and as many
 * as the others, are the students of the class.
 */
const withoutStudents = (names: string[]) => {
  const teachers = names.filter(
    (name) => !name.replace(PARTICLES, "").includes(" "),
  )
  const students = names.length - teachers.length
  return students >= FEWEST_STUDENTS && students >= teachers.length
    ? teachers
    : names
}

// --- Description ------------------------------------------------------------

const CODED = /^(.*\S) [A-Z]{2,3}\d[A-Z\d]{2,8}?(CM|TD|TP|CT|ER|OG)$/
const GROUP_OF_CODED =
  / ((?:GR(?:OUPE)?|TD|TP|CM)(?: ?(?:GR ?)?(?:TD|TP|CM)? ?\d+[A-Z]?| [A-Z]\d{0,2}|(?<=T[DP])[A-H])?|[A-H]\d{1,2})$/

/** "Commande publique avec TD GR01" in a lecture: the group is GR01. */
const groupOfCoded = (text: string) => {
  const found = GROUP_OF_CODED.exec(text)
  const group = found?.[1].replace(/^(?:CM|TD|TP)(?: (?=GR)|$)/, "") ?? ""
  return { course: found ? text.slice(0, found.index) : text, group }
}

const PROGRAMME =
  /^(?:[A-Z\d]{6} : )?(?:(?:L[123]|M[12]|BUT|LP|DU|DIU|A[1-5]|UTL|DFGSM ?\d?|DFASM ?\d?|DFAMS ?\d?|PASS|CPGE|DAEU|CMI|DEUST|PEMF|CRPE|PREPA)(?![A-Za-zÀ-ÿ\d])|POLYTECH|PeiP|PEIP|Masso-kin|Portail|PORTAIL|Port [A-Z]|LICENCE|MASTER|Master|Licence|INSPE |M[12][-A-C])/
const NAMED_GROUP =
  /^(?:gr|groupe|grp|sous-groupe)(?:\d|[ ._-]).{0,40}$|^[A-Z\d]{2,6} - .{0,20}(?:Initiale|Apprentis+age)$|^(?!UE|EC)\S{2,8} gr\.? ?\d{1,2}$|^[A-Z\d]{3,6}[- ](?:alt|init)$|^Parcours |^gr\dParcours|^Classe enti[èe]re$/i
// "TP1S1", "5TEAM TP1a", "7GI_TP1", "36M1 M2E CM/TD", "Info22B", "MT2E2 1".
const CODED_GROUP =
  /^(?:T[DP]|CM)[ _]?\d?\w{0,4}(?:[ -].{0,20})?$|^\d{1,2}[ _]?[A-Z][A-Z\d]{0,5}(?:[ _](?:CM|TD|TP)[\w/-]*)?$|^36 ?M[12] .{0,40}$|^(?!UE|EC|SAE)(?=\D*\d)[A-Z][A-Za-z\d]{1,8}(?:-\w{1,4})?(?: \d| [a-z\d]{1,2}| T[DP]| [A-Z]{1,2}(?: T[DP])?){0,3}$|^(?:SvC|SvS|CSt|CSv|PC|MP|PS|MI|ME) \d+[A-Z]?$|^[A-Z]{3,5} \d (?:APP|FI|FC|INI)(?: (?:CM|TD|TP))?$|^M\d{2,3}(?: [^/]{1,12})? T[DP]$/

// "ALGEBRE 4" is a course.
const NUMBERED_COURSE = /^(?!gr|gpe)[a-zà-ÿ]{5,} \d$/i
/** "Item 99" of the national exam of medicine. */
const EXAM_ITEM = /^items? \d/i

const isGroup = (line: string) =>
  PROGRAMME.test(line) ||
  NAMED_GROUP.test(line) ||
  (CODED_GROUP.test(line) &&
    !NUMBERED_COURSE.test(line) &&
    !EXAM_ITEM.test(line))

// "Dt urbanisme avec TD", "Probabilités GROUPE", "EC7 Arts M": the end is cut.
const END_OF_A_COURSE = /(?: (?:groupe|gr|avec|sans|cm|td|tp|[lm]))+$/i
const CUT_END = / (?:gr|[lm])$/i
/** "EC1 : Biochimie BBS-BO-SVT", "UEL Dopage". */
const AROUND_A_COURSE = /^UEL | [A-Z]{2,}(?:-[A-Z]{2,})+$/g
/** "9GC2_Interculturality_TP2", "7_GC_+_Master_MECA": names for the planner. */
const PLANNER_NAME = /^(?=\S*_)\S+$/
const GROUP_OF_PLANNER = /_(T[DP]\d[a-z]?)(?:_|$)/
const SHORTEST_WORD = 3
const LONGEST_CODE = 9

/** "Dt constit." says no more than "2DG11 - TD Droit constitutionnel". */
const saysNoMore = (line: string, title: string[]) => {
  const long: string[] = []
  const said = words(line).split(" ")
  if (said.every((word) => title.includes(word))) return true
  for (const word of said) {
    if (/\d/.test(word)) {
      if (!title.some((other) => other.includes(word))) return false
    } else if (word.length >= SHORTEST_WORD) long.push(word)
  }
  return (
    long.length > 0 &&
    long.every((word) =>
      title.some((other) => other.startsWith(word.slice(0, SHORTEST_WORD))),
    )
  )
}

const readLines = (description: string, title: string) => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  const codedTypes: string[] = []
  const lines = linesOf(description)
  const titleWords = words(title)
  const known = compact(title)
  const wordsOfTitle = titleWords.split(" ")
  const keep = (written: string) => {
    if (PLANNER_NAME.test(written)) {
      const group = GROUP_OF_PLANNER.exec(written)
      if (group) groups.push(group[1])
      else if (!/\d/.test(written)) notes.push(written.replace(/_/g, " "))
      return
    }
    const line = written.replace(CUT_END, "")
    const course = line
      .replace(END_OF_A_COURSE, "")
      .replace(AROUND_A_COURSE, "")
    if (!known.includes(compact(course)) && !saysNoMore(course, wordsOfTitle))
      notes.push(line)
  }

  for (const line of new Set(lines)) {
    if (NOISE.test(line)) continue
    const labelled = LABELLED.exec(line)
    const name = (labelled?.[1] ?? labelled?.[2] ?? line)
      .replace(/^\*/, "")
      .replace(/ ?\*+$| UL$/, "")
    if (SURNAME.test(name) && isPerson(name)) {
      const isCourse =
        isCutTitle(name, titleWords) ||
        (name.includes(" ") && lines.indexOf(line) !== lines.lastIndexOf(line))
      if (!isCourse) teachers.push(name)
      else if (!known.includes(compact(name))) notes.push(name)
      continue
    }
    if (labelled) continue
    const coded = CODED.exec(line)
    if (coded) {
      const { course, group } = groupOfCoded(coded[1])
      codedTypes.push(coded[2])
      if (group) groups.push(group)
      keep(course)
      continue
    }
    const isInTitle =
      line.length > LONGEST_CODE && known.includes(compact(line))
    if (isInTitle) continue
    if (isGroup(line)) groups.push(line.replace(/^[A-Z\d]{6} : /, ""))
    else keep(line)
  }
  return {
    teachers: withoutStudents(unique(teachers)),
    groups: unique(groups),
    notes: unique(notes),
    codedTypes: unique(codedTypes),
  }
}

// --- Type -------------------------------------------------------------------

const EXAM_WORD =
  /(?<![a-z])(?:exam(?:en)?s?(?! clinique)|partiels?|galops?|devoirs?(?! faits)|ecos|controles? continus?|c\.c|concours blancs?|dst|qcm|evaluations? formatives?)(?![a-z])|tiers[ -]temps|(?:^|- )eval(?![a-z.])(?! du)|(?<!et )(?<![a-z])eval(?: [a-d])?$|^ds (?=[a-z])|^r ?\d.* ds$|- evaluation$|rattrapa?ges? (?:de |du )?(?:ds|cc)(?![a-z])/
// "Droit fiscal - CC", "EC 1.3.b - CC : Vignettes", "5GP06 DS TP01 - ...".
// "CT" is also a course with exercises.
const EXAM_CODE =
  /(?:^|- ?|: |_|^\d?[A-Z]+ ?\d[\w.]* )(?:CC ?\d?|DS ?\d?|D\.S\.)(?=$|[ .:_,-])(?!-[A-Z])/
const EXAM_CODE_AT_THE_END =
  /(?<!\b(?:à|M1|M2|CM|T[DP]\d?|INI|APP|FC|JOURN[ÉE]E)) (?:CC|DS) ?\d?$/
// "Autom R1.07a DS JCB", and not "M1 DS-GRH".
const EXAM_CODE_INSIDE = / DS (?=\S)/
// In the institute of technology, two capitals at the end are a teacher.
const HAS_INITIALS = /^(?:[A-Z] )?(?:R ?\d|SA[ÉEé]|C\d )/
// "Anglais courant 4 + CC": the test is in the class.
const WITH_A_TEST = /\+ CC(?![A-Za-z])/
const NOT_AN_EXAM =
  /(?<!p)revision|prepa|repetition|correction|remise|entrainement|permanence|methodo|journee|droits et devoirs|avant partiel|soutenance|reunion|consultation|debriefing|tutorat|presentation (?:des )?(?:ecos|partiels?|clinicat)|aide aux devoirs|rattrap?a?ges? (?:du |de |d'|des )?(?:cours|td|tp|cm|seance)|(?:cours|td|tp|cm|seance)s? (?:de |en )?rattrap/

// "[EXAMENS] Semestre 5 & Semestre 6 Session 2", "ECOS Facultaires DFASM 2".
const EXAMS_WITHOUT_A_COURSE =
  /^\W*(?:examens?|partiels?|ecos)(?:\W|blanc|facultaires|(?:semestre|session|dfasm|s|m) ?\d)*$/
const LONGEST_EXAM_HOURS = 6

/** The days of an exam session, and not one exam. */
const isBanner = (
  text: string,
  { start, end, location }: FetcherCalendarEvent,
) => {
  const isLong =
    end.getTime() - start.getTime() > LONGEST_EXAM_HOURS * 3600 * 1000
  return EXAMS_WITHOUT_A_COURSE.test(text) ? isLong : isLong && !location.trim()
}

const isExam = (title: string, event: FetcherCalendarEvent) => {
  const text = fold(title)
  if (isBanner(text, event)) return false
  if (WITH_A_TEST.test(title)) return true
  if (NOT_AN_EXAM.test(text)) return false
  if (EXAM_WORD.test(text)) return true
  if (HAS_INITIALS.test(title) && / CC(?: TD\d*)?$/.test(title)) return false
  // "CC Posture professionnelle - TD" is a course, "common culture".
  const isCourse = /^CC (?!\d)/.test(title) && TYPE_AT_THE_END.test(title)
  if (EXAM_CODE.test(title) && !isCourse) return true
  return EXAM_CODE_INSIDE.test(title) || EXAM_CODE_AT_THE_END.test(title)
}

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}
// "TD", "TD02", "TDc", "TDMA2", "TPi1A", "TP-L1".
const TYPE_WORD =
  "(?:CM|TD|TP|Cm|Td|Tp)(?:\\d{1,3}[a-zA-Z]?\\+?|c|MA\\d|[A-DGi]\\d{0,2}[A-Z]?)?"
const TYPE_AT_THE_END = new RegExp(`[-_] ?${TYPE_WORD}(?![A-Za-zÀ-ÿ])`)
const TYPE = new RegExp(
  `(?<![A-Za-zÀ-ÿ\\d])(CM|TD|TP)(?=(?:\\d{1,3}[a-zA-Z]?|c|C|MA\\d|[a-dA-DGi]\\d?[a-zA-Z]?)?(?![A-Za-zÀ-ÿ\\d]))`,
  "gi",
)
const SEPARATOR = /\s+-\s*|\s*-\s+|_|\s*:\s+/
const PROJECT = /\b(?:projets?|sae ?\d*)\b/
const NOT_A_PROJECT =
  /voltaire|gestion de projet|management de projet|conduite de projet|projet professionnel/

const readType = (
  title: string,
  groups: string[],
  codedTypes: string[],
  event: FetcherCalendarEvent,
): EventType => {
  if (isExam(title.replace(CODE_LAST, ""), event)) return EventType.EXAM
  if (IS_LECTURE_WITH_EXERCISES.test(title)) return EventType.CLASS

  // "5GP03 CM - ...", "Probabilités - TD - TD GR 1": a piece of the title that
  // holds the type alone is worth more than a type inside a name.
  const pieces = title.split(SEPARATOR)
  const alone = pieces.find((piece) => TYPE_ALONE.test(piece))
  const found = unique(
    (alone ? [alone] : [title]).flatMap((text) =>
      [...text.matchAll(TYPE)].map((match) => match[1].toUpperCase()),
    ),
  )
  if (found.length > 0)
    return found.length === 1 ? TYPES[found[0]] : EventType.CLASS

  const coded = codedTypes.filter((type) => type in TYPES)
  if (coded.length === 1) return TYPES[coded[0]]

  const text = fold(title)
  if (PROJECT.test(text) && !NOT_A_PROJECT.test(text)) return EventType.PROJECT
  // Only the groups of a practical say it well: a lecture often lists them all.
  const typed = groups.filter((group) => /CM|TD|TP/.test(group))
  return typed.length === 1 &&
    /TP/.test(typed[0]) &&
    !/CM|TD/.test(typed[0]) &&
    !/stage|reunion|autonomie/.test(text)
    ? EventType.TP
    : EventType.CLASS
}
const IS_LECTURE_WITH_EXERCISES =
  /(?<![A-Za-z])(?:CTD|CM ?[/+&-] ?TD)(?![A-Za-z])/
const TYPE_ALONE = new RegExp(`^\\s*${TYPE_WORD}\\s*$`)

// --- Title ------------------------------------------------------------------

// "CM PRES": in a room. "CM ADC", "CM ADT": the other ways of the class.
const KIND = `(?:CTD|${TYPE_WORD}(?: (?:ADC|ADT|PRES|Pres)(?![A-Za-zÀ-ÿ]))?)`
// "Droit public - TD - GR02", "Probabilités - TD - TD GR 1", "Dt civil - CM - 2".
const TYPE_LAST = new RegExp(
  `\\s*(?:[-_]|\\s)\\s*${KIND}(?:\\s*-?\\s*(?:(?:GR(?:OUPE)?|Gr(?:oupe)?|Gpe)\\.?\\s?(?:CM|TD|TP)?\\s?(?:\\d{1,2}[A-Z]?|[A-Z]\\d{0,2})?|${KIND}(?: GR ?\\d+)?|[A-H]?\\d{1,2}[a-d]?|(?<=(?:TD|TP) )(?:G?[A-H]|MA\\d)))*\\s*-?\\s*$`,
)
// "TP1b - Visual communication", "CM Biochimie".
const TYPE_FIRST = new RegExp(`^${KIND}(?:\\s*[-:_]\\s*|\\s+)(?=[A-ZÀ-Þ\\d])`)
// "1DG10 - CM Intro. au droit", "EC 4.a - TD : Déontologie".
const TYPE_INSIDE = new RegExp(
  `(?:(?<=[-_:] )|(?<=[-_:])|(?<=(?<!GROUPE|Groupe|groupe) ))${KIND}(?=$|[\\s:]|_(?!\\w\\b)|-\\s)(?! [A-H](?![A-Za-zÀ-ÿ]))(?:\\s*[-:_](?=\\s))?`,
)
const GROUP_LAST =
  /\s*(?:-\s*|\s)(?:GR(?:OUPE)?|Gr(?:oupe)?)\.? ?(?:(?:CM|TD|TP) ?)?(?:\d{1,2}[A-Z]?|[A-Z]\d{0,2})$/
/** "Anglais - TD - GR02 (Lettres)", "Data - TD - TD SIR": more than a number. */
const GROUP_TAIL =
  /\s+- (?:CTD|CM|TD|TP) - (?:GR(?:OUPE)? ?(?:CM|TD|TP)? ?\d{1,2}[ -]+\S|GR(?:TD|TP)? (?!CM$|TD$|TP$)[A-Z]|T[DP] [A-Z]{3}).*$|\s+- (?:CM|TD|TP) - GR(?:OUPE)? (?:CM|TD|TP)$/
/** "TD PC 01 Anglais", "CM Chimie SvC 3-9": the groups of the first year. */
const PORTAL =
  "(?:SvC|SvS|CSt|CSv|PC|MP|PS|MI|ME) (?:\\d\\d[A-Z]?|\\d-\\d)(?: ?\\+ ?[A-Z]{2,4} ?\\d{1,2}[A-Z]?)*"
const PORTAL_GROUP = new RegExp(
  `^${PORTAL}\\s+(?=[${CAPITALS}])|(?<=[${SMALLS}])\\s+${PORTAL}$`,
)
/** "Gestion de l'entreprise APP": the last word is in the name of a group. */
const FORMATION_LAST = /(?: (?:OSC|APP|FI|FC|INI|ALT))+$/
const CODE_FIRST =
  /^(?:M[12] M2 ?E \d\d (?:- )?(?:UE?)?\d+ ?EC ?\d+|UE ?\d+(?:\.\d+)? ?-? ?EC ?\d+|U\d\.?\d ?EC ?\d+|\d\d ?-?EC ?\d+|\d[A-Z]{2,4}\d{0,2}|\d[A-Z]\d\d(?= -)|\d\d(?= (?:LVE|TD|TP))|SDM\d[A-Z]{2}\d\d|R ?\d\.(?:[A-Z\d]{2,5}\.)?\d\d|EC ?\d+(?:\.\d)?(?:\.[a-z])?|UE ?\d+(?:\.\d+)?|\d\.\d|\d{3})(?: ?[-:]+ ?| )(?=\S)/
// "[5TE03_29", "6TE02_61": the number of the class in the plan of the year.
const CODE_LAST = / \d[A-Z]{1,3}\d\d_\d+$/

const NAME = /[a-zà-ÿ]{3}|[A-ZÀ-Þ]{3}/
// "JOURNÉE TD" is not a "JOURNÉE".
const SAYS_NOTHING = /^(?:journ[ée]e|cours|salle|s[ée]ance|promo|groupes?)$/i
const NOT_A_START = /^(?:et|ou|de|du|des)(?![a-zà-ÿ])|^[&+/)(]/i
const CUT_SHORT =
  /(?:(?<![a-zà-ÿ])(?:et|en|de|du|des|ou|aux?|les?|la|partie|salle|(?<!de )groupe|avec)|[&+/(,'])$/i
const trimEnds = (text: string) =>
  squeeze(text.replace(/^[\s_:-]+|[\s_:-]+$/g, ""))

// "EC 1.1.a - TD - SALLE B114 1ER ETAGE : Biologie cellulaire".
const ROOM_IN_TITLE =
  /(?<![A-Za-zÀ-ÿ])((?:SALLE|AMPHI) (?:(?! - )[^:]){1,60}?)(?: ?: ?| - )(?=\S)/

const LAST_NAME = /\s+- (?:(?:M\.|Mme|MME) ?)?([^\d-]+)$/

const withoutTeacher = (title: string, teachers: string[]) => {
  const name = LAST_NAME.exec(title)
  const isKnown =
    name && teachers.some((teacher) => compact(teacher) === compact(name[1]))
  return isKnown ? title.slice(0, name.index) : title
}

const readTitle = (title: string, isTyped: boolean, groups: string[]) => {
  const removed: string[] = []
  const cut = (text: string, piece: RegExp): string => {
    const found = piece.exec(text)
    if (!found) return text
    const rest = trimEnds(text.replace(piece, " "))
    if (
      !NAME.test(rest) ||
      SAYS_NOTHING.test(rest) ||
      NOT_A_START.test(rest) ||
      CUT_SHORT.test(rest)
    )
      return text
    // The hyphen of "SvC 3-9" stays.
    const said = found[0].replace(/[\s:_]+|(?<!\w)-+|-+(?!\w)/g, " ")
    removed.push(...squeeze(said).split(/ \+ /))
    return rest
  }
  const wordsOfGroups = new Set(groups.flatMap((group) => group.split(" ")))
  let name = cut(trimEnds(title) || title, CODE_LAST)
  if (isTyped) {
    const whole = name
    name = cut(cut(cut(name, GROUP_TAIL), TYPE_LAST), TYPE_FIRST)
    if (name === whole) name = cut(name, TYPE_INSIDE)
    name = cut(name, PORTAL_GROUP)
    const formation = FORMATION_LAST.exec(name)?.[0].trim().split(" ") ?? []
    if (
      formation.length > 0 &&
      formation.every((word) => wordsOfGroups.has(word))
    )
      name = cut(name, FORMATION_LAST)
  }
  name = cut(cut(name, GROUP_LAST), CODE_FIRST)
  // "5TE02 TD02-Initiation aux outils", "UE16 EC1 TP411 Numérique".
  if (isTyped) name = cut(name, TYPE_FIRST)

  // "TD1 - Gestion : comptabilité TD6": the sixth class of the first group.
  const numbered = removed.filter((piece) => /^T[DP] ?\d+$/.test(piece))
  const session = numbered.length === 2 ? numbered[0] : null

  const known = groups.map(groupKey)
  const isNew = (piece: string) => {
    if (TYPE_ALONE_OF_A_PIECE.test(piece)) return false
    const key = groupKey(piece)
    const short = key.replace(/^(?:ctd|cm|td|tp)(?=\w)/, "")
    return !known.some(
      (group) =>
        group === short ||
        (/^\d{3}$/.test(short) && group.includes(short)) ||
        (group.includes(key) && !/^\d/.test(group.split(key)[1])),
    )
  }
  const pieces = removed
    .filter((piece) => piece !== session)
    .map((piece) =>
      piece
        .replace(TYPE_BEFORE_A_GROUP, "")
        .replace(/^M[12] M2 ?E \d\d (?=\S)/, ""),
    )
    .filter(isNew)
  return {
    name: name.replace(/_+/g, " "),
    groups: pieces.filter((piece) => NAMES_A_GROUP.test(piece)),
    codes: [
      ...(session ? [`Séance ${session}`] : []),
      ...pieces.filter((piece) => KNOWN_TO_STUDENTS.test(piece)),
    ],
  }
}
// "TDc" is only a type.
const TYPE_ALONE_OF_A_PIECE = /^(?:CTD|CM|TDc?|TP)(?: PRES)?$/i
/** "TD - GROUPE TD 1", "CM - GR 1": the class has its tag already. */
const TYPE_BEFORE_A_GROUP =
  /^(?:(?:CTD|CM|TD|TP|GR|GROUPE|Gr|Groupe)[ -]?(?=(?:CM|TD|TP|GR|Gr)))+/
/** "TD GR 2" and "TD2" are the same group. */
const groupKey = (group: string) =>
  compact(group)
    .replace(/gr(?:oupe)?|gpe/g, "")
    .replace(/(?<!\d)0+(?=\d)/g, "")
const NAMES_A_GROUP =
  /(?<![a-z])(?:gr|groupe|gpe)(?![a-z]{2})|^T[DP] ?[A-Z\d]|^(?:SvC|SvS|CSt|CSv|PC|MP|PS|MI|ME) \d/i
/** "UE33 EC1", "R1.07", "CM ADC", "CM2", and not "1DG11". */
const KNOWN_TO_STUDENTS = /^(?:UE|EC|U\d|R ?\d|CM)/

// --- Rooms, labels ----------------------------------------------------------

/** Without the seats: "(49)", "(25pl)", "(150z)". */
const readLocation = (location: string) =>
  unique(
    location
      .split(",")
      .map((room) => squeeze(room.replace(/ ?\(\d{1,3} ?(?:pl?|z)?\)/g, "")))
      .filter((room) => room && !/^salle \?+$|pas de salle/i.test(room)),
  ).join(", ")

const CANCELED =
  /^\W*(?:cours )?annul[ée]e?s?(?![a-zà-ÿ])[\s!:)\]-]*|[\s!:([-]*(?<![a-zà-ÿ])annul[ée]e?s?[\s!)\]]*$/i

const readLabels = (
  title: string,
  location: string,
  isTest: boolean,
): ReadingLabel[] => {
  const labels: ReadingLabel[] = []
  const text = fold(title)
  if (IS_LECTURE_WITH_EXERCISES.test(title)) labels.push("CM-TD")
  if (/soutenance/.test(text)) labels.push("Soutenance")
  if (/rattrap|session 2/.test(text)) labels.push("Rattrapage")
  if (
    /celene|^(?:microsoft )?teams$|^visio(?:conference)?$|distanciel|^zoom/i.test(
      location.trim(),
    ) ||
    /(?<!salle )(?<!salle de )\bvisio(?:conference)?\b|\bteams\b|\bdistanciel\b|\bzoom\b/.test(
      text,
    )
  )
    labels.push("À distance")
  if (/autonomie|temps perso|travail perso/.test(text))
    labels.push("En autonomie")
  if (!isTest) return labels
  if (/\b(?:oral|oraux)\b/.test(text)) labels.push("Oral")
  if (/tiers[ -]temps/.test(text)) labels.push("Tiers temps")
  return labels
}

/** "MARTIN Lea" in an exam of the second session is a student. */
const withoutCandidates = (names: string[], title: string) =>
  /session 2/i.test(title)
    ? names.filter((name) => !name.replace(PARTICLES, "").includes(" "))
    : names

export const univorleansReader: SchoolReader = (event): Reading => {
  const isCanceled = CANCELED.test(event.title)
  const written = squeeze(event.title.replace(CANCELED, " "))
  const lines = readLines(event.description, written)
  const { groups, notes, codedTypes } = lines
  const type = readType(written, groups, codedTypes, event)
  const isTest = type === EventType.EXAM
  const isTyped =
    IS_LECTURE_WITH_EXERCISES.test(written) ||
    type === EventType.CM ||
    type === EventType.TD ||
    type === EventType.TP
  const location = readLocation(event.location)
  const room = location ? null : ROOM_IN_TITLE.exec(written)
  const title = room ? squeeze(written.replace(room[0], " ")) : written
  const hasTest = WITH_A_TEST.test(written)
  const cleaned =
    isTest && !hasTest
      ? { name: written.replace(/_+/g, " "), groups: [], codes: [] }
      : readTitle(
          withoutTeacher(title, lines.teachers),
          isTyped || hasTest,
          groups,
        )
  return {
    title: cleaned.name,
    location: room ? room[1] : location,
    teachers: isTest
      ? withoutCandidates(lines.teachers, written)
      : lines.teachers,
    type,
    labels: readLabels(written, event.location, isTest),
    // "GR02 (Lettres)" says more than "GR02".
    groups: unique([
      ...groups.filter(
        (group) =>
          !cleaned.groups.some((longer) => longer.startsWith(`${group} `)),
      ),
      ...cleaned.groups,
    ]),
    ...(isCanceled ? { canceled: true } : {}),
    notes: [...cleaned.codes, ...notes],
  }
}
