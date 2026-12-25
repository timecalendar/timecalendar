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
  wordsOf,
} from "modules/fetch/readers/text"

/*
 * ADE, one server for the university and ESIEE. The description is a list of
 * lines without labels, always in this order: groups (often repeated), course,
 * teachers as "LAST First", kind of session from a closed list. The title is
 * free: each secretary mixes the course, the kind, the group and the module.
 */

const key = (text: string) => fold(text).replace(/[^a-z0-9]+/g, "")

interface Kind {
  type: EventType
  label?: ReadingLabel
}

/** The last line of the description. */
const KINDS = new Map<string, Kind>([
  ["cm", { type: EventType.CM }],
  ["td", { type: EventType.TD }],
  ["tdr", { type: EventType.TD }],
  ["td-langue", { type: EventType.TD }],
  ["tp", { type: EventType.TP }],
  ["tp seul", { type: EventType.TP }],
  ["tp-note", { type: EventType.EXAM }],
  ["cm-td", { type: EventType.CLASS, label: "CM-TD" }],
  ["cm/td", { type: EventType.CLASS, label: "CM-TD" }],
  ["cm-tp", { type: EventType.CLASS, label: "CM-TP" }],
  ["pers", { type: EventType.CLASS, label: "En autonomie" }],
  ["examen", { type: EventType.EXAM }],
  ["partiel", { type: EventType.EXAM }],
  ["surveillance", { type: EventType.EXAM }],
  ["soutenance", { type: EventType.CLASS, label: "Soutenance" }],
  ["oraux", { type: EventType.EXAM, label: "Oral" }],
  ["rattrapage", { type: EventType.CLASS, label: "Rattrapage" }],
  ...[
    "qse-dd",
    "ens-cc",
    "travaux",
    "cours",
    "activites diverses",
    "reunion",
    "salle de sport",
    "workshop",
    "formation",
    "conference",
    "atelier",
    "divers",
    "sport en exterieur",
  ].map((name): [string, Kind] => [name, { type: EventType.CLASS }]),
])

const LAST = `[${CAPITALS}][${CAPITALS}'’-]+`
const FIRST = `[${CAPITALS}][${SMALLS}'’-]+`
/** "DUPONT Marie", "L HOTE Jean pierre", "LE GRAND D ARC Anne - lise" */
const TEACHER = new RegExp(
  `^(?:[DLO] )?${LAST}(?: [${CAPITALS}'’-]+){0,4} ${FIRST}(?:[ -]+[${CAPITALS}${SMALLS}][${SMALLS}'’-]*){0,3}$`,
)
/** "DUPONT / MARTIN Paul" */
const PAIR = new RegExp(`^(${LAST}) / (${LAST}(?: ${FIRST})?)$`)
/** A line that starts with one of these is a group, a course or a kind. */
const NOT_A_LAST_NAME =
  /^(?:TP|TD|CM|UE|EC|LP|DU|DUT|BUT|IUT|SAE|CC|DST|UX|IA|BDD?|SIG|MSD|MIPI|MITIC|MMI|GEA|GRH|CCA|EEM|STAPS|LEA|LCA|LCE|LLCER|FLE|LV\d?|LANGUES?|ANGLAIS|ALLEMAND|ESPAGNOL|ITALIEN|CHINOIS|JAPONAIS|PRATIQUE|TECHNIQUE|SCIENCES|LETTRES|THEORIES|JOURNALISME|LICENCE|MASTER|SEMESTRE|PROMO|GROUPE|OPTION|SEMINAIRE|PROJET|TOEIC|EXAMEN|REUNION|SALLE|AMPHI|DES|EN|ET|AU|AUX)(?![A-Za-zÀ-ÿ])/

const NOBODY =
  /^(?:intervenants? |z-divers$|autres examens$|equipe pedagogique$|enseignants? |reservation$)/
/** What the planners write to each other: "vu avec ...", "201 pour 26/27". */
const PLANNER_NOTE = /(?:^|\s)vue? avec\s|(?:^|\D)2\d\/{1,2}2\d(?!\d|\/)/i

const GROUP =
  /^(?:e[1-5](?:[- ]|$|[a-z]{1,4}(?:[- ]|$))|(?:ms|an|ancc|cc)\d-|(?:aic|bio|cyb|dsia|ene|gi|inf|se|sei)$|l[1-3](?![a-z])|m[12](?![a-z])|(?:lp|du|d\.u\.|but|tc ?\d|gea|mmi|lea|lca|lce|cpes|licence|master|promo|ampi|amsi|capes|prepa cap\w+|option|portail|etudiants|tutorat)(?:[ \d-]|$)|(?:info|gc|gm|mf|eisc|mfpi|imac) ?\d|(?:grp|gr|gpe?|groupe)[ .\d]|t[dp] ?[a-h1-9]\b|t[dp] (?:alpha|beta|gamma|delta)$|\d[ab]?m\d$|[a-f][1-3]?$|b\d[a-z]$|\d{1,2}[ab]?$|langues \d)/

/** "M2 CARP - Séminaire Musique": the group, then the name of the course. */
const COURSE_OF_GROUP = /\s*-?\s*s[ée]minaires? .*$/i

const stems = (text: string): string[] =>
  wordsOf(text)
    .filter((word) => word.length > 2 || /\d|^[iv]+$/.test(word))
    .map((word) =>
      word.length > 3 ? word.replace(/s$/, "") : word.replace(/^s(?=\d$)/, ""),
    )

/** "Energie en Méca." and "Anglais S1" under "Energie mécanique", "Anglais 1" */
const isShortFor = (line: string, title: string) => {
  const words = stems(title)
  const short = stems(line)
  return (
    short.length > 0 &&
    short.every((stem) =>
      stem.length > 2
        ? words.some((word) => word.startsWith(stem))
        : words.includes(stem),
    )
  )
}

const readDescription = (description: string, title: string) => {
  const lines = linesOf(description)
  const kind = KINDS.get(fold(lines[lines.length - 1] ?? ""))
  if (kind) lines.pop()

  const titleKey = key(title)
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  for (const line of unique(lines)) {
    const text = fold(line)
    const course = key(text.replace(/^ue[ -]+/, ""))
    const pair = PAIR.exec(line)
    const name = line.replace(/\.+$/, "")
    if (NOBODY.test(text) || PLANNER_NOTE.test(line)) continue
    if (pair) teachers.push(pair[1], pair[2])
    else if (GROUP.test(text))
      groups.push(line.replace(COURSE_OF_GROUP, "").replace(/, ?/g, " "))
    else if (course.length > 1 && titleKey.includes(course)) continue
    else if (TEACHER.test(name) && !NOT_A_LAST_NAME.test(name))
      teachers.push(name)
    else if (!isShortFor(line, title)) notes.push(line)
  }
  return { kind, teachers, groups: unique(groups), notes }
}

// Titles

const CANCELED =
  /(?:[\s⚠*-]*(?:(?:cours|s[ée]ance|examen)\s+)?(?<![a-zà-ÿ])annul[ée]e?s?(?![a-zà-ÿ])[\s⚠*:-]*)/i

/** "1Réunion de rentrée" */
const STRAY_DIGIT = /^1(?=[A-ZÀ-Þ][a-zà-ÿ]{4})/
const LANGUAGE_GROUP = "[A-H]\\d?(?![\\wÀ-ÿ'’])"
/** "LEA3-AE", "LEA3-AA-AE": English with Spanish or with German. */
const LANGUAGE_TRACK = `L(?:EA|CE|CA)\\d(?:(?:-A[A-Z])+(?![A-Za-z]))?`
/** "LEA2 E1", "LEA2 A et LCE2", "LCA1C" */
const LANGUAGES = new RegExp(
  `^(${LANGUAGE_TRACK}(?:\\s?${LANGUAGE_GROUP})?(?:\\s*(?:\\+|et|-|/)\\s*(?:${LANGUAGE_TRACK}(?:\\s?${LANGUAGE_GROUP})?|${LANGUAGE_GROUP}))*)(?:\\s*-\\s*|\\s+)(?=\\S)`,
)
const SEMESTER = /^S[1-6](?:\s*[-/]\s*|\s+)(?=\S)/
const TRACK =
  /^((?:GC2F|CG2P|GPRH|GEMA)\d?(?:\+(?:GC2F|CG2P|GPRH|GEMA)\d?)*|M[12] ?CIT)(?![A-Za-zÀ-ÿ\d])[\s-]*(?=[A-ZÀ-Þ])/
/** "S5 LCE3 + DU CAPES ESPAGNOL TD Version": programmes, then the course. */
const PROGRAMMES_START =
  /^S[1-6](?:\/S[1-6])?[\s/-]+(?![\s/-]|DST|CONTR|EXAM)(?=[^:]{0,60}(?:L(?:EA|CE|CA)\d|M[12]))[^:]{2,60}?\s(?:TD|CM|TP)\s+(?=[A-ZÀ-Þ(])/
const NEXT_PROGRAMME =
  /^(?:\+|et)\s+(?:DU CAPES E(?:SPAGNOL|spagnol)|M[12](?: [A-Z]{2,4})+)\s+(?=[A-ZÀ-Þ])/
/** "UE 65 TD LM/PE - LITTERATURE", "UE 23 CM - POESIE I" */
const UE_START =
  /^(UE ?\d{2}) (?:CM|TD)(?:\s+(?:Gr\.)?[A-Z]{2,3}(?:[/+][A-Z]{2,3})*(?=\s+-|\s+[A-ZÀ-Þ][a-zà-ÿ]))?[\s-]+(?=[A-ZÀ-Þ])/
const NUMBERED_GROUP =
  /^((?:Gp|Grp?|Gpe|Groupe)\s?(?:- ?)?\d{1,2})[\s:-]+(?=\S)/
/** After a semester only: "S1 A'+B", "S1 B-TD". */
const LETTERS =
  /^([A-E]'?(?:\+[A-E]'?)*)(?:(?:\s*-\s*|\s+)(?=[A-ZÀ-Þ])|(?=R\d))/
const MODULE =
  /^(R ?\d(?:\.?DWeb(?:-DI)?)?[.,]?(?:\d{2}|AL)(?:\.[AB](?![a-z]))?)(?![\dA-Za-zÀ-ÿ])[\s:-]*(?=\S)|^AL\s*-\s*/i
/** "TD A+C", "TP A'", "TD 7 - ", "1TP9", "TDh", "CM". "TP de chimie" stays. */
const KIND_START =
  /^\d?((?:CM|COURS) ?[-/+] ?TD|CM|TD|TP)(?:AD)?(?:\s?([A-H]'?(?:\+[A-H]'?)*|\d{1,2}|[a-h]))?(?![A-Za-zÀ-ÿ\d'])(?!\s+(?:de|du|des|d['’]|et|sur|à)(?![a-zà-ÿ]))(?!\s+(?:[nN]ot[ée]|NOT[EÉ])(?![A-Za-zÀ-ÿ]))(?:_MMI[Mm]\d)?[\s:/-]*(?=\S)/
/** An exam that hides a module or a group: "S1 CONTROLE A+B R1.02 - ...". */
const EXAM_START =
  /^(CONTR[OÔ]LE|EXAMEN|SOUTENANCE|DST(?: FINAL| \(CT\))?)(?:[\s-]+|(?=R\d))(?=S[1-6][\s/-]|[A-E]'?(?:\+[A-E]'?)*(?:\s|R\d)|R ?\d|LEA|LCE|LCA|(?:GC2F|CG2P|GPRH)\b)/

/** "R2.10 -TP4- Production_MMIm1", "SAE103 -TP4-mmim1- Produire" */
const MIDDLE_KIND =
  /\s*-\s*(CM ?\d?|T[Dd] ?(?:[A-F]|\d)|T[Pp] ?(?:[A-F]|\d))(?=\s*-|\s*_|\s+mmi|\s*$)(?:-(?:FA|FI)(?=[-_\s]))?[\s_-]*(?:mmim?\d(?![a-z\d])[\s-]*)?/i
const PROGRAMME_END = /[\s_-]*(?:S\d_)?mmim?\d[\s-]*$/i

/** "TD4", "COURS 2", "TDm14", "TP3.1", "TP C2.1" at the end of a course. */
const SESSION_END =
  /(?<!\s[Dd][EeUu])(?:[\s:,-]+|(?<=[a-zà-ÿ]))((?:COURS|Cours|CM|T[Dd][RrMm]?|TPs?|Tp|PERS|Pers|RESA|Resa|Résa)(?: ?[A-E]?\d{1,2}(?:[.-]\d{1,2})?)?)$/
const LECTURE_END = /\s+(C ?\d{1,2})$/
const GROUP_END =
  /[\s:-]+((?:(?:T[DPdp]|CM)\s+)?(?:(?:Gpe?|Grp?|GRP?(?!H$)|gr|[Gg]roupe|GROUPE)\s?(?:\d{1,2}[A-D]?|[A-H]\d?'?)|G ?\d{1,2}[A-D]?(?:(?:\s*(?:,|&|\+|et)\s*|\s+)G ?\d{1,2}[A-D]?)*))$/
const GROUP_KIND_END = /[\s_-]+([Tt][DPdp][ _]?[A-H]|t[dp][a-h])$/
/** "Développement Web A", "PPP - B", but "Introduction au C" */
const LETTER_END =
  /(?:\s-\s*|(?<!\s(?:en|au|et|langage|grp?|promo|gymnase))\s)([A-D])$/i
/** "Mixage 3 - TD1 B" beside "L3 MMS - TD1 B" */
const PART_END = /[\s-]+(TD\d ?[A-D])$/
const ONLINE_END =
  /(?<! ou)[\s-]+\(?(?:maintenu )?(?:cours )?(?:en )?distanciel\)?$|\s+-\s+(?:sur )?(?:zoom|discord|online)$/i
const ONLINE_START = /^distanciel(?:\s*[-/]\s*|\s+(?=(?:CM|TD|TP)\s))/i
const ONLINE_MIDDLE = /\s-\s(?:cours )?(?:en )?distanciel\s-\s/i
const ROOM_END =
  /[\s/-]+(?:en )?(salles? [A-Z]?\d[A-Z\d.-]*(?: et [A-Z]?\d+)?)$/i
const MAIN_HALL_END = /\s+-\s+(?:AMPHI )?BEA$/
/** "Vendre & convaincre-MS9-ABC-02", "Calculus - TDh" */
const GROUP_CODE = /^(?:[A-Z]+\d-(?:[A-Z]+-)?\d+|TD[a-h])$/

const hasName = (text: string) => /[A-Za-zÀ-ÿ]{3}|[A-Z]\.?[A-Z]/.test(text)

/** The number or the letter of "L1 - TD7", "GEA1 A'" and "L3 MS G2". */
const GROUP_NUMBER = /(?:^|\s|T[DP]|(?=G))G?(\d{1,2}[A-D]?|[A-Ha-h]\d?'?)$/

const GREEK = ["alpha", "beta", "gamma", "delta"]
/** "TP Beta" is the group B. */
const letterOf = (group: string): string | undefined => {
  const greek = GREEK.indexOf(fold(group).replace(/^t[dp] /, ""))
  return greek < 0
    ? GROUP_NUMBER.exec(group)?.[1].toUpperCase()
    : "ABGD".charAt(greek)
}

/** "TD A+B" says nothing more beside "GEA1 A" and "GEA1 B". */
const isKnown = (group: string, groups: string[]) => {
  const parts = group
    .replace(/^(?:[Tt][DPdp]|CM)[ _]?/, "")
    .replace(/\b(?:groupe|gpe?|grp?|g(?=\s?\d))[\s-]*/gi, "")
    .split(/\s*(?:\+|,|&|\bet\b|\s)\s*/)
  const known = groups.map(letterOf)
  return parts.every((part) => known.includes(part.toUpperCase()))
}

const cleanTitle = (original: string, people: string[], location: string) => {
  const groups = [...people]
  const notes: string[] = []
  let title = original

  const cut = (pattern: RegExp, use?: (found: string) => void) => {
    const match = pattern.exec(title)
    if (!match) return false
    const before = title.slice(0, match.index)
    const after = title.slice(match.index + match[0].length)
    if (!hasName(before + after)) return false
    title = squeeze(before + after)
    if (match[1]) use?.(match[1])
    return true
  }
  const addGroup = (group: string) => {
    if (!isKnown(group, groups)) groups.push(group)
  }
  const addTrack = (track: string) => {
    const [, languages] = /\d((?:-A[A-Z])+)$/.exec(track) ?? []
    const isTold =
      languages === undefined ||
      people.some((group) => group.includes(languages.slice(1)))
    if (people.length === 0 || !isTold) groups.push(track)
  }

  let isOnline = ONLINE_MIDDLE.test(title)
  if (cut(ONLINE_START) || cut(ONLINE_END)) isOnline = true
  if (people.length > 0) cut(PROGRAMMES_START)
  cut(UE_START, (unit) => void notes.push(unit))

  let exam = ""
  let isStructured = false
  for (let i = 0; i < 8; i++) {
    const before = title
    cut(EXAM_START, (word) => {
      exam ||= word
    })
    const isSemester = cut(SEMESTER)
    const isTrack = cut(TRACK, addTrack) || cut(LANGUAGES, addTrack)
    isStructured ||= isSemester || isTrack || exam !== ""
    cut(NUMBERED_GROUP, addGroup)
    cut(NEXT_PROGRAMME)
    if (isStructured) cut(LETTERS)
    cut(MODULE, (code) => void notes.push(`Module ${code}`))
    const kind = KIND_START.exec(title)
    const mark = kind?.[2] ?? ""
    if (cut(KIND_START) && kind && mark) {
      // "COURS - TD2" is the second TD.
      const name = kind[1].slice(-2)
      if (/^\d/.test(mark)) {
        if (!isKnown(mark, groups)) notes.push(`${name} ${mark}`)
      } else addGroup(`${name} ${mark}`)
    }
    title = title.replace(/^[\s:,]+/, "")
    if (title === before) break
  }

  const middle = MIDDLE_KIND.exec(title)
  if (middle) {
    const before = title.slice(0, middle.index)
    const after = title.slice(middle.index + middle[0].length)
    // "SAE103" is a number, "Portfolio" a name.
    const link = after && /[a-zà-ÿ]{3}/.test(before) ? " - " : " "
    if (hasName(before + after)) {
      title = squeeze(before + link + after)
      if (!/^cm/i.test(middle[1])) addGroup(middle[1].toUpperCase())
    }
  }
  cut(PROGRAMME_END)

  for (let i = 0; i < 5; i++) {
    const before = title
    if (cut(ONLINE_END)) isOnline = true
    if (location.startsWith("BDE - ")) cut(MAIN_HALL_END)
    cut(ROOM_END, (room) => {
      if (!key(location).includes(key(room.replace(/^salles? /i, ""))))
        notes.push(room.replace(/^s/, "S"))
    })
    const code = groups.find(
      (group) =>
        GROUP_CODE.test(group) &&
        title.endsWith(group) &&
        /[\s-]$/.test(title.slice(0, -group.length)),
    )
    const rest = code ? title.slice(0, -code.length) : ""
    if (hasName(rest)) title = rest
    cut(GROUP_END, addGroup)
    cut(GROUP_KIND_END, (group) => addGroup(group.toUpperCase()))
    const part = PART_END.exec(title)?.[1]
    if (part && groups.some((group) => group.endsWith(part))) cut(PART_END)
    const letter = LETTER_END.exec(title)?.[1]
    if (letter && isKnown(letter, groups)) cut(LETTER_END)
    cut(SESSION_END, (mark) => {
      const code = /[A-E]\d$/.exec(mark)?.[0]
      const isGroup =
        code && groups.some((group) => group.split("-").includes(code))
      if (/\d/.test(mark) && !isGroup)
        notes.push(mark.replace(/^PERS ?/i, "Travail personnel "))
    })
    // "Programmation en C4": the name of the language is not a mark.
    const lecture = LECTURE_END.exec(title)
    if (lecture && / en C\d+$/.test(title)) {
      notes.push(lecture[1])
      title = title.replace(/\d+$/, "")
    } else cut(LECTURE_END, (mark) => void notes.push(mark))
    title = title.replace(/[\s:,_-]+$/, "")
    if (title === before) break
  }
  return { title: exam ? `${exam} ${title}` : title, groups, notes, isOnline }
}

// Teacher in the title

/** "Labo (R. Martin)", "Analyse - F. MARTIN", "Audit C.Martin" */
const TITLE_TEACHERS = [
  /\s*\((?:avec )?((?:[A-Z]\. ?|Mme )[A-ZÀ-Þ][A-Za-zÀ-ÿ'’-]{2,})\)/i,
  /\s+-\s+([A-Z]\. ?[A-ZÀ-Þ][A-Za-zÀ-ÿ'’-]+(?: [A-ZÀ-Þ][A-Za-zÀ-ÿ'’-]{2,})?)(?=\s*-|\s*\(|$)/,
  /(?<!\s(?:avec|auditorium|amphi|salle|b[aâ]timent|bureau))\s+([A-Z]\. ?[A-ZÀ-Þ][A-Za-zÀ-ÿ'’-]{2,})$/i,
]

/** Some secretaries write the teacher in the title, and nowhere else. */
const readTitleTeacher = (title: string) => {
  for (const pattern of TITLE_TEACHERS) {
    const match = pattern.exec(title)
    const rest = squeeze(title.replace(pattern, "")).replace(/[\s-]+$/, "")
    if (match && hasName(rest)) return { title: rest, teachers: [match[1]] }
  }
  return { title, teachers: [] }
}

// Type

const NOT_AN_EXAM =
  /vacances|ferie|break|semaine d'?examens?|cours de rattrapage|rattrapages? de cours|evaluations? des ens|evaluation des |remise|\bcorrection|^(?!soutenance).*\bprepa|\brevision|\bcopies|\bconsultation/
/** "TP R1.01 Noté" */
const GRADED = /^T[DP]\b.*\s(?:[Nn]oté|NOT[ÉE])$/
const EXAM =
  /\bexam(?:en)?s?\b|\btp[ -]notes?\b|\bpartiels?\b|\bctrl\b|\bdst\b|\beval\b|\bqcm\b|^(?:cc|ct) ?\d?\b|\bcc ?\d$|\b(?:2nde|2eme|seconde) chance\b|\bsession 2\b|\b(?:toeic|test|evaluation|examen|epreuve) blanch?e?\b|^controle$|\bcontrole (?:r\d|sae|terminal|final|continu)|- controle$|^evaluation (?!de |du |des |d'|et )|[:;-] evaluation(?: finale)?$|^oral (?!et\b)|^ratt\/|^rattrapages? (?:examen|tp note)/

/** In capitals, a graded test: the course is "Contrôle de gestion". */
const TEST =
  /(?:^|\s)CONTR[OÔ]LE(?! (?:DE |INTERNE|BUDG|QUALIT|ET ))(?=[\s-]|R\d|$)|(?:^|\s)EVALUATION(?!S? D(?:ES?|U) )(?=\s|$)/

/** "Préparation aux soutenances" is a class. */
const DEFENCE = /^(?!.*\bprepa.*soutenance).*(?<![a-z])soutenances?\b/

const TITLE_LABELS: [RegExp, ReadingLabel][] = [
  [DEFENCE, "Soutenance"],
  [/^oral\b|\b(?:examen|rattrapage) oral\b/, "Oral"],
  [
    /\b(?:2nde|2eme|seconde) chance\b|\bsession 2\b|\brattrapages?\b/,
    "Rattrapage",
  ],
  [/\bautonomie\b(?! energ)|\b(?:pers|resa) ?\d*$/, "En autonomie"],
]

const TITLE_KIND =
  /(?:^|[^A-Za-zÀ-ÿ])(CM|T[Dd]|T[Pp])(?:[RrMm]|s|[A-Ha-h])?(?![A-Za-zÀ-ÿ])/
const TITLE_MIXED = /(?:^|[^A-Za-zÀ-ÿ])(?:CM|COURS) ?[-/+] ?TD(?![A-Za-zÀ-ÿ])/
const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
}

const foldTitle = (title: string) => fold(title).replace(/_/g, " ")

const readType = (title: string, kind: Kind | undefined): Kind => {
  const text = foldTitle(title)
  if (NOT_AN_EXAM.test(text))
    return kind && kind.type !== EventType.EXAM
      ? kind
      : { type: EventType.CLASS }
  if (EXAM.test(text) || TEST.test(title) || GRADED.test(title))
    return { type: EventType.EXAM, label: examLabel(kind) }
  if (DEFENCE.test(text)) return { type: EventType.CLASS, label: "Soutenance" }
  // "CM-TD" says less than a title that names one of the two.
  if (kind && kind.label !== "CM-TD" && kind.label !== "CM-TP") return kind
  if (TITLE_MIXED.test(title)) return { type: EventType.CLASS, label: "CM-TD" }
  const found = TITLE_KIND.exec(title)
  if (found) return { type: TYPES[found[1].toUpperCase()] }
  return kind ?? { type: EventType.CLASS }
}

const examLabel = (kind: Kind | undefined) =>
  kind?.type === EventType.EXAM || kind?.label === "Soutenance"
    ? kind.label
    : undefined

// Place

/** "Salle / Distanciel" says one or the other: it proves nothing. */
const ONLINE =
  /classe virtuelle|salle-virtuelle|(?:^|en |salle )distanciel|(?:^|en )visio/i
const NO_ROOM =
  /^-?(?:salle fictive|salle à définir|salle (?:en )?attente\b.*|y\/fictive)$/i
const EQUIPMENT =
  /\s*\((?:TD|TP|TPI|CM|VP|\d+ ?(?:PC|places))[^)]*\)|\(\s*(?:\d+ ?(?:PC|places)|TPI[^)]*)\)|\s+(?:équipée )?V\.?P\.?$|\s+Vid[ée]o\.P$|\s*-?\s*(?:\d* ?TPI )?vid[ée]o (?:pc )?sono.*$|\s*-\s*TPI$/gi

const readLocation = (location: string) =>
  unique(
    location
      .split(",")
      .map((room) => squeeze(room.replace(EQUIPMENT, "")))
      .filter((room) => room && !NO_ROOM.test(room)),
  ).join(", ")

export const univeiffelReader: SchoolReader = (event): Reading => {
  const canceled = CANCELED.test(event.title)
  const title = squeeze(event.title.replace(CANCELED, " ")).replace(
    STRAY_DIGIT,
    "",
  )
  const { kind, teachers, groups, notes } = readDescription(
    event.description,
    title,
  )
  const named =
    teachers.length === 0 ? readTitleTeacher(title) : { title, teachers }
  const { type, label } = readType(title, kind)
  // "Cryptographie (CM)"
  const untyped = squeeze(
    named.title.replace(/ ?\((CM|TD|TP)\)(?=\s|$)/i, (text, word: string) =>
      TYPES[word.toUpperCase()] === type ? "" : text,
    ),
  )
  const read = GRADED.test(title)
    ? { title: named.title, groups, notes: [], isOnline: false }
    : cleanTitle(
        hasName(untyped) ? untyped : named.title,
        groups,
        event.location,
      )
  const isOnline =
    (ONLINE.test(event.location) &&
      !/^Salle \/ Distanciel$/.test(event.location)) ||
    read.isOnline
  const text = foldTitle(title)
  return {
    title: read.title,
    location: readLocation(event.location),
    teachers: named.teachers,
    type,
    labels: [
      ...(label ? [label] : []),
      ...(isOnline ? ["À distance" as const] : []),
      ...TITLE_LABELS.filter(([pattern]) => pattern.test(text)).map(
        ([, name]) => name,
      ),
    ],
    groups: read.groups,
    canceled,
    notes: [...read.notes, ...notes],
  }
}
