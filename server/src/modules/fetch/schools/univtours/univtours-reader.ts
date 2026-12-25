import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import {
  CAPITALS,
  fold,
  linesOf,
  SMALLS,
  squeeze,
} from "modules/fetch/readers/text"

/*
 * ADE. The title holds the code, the name, the group and the kind of the class:
 * "EP4.2.2 Chimie de coordination TP - S4 SL2CHI (TP)". The description holds
 * one item per line, without a mark: a remark, groups, teachers.
 */

const TEACHER = new RegExp(
  `^[${CAPITALS}][${CAPITALS}'’.-]*(?: [${CAPITALS}][${CAPITALS}'’.-]*)+$`,
)
/** "DUPONT Marie", the rare one. */
const MIXED_TEACHER = new RegExp(
  `^[${CAPITALS}]{4,}(?:[ -][${CAPITALS}]{2,})* [${CAPITALS}][${SMALLS}]{2,}(?:-[${CAPITALS}][${SMALLS}]+)?$`,
)
// The chapters of a course and the names of degrees are in capitals too.
const NOT_IN_A_NAME = new Set(
  (
    "a et en sur pour avec dans des les un une ou par ok cm td tp ue uel uerb ec ep et ds cc rse promo groupe groupes gr section " +
    "amphi amphis salle salles batiment bat site iut ufr chu bu cfa crl labo hall examen examens partiel controle report reporte annule rattrapage revision revisions " +
    "but licence master masters m1 m2 l1 l2 l3 mention parcours option module certificat diplome bloc semestre annee etudes etudiant etudiants apprentis alternants initiaux " +
    "droit juriste juridique judiciaires public prive publique penal social fiscal immeuble gestion affaires europeennes territoires urbanisme environnement recherche finance finances " +
    "commerce entreprise entreprises management marketing comptabilite economie sciences science sante medecine pharmacie maieutique odontologie " +
    "hormones hormonaux hormonale dosages grossesse appareil systeme genital male femelle parathyroide thyroide surrenale hypophyse hypohyse hypothalamus axe endocrinien endocrinienne " +
    "tissu cellule cellules sang os muscle foie rein coeur cerveau medicaments introduction generalites conclusion synthese exercices " +
    "langue langues anglais espagnol allemand italien lettres histoire philosophie musique arts chimie physique mathematiques maths informatique " +
    "intervenant intervenants exterieur vacataire enseignant enseignants surveillant surveillants soutenance soutenances reunion cours conference conferences seminaire atelier projet projets " +
    "stage stages visite sortie forum accueil rentree presentation bilan examinateur jury tutorat distanciel presentiel teams celene visio autonomie video tablettes"
  ).split(" "),
)
const NOT_THE_END_OF_A_NAME =
  /(?:logies?|graphies?|nomies?|pathies?|scopies?|therapies?|metries?|tions?|ismes?|genese|tiques?)$/

const readTeacher = (line: string): string | null => {
  const name = line.replace(/^\+\s*/, "").replace(/\s+-\s*OK$/, "")
  if (name.length < 5 || name.length > 45) return null
  if (!TEACHER.test(name) && !MIXED_TEACHER.test(name)) return null
  const isSubject = fold(name)
    .split(/[ '’]/)
    .some((word) => NOT_IN_A_NAME.has(word) || NOT_THE_END_OF_A_NAME.test(word))
  return isSubject ? null : name
}

const GROUPS = [
  /^G(?:R|r|p)?\.?\s?\d/, // G2A MDEE (initiaux), GR3 L1 ECO, Gp1 TD
  /^[Gg]roupes?\s+(?!de\b|d')\S/,
  /^GR(?:[DGHLS][LMS]\d| (?:\d+ )?L\d)/, // GRGL1SCGTD, GR L1 DD3-07 (Ang)
  /^(?:CM|TD|TP)\s?\d* ?(?:GP? ?\d+|GR\d+[AB]? L\d|L\d|DLPMAJ|G(?:EMA|C2F|PRH)|[A-F]?\d?$)/, // TD GP08 L2 Psychologie
  /^\d{1,2}(?:[A-F]\d{0,2}|R\d{1,2})(?:-LAS)?$/, // 8B1, 11R1, 3B12-LAS
  /^(?:\d+[a-z]?\. )?[LM][1-3](?=$|[^\d.,])/, // 12. L1 SDL LV Espagnol
  /^BUT\s?(?:\d|[A-Z])/,
  /^(?:MP|MMI|SGM|DN|SEE|COM|INO)\d(?: [A-F]+)?$/,
  /^(?:(?:Allemand|Espagnol|Italien|Japonais) )?(?:GCF|GC2F|GEMA|GPRH|GRH|CG2P)\b/,
  /^[1-6]A(?:[ _]|$)/, // 4A_Info_GrA, 5A - Filière OFFICINE
  /^[1-6][èe]me année/,
  /^(?:D[LF]\d|DPRDL\d|DF[AG]SM\d|PASS$|UEL$|Volontariat |Peip|Jeton Peip|Orthophonie \d$|Red \d|R\d Peip|LAS\d )/i,
  /^R&T\d?[A-F]*$/,
  /^DS?CG ?\d(?: groupe [A-Z\d])?$/,
  /^(?:[A-Z]{3}-)?[ABCRX]{4}\d?(?:-LAS)?$/, // AABR, the blocks of the first year of medicine
  /^(?:RSE ?- ?)?Module .* - Lettres (?:classiques|modernes)$/,
  /^(?:Option .* [LM]\d|LP |Master |Parcours |Etudiants [ML]\d)/,
  /^[A-D]\d?$/,
  /^T[DP] \d{1,2}(?: Sociologie)?$/,
  /^(?:Géo|Socio|Arch[ée]o|Histo) (?:Gr?)?\d$/,
  /^(?:Ancienne|Médiévale|Moderne|Contempo\w*) TD\d/,
]
const isGroup = (line: string) =>
  line.length <= 80 &&
  !/ : /.test(line) &&
  GROUPS.some((pattern) => pattern.test(line))

/** The office ticks its work with "OK" and books rooms in the same lines. */
const NOISE =
  /^(?:OK|[-*\s]*X{3,}(?:-\d)?|[*\s]+|\d-Version \(?\d+\)?|\(?(?:OK \()?r[ée]sa faite .*|(?:\d+ )?tablettes|intervenant ext[ée]rieur|ATER(?: [A-Z]+)?|!cours en autonomie|.*N° Etudiants.*)$/i
/** Students with extra time in exams, with their number. */
const ONE_STUDENT = /\b[12]\d{7}\b|^etudiant 1\/3 temps/i

const readLines = (lines: string[]) => {
  const teachers: string[] = []
  const groups: string[] = []
  const rest: string[] = []
  for (const line of lines) {
    if (NOISE.test(line) || !/[a-z\d]/i.test(line) || ONE_STUDENT.test(line))
      continue
    const teacher = readTeacher(line)
    if (teacher) teachers.push(teacher)
    else if (isGroup(line)) groups.push(line)
    else rest.push(line.replace(/^OK\s*-+\s*/, ""))
  }
  // "CC01 Psycho : DUPONT Marie", above "DUPONT MARIE"
  const names = teachers.map(fold)
  const notes = rest.filter(
    (line) => !names.some((name) => fold(line).endsWith(name)),
  )
  return { teachers, groups, notes }
}

// ET is the final test, CC and DS the others. RSE is for students who work.
const EXAM_TITLE = [
  /\bpartiels?\b|_examens?$/i,
  /\bexams?\b|\bex[ae]mens?(?=\b|\d)(?! (?:cliniques?|neuro|para|physiques?|du |de la |des ))/i,
  /galop d['’]essai|seconde chance|concours blanc/i,
  /contr[ôo]le[_ ]+(?:continu|terminal|final|de fin)/i,
  // "Contrôle de gestion", "Contrôle non destructif" are courses.
  /^(?:R\d\.(?:[A-Z\d]+\.)?\d\d )?(?:rattrapage )?contr[ôo]le\b(?! (?:de |du |des |d['’]|qualit|non |commande|interne|externe|optimal|judiciaire|sanitaire|statistique\b))/i,
  /(?<!l['’]|\bet |\bde |\bou )(?:contr[ôo]le|[ée]valuation)$/i,
  /^(?:CTRL|[ÉEée]val) /,
  /^[ée]valuations?\b(?! (?:des? |du |et |en |neuro|clinique|psycho|g[ée]riatri))(?!.*\((?:CM|TD|TP)\)$)/i,
  /(?:^|[\s-])ET$/,
  /^(?:Peip\d |[LM]\d )?CC\d?(?:$|[ -])/,
  /\sCC\d?(?: - Tiers temps|\+examen RSE)?$/,
  /\sDS(?: [A-E]+)?$/,
  /^oraux\b|^oral (?!comm|english|express|comp)|(?:^| )- ?oral(?: -|$)|\(oral\b/i,
]
const EXAM_LINE =
  /^(?:(?:2e )?CC ?\d?(?: ?\+ ?(?:ET |examen )?RSE(?: oral)?)?|examen(?: [ée]crit)?|examen terminal(?: \(.*)?|examens tiers-temps|contr[ôo]le(?: continu| terminal)?|[ée]valuation)$/i
const EXTRA_TIME_STUDENT = /1\/3 (?:tps|temps)/
const EXTRA_TIME = /^1\/3 temps[\s-]*/i
const AROUND_AN_EXAM =
  /soutenance|copies|pr[ée]pa|pr[ée]sentation|(?<!p)r[ée]vision|correction|consultation|^rappel\b|^stage\b|des enseignements|(?:^|[\s-])(?:appel|ramassage)(?:$|[\s:)-])/i
/** "Examens L2/L3", from morning to evening, is a period and not a test. */
const LONGEST_EXAM_HOURS = 8

const isExam = (title: string, event: FetcherCalendarEvent) => {
  const hours = (event.end.getTime() - event.start.getTime()) / 3_600_000
  if (event.allDay || hours > LONGEST_EXAM_HOURS || AROUND_AN_EXAM.test(title))
    return false
  const start = title.replace(EXTRA_TIME, "")
  return (
    EXAM_TITLE.some((pattern) => pattern.test(start)) ||
    linesOf(event.description).some(
      (line) => EXAM_LINE.test(line) || EXTRA_TIME_STUDENT.test(line),
    )
  )
}

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}
const WORD = `${CAPITALS}${SMALLS}\\d`
const MARK = new RegExp(
  `(?<![${WORD}(])(CM|TD|TP)(?=$|[^${CAPITALS}${SMALLS}]|GR[A-D]|[A-F](?![${WORD}]))`,
  "g",
)
const ADE_MARK = /\((CM|TD|TP)(?:\d[\d-]*)?\)/
const PROJECT =
  /^(?:soutenances?[\s_-]+)?(?:SA[EÉé]\b|SA[EÉé]\d)|heures projet|^projets?\b(?! (?:voltaire|personnel|professionnel|bde))/i

/** What the teacher typed wins over the mark that ADE adds at the end. */
const readType = (title: string, name: string): EventType => {
  const typed = new Set([...title.matchAll(MARK)].map(([mark]) => TYPES[mark]))
  if (typed.size === 1) return [...typed][0]
  const mark = ADE_MARK.exec(title)
  if (mark) return TYPES[mark[1]]
  return PROJECT.test(name) ? EventType.PROJECT : EventType.CLASS
}

const DEFENCE = /^(?!stage).*\bsoutenances?(?![a-zé])|^SAE.*\bjurys?\b/i

const readLabels = (
  title: string,
  location: string,
  lines: string[],
): ReadingLabel[] => [
  ...(/^(?:distanciel|teams|celene|plateforme)/i.test(location)
    ? ["À distance" as const]
    : []),
  ...(/autonomie/i.test(title) || lines.includes("!Cours en autonomie")
    ? ["En autonomie" as const]
    : []),
  ...(DEFENCE.test(title) ? ["Soutenance" as const] : []),
  ...(/rattrap|seconde chance|2i?[èe]me session/i.test(title)
    ? ["Rattrapage" as const]
    : []),
  ...(/1\/3 ?(?:temps|tps)|tiers[ -]temps|\sTT$/i.test(title)
    ? ["Tiers temps" as const]
    : []),
]

const COURSE_CODE =
  /^(?:(?:EP|EC|UE|R|SV|M) ?\.?\d{1,2}(?:\.[A-Z]{2,4}\d?[A-Z]?)?(?:\.(?:\d{1,3}|\d{1,2}[a-c]\d?)|\.[A-Zab](?=\.))*|UE OFF \d\.\d|R\d{3}|\d{1,2}(?:\.\d{1,2}[a-c]?)+)\.?(?=$|[\s_:-]|[A-Z][a-z]+(?![a-z\d]))[\s_:-]*/
const SAE_CODE = /^SA[EÉé]\.? ?\d[\w.]*\s+(?:SA[EÉé]\s+)?/
const LEADING_KIND =
  /^(?:[LM]\d(?: - |\s?-(?=[A-Z])|\s+(?=(?:CM|TD|TP)\b)))?(?:(?:CM|T[DP](?:\s?\d{1,2}(?=[\s:_-]))?)(?:\s?(?:G|Gr|Groupe )\s?\d{1,2}[A-F]?(?=\s)|\s[a-f]\.?(?=\s[A-Z]))?(?:\sS\d(?=\s))?[\s:_-]+)?/
const LEADING_GROUP = /^G\d[AB\d]*\s+(?:(?:CM|TD|TP)\s+)?/
const LEADING_GROUP_NAME = /^Groupe \d{1,2} - /

// "S4 SL2MAM", "S9 DM2DTU-GTU", "S3 LEA": the semester and the degree.
const DEGREE =
  /[\s-]+(?:S(?:10|\d)\s*(?:[DGHLPS][LM][\dP](?:[A-Z]{2,4}\d{0,2}(?:-[A-Z]{3})?)?(?=$|[\s-])|DLPMAJ|[A-Z]{3}(?=$|[\s-]))|[DGHLPS][LM]\d[A-Z]{3}\d{0,2}(?=$|\s))/
const TRAILING_KIND =
  /[\s_-]+(?:CM|TD|TP|RN|DS)(?:[\s_]+(?:[A-E]{1,5}|M[ab\d]|[Gg][Rr]?\.?[ _]?[A-D\d]{1,2}|\d[AB]?|MCS|MMA|BS|BEE)){0,3}$/
const TRAILING_PATH =
  /(?:\s+(?:CM|TD|TP))?\s+-?\s*(?:GC[23]F|GEMA|GPRH|GRH|CG2P)[A-Z\d]*(?:[ \-/A-Z\d]|et)*$/
const TRAILING_GROUP =
  /[\s_-]+(?:(?:[Gg]rp?|[Gg]roupe)[\s_]?(?:[A-Z]|\d{1,2}|ESE\d?)(?: SEE\d)?|G\d{1,2}[A-F]?)$/
/** "Composites TD Ma MCS (03)": the third class. */
const KIND_BEFORE_NUMBER =
  /[\s_]+(?:CM|TD|TP)(?:[\s_]+(?:M[ab\d]|MCS|MMA)){0,2}(?= \(\d{2}\)$)/

const PIECES_BEFORE =
  /-(?=(?:S\d|DN\d|SEE\d|UE ?\d[\d.]*|TD|CM|TP)(?:$|[\s_-]))/g
const PIECE_CODE = /^(?:UE ?\d[\d.]*|R ?\d{1,2}(?:\.\d+)?|SA[EÉé] ?\d)$/
const PIECE_OF_GROUP =
  /^(?:(?:CM|TD|TP)(?: ?\d?[A-F]?)?(?: \((?:COM|DN|SEE)\d\))?|\d[AB]|S\d|(?:DN|SEE|COM|INO|MMI)\d(?:_(?:CM|TD|TP)| Gr ?[A-F])?|TB\d?COR|[Gg]roupe [A-F\d]+(?: \w+)?)$/

/**
 * "JD", "J. DUPONT" or "Jeanne DUPONT", for the teacher "DUPONT JEANNE", and
 * "JM" for "DUPONT DE MARTIN JEANNE".
 */
const isTeacher = (piece: string, teachers: string[]) => {
  const words = fold(piece)
    .split(/[\s.-]+/)
    .filter(Boolean)
  return teachers.some((teacher) => {
    const names = fold(teacher).split(/[\s-]+/)
    const first = names[names.length - 1]
    if (/^[A-Z]{2,3}$/.test(piece))
      return (
        words[0][0] === first[0] &&
        names.slice(0, -1).some((name) => words[0].slice(1).includes(name[0]))
      )
    return (
      words.length > 1 &&
      words.some((word) => word.length > 2 && names.includes(word)) &&
      words.every((word) =>
        names.some((name) => name === word || name[0] === word),
      )
    )
  })
}

/** "Eaux potables DV", for the only teacher "VERNAL DAPHNE". */
const endsWithTeacher = (title: string, [teacher, ...others]: string[]) => {
  const initials = / ([A-Z]{2,3})$/.exec(title)?.[1]
  if (!teacher || others.length > 0 || !initials) return false
  const names = teacher.split(/[ '’-]+/).map((name) => name[0])
  return [...initials].sort().join("") === names.sort().join("")
}

/** The group is in the description too, most of the time. */
const isKnownGroup = (mark: string, groups: string[]) => {
  const names = groups.map((group) => ` ${group.toUpperCase()} `)
  const has = (value: string) => {
    // "Gr 2a", "TD01", "R&T2C", and not the "1" of "L1".
    const before = /^\d/.test(value)
      ? "(?:[^\\dA-Z]|G|GR|GRP|GP|TD|TP|ESE|\\d[A-F])0?"
      : "(?:[^A-Z]|G|GR|TD|TP)"
    const pattern = new RegExp(`${before}${value}[^\\dA-Z]`)
    return names.some((name) => pattern.test(name))
  }
  return has(mark) || (/^[A-E]+$/.test(mark) && [...mark].every(has))
}

/** Not a group: "S4", "L2", "DN2", "GC2F", "2A", the classes 1 to 3 "TD1-3". */
const NOT_A_GROUP_MARK =
  /\b[SLM]\d+|\d+-\d+|\bG\d{2}\w*|\bBEE\b|\bCC\b|\b(?:DN|SEE|COM|INO|MMI|PM)\d\w*|\b(?:GC[23]F|GEMA|GPRH|GRH|CG2P)\d?(?=[A-F]?\d?\b)|\b[1-5]A\b|\bTB\d?COR/g

const EMPTY_NAME = /^(?:cours|projets?|options?|modules?|groupes?|autonomie)$/i

const cleanTitle = (raw: string, teachers: string[], groups: string[]) => {
  const codes: string[] = []
  const marks: string[] = []
  let title = squeeze(raw).replace(/^['*\s]+/, "")

  const take = (pattern: RegExp, by = "") => {
    title = title.replace(pattern, (removed: string) => {
      marks.push(removed)
      return by
    })
  }
  const takeCode = () => {
    const code = COURSE_CODE.exec(title)
    if (!code || code[0].length === title.length) return
    codes.push(code[0].replace(/[\s_:.-]+$/, ""))
    title = title.slice(code[0].length)
  }

  const hasMark = ADE_MARK.test(title)
  take(/\s*\((?:CM|TD|TP)[\d-]*\)(?:\s*G?\d(?:(?: et |-)\d)?$)?/g, " ")
  title = squeeze(title.replace(DEGREE, " "))
  if (hasMark) title = title.replace(/[\s-]+S(?:10|\d)$/, "")
  title = title.replace(/\s*\(S\d\)$/, "")

  const sae = SAE_CODE.exec(title)
  if (sae) title = title.slice(sae[0].length)
  else takeCode()
  take(LEADING_KIND)
  if (!sae) takeCode()
  if (sae || codes[0]?.startsWith("R")) take(LEADING_GROUP)
  take(LEADING_GROUP_NAME)

  title = title
    .replace(PIECES_BEFORE, " - ")
    .split(/ +- *| *- +/)
    .filter((piece, index) => {
      if (index === 0) return true
      if (PIECE_CODE.test(piece)) codes.push(piece)
      else if (PIECE_OF_GROUP.test(piece)) marks.push(piece)
      else
        return (
          piece !== "" &&
          !isTeacher(piece, teachers) &&
          !(/^G[A-F]$/.test(piece) && groups.includes(`Groupe ${piece[1]}`))
        )
      return false
    })
    .join(" - ")
  title = title.replace(/\s\(([A-Z]{2,3})\)$/, (removed: string, who: string) =>
    isTeacher(who, teachers) ? "" : removed,
  )
  const known = new Set(groups)
  const takeKnownGroup = () => {
    const last = title.lastIndexOf(" ")
    if (last > 0 && known.has(title.slice(last + 1)))
      title = title.slice(0, last).replace(/[\s_:-]+$/, "")
  }
  take(TRAILING_PATH)
  take(TRAILING_GROUP)
  take(TRAILING_GROUP)
  takeKnownGroup()
  title = title.replace(/(?<!SA[EÉé]) S\d$/, "")
  take(TRAILING_KIND)
  take(KIND_BEFORE_NUMBER)
  title = title.replace(/[\s_:-]+$/, "")
  if (endsWithTeacher(title, teachers))
    title = title.replace(/[\s-]+[A-Z]+$/, "")

  if (
    !new RegExp(`[${CAPITALS}${SMALLS}]{3}`).test(title) ||
    EMPTY_NAME.test(title)
  )
    return { notes: [] }

  const group = marks
    .join(" ")
    .replace(NOT_A_GROUP_MARK, " ")
    .match(/\d{1,2}[A-F]?(?=\D|$)|\b[A-E]{1,3}\b/g)
    ?.filter((mark) => !isKnownGroup(mark, groups))
  const saeCode = sae && squeeze(sae[0]).split(" SA")[0]
  return {
    // "SAÉ4.Portfolio SAÉ Portfolio" says it twice.
    title: saeCode
      ? saeCode.endsWith(`.${title}`)
        ? saeCode
        : `${saeCode} ${title}`
      : title,
    notes: [
      ...codes,
      ...(group && group.length > 0 ? [`Groupe ${group.join(", ")}`] : []),
    ],
  }
}

/** "IV affecter ASH", "****" and "XXX" stand for a room still to be found. */
const NO_ROOM = /^(?:\*+|x{3,}|IV affecter .*)$/i

const readLocation = (location: string) =>
  location
    .split(",")
    .map((room) =>
      squeeze(room.replace(/©|\((?:\d+|TC|FC|NON EQUIPEE)\)/g, " ")),
    )
    .filter((room) => room && !NO_ROOM.test(room))
    .join(", ")

export const univtoursReader: SchoolReader = (event) => {
  const title = squeeze(event.title).replace(/^['*\s]+/, "")
  const lines = linesOf(event.description)
  const { teachers, groups, notes } = readLines(lines)
  const clean = cleanTitle(event.title, teachers, groups)
  const location = readLocation(event.location)

  return {
    title: clean.title ?? title,
    location,
    teachers,
    type: isExam(title, event)
      ? EventType.EXAM
      : readType(title, clean.title ?? title),
    labels: readLabels(title, location, lines),
    groups,
    notes: [...clean.notes, ...notes],
  }
}
