import { isDayCalledOff } from "modules/fetch/readers/called-off"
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
  unique,
} from "modules/fetch/readers/text"

/*
 * ADE. Each department types its titles in its own way:
 * "S3-TE39PS-Psychologie du développement-TD009-L2 Psy". The description holds
 * remarks, then the codes of the groups (often the same one many times), then
 * the teachers, "Dupont Marie".
 */

/** The code of a course: "TE99PS", "TW999EIH", "BE99IC". */
const CODE = "[TB][CEUVW]\\d[\\d~]*[A-Z][A-Z0-9~]*"
const ANY_CODE = new RegExp(`\\b${CODE}`)

const GROUP_LINE = new RegExp(
  [
    `\\b${CODE}`,
    "\\bTE\\d{2,}",
    `^(?:CM|TD|TP)\\d*${CODE}`,
    "^(?:CM|TD|TP)(?:TE| ?Groupe )\\S*\\d",
    "^(?:CM|TD|TP) ?[A-Da-d]? ?\\d*(?: LAS)?$",
    "^Groupe [A-Z][a-z]\\d",
    "^S\\d{1,2}(?:$|[ -])",
    "^(?:TC )?M[12] [A-Z]",
    "^MTU\\b",
  ].join("|"),
)

const WORD = `(?:[${CAPITALS}]['’])?[${CAPITALS}][${SMALLS}]+(?:[${CAPITALS}][${SMALLS}]+)?`
const LAST_NAME = `(?:${WORD}|[${CAPITALS}]{3,})`
const TEACHER = new RegExp(
  `^(?:[A-Z] )?${LAST_NAME}(?:(?: |--?)(?:${WORD}|[A-Z](?= )))+$`,
)
const NOT_A_NAME =
  /\b(?:cours|salle|amphi|seances?|rattrapage|examens?|theatre|musee|tutorat|groupe|distance|distanciel|blocage|parcours|atelier|sortie|visite|lycee|campus|voir|date|mail|bibliotheque|enseignants?|intervenants?|professeurs?|option|langue|debut|duree)\b/

const isTeacher = (line: string) =>
  TEACHER.test(line) && !NOT_A_NAME.test(fold(line))

const readLines = (description: string, title: string) => {
  const lines = unique(linesOf(description))
  let start = lines.length
  while (start > 0 && isTeacher(lines[start - 1])) start--
  const above = lines.slice(0, start)
  const groups = above.filter((line) => GROUP_LINE.test(line))
  const remarks = above.filter((line) => !GROUP_LINE.test(line))
  const names = lines.slice(start)
  const isCourse =
    groups.length > 0 || (remarks.length > 0 && ANY_CODE.test(title))
  return isCourse
    ? { groups, remarks, teachers: names }
    : { groups, remarks: [...remarks, ...names], teachers: [] }
}

/** The end of a title for future teachers: "Arts - TD - DUPONT Marie". */
const TEACHER_IN_TITLE = new RegExp(
  `( ?- ?([${CAPITALS}]{3,}(?:[ -][${CAPITALS}]{2,})* [${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)?))(?= EXAMEN$|$)`,
)

/** "Mathématiques-TD - Dupont Marie", "EPS-TD - Dupont M.". */
const TEACHER_AFTER_KIND = new RegExp(
  `\\b(?:CM|TD|TP)( - (${WORD}(?:-${WORD})? (?:${WORD}(?:-${WORD})?|[${CAPITALS}]{1,2}\\.)))$`,
)
/** "Espagnol Groupe 1 - Mme DUPONT", "Presse 1 (M. Dupont)". */
const POLITE_NAME = / ?[-(]? ?\b(?:Mme|Mr|M\.) ?([^\s()]{3,})\)?/

const readTeacherOfTitle = (title: string, teachers: string[]) => {
  const polite = POLITE_NAME.exec(title)
  if (polite && fold(teachers.join(" ")).includes(fold(polite[1])))
    return { titleLeft: squeeze(title.replace(polite[0], " ")), teachers }
  const [, end, name] =
    TEACHER_AFTER_KIND.exec(title) ?? TEACHER_IN_TITLE.exec(title) ?? []
  if (!name || NOT_A_NAME.test(fold(name)))
    return { titleLeft: title, teachers }
  return {
    titleLeft: title.replace(end, ""),
    teachers: teachers.length > 0 ? teachers : [name],
  }
}

const EXAM_TITLE =
  /(?:^|[^a-z])exam(?:ens?)?(?![a-z])(?! clinique)|^concours blanc\b|\bpartiels?\b|(?:^|- ?)evaluation(?: s\d|$)|\bepreuve (?:de )?certification\b/
const EXAM_REMARK = /^examens?\b|^evaluation$|^duree ?:? ?\d|\bexamen de \d+/
const AROUND_AN_EXAM =
  /prepa\w* (?:aux? |de l'|d')?examens?|consultation|correction|(?<!p)revision/

/** What is written before the name of the course in an exam. */
const EXAM_FIRST =
  /^(?:S\d-? ?)?(?:examens?|partiels?|concours blanc|[ée]valuations?)(?: [ée]val \d| CC\d| \dV(?:\/\dV)?)? ?[-:]? ?(?:salle \w+ - )?(?=\S)/i
const EXAM_AFTER_CODE = new RegExp(
  `^((?:S\\d ?- ?)?${CODE}[ -]+)(?:EXAMEN|[Ee]xamen)(?: (?:EVAL|[ée]val) \\d ?-)? (?=\\S)`,
)
const EXAM_LAST =
  /[\s:-]*(?:\b|_)exam(?:ens?)?\b[\s:-]*(.*)$|[\s:-]+évaluation$/i
/** "1V" and "2V" are the sessions of an exam. */
const EXAM_NUMBER = /\b(?:[ée]val \d|CC\d|\dV(?:\/\dV)?)(?![A-Za-z0-9])/i
const EXAM_ROOM = /(?:\bsalles? )?\b([A-Z]\d{3}(?: et [A-Z]\d{3})*)(?: - )?/

const cutExam = (title: string) => {
  const name = title.replace(EXAM_FIRST, "").replace(EXAM_AFTER_CODE, "$1")
  const last = EXAM_LAST.exec(name)
  return last && last.index >= 8
    ? { name: name.slice(0, last.index), end: last[1] ?? "" }
    : { name, end: "" }
}

/** What the title says of the exam: "EXAMEN 1V salle C999", "Examen MI à Z". */
const readExam = (title: string) => {
  const { name, end } = cutExam(title)
  const start = title.slice(0, title.length - name.length - end.length)
  const said = end || (EXAM_NUMBER.exec(start)?.[0] ?? "")
  const detail = squeeze(said.replace(EXAM_ROOM, " ")).replace(/^[\s-]+/, "")
  return {
    name,
    details: detail ? [`Examen ${detail}`] : [],
    room: EXAM_ROOM.exec(end || start)?.[1] ?? "",
  }
}

const LANGUAGES: Record<string, string> = {
  AN: "Anglais",
  ES: "Espagnol",
  CH: "Chinois",
  PO: "Portugais",
  AL: "Allemand",
  AR: "Arabe",
  RU: "Russe",
  GM: "Grec moderne",
}
/** TE99ESY is Spanish for students of two languages, TE99AN is English. */
const languageOf = (code: string | undefined): string | undefined =>
  LANGUAGES[/\d([A-Z]{2})Y?$/.exec(code ?? "")?.[1] ?? ""]

const CODES_FIRST = new RegExp(
  `^-*${CODE}(?:(?: (?:et|&) | ?/ ?)${CODE})*(?![A-Za-zÀ-ÿ]) ?[-:]* ?`,
)
const CODE_INSIDE = new RegExp(`^([^-]{3,20}?)(?: S\\d{1,2})? ?- ?${CODE} ?- ?`)
const KIND_AND_CODE = new RegExp(` ?-? ?\\b(CM|TD|TP) ?(\\d*) ?${CODE}`)
const ONLY_CODES = new RegExp(`^(?:(?:CM|TD|TP)\\d* ?)?${CODE}`)

const KIND_WORD =
  /(^|[^A-Za-zÀ-ÿ])(CM|TD|TP)s?(?:\d+|[A-C]\d?|[a-c])?(?![A-Za-zÀ-ÿ0-9])/g

const GROUP_WORD =
  "(?:gr(?:ou)?pes?|grp|gpe?s?|gr|g)\\.? ?(?:unique|un\\b|\\d+(?: ?[/:]? ?\\d/\\d)?)"
const GROUP_LAST = new RegExp(
  `[\\s,_-]*(?:\\b(?:${GROUP_WORD}|gpe)|(?:partie )?\\b\\d/\\d)$`,
  "i",
)
/** What follows the kind and is only a group or a year. */
const GROUP_FIRST = new RegExp(
  `^(?:[\\s,:/&+-]+|et (?=(?:(?:CM|TD|TP) ?)?\\d|CM[A-C]\\b)|(?:${GROUP_WORD}|unique|CM[A-C]|(?:CM|TD|TP)s?(?: ?\\d+[a-c]?)?|\\d+(?:/\\d+)?|L\\d Psy|SEM\\d+)(?![A-Za-zÀ-ÿ0-9]))`,
  "i",
)
const NEEDS_MORE = /(?:^|\s)(?:pour|et|de|du|des|la|le|les|aux?|en|avec|sur)$/i

/** Cuts "Neuropsychologie-TD Gpe010-L2" at its kind of class. */
const splitAtKind = (title: string) => {
  const kind = [...title.matchAll(KIND_WORD)][0]
  if (!kind) return { name: title, rest: "" }
  const start = kind.index + kind[1].length
  const after = title
    .slice(kind.index + kind[0].length)
    .replace(/^[\s:,-]+/, "")
  const name = title.slice(0, start).replace(/[\s:,(-]+$/, "")
  if (!name)
    return {
      name: after
        .replace(/^[+&] ?(?:CM|TD|TP)\d* ?- ?/, "")
        .replace(/ ?-? ?(?:CM|TD|TP) ?\d*$/, ""),
      rest: "",
    }
  if (NEEDS_MORE.test(name)) return { name: title, rest: "" }
  return { name, rest: after }
}

/** "Management international - TD Cas d'audit": the subject of the day. */
const SUBJECT = new RegExp(`^[${CAPITALS}][${SMALLS}]{3,}`)
const NOT_A_SUBJECT =
  /^(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|rattrapage|amphi|salle|autres|psycho?|socio|distanciel|seance|equipe)s?\b|\b[a-z]{1,2}\.$/
const isSubject = (rest: string, title: string) =>
  SUBJECT.test(rest) &&
  !NOT_A_SUBJECT.test(fold(rest)) &&
  // "Anglais-TD - Dupont Marie", "Outils-TD-Gpe 1 Dupont"
  !(TEACHER.test(rest) && title.includes(` - ${rest}`)) &&
  !/\bgpe? ?\d+ \S+$/i.test(title)

const withoutGroups = (rest: string) => {
  let text = rest
  for (let i = 0; i < 12; i++) {
    const group = GROUP_FIRST.exec(text)
    if (!group || !group[0]) break
    text = text.slice(group[0].length)
  }
  return text.replace(/[\s-]*\bL\d Psy$/, "").replace(/[\s-]+$/, "")
}

const GROUP_NUMBER =
  /\b(?:(gr(?:ou)?pes?|grp|gpe?s?|gr|g)\.? ?|(?:td|tp) ?)(\d+(?:,\d+)*)(?![\dA-Za-z/]|\.\d)/gi
const numbersOf = (text: string) =>
  [...text.replace(/[TB][CEUVW]\d+/g, "").matchAll(/\d+/g)].map((match) =>
    Number(match[0]),
  )

/**
 * The groups that only the title knows: "SIG - TD - Grpe 1". The description
 * can list all the groups of the course, and the title the one that comes.
 */
const readGroupsOfTitle = (title: string, groups: string[]) => {
  const own = numbersOf(title)
  const known = groups.map(numbersOf)
  const listsMore = known.some(
    (numbers) =>
      numbers.length > 0 && !numbers.some((number) => own.includes(number)),
  )
  return [...title.matchAll(GROUP_NUMBER)]
    .filter(
      ([, , numbers]) =>
        listsMore ||
        numbers
          .split(",")
          .some((number) => !known.flat().includes(Number(number))),
    )
    .map(([text, word, numbers]) =>
      word ? `Groupe ${numbers}` : squeeze(text),
    )
}

/** "TD 1/2" and "partie 2/3", but "TD2/4" is for the groups 2 and 4. */
const PART = / (\d\/\d)(?![\d/])/
const readPart = (title: string) => {
  const part = PART.exec(title)
  return part ? [`Partie ${part[1]}`] : []
}

/** Who the class is for: "AES", "pour SE", "LEA+LLCER", "L3 Santé". */
const AUDIENCE =
  /^\(?(?:(?:pour|pcs) )?(?:[A-Z]{2}[A-Z0-9]*(?:(?: ?[+&/,] ?| et | )[A-Z]{2}[A-Z0-9]*)*|L\d [A-Z]\S+)\)?$/
const NOT_AN_AUDIENCE = /distanciel|(?:di|manche)s?$|rattrapage|exa|^et\b/
const readAudience = (rest: string) =>
  AUDIENCE.test(rest) && !NOT_AN_AUDIENCE.test(fold(rest))
    ? [rest.replace(/^\(|\)$/g, "").replace(/^(?:pour|pcs) /, "")]
    : []

const wordsIn = (text: string) =>
  fold(text)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

/** "1-Tennis-9999": the sports service. */
const SPORT = /^[12]-(.+)-(\d{4})$/
/** "TD9.07-B1-TE99AN": a language group, without a name. */
const LANGUAGE_GROUP = new RegExp(
  `^TD[\\d.]+-([ABC]\\d)- ?(${CODE})(?:-${CODE})*$`,
)
/** "Vague 1 Gpe Lu1300XY9": wave 1, on Monday at 13:00 in XY9. */
const COMPUTER_GROUP =
  /^(?:Vague \d|Info \d+ ?semaines|Info Vague \d) Gpe [A-Z][a-z]\d/
const COMPUTER_OPTION = /\dXI (Option .+)$/i

const readName = (text: string) => {
  const code = ANY_CODE.exec(text)?.[0]
  const start = text
    .replace(/^S\d{1,2}(?=[\s-])[\s-]*/, "")
    .replace(/^TE (?=\d)/, "TE")
    .replace(CODES_FIRST, "")
    .replace(CODE_INSIDE, "$1 - ")
    // Fine arts: "L2 A2 Art Game", "L1 CM1 et CM2 La figure de l'homme".
    .replace(
      /^L\d (?:(?:CM|TD) ?\d?(?: et (?:CM ?)?\d)?|[A-D]\d?) (?=[A-ZÀ-Þ][A-Za-zà-ÿ'’ ]{3})(?!CM|TD)/,
      "",
    )
  const glued = KIND_AND_CODE.exec(start)
  if (glued?.index === 0)
    return { name: "", rest: start.slice(glued[0].length).trim(), code }
  const { name, rest } = splitAtKind(
    squeeze(start.replace(KIND_AND_CODE, " -$1$2 ")),
  )
  const clean = name
    .replace(GROUP_LAST, "")
    .replace(GROUP_LAST, "")
    .replace(/^[\s:,-]+|[\s:,-]+$/g, "")
  // "LEA - S2 - CM MANAGEMENT : TE99AEY"
  if (ANY_CODE.test(rest))
    return {
      name: rest.replace(new RegExp(`[ :-]*${CODE}[ :-]*`), ""),
      rest: "",
      code,
    }
  return { name: clean, rest: withoutGroups(rest), code }
}

/** The name of the course, and what was cut and says something. */
const readTitle = (title: string, groups: string[]) => {
  const sport = SPORT.exec(title)
  if (sport) return { name: sport[1], rest: "", group: sport[2] }

  const group = LANGUAGE_GROUP.exec(title)
  const language = languageOf(group?.[2])
  if (group && language) return { name: `${language} ${group[1]}`, rest: "" }

  if (COMPUTER_GROUP.test(title))
    return { name: "Informatique", rest: title.slice(0, title.indexOf(" Gpe")) }
  const option = groups
    .map((line) => COMPUTER_OPTION.exec(line)?.[1])
    .find(Boolean)
  if (option && /^Gpe \S+\d/.test(title)) return { name: option, rest: title }
  if (title.startsWith("Module mutualis"))
    return {
      name: title.replace(new RegExp(` : ${CODE}(?= - |$)`), ""),
      rest: "",
    }

  const { name, rest, code } = readName(title)
  const codeLanguage = languageOf(code)
  if (
    !/[A-Za-zÀ-ÿ]{3}/.test(name) ||
    ONLY_CODES.test(name) ||
    /^(?:eval \d|présentiel|évaluation)$/i.test(name)
  )
    return {
      name: codeLanguage ?? code ?? title,
      rest: /^eval \d/i.test(name) ? name : rest,
    }
  const isForTwoLanguages = /[A-Z]{2}Y$/.test(code ?? "")
  const fullName =
    (isForTwoLanguages || /^langue\b/i.test(name)) &&
    codeLanguage &&
    !fold(name).includes(fold(codeLanguage))
      ? `${codeLanguage} : ${name}`
      : name
  return isSubject(rest, title)
    ? { name: `${fullName} - ${rest.replace(GROUP_LAST, "")}`, rest: "" }
    : { name: fullName, rest }
}

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}
const KIND_OF_GROUP =
  /(?:^|[^A-Z]|[A-Z]{2})(CM|TD|TP)(?=\d|[A-C]?\d*(?:$|[\s_/-])|T[EVW]\d|AES|[a-c]$)/
// Their group codes say who may come, and not what it is.
const NOT_A_CLASS =
  /^(?:s\d+ ?- ?)?(?:tutorat|labo|intervention|reunion|accueil|presentation|rentree|conference|atelier|soutien|cours d.accompagnement|gpe [a-z]{2}\d{4})/

const DEFENCE = /\bsoutenances?\b/

const readType = (title: string, groups: string[]): EventType => {
  if (DEFENCE.test(fold(title))) return EventType.CLASS
  const kinds = unique([
    ...[...title.matchAll(KIND_WORD)].map((match) => match[2]),
    ...(/\b(?:CM|TD|TP)(?=\d* ?T[EUVW]\d)/.exec(title) ?? []),
  ])
  if (kinds.length === 1) return TYPES[kinds[0]]
  if (kinds.length > 1 || NOT_A_CLASS.test(fold(title))) return EventType.CLASS
  const others = unique(
    groups.flatMap((group) => KIND_OF_GROUP.exec(group)?.[1] ?? []),
  )
  return others.length === 1 ? TYPES[others[0]] : EventType.CLASS
}

const MONTHS =
  "janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre".split(
    " ",
  )
/** "1er octobre" and "1 oct." become "1/10". */
const withMonthsInDigits = (line: string) =>
  line.replace(
    /\b(\d{1,2})(?:er)? ([a-z]{3,9})\b\.?/g,
    (written, day: string, word: string) => {
      const month = MONTHS.findIndex((name) => name.startsWith(word)) + 1
      return month > 0 ? `${day}/${month}` : written
    },
  )

const HOUR = "\\d{1,2}h\\d{0,2}"
const DATE = "(?<day>\\d{1,2})[/.](?<month>\\d{1,2})(?:[/. ](?<year>\\d{2,4}))?"
const HOURS = `(?:a|de) (?<from>${HOUR})(?: ?[a-] ?(?<to>${HOUR}))?`
// "Séance du lundi 05/10 de 8h à 10h annulée", not "Séance du 05/10 n'est pas annulée".
const MOVED = new RegExp(
  `^(?:(?:cours|examen|seance|td|cm|tp) (?:du (?:[a-z]+\\.? )?${DATE}(?: ${HOURS})? (?:est )?)?)?(?:(?:reporte|annule|supprime)e?s?\\b|avancee? au\\b)`,
)
/** "Cours du 05/10 annulé de 8h à 10h", "annulé (8h-10h)" */
const HOURS_AFTER = new RegExp(
  `(?:annule|supprime)e?s?\\W+(?:(?:a|de|entre) )?(?<from>${HOUR})(?: ?(?:[a-]|et) ?(?<to>${HOUR}))?`,
)
/** "RATTRAPAGE le 05/10" is on the class that is lost, "du" on the new one. */
const CAUGHT_UP_LATER =
  /^(?:cours )?rattrap(?:e|age)\b(?: en distanciel(?:-synchrone)?)? le\b/

/** "2030-10-13 10:00" */
const PARIS_TIME = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Paris",
  dateStyle: "short",
  timeStyle: "short",
})
const minutesOf = (time: string) => {
  const [hours, minutes] = time.split(/[h:]/)
  return Number(hours) * 60 + Number(minutes)
}

type Times = Pick<FetcherCalendarEvent, "start" | "end">

/** The class of "Séance du 13/10 de 8h à 10h", and not the one at 10h. */
const isClassOf = (
  { day, month, year, from, to }: Record<string, string | undefined>,
  { start, end }: Times,
) => {
  const [date, time] = PARIS_TIME.format(start).split(" ")
  const [startYear, startMonth, startDay] = date.split("-")
  if (Number(day) !== Number(startDay)) return false
  if (Number(month) !== Number(startMonth)) return false
  if (year && year.slice(-2) !== startYear.slice(-2)) return false
  if (!from) return true
  const startsAt = minutesOf(time)
  if (!to) return startsAt === minutesOf(from)
  const endsAt = startsAt + (end.getTime() - start.getTime()) / 60_000
  return startsAt >= minutesOf(from) && endsAt <= minutesOf(to)
}

const readMove = (remarks: string[], times: Times) => {
  const lines = remarks.map((remark) => withMonthsInDigits(fold(remark)))
  const canceled = lines.some((line) => {
    const named = MOVED.exec(line)?.groups
    if (named?.day) {
      const hours = named.from ? named : HOURS_AFTER.exec(line)?.groups
      return isClassOf({ ...named, ...hours }, times)
    }
    return (
      (named !== undefined || CAUGHT_UP_LATER.test(line)) &&
      isDayCalledOff(lines, times.start)
    )
  })
  return { canceled }
}

const OFFICE_NOTE =
  /^demande de (?:changement|deplacement)|^deplacement de la date|^examens?$/
/** "CG Histoire et l": a name that is cut in the middle of a word. */
const CUT_COPY = /^CG .{15}[^.]* [a-z]$/
const NO_ROOM_YET = /salle à préciser/i

const readRooms = (location: string) => {
  const rooms = unique(location.split(",").map(squeeze).filter(Boolean))
  const known = rooms.filter((room) => !NO_ROOM_YET.test(room))
  return (known.length > 0 ? known : rooms).join(", ")
}

const readLabels = (
  event: FetcherCalendarEvent,
  remarks: string[],
  canceled: boolean,
): ReadingLabel[] => {
  const said = fold(remarks.join("\n"))
  const title = fold(event.title)
  const isOnline =
    /distanciel/i.test(event.location) ||
    /\bzoom\b|\bdistanciel\b/.test(title) ||
    (/distanciel|cours a distance|visioconference/.test(said) &&
      !said.includes("en cas de"))
  return [
    ...(isOnline ? ["À distance" as const] : []),
    ...(!canceled && /\brattrapa?ge/.test(`${title}\n${said}`)
      ? ["Rattrapage" as const]
      : []),
    ...(DEFENCE.test(title) ? ["Soutenance" as const] : []),
    ...(/^1\/3 temps\b|^tiers[- ]temps\b/.test(title)
      ? ["Tiers temps" as const]
      : []),
  ]
}

export const univmontpellier3Reader: SchoolReader = (event) => {
  const title = squeeze(event.title)
  const lines = readLines(event.description, title)
  const { groups, remarks } = lines

  const isExam =
    (EXAM_TITLE.test(fold(title)) && !AROUND_AN_EXAM.test(fold(title))) ||
    remarks.some((line) => EXAM_REMARK.test(fold(line))) ||
    groups.some((line) => /\bEXAMENS?\b/i.test(line))

  const { titleLeft, teachers } = readTeacherOfTitle(title, lines.teachers)
  const exam = isExam
    ? readExam(titleLeft)
    : { name: titleLeft, details: [], room: "" }
  const { name, rest, group } = readTitle(exam.name, groups)
  const { canceled } = readMove(remarks, event)
  const shown = wordsIn(`${groups.join(" ")} ${teachers.join(" ")}`)
  const isNew = (text: string) =>
    !wordsIn(text).every((word) => shown.includes(word))
  const audience = readAudience(rest).filter(isNew)
  const others = [
    ...exam.details,
    ...(readAudience(rest).length === 0 && !/^rattrapage$/i.test(rest)
      ? [rest]
      : []),
    ...(name.includes("/") ? [] : readPart(titleLeft)),
  ].filter(isNew)

  return {
    title: name.replace(/^rattrapage (?=[A-ZÀ-Þ]\S{3})/i, ""),
    location: readRooms(event.location) || exam.room,
    teachers,
    type: isExam ? EventType.EXAM : readType(title, groups),
    labels: readLabels(event, remarks, canceled),
    groups: group
      ? [group]
      : [
          ...groups.map((line) => line.replace(/^Groupe (?=\S)/, "")),
          ...readGroupsOfTitle(titleLeft, groups).filter(
            (line) => !name.includes(line),
          ),
          ...audience,
        ],
    canceled,
    notes: unique([
      ...remarks.filter(
        (line) =>
          line !== title &&
          !OFFICE_NOTE.test(fold(line)) &&
          !CUT_COPY.test(line),
      ),
      ...others,
    ]),
  }
}

const MAYBE_MOVED = /annul|supprim|report|avanc|rattrap/i
univmontpellier3Reader.memoKey = (event) =>
  MAYBE_MOVED.test(event.description) ? `${event.start.getTime()}` : ""
