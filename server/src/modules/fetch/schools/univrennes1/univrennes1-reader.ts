import { EventType } from "modules/fetch/models/event.model"
import { readCapitalName } from "modules/fetch/readers/capital-name"
import {
  Reading,
  ReadingLabel,
  SchoolReader,
} from "modules/fetch/readers/school-reader"
import { splitName } from "modules/fetch/readers/surname-first-name"
import { fold, linesOf, squeeze, unique } from "modules/fetch/readers/text"

// ADE writes one thing per line, in no order: groups, teachers, name of the
// course, messages of the planners.
const NOISE =
  /^\((?:Updated|Modifi|Export)|^\.$|^(?:&lt;|<).*(?:&gt;|>)$|^>|^Enseignant.? à préciser|^\.?Ens\. ext|^Par groupe$|^(?:CM|TD|TP|DS|projet)-(?:(?:demi-)?groupe|promo)$|^(?:CM|TD|TP)(?: S\d)?$|^SVE CC|^Examens \dA$|^Réunions \/ Conférences$|^Reclin-/i
// "E-Externe", "E-M2-Aléa": the lists of the department of mathematics.
const INTERNAL_LIST = /^E-[A-Z]/
// The office of a campus that plans exams puts its name in each of them.
const EXAM_LINE = /^(?:CC[ES]?|CT) \((?:beaulieu|villejean)\)$/i
const MESSAGE =
  /notif|\bmails?\b|copies|brouillon|intercalaire|effectif|appariteur|polycom|(?<!\bet )logistique|vid[ée]o-?projecteur|ticket|[ée]margement|listes? ok|ne pas d[ée]place|^vu avec|audiovisuel|^changement de salle fait|@|^mod \d+ : \d+$|^[A-Z]\d\d : \d+$/i

const NOT_A_SURNAME =
  /^(?:IUT|LLP|EDU|SSC|ILA|CM|TD|TP|CC|CT|UEH?|SI|ESC|LICEN[CS]E|MASTER|MENTION|TOPCAM|BIP|PNRB|PC|EA|AJ|LZ|AK|AZ|AE|FL|MZ|CIG|SIG|LP|GEA|MDPH|ALGB|TT|MNA|SAM|SAE|BUT|BFSU|PARCOURS|OP|OUV|GROUPE|GR|SALLE|ESIR|ISTIC|IGR|MEEF|PASS|LAS|BEAULIEU|BECV|DRX)(?:$|-)/
const NOT_A_FIRST_NAME =
  /^(?:Alternance|Alternants?|Initiale?|Distanciel|Grp|Groupes?|Projets?|Socio|Crypto|Beaulieu|Villejean|Science|Pass|Master|Licences?|Parcours|Option|Classiques?|Anglais|Espagnol|Allemand|Strategie|Lannion|Mineure|Majeure)$/

const readTeacher = (line: string) => {
  const name = splitName(line.replace(/ - SAe$| \(Lect[a-z]+\)$/, ""))
  if (!name || NOT_A_SURNAME.test(name.surnames[0])) return null
  if (NOT_A_FIRST_NAME.test(name.firstNames[0])) return null
  // "DU" is a degree too: it needs another word after it.
  if (name.surnames[0] === "DU" && !(name.surnames[1]?.length > 2)) return null
  return [...name.surnames, ...name.firstNames].join(" ")
}

const SUBJECT_WORD =
  /IQUES?$|TIONS?$|MENT(?:S|AL|ALES?)?$|AUX$|OGIES?$|^(?:SCIENCE|LICENCE|MATIERE|SALLE|PLAN$|DIVERS$|LETTRE|ART|CIVIL|PUBLIC|PRIVE)/

/** "DUPONT MARIE", when no word of it comes back in the event. */
const readCapitals = (line: string, others: string) => {
  const words = line.split(" ")
  return words.length === 2 &&
    words.every(
      (word) =>
        /^[A-ZÀ-Þ][A-ZÀ-Þ-]+[A-ZÀ-Þ]$/.test(word) &&
        /[AEIOUY]/.test(fold(word).toUpperCase()) &&
        !SUBJECT_WORD.test(word) &&
        !others.split(/[^A-ZÀ-Þ]+/).includes(word),
    )
    ? readCapitalName(line)
    : null
}

const GROUP =
  /^(?:\d\.\d$|\d{3}TC$|Gr\b|Gpe|Groupes?\b|G ?\d|GR\b|TP|TD|CM|L ?[1-3]|M ?[12]\b|BUT|LP\b|LAS\b|S\d|DFGS|DFAS|P\d|Orthophonie|Master|Licence|Bachelor|DU\b|Semestre|Ann[ée]e|Parcours|tout |FIS[EA]\b|MIN_|Initiaux|Alternants|\d+[a-z]?\s*-|\d[A-Z]|[A-Z]\d |Mineure|Majeure|[A-Z]{2,5}\d?-Gr?\d)/i
const GROUP_CODE =
  /^(?:[A-Z][A-Z0-9.&-]{0,9}|(?=.*\d)[A-Z0-9]{1,6}(?:[-_ ][A-Z0-9]{1,6}){1,2})$/
const NOT_A_GROUP =
  /^(?:CC|CT|TT)\b|CC\/CT|https?:|BESOIN|PLACE|^\d\d-\d\d-\d\d|au choix/
// "R5.DDS", "R1-02 CC1", "S3_ANG", "CMD3-Compléments mathématiques".
const MODULE_LINE = /^(?:R\d[-_.]|S\d_[A-Z]|CM[A-Z]\d-(?!Gr)[A-ZÀ-Þ][a-zà-ÿ])/
const MODULE_CODE = /^S\d_\S+$|^R\d\.(?:[A-Z]+|(?:[A-Z]\.)?\d\d)$/

const isGroup = (line: string) =>
  line.length <= 70 &&
  !line.includes(":") &&
  !NOT_A_GROUP.test(line) &&
  !MODULE_LINE.test(line) &&
  (GROUP.test(line) || GROUP_CODE.test(line) || /\(\d+\)|\bGr ?\d/.test(line))

const START = "(?<![A-Za-zÀ-ÿ0-9])"
const END = "(?![A-Za-zÀ-ÿ0-9])"

const ABOUT_AN_EXAM =
  /consultation|\bcopies|pr[ée]pa(?!\s*\d)(?!$)(?!ration d['’])|(?<!p)r[ée]visions?|corr(?:ection|ig)|entra[iî]nement|MOOC|questions?(?=[/ ])|retours? |modalit|[ée]changes?|[àa] confirmer|lancement|blocage|CorrectExam|r[ée]union|^info(?:rmation)?s? |_informations|attendus|r[ée]p[ée]tition|aide au|(?<!soutenance )\bjury|pas d.[ée]tudiant|salle DS|CM ?\/ ?CC|soutenance de th[èe]se|[ée]valuation des|^s[ée]lection|^pr[ée]sentation|soir[ée]e/i
const EXAM_CODE = new RegExp(
  `${START}(?:CC\\d{0,2}[a-zA-B]?|CC[ES]\\d?|CCA\\d|CT\\d?|DS\\d?|E[Vv][Aa][Ll]\\d?|EVALUATION(?! D(?:E|ES) )|TEST n°\\d*|ECOS)${END}`,
)
const EXAM_WORD = new RegExp(
  `${START}(?:exam(?:ens?)?|partiels?|[ée]preuves?(?: de)? (?:2nde?|seconde|substitution)|(?:2nde?|seconde) (?:session|chance)|session ?2|session rattrapages?|(?:agr[ée]g(?:ation)?s?|[ée]crits?|ora(?:l|ux)|TO(?:EI|IE)C|CAPES|CLES) blanc(?:he)?s?|galops?|contr[ôo]le (?:continu|terminal)|devoirs? sur table|[ée]valuations? (?:orale|finale|1/3 temps)|rattrapages? (?:d.)?[ée]valuations?|quizz? final|kh[ôo]lles?|(?:TP|TD|QCM|oral) not[ée]s?)${END}`,
  "i",
)
// "R1_10_Ener1 Test", "R2_07_Info2_TP_B41 Contrôle", "R4.Com A 4 TD
// Evaluation": modules of the IUT.
const MODULE_TEST =
  /^R\d[_.](?:\d\d|[A-Z][A-Za-z]+ ).*[ _-](?:TP-?)?(?:Test|Contr[ôo]le(?! d)|[ÉEée]valuation|Ecrit)(?![a-zà-ÿ])|(?<=[a-zà-ÿ\d])[ _]Contrôle$/
// "Evaluation des entreprises" is a course, "Evaluation Thermodynamique" a test.
const EVALUATION =
  /(?:^|- ?)[ÉE]valuation (?=(?:EC |R\d|[A-ZÀ-Þ][a-zà-ÿ]|[A-Z]{3}))|- ?[ÉE]valuation$|^[ÉE]crits? (?=[A-ZÀ-Þ]|du CAPES)/
const QUIZ =
  /(?<!\+ ?)(?<![A-Za-zÀ-ÿ])(?:QCM(?![A-Za-zÀ-ÿ\d]| ?\+)|QUIZZ?(?: \d\d-\d\d)?$)/
// "Oral 2" is a class of the students who prepare the agrégation.
const ORAL =
  /(?<![A-Za-zÀ-ÿ])(?:Oral|ORAL|Oraux|ORAUX)(?![A-Za-zÀ-ÿ]| (?:de type )?\d| ?:)/
// "TP ING2-2 Langues 4 Oral" is the speaking half of a course.
const SPEAKING = /^T[DP] .* Oral$/
const EXTRA_TIME = /(?:1\/3|tiers)[ -]?(?:temps|tps)/i
const isExamTitle = (title: string) =>
  !ABOUT_AN_EXAM.test(title) &&
  ([EXAM_CODE, EXAM_WORD, EVALUATION, QUIZ, EXTRA_TIME].some((shape) =>
    shape.test(title),
  ) ||
    (ORAL.test(title) && !SPEAKING.test(title)))

const HOUR = 3_600_000
const EXAM_PERIOD =
  /^(?:(?:RESA|exam(?:en)?s?|partiels?|anticip[ée]s|session|semestre|semaine|1er|2nde?|2[eè]me|de|du|des|rattrapages?|temp|DS|CC|CT|[SPLM]?\d)(?:[ ()_-]+|$))+$/i
/** "Examens S7" for a whole day is a period, not an exam. */
const isExamPeriod = (title: string, event: { start: Date; end: Date }) =>
  EXAM_PERIOD.test(title) &&
  event.end.getTime() - event.start.getTime() > 6 * HOUR

const MIXED = new RegExp(
  `${START}(?:(CM|TD) ?[/+-] ?(TD|TP|CM)(?:/TP)?|CTD)(?![A-Za-zÀ-ÿ])`,
)
const TYPE = new RegExp(
  `${START}(CM|TD|TP)(?:[A-E]?\\d{0,2}(?:\\.\\d)?[a-zA-Z]?|info|DS|Lab)${END}`,
)
const LECTURE =
  /^\d\.\d\d-C--|\(cours\)|(?<! en)[ -]cours$|^R\d.* Cours(?: |$)/i
const PROJECT = new RegExp(
  `${START}(?:SA[ÉEée]s?|projets?|PFE|PTUT)(?![A-Za-zÀ-ÿ])`,
  "i",
)
const NOT_A_PROJECT =
  /pr[ée]sentation|soir[ée]e|r[ée]union|lancement|jury|(?:gestion|management|conduite|pilotage|montage) (?:de |d.un )?projets?|projets? professionnel/i

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}

interface Kind {
  type: EventType
  labels: ReadingLabel[]
}

const readKind = (title: string, lines: string[], isPeriod: boolean): Kind => {
  // "R2_02_CC2_TD", "CMD3-TD": courses are called CC2 and CMD3. "L2 CM", "M1
  // CM" are degrees.
  const words = title
    .replace(/^R\d_\d\d_CC\d|^CM[A-Z]\d/, "")
    .replace(/_/g, " ")
    .replace(
      /(^|[ (/+-])(L[1-3]|M[12]|Master ?[12]) (?:CM|TD)(?![A-Za-z0-9])/g,
      "$1$2",
    )
  const mixed = MIXED.exec(words)
  const written = TYPE.exec(words)
  if (
    !isPeriod &&
    (isExamTitle(words) ||
      (!ABOUT_AN_EXAM.test(words) &&
        (MODULE_TEST.test(title) ||
          (!written && lines.some((line) => EXAM_LINE.test(line))))))
  )
    return { type: EventType.EXAM, labels: [] }
  const project =
    PROJECT.test(words) && !NOT_A_PROJECT.test(words)
      ? EventType.PROJECT
      : EventType.CLASS
  // "TPA2 Soutenances" names a group, "Soutenances (DR 4h, CM 8h)" the jury.
  if (/soutenance/i.test(words) && !ABOUT_AN_EXAM.test(words))
    return { type: project, labels: [] }
  if (mixed) {
    const label =
      mixed[2] !== "TP" ? "CM-TD" : mixed[1] === "TD" ? "TD-TP" : "CM-TP"
    return { type: EventType.CLASS, labels: [label] }
  }
  if (written) return { type: TYPES[written[1]], labels: [] }
  if (LECTURE.test(words)) return { type: EventType.CM, labels: [] }
  for (const line of lines) {
    const kind = /^(CM|TD|TP|projet)(?:-(?:(?:demi-)?groupe|promo)| S\d)$/.exec(
      line,
    )
    if (kind) return { type: TYPES[kind[1]] ?? EventType.PROJECT, labels: [] }
  }
  return { type: project, labels: [] }
}

const ACRONYM =
  /^(?:(?:CM|TD|TP)(?:\/(?:TD|TP))?(\d{0,2}) ?)?([A-Z]{2,5}\d?)(?:-\d)?(?: (?:CM|TD|TP)(?:\/(?:TD|TP))?)?$/
const LEVEL = / *-? *(?:UE )?\(?(?:MAJEURE|MINEURE|OPTIONNELLE|OBLIGATOIRE).*$/

/** "BCO" is spelled, in order, by "Bases de chimie organique". */
const spells = (code: string, line: string) => {
  const letters = fold(code).replace(/[^a-z]/g, "")
  const text = fold(line).replace(/[^a-z]/g, "")
  if (letters.length < 2 || letters[0] !== text[0]) return false
  let found = 0
  for (const letter of text) if (letter === letters[found]) found++
  return found === letters.length
}

const isCourse = (code: string, line: string) =>
  /^[A-ZÀ-Þ][a-zà-ÿ]/.test(line) &&
  (LEVEL.test(line) ||
    (/^.[a-zà-ÿ]{2}/.test(line) &&
      line.length > 6 &&
      line.length < 90 &&
      !GROUP.test(line) &&
      !/\d.*\(|\(\d+\)|salle|horaire|mail|notif|report|r[ée]serv/i.test(line) &&
      spells(code, line)))

const KIND = "(?:(?:CM|TD) ?/ ?(?:TD|TP|CM)(?:/TP)?|TD-CM|CTD|CM|TD|TP)"
const FIRST_KIND = new RegExp(
  `^(${KIND})(\\d{0,2}) ?(?:- ?|(?<= ))(?=[A-ZÀ-Þ][A-Za-zÀ-ÿ'’])(?!G(?:r|R|roupe)?[ .]?\\d|Gpe|Groupe|GROUPE)`,
)
const MIDDLE_KIND = new RegExp(
  `^([^/]{1,40}?)(?: ?- ?| )${KIND}() ?-+ ?(?=[A-ZÀ-Þ][A-Za-zà-ÿ])`,
)
const UNIT_KIND = new RegExp(
  `^((?:UE ?\\d+|P\\d) ?)- ?(?:${KIND})() (?=[A-ZÀ-Þ][a-zà-ÿ]{2})`,
)
const LAST_KIND = new RegExp(
  `[ _-]+(?:\\((?:${KIND}|[Cc]ours)\\)|[Cc]ours|(${KIND})(?:info)?(?:[ _-]?(G[Rr]?[ .]?)?(\\d?[A-Z]?\\d{0,2}(?:\\.\\d)?[A-Z]?(?: \\d{1,2})?(?: (?:I|RT|MMI))?)|\\(([A-Z]{1,4}\\d?)\\))?)$`,
)
const LAST_GROUP =
  /[ _-]+\(?(?:G|(?:G[Rr]|gr|Gpe|[Gg]roupe|GROUPE)[ .]?(?=[A-Z\d]))((?:\d{1,2}[A-Z]?|(?<!G)[A-Z]\d?))\)?$/
const MODULE =
  /^(\d\.\d\d?\.\d\d|R\d\.\d\d|R\d{3}|R\d\.[A-Z]\.\d\d|\d\.[A-Z]{2}\.\d\d|\d\.\d\d?-(?:C|TD|TP)--(?:R|SAE)-\d?(?: [A-C](?= ))?)(?: ?[-:] ?| )(?=(?:DS )?(?:[A-ZÀ-Þ][a-zà-ÿ]{3}|\d? ?[A-ZÀ-Þ]{4}))/

/** "5.10-TD--R- A" is the module 5.10 of the parcours A. */
const PARCOURS = /--(?:R|SAE)-\d? ([A-C])$/
const parcoursOf = (code: string) => {
  const parcours = PARCOURS.exec(code)
  return parcours ? [`Parcours ${parcours[1]}`] : []
}

// "TP de chimie et TD", "Rattrapage TP": the type is a part of the title.
const NEEDS_ITS_END =
  /(?:^|[ '’])(?:et|ou|de|des|du|en|le|la|les|pour|sans|avec|au|aux|un|une|sur|par|rattrapages?|report|s[ée]ances?|pr[ée]pa(?:ration)?|r[ée]visions?|corrections?|tutorat|soutien|remplacement|groupes?|gr\d?)$|[+/,&:(]$/i
const isName = (text: string) =>
  /[A-Za-zÀ-ÿ]{3}|[A-Z]{2}/.test(
    text.replace(/\b(?:UE|SA[EÉé]) ?\d*|\b(?:TD|TP|CM)\b/g, ""),
  ) && !NEEDS_ITS_END.test(text)

const isOpen = (text: string) => text.lastIndexOf("(") > text.lastIndexOf(")")

/** Several classes in one title, which its first words do not describe. */
const isList = (title: string) =>
  /\bG(?:[Rr]\.?)? ?\d.*[^A-Za-z]G(?:[Rr]\.?)? ?\d/.test(title) ||
  (/[/,&+]| et /.test(title) &&
    (title.match(new RegExp(KIND, "g")) ?? []).length > 1)

const cutTitle = (title: string) => {
  let name = title
  const groups: string[] = []
  const notes: string[] = []
  const cut = (shape: RegExp, use: (match: RegExpExecArray) => string) => {
    const match = shape.exec(name)
    const rest = match && squeeze(use(match).replace(/[ |_-]+$/, ""))
    if (!match || !rest || !isName(rest) || isOpen(rest)) return null
    name = rest
    return match
  }
  const cutEnd = (match: RegExpExecArray) => name.slice(0, match.index)
  const cutStart = (match: RegExpExecArray) => name.slice(match[0].length)

  const cutModule = () => {
    const code = cut(MODULE, (match) =>
      match[1].includes("--SAE") ? `SAE ${cutStart(match)}` : cutStart(match),
    )
    if (code) groups.push(...parcoursOf(code[1]))
  }

  if (isList(title)) return { name, groups, notes }
  if (title.includes("--")) cutModule()

  const group = cut(LAST_GROUP, cutEnd)
  if (group) groups.push(`Groupe ${group[1]}`)
  const last = cut(LAST_KIND, cutEnd)
  const id = last?.[3] || last?.[4]
  // "TP3" is the third class, "TP B2" a group, "TP B2 7" its seventh class.
  if (last && id && (last[2] || /^(?!\d+$)[^ ]+(?: [A-Z]+)?$/.test(id)))
    groups.push(`${last[1]} ${id}`)
  else if (last && id) notes.push(`${last[1]} ${id}`)
  const first = cut(FIRST_KIND, cutStart)
  if (first?.[2]) notes.push(`${first[1]} ${first[2]}`)
  if (!first)
    cut(UNIT_KIND, (m) => `${squeeze(m[1])} - ${cutStart(m)}`) ??
      cut(MIDDLE_KIND, (m) => `${m[1]} - ${cutStart(m)}`)
  cutModule()
  return { name, groups, notes }
}

interface Title {
  name: string
  groups: string[]
  notes: string[]
  /** The line of the description that gave the name. */
  course?: string
}

const readTitle = (bare: string, type: EventType, lines: string[]): Title => {
  const [, number, acronym] = ACRONYM.exec(bare) ?? []
  if (type === EventType.EXAM) {
    const [start, number] = MODULE.exec(bare) ?? []
    return start && /--R-/.test(start)
      ? {
          name: bare.slice(start.length),
          groups: parcoursOf(number),
          notes: [],
        }
      : { name: bare, groups: [], notes: [] }
  }
  const course = acronym && lines.find((line) => isCourse(acronym, line))
  if (course)
    return {
      name: course.replace(LEVEL, ""),
      groups: [],
      notes: [acronym, ...(number ? [`${bare.slice(0, 2)} ${number}`] : [])],
      course,
    }
  return cutTitle(bare)
}

const cleanRoom = (room: string) => {
  if (
    /^on cherche|^[àa] affecter|^salle [àa] (?:trouver|d[ée]terminer)/i.test(
      room,
    )
  )
    return "Salle à définir"
  return room
    .replace(/ *\[\d+ ?p\]/i, "")
    .replace(/ *\(\d+ (?:places|postes)\)/i, "")
    .replace(/ priorité LV$/, "")
    .replace(/ -\d\d$/, "")
    .replace(
      /^(B\d.* - .*?) *\((\d[\d/&-]*)\)$/,
      (all, name: string, door: string) =>
        // The number of the door is of no use after "Amphi 4", but "TD (104)"
        // needs it.
        name.includes(door.split("&")[0]) ||
        /Amphi (?:\d|[A-Z]\b)|- [A-Z]\d$/.test(name)
          ? name
          : all,
    )
}

const isCanceledRoom = (room: string) => /^cours annul[ée]/i.test(room)

/** "(2h + tiers temps)" is for everybody. */
const isForExtraTime = (title: string) =>
  /(?:tiers|1\/3)[ -]temps/i.test(title) &&
  !/\b(?:hors|inclus|avec|sauf|sans|si)\b|\+|\d ?(?:h|min|mn)/i.test(title)

const readLabels = (title: string, location: string, type: EventType) => {
  const text = `${title} ${location}`
  const labels: ReadingLabel[] = []
  if (/distanciel|\bvisio(?:conf[a-zé]*)?\b|asynchrone/i.test(text))
    labels.push("À distance")
  if (/autonomie|autoformation/i.test(title)) labels.push("En autonomie")
  if (/soutenance/i.test(title) && !ABOUT_AN_EXAM.test(title))
    labels.push("Soutenance")
  if (/rattrapage/i.test(title)) labels.push("Rattrapage")
  if (type === EventType.EXAM) {
    if (/\boral(?:e|es)?\b|\boraux\b|kh[ôo]lle/i.test(title))
      labels.push("Oral")
    if (/(?:2nde?|seconde) (?:session|chance)|session ?2/i.test(title))
      labels.push("Rattrapage")
    if (isForExtraTime(title)) labels.push("Tiers temps")
  }
  return labels
}

/** "TD A2" is often "Groupe A2 Classique (7)" in the description. */
const isIn = (line: string, group: string) => {
  const id = group.replace(/^\S+ /, "")
  // "NOMOS 2" is not the group 2.
  const start = /^\d+$/.test(id)
    ? "(?:TD|TP|[Gg](?:[Rr](?:oupe)?|pe)?)[ .]?"
    : "(?:^|[^A-Za-z0-9]|TD|TP|G[Rr]?)"
  return new RegExp(`${start}${id.replace(/\W/g, "\\$&")}(?![A-Za-z0-9])`).test(
    line,
  )
}

const glued = (text: string) => text.replace(/ /g, "")

/** The code of the course is in the title already: "OPS" of "OPS-CM". */
const isCodeOf = (line: string, title: string) =>
  MODULE_CODE.test(line) ||
  (/^(?!(?:TP|TD|GR)\d?$)[A-Z]{2,9}\d?$/.test(line) &&
    new RegExp(`^(?:(?:CM|TD|TP)\\d? ?-? ?)?${line}(?![A-Za-zÀ-ÿ0-9])`).test(
      title,
    ))

export const univrennes1Reader: SchoolReader = (event): Reading => {
  const lines = linesOf(event.description)
  const raw = squeeze(event.title.replace(/^[*\s]+|^0000 ?/, ""))
  const kind = readKind(raw, lines, isExamPeriod(raw, event))
  const title = readTitle(raw, kind.type, lines)

  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  // The materials laboratories write no room but, after the teacher, each
  // machine that they book.
  const isLaboratory = !event.location.trim() && raw.startsWith("TP")
  for (const line of lines) {
    if (NOISE.test(line) || EXAM_LINE.test(line) || MESSAGE.test(line)) continue
    if (isCodeOf(line, raw) || INTERNAL_LIST.test(line)) continue
    const teacher =
      readTeacher(line) ??
      readCapitals(line, [raw, ...lines.filter((l) => l !== line)].join(" "))
    if (teacher) teachers.push(teacher)
    else if (isLaboratory && teachers.length > 0 && !MODULE_LINE.test(line))
      continue
    else if (isGroup(line)) groups.push(line.replace(/\*[A-Z]+\*$/, ""))
    else if (line !== title.course) notes.push(line)
  }

  const rooms = event.location
    .split(/,(?! )/)
    .map(squeeze)
    .filter((room) => /[^.]/.test(room))
  const canceled = rooms.length > 0 && rooms.every(isCanceledRoom)
  return {
    title: title.name,
    location: unique(
      rooms.filter((room) => !isCanceledRoom(room)).map(cleanRoom),
    ).join(", "),
    teachers,
    type: kind.type,
    labels: [...kind.labels, ...readLabels(raw, event.location, kind.type)],
    groups: [
      ...groups,
      ...title.groups.filter(
        (group) => !lines.some((line) => isIn(line, group)),
      ),
    ],
    canceled,
    notes: [
      // "R3.06" says nothing more than "R3.06 Anglais".
      ...title.notes.filter(
        (note) =>
          !notes.some((line) => line.includes(`${note} `)) &&
          !groups.some((group) => glued(group) === glued(note)),
      ),
      ...notes,
    ],
  }
}
