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
 * ADE writes one bare fact per line: a 13-digit stamp, the groups (often
 * twice), the teachers in capitals, then sometimes a virtual equipment or a
 * remark between planners.
 */

// Words of groups, services and equipment, that no name of a person has here.
const NOT_A_NAME = new Set(
  (
    "cm td tp ds cc gr grp groupe groupes visu las lap pass ent iej crfpa gema gprh gea gaco geii gim gmp tc rt iup iut iae iep lce llce esadse " +
    "virtuel virtuelle licence licences lic lpro lp master masters magistere du dut but diu deust mdfs mdee mrpe mee alt alternance alternant alternants alternante apprentis apprentissage " +
    "initiale initial ini fi fc fa agreg agregation prepa prepas divers examen examens reservation salle amphi tvm mae staps sed ueos libres credits choix " +
    "au aux et des pour en avec sans sur parcours promo promotion sante droit public prive civil penal affaires usinage tournage equipement equipements zone option options mineure mineures majeure " +
    "tetra adm administration capes tutorat scolarite sps ssh se ue uel em apas sv st bcp spc surveillant surveillants enseignant enseignants " +
    "lettres arts sciences science economie gestion management marketing finance banque chimie physique biologie geologie maths mathematiques math info informatique histoire geographie " +
    "anglais espagnol italien allemand portugais langue langues sport sports cours stage stages projet projets atelier conference reunion annee semestre session niveau service departement " +
    "talents politique politiques territoires territoire environnement international internationale etudiants etudiant tous toutes erasmus conception entrepreneuriat labo laboratoire bioacoustique"
  ).split(" "),
)
const TEACHER = new RegExp(
  `^[${CAPITALS}][${CAPITALS}'’-]+(?: -?[${CAPITALS}][${CAPITALS}'’.-]*){0,5} (?:[${CAPITALS}][${CAPITALS}'’.-]+|[${CAPITALS}][${SMALLS}]{2,}(?:-[${CAPITALS}][${SMALLS}]+)?)$`,
)

/** "LAST FIRST", "LAST First", and "LAST FIRST (IAE)" */
const readTeacher = (line: string): string | null => {
  const name = line
    .replace(/ \([^)]*\)$/, "")
    .replace(/- +/g, "-")
    .replace(/^([LDO]) (?=[A-Z]{3})/, "$1'")
  if (name.length > 45 || name.startsWith("LEA ") || !TEACHER.test(name))
    return null
  const words = fold(name).split(/[ '’.-]+/)
  // "TDA SIMD (L3)" is a group.
  if (/^(?:td|tp|cm)[a-h]\d?$/.test(words[0])) return null
  return words.some((word) => NOT_A_NAME.has(word)) ? null : name
}

const NOISE =
  /^(?:\d{10,14}|\W+|CM|TD|TP|(?:divers )?examens|divers sem \d)$|virtuel|^\(export|^(?:[ée]quipements? jo[ck]+er|zone (?:usinage|d[ée]couverte|chaudronnerie|tournage|fraisage)|atelier usinage|armoire |CN (?:Fraisage|Tournage)|(?:GBGE|GMP)[_-]|GIM equipement|surveillants?\b|medecine |adm\. |edt |r[ée]servation)/i
/** What planners write to each other: "merci d'affecter la salle 12". */
const PLANNER_REMARK =
  /\bsvp\b|\bmerci\b|\bmails?\b|initial[ée]?ment|d[ée]plac[ée]|avanc[ée] au|d[ée]cal[ée]|changement|\b[aà] la demande\b|conseil de|\bade\b|affecter|pr[ée]venir|absen/i
const REMARK =
  /\b\d+h\b|[ée]tudiants?\b.*\.$|intervenants|r[ée]parti|^[a-zà-ÿ]+(?: \S+){4}/

const cleanGroup = (line: string) =>
  squeeze(
    line
      .replace(/^visu\s+/i, "")
      .replace(/^- ?(?=TD)/, "")
      .replace(/^0 (?=LAS|PASS)/, "")
      .replace(/\s*\((?:[\d+ ]+|\?|-|\d+ e\w+|ferme)\)$/i, "")
      .replace(/ = \d+(?= |$)/, ""),
  )

const readDescription = (description: string) => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  for (const line of linesOf(description)) {
    if (NOISE.test(line)) continue
    const teacher = readTeacher(line)
    if (teacher) {
      teachers.push(teacher)
      continue
    }
    if (PLANNER_REMARK.test(line)) continue
    const group = cleanGroup(line)
    if (group.length > 90 || REMARK.test(group))
      notes.push(group.replace(/'{2,}/g, "'"))
    else groups.push(group)
  }
  return {
    teachers: unique(teachers),
    groups: unique(groups).filter(Boolean),
    notes: unique(notes),
  }
}

type Description = ReturnType<typeof readDescription>

const NOT_AN_EXAM =
  /pr[ée]pa|(?<!p)r[ée]vision|correction|corrig[ée]|consultation|remise|restitution|feedback|planif|r[ée]union|(?<!^(?:CC|DS) .*)intervention|rendu|inscription|buffet|banalis[ée]|don du sang|DS RESPECT/i
const EXAM_RULES = [
  /(?<![A-Za-zÀ-ÿ])(?:exam|examens?|partiels?|galops?|qcm|oraux|devoirs?|kh[oô]lles?|colles?|[ée]preuves?)(?![A-Za-zÀ-ÿ])/i,
  /(?<![A-Za-zÀ-ÿ])DS\d*(?![A-Za-zÀ-ÿ])/,
  /(?<![A-Za-zÀ-ÿ])(?:CC\d*|C\.C)(?![A-Za-zÀ-ÿ])/,
  // Elsewhere in a title, "CT" can be the initials of a teacher.
  /^CT[. ](?=\S)|\(\d\. CT\)/,
  /^contr[oô]les?(?! (?:de|des|qualit[ée]|interne|sanitaire|budg\S*)(?![A-Za-zÀ-ÿ]))|[-:] ?contr[oô]les?$|contr[oô]les? (?:continus?|terminal|final|interm[ée]diaire|[ée]crit|oral|oraux)\b/i,
  /[ée]valuations?\d?\)?$|[ée]valuations? (?:finale|orale?|(?:de )?fin|T[DP]|gr?p?)\b/i,
  /^[ée]valuations? (?!d(?:es?|u)\b|d['’]|et\b|en\b|organisation|formation|stage|p[ée]dagog)/i,
  /(?<![A-Za-zÀ-ÿ])(?:concours|EDN) blancs?(?![A-Za-zÀ-ÿ])/i,
  /(?:^|[-:] ?)oral (?!\d|et )/i,
  /\b(?:2nde?|2e|2[èe]me|seconde|sde?) chance/i,
  /tiers[ -]?temps|1\/3 ?(?:temps|tps)|r[ée]gime terminal/i,
  /^\d?rattrapage.*[ (](?:oral|[ée]crit)(?![a-zà-ÿ])/i,
]
/** "L2 - EXAMENS S1": the exams of a semester, without the name of a course. */
const EXAMS_OF_A_PERIOD =
  /^\W*(?:(?:examens?|sessions?|semestres?|sem|anticip[ée]s|pairs?|impairs?|licences?|masters?|D[FC][GA]SM ?\d|[LMS]?\d)(?![A-Za-zÀ-ÿ\d])\W*)+$/i
const LONGEST_EXAM = 6 * 60 * 60 * 1000
const FULL_DAY = 8 * 60 * 60 * 1000

/** "MD", "DM" and "MJP" for "DUPONT MARIE" and "PETIT MARIE JEANNE". */
const isInitials = (tail: string, teacher: string) => {
  const letters = fold(teacher)
    .replace(/([a-z])[a-z]*|[^a-z]/g, "$1")
    .toUpperCase()
  return (
    (tail.length === letters.length && `${letters}${letters}`.includes(tail)) ||
    letters
      .slice(1)
      .split("")
      .some(
        (first) =>
          tail === `${first}${letters[0]}` || tail === `${letters[0]}${first}`,
      )
  )
}

// "CC", "CT" and "DS" stay: they can be a test.
const INITIALS_LAST =
  /(?<![+/&]) ?[ (-]\(?(?!CC|CT|DS)([A-Z]{2,4})\)?(?= - [A-Z]{3,5}$|$)/g
/** "Négocier AMM - MDEE", "Audit financier - MD" */
const withoutInitials = (title: string, teachers: string[]) => {
  for (const { 0: text, 1: tail, index } of title.matchAll(INITIALS_LAST))
    if (teachers.some((teacher) => isInitials(tail, teacher)))
      return squeeze(
        `${title.slice(0, index)} ${title.slice(index + text.length)}`,
      ).replace(/ -$/, "")
  return title
}

/** "TD Diagnostic financier CC" can end with the initials of the teacher. */
const endsWithInitials = (title: string, teachers: string[]) => {
  const tail = /[ (]([A-Z]{2})\)?$/.exec(title)
  if (!tail) return false
  return teachers.some((teacher) => {
    const initials = teacher.split(" ").map((word) => word[0])
    return (
      initials.join("") === tail[1] || initials.reverse().join("") === tail[1]
    )
  })
}

const isPeriod = (event: FetcherCalendarEvent, title: string) => {
  const duration = event.end.getTime() - event.start.getTime()
  if (/examens/i.test(title) && duration > FULL_DAY) return true
  return (
    EXAMS_OF_A_PERIOD.test(title) &&
    (!event.location.trim() || duration > LONGEST_EXAM)
  )
}

const isExam = (event: FetcherCalendarEvent, title: string) =>
  !NOT_AN_EXAM.test(title) &&
  EXAM_RULES.some((rule) => rule.test(title)) &&
  !isPeriod(event, title)

const TYPES = new Map([
  ["CM", EventType.CM],
  ["TD", EventType.TD],
  ["TP", EventType.TP],
])
const TYPE_WORD =
  /(?<![A-Za-zÀ-ÿ\d])(CM|TD|TP)(?=s?(?![A-Za-zÀ-ÿ])|[A-H]\d?(?![A-Za-zÀ-ÿ\d]))/g
const PROJECT =
  /(?<![A-Za-zÀ-ÿ])(?:SA[ÉEé](?![A-Za-zÀ-ÿ])|PTUT\b|projets? tut)|^projets?$/i
const PRACTICAL_GROUP = /^(?:S\d )?TP(?: Gr| ?[A-Z]?\d)/
const TUTORIAL_GROUP = /^(?:S\d )?TD(?: ?Gr| ?[A-Z]?\d| [A-Z]\b)/

const typesIn = (title: string) =>
  unique([...title.matchAll(TYPE_WORD)].map((match) => match[1]))

const readType = (title: string, groups: string[]) => {
  const types = typesIn(title)
  if (types.length === 1) return TYPES.get(types[0])
  if (types.length > 1) return EventType.CLASS
  if (/cours magistral/i.test(title)) return EventType.CM
  if (PROJECT.test(title)) return EventType.PROJECT
  // One half group alone, for a numbered course: 97% of the classes that give
  // their type are TP.
  return /^\W*R\d/.test(title) &&
    groups.filter((group) => PRACTICAL_GROUP.test(group)).length === 1 &&
    !groups.some((group) => TUTORIAL_GROUP.test(group)) &&
    !/autonomie|r[ée]union|visite|stage|conf[ée]rence/i.test(title)
    ? EventType.TP
    : EventType.CLASS
}

const MIXED: Record<string, ReadingLabel> = {
  "CM TD": "CM-TD",
  "CM TP": "CM-TP",
  "TD TP": "TD-TP",
}

const GROUP_NAME =
  /^(?:S\d )?((?:TD|TP|CM)?[ .-]*(?:GROUPE|Groupe|GRP|Gr|GR)?)[ .]*([A-Z]{0,2}\.?\d{0,2}(?:\.\d)?[A-Za-z]?)(?= |$)/

/** The short names of the groups: "A1" for "TP Gr A1", "B" for "GROUPE B". */
const shortNames = (groups: string[]) => {
  const names = new Set<string>()
  for (const group of groups) {
    const [, label, name] = GROUP_NAME.exec(group) ?? ["", "", ""]
    // "L3" and "M1" are years, "S2" a semester.
    if (name && name.length < 5 && (label || !/^[LMS]\d$/.test(name)))
      names.add(name.replace(/\./g, ""))
  }
  return names
}

/** "g2" for "G 2", "b11" for "B.1.1". */
const compact = (text: string) =>
  fold(text)
    .replace(/\./g, "")
    .replace(/\b(g|fi) (?=\d)/g, "$1")

/**
 * Is the group of a title one of the lines? "C" is in "TC2C - BDMRC", "G2" in
 * "ENT G2", "Fi3" in "FI 3".
 */
const isInGroups = (name: string, groups: string[]) => {
  const short = compact(name)
  const before = /^[a-z]$/.test(short)
    ? "(?:(?:td|tp|cm|gr|groupe|grp)[ _-]*|^\\S+ - |[a-z]{2}\\d)"
    : "(?:^|[^a-z0-9]|td|tp|gr)"
  if (!/^[a-z]+\d*[a-z]?$/.test(short)) return false
  const pattern = new RegExp(`${before}${short}(?![a-z0-9])`)
  return groups.some((group) => pattern.test(compact(group)))
}

const NAME =
  "(?:(?:[A-QTU](?!-[A-Z])\\d{0,2}|S)(?:\\.\\d)?|\\d{1,2}[A-Za-z]{0,2})(?![\\wÀ-ÿ'’]|-[a-zà-ÿ]|\\.\\d)"
const NOT_SEVERAL = "(?! ?[+&/,]| ?(?:à|et) |-\\d| - [A-Z](?!\\w))"
/** "TD Gr B", "TP Groupe 3F", "GRP E"; and not "groupes 5/6" */
const LABELLED_GROUP = new RegExp(
  `[ -]*\\(?(?<![\\wÀ-ÿ]|[+&/,] ?|(?:à|et) )((?:(?:TD|TP|CM)[. ]{0,2})?(?:(?:GROUPE|Groupe|groupe|GRP|Grp|GPE|Gpe|GR|Gr|gr|gp|GP|Gp)(?:[. ]{1,2}|(?=\\d))${NAME}|G ?\\d{1,2}[a-c]?(?![\\wÀ-ÿ])))${NOT_SEVERAL}\\)?`,
)
const DURATION = "\\d(?:[.,]\\d)? ?[hH](?:\\d{2})?"
const TYPE_AND_NAME = new RegExp(
  `[ -]*\\(?(?<![\\wÀ-ÿ]|(?:et|ou|salle|[+&]) )(CM|TD|TP)s?['.]?(?: ${DURATION}(?![\\wÀ-ÿ]))?(?: ?(${NAME}|Alt|ALT|F[iI]\\d?(?!\\w)))?\\)?(?![\\wÀ-ÿ])`,
)
/** "Galop TD Droit civil en K019, TD Droit fiscal en D02" */
const SEVERAL_CLASSES =
  /(?:CM|TD|TP) [A-Za-zÀ-ÿ]{3}.*(?:et|[-,/]) (?:CM|TD|TP) [A-Za-zÀ-ÿ]{3}/
const SEVERAL_NAMES =
  /(?:TD|TP) ?[A-H\d]{1,2}(?:-| ?[&+/,] ?| à | et )(?:(?:TD|TP) ?)?[A-H\d]{1,2}(?![A-Za-zÀ-ÿ])/
const MIXED_TYPES =
  /[ -]*\(?(?<![\wÀ-ÿ])(?:CM|TD|TP)s?(?: ?[/+-] ?(?:CM|TD|TP)s?)+(?![\wÀ-ÿ])\)?/
const RESOURCE =
  /(?<![\wÀ-ÿ])(R ?\d[.-]? ?(?:[A-Z][A-Z\d]{1,3}[. ]{0,2})?\d{2}(?:[A-Z][A-Z\d]{2,3})?[a-c]?)(?!\d)(?! ?(?:et|\/|\+) ?R ?\d)[ :-]*/
const CANCELED_FIRST =
  /^(?:(?:crs|cours) )?annul[ée]e?s?(?: (?:crs|cours))?(?![A-Za-zÀ-ÿ])[ :-]*(?:\d{1,2}\/\d{1,2} )?/i
const CANCELED_LAST = /[ -]*(?:\bannul[ée]e?s?|ANNUL[ÉE]E?S?)$/i

// Words that do not say which class it is.
const EMPTY_WORDS =
  /(?<![A-Za-zÀ-ÿ])(?:autonomie|suivi|amphi|salle|examens?|exam|[ée]valuations?|contr[oô]les?|devoirs?|rattrapages?|soutenances?|[ée]crits?|oral|oraux|finale?|alt|fin|de|semestre|tiers|temps|tps|session|groupes?|obligatoire)(?![A-Za-zÀ-ÿ])/gi
const saysTheCourse = (title: string) =>
  /[A-Za-zÀ-ÿ]{3}/.test(title.replace(EMPTY_WORDS, ""))

/** "Italien TD - LICENCES 2/3 SHS (Salle Papin A101) MARTIN PAUL" */
const AFTER_THE_ROOM =
  /(?<=(?:salle|site) [^()]*[A-Z]\d{3} ?(?:site papin ?)?)(\)?)[ -]+((?:(?:MME |M\. |[A-Z]\. ?))?[A-ZÀ-Þ][A-Za-zÀ-ÿ' -]+?)( [ée]valuation)?$/i
/** "S5 Italien TD DUPONT Marie (Salle A122 Site Papin)" */
const BEFORE_THE_ROOM = /(?<= TD) ([^\d()]+)(?= \(salle [^()]*\)$)/i
const takeTeacherOfTitle = (title: string) => {
  const before = BEFORE_THE_ROOM.exec(title)
  const teacher = before && readTeacher(before[1])
  if (teacher)
    return { title: title.replace(before[0], ""), teachers: [teacher] }
  const found = AFTER_THE_ROOM.exec(title)
  if (!found) return { title, teachers: [] }
  const name = /^(?:MME |M\. |[A-Z]\. ?)[A-ZÀ-Þ'-]{3,}$/.test(found[2])
    ? found[2].replace(/^(?:MME|M\.) /, "").replace(/\.(?! )/, ". ")
    : readTeacher(found[2])
  return name
    ? {
        title: title.slice(0, found.index) + found[1] + (found[3] ?? ""),
        teachers: [name],
      }
    : { title, teachers: [] }
}

/** "Gestion 2 - P. MARTIN", "Gestion - P MARTIN", "Gestion (Mme Martin)" */
const withoutTeacher = (title: string, teachers: string[]) => {
  const tail =
    /[ -]*(?:\(|- ?|(?=(?:Mme|Mr?|Dr|[A-Z]\.)[. ]))(?:(?:Mme|Mr?|Dr)\.? )?(?:[A-Z](?:\. ?| +))?([A-Za-zÀ-ÿ'-]{4,})\)?$/.exec(
      title,
    )
  if (!tail) return title
  return teachers.some(
    (teacher) => fold(teacher.split(" ")[0]) === fold(tail[1]),
  )
    ? title.slice(0, tail.index)
    : title
}

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1)

/** "Italien (Salle A131 Site Papin)", when the event has no room. */
const ROOM_OF_TITLE =
  /(?: en(?= ))?[ (-]*(?<![a-zà-ÿ])(salle (?:papin )?[a-z]\d{3})(?!\d| ?(?:et|ou|[&/]))( (?:site )?papin)? ?\)?/i
const takeRoomOfTitle = (title: string) => {
  const found = ROOM_OF_TITLE.exec(title)
  if (!found) return { title, room: "" }
  const rest = title.slice(0, found.index)
  const isLast = title.endsWith(found[0]) && !rest.includes("(")
  return {
    title: isLast && saysTheCourse(rest) ? rest : title,
    room: capitalize(squeeze(`${found[1]}${found[2] ?? ""}`).toLowerCase())
      .replace(/ [a-z](?=\d)/, (letter) => letter.toUpperCase())
      .replace("papin", "Papin"),
  }
}

const withoutMarks = (title: string) =>
  squeeze(title.replace(/_/g, " "))
    .replace(/^[\s*!.#-]+/, "")
    // Planners write "1Gestion" to see an event first in their list.
    .replace(/^[01](?!ER)(?=[A-ZÀ-Þ]{2}|[A-ZÀ-Þ][a-zà-ÿ]{2})/, "")
    .replace(/[\s*]+$/, "")

/** Takes a part out of a title, and leaves the brackets balanced. */
const cut = (title: string, { 0: text, index }: RegExpExecArray) => {
  const isOpened = text.includes("(")
  const isClosed = text.includes(")")
  const bracket = isOpened === isClosed ? "" : isOpened ? "(" : ")"
  return `${title.slice(0, index)} ${bracket}${title.slice(index + text.length)}`
}

const readTitle = (
  raw: string,
  { teachers, groups }: Description,
  isAnExam: boolean,
) => {
  const names = shortNames(groups)
  const foundGroups: string[] = []
  const notes: string[] = []
  const isKnown = (name: string) =>
    names.has(name.replace(".", "")) || isInGroups(name, groups)
  // "S5 TD B ESE": the course of study follows the letter of the group.
  const studies = groups.flatMap(
    (group) => /^(?:S\d )?T[DP] [A-Z]\d? ([A-Z]{2,4})$/.exec(group)?.[1] ?? [],
  )
  const withoutStudies = (text: string, at: number) => {
    const word = /^ *([A-Z]{2,4})(?![\wÀ-ÿ])/.exec(text.slice(at))
    return word && studies.includes(word[1])
      ? text.slice(0, at) + text.slice(at + word[0].length)
      : text
  }

  let title = withoutTeacher(raw, teachers)
  if (endsWithInitials(title, teachers))
    title = title.replace(/(?<![+/&]) \(?(?!CC|CT|DS)[A-Z]{2}\)?$/, "")

  // "TD Gr A et Gr B - Droit social"
  const pair = /^(?:TD |TP )?(Gr [A-Z\d] ?et Gr [A-Z\d]) - (?=\S)/.exec(title)
  if (pair) {
    foundGroups.push(pair[1])
    title = title.slice(pair[0].length)
  }
  const semester = /^S(\d{1,2}) ?- ?(?=\S)(?!S?\d)/.exec(title)
  if (semester) {
    title = title.slice(semester[0].length)
    notes.push(`Semestre ${semester[1]}`)
  }
  const mixed = MIXED_TYPES.exec(title)
  if (mixed) title = cut(title, mixed)

  for (let round = 0; round < 2; round++) {
    const group = LABELLED_GROUP.exec(title)
    if (!group) break
    if (!isKnown(/[A-Z]?\.?\d{0,2}[A-Za-z]?$/.exec(group[1])?.[0].trim() ?? ""))
      foundGroups.push(group[1])
    title = cut(title, group)
  }
  if (!SEVERAL_NAMES.test(title) && !SEVERAL_CLASSES.test(title))
    for (let round = 0; round < 2; round++) {
      const found = TYPE_AND_NAME.exec(title)
      if (!found) break
      const [, type, name] = found
      // "Contrôle TP Optique" is not the written test.
      if (isAnExam && type === "TP" && !name) break
      if (name && !isKnown(name))
        (/^\d+$/.test(name) ? notes : foundGroups).push(`${type} ${name}`)
      title = cut(withoutStudies(title, found.index + found[0].length), found)
    }

  title = squeeze(title)
  for (let round = 0; round < 2; round++) {
    const tail = / ([A-Z]\d{0,2}|\d[A-Z])$/.exec(title)
    // Not in "groupes A, B, C et D".
    if (
      tail &&
      names.has(tail[1]) &&
      !/(?:[+&,/]| et| à)$/.test(title.slice(0, tail.index))
    )
      title = title.slice(0, tail.index)
  }
  if (groups.some((group) => /^FI \d$/.test(group)))
    title = title.replace(/(?: F[iI]\d)+$/, "")
  // What "Groupe TP 5A" leaves.
  title = title.replace(/ (?:Groupe|Gr|Gp)$/, "")
  // Some write the code twice: "R503 R5.03 : Droit".
  for (let round = 0; round < 2; round++) {
    const resource = RESOURCE.exec(title)
    const rest = title.replace(RESOURCE, "")
    if (!resource || !saysTheCourse(rest)) break
    title = rest
    notes.push(resource[1])
  }
  // "UEOS (TP) : UEOS Tennis"
  title = title.replace(/^ *UEOS ?: (?=UEOS )/, "")
  // "TD D'ANGLAIS"
  if (/^T[DP] d['’]/i.test(raw)) title = title.replace(/^ *d['’]/i, "")
  title = withoutInitials(squeeze(title), teachers)
  title = squeeze(
    title
      .replace(/\(\s*\)|\(\s*$/g, " ")
      .replace(/\([\s-]+/g, "(")
      .replace(/\s+\)/g, ")")
      // The number of students: "(36)".
      .replace(/ \(\d{1,3}\)$/, "")
      .replace(/ -(?=[A-Za-zÀ-ÿ])/g, " - "),
  )
    .replace(/^[\s:.,/-]+|[\s:,/+-]+$/g, "")
    .replace(/ - (?:- )+/g, " - ")
  return saysTheCourse(title)
    ? {
        title: capitalize(title),
        groups: foundGroups,
        notes,
        mixed: mixed !== null,
      }
    : { title: raw, groups: [], notes: [], mixed: false }
}

const CAMPUS: [RegExp, string][] = [
  [/^TRF_/, "Tréfilerie "],
  [/^PAP_/, "Papin "],
]
const NO_ROOM_YET = /en attente/i
const ABSENT = /^absent/i
const ABOUT_THE_ROOM =
  / *\((?:\d+ ?p?|\d+ e\w+|tableau \w+|ne pas [^)]*|priorit[ée] [^)]*|r[ée]serv[^)]*|acc[èe]s libre[^)]*|libre service|box \d places?|\+res[^)]*)\)| \d+ (?:places|postes)\b| \d+ ?p(?![\wÀ-ÿ])/gi

const cleanRoom = (room: string) => {
  if (NO_ROOM_YET.test(room)) return "Salle à confirmer"
  let name = room.replace(/^0 /, "").replace(ABOUT_THE_ROOM, "")
  for (const [prefix, campus] of CAMPUS) name = name.replace(prefix, campus)
  return squeeze(
    name.replace(/_(?=[A-Za-zÀ-ÿ]{3})/g, " ").replace(/ - (?=\()/, " "),
  )
}

const ONLINE =
  /(?<![a-zà-ÿ])(?:visio|visioconf[ée]rences?|distanciel|en ligne|e-?learning|asynchrone|synchrone|à distance)(?![a-zà-ÿ])/i

export const univstetienneReader: SchoolReader = (event): Reading => {
  const description = readDescription(event.description)
  const typed = takeTeacherOfTitle(withoutMarks(event.title))
  if (description.teachers.length === 0) description.teachers = typed.teachers
  const marked =
    description.teachers === typed.teachers
      ? typed.title
      : withoutMarks(event.title)
  const canceled = CANCELED_FIRST.test(marked) || CANCELED_LAST.test(marked)
  const raw =
    (canceled &&
      squeeze(marked.replace(CANCELED_FIRST, "").replace(CANCELED_LAST, ""))) ||
    marked
  const rooms = event.location
    .split(/,(?! )/)
    .map(squeeze)
    .filter(Boolean)

  const exam = isExam(
    event,
    endsWithInitials(raw, description.teachers) ? raw.slice(0, -3) : raw,
  )
  const placed =
    rooms.length === 0 ? takeRoomOfTitle(raw) : { title: raw, room: "" }
  const title = readTitle(placed.title, description, exam)
  const types = typesIn(raw)
  const labels: ReadingLabel[] = []
  if (!exam && types.length === 2) labels.push(MIXED[types.sort().join(" ")])
  if (ONLINE.test(raw) || ONLINE.test(event.location)) labels.push("À distance")
  if (/autonomie/i.test(raw)) labels.push("En autonomie")
  if (!NOT_AN_EXAM.test(raw)) {
    if (/soutenance/i.test(raw)) labels.push("Soutenance")
    if (/rattrapage/i.test(raw)) labels.push("Rattrapage")
  }
  if (exam) {
    if (/\boral\b|\boraux\b/i.test(raw)) labels.push("Oral")
    if (/chance/i.test(raw) && !labels.includes("Rattrapage"))
      labels.push("Rattrapage")
    if (
      /^\W*(?:DS )?(?:tiers[ -]?temps|1\/3 ?t)|(?<!\+ ?|dont )(?:tiers[ -]?temps|1\/3 ?(?:temps|tps))$/i.test(
        raw,
      )
    )
      labels.push("Tiers temps")
  }

  return {
    title: title.title,
    location:
      unique(rooms.filter((room) => !ABSENT.test(room)).map(cleanRoom)).join(
        ", ",
      ) || placed.room,
    teachers: description.teachers,
    type: exam ? EventType.EXAM : readType(raw, description.groups),
    labels,
    groups: [...description.groups, ...title.groups],
    canceled: canceled || undefined,
    notes: [
      ...(rooms.some((room) => ABSENT.test(room)) ? ["Enseignant absent"] : []),
      ...title.notes,
      ...(title.mixed && types.length > 2 ? [types.join(", ")] : []),
      ...description.notes,
    ],
  }
}
