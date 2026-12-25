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
 * ADE writes one bare fact per line: the remarks ("Épreuve 1h"), the groups,
 * then the teachers in capitals.
 */

// Words of groups, remarks and places, that no name of a person has here.
const NOT_A_NAME = new Set(
  (
    "cm td tp ss lve ue ueo ecue bu du diu lap licence las master mineure mention option parcours groupe groupes grp grpe gr tous promo promotion formation tutorat module " +
    "exam examen examens eval evaluation evaluations controle controles continu terminal cc ct rd devoir oral ecrit epreuve epreuves concours regime derogatoire derogatoires tiers temps " +
    "session rattrapage cours seance annule annulee annules annuler cyclone distanciel presentiel synchrone asynchrone hybride mixte ligne visio zoom moodle correction remise consultation " +
    "revision revisions autonomie simulation sortie sorties terrain salle salles amphi labo theatre campus parc piste inscription obligatoire certification pix enseignant enseignants enseignante intervenant intervenante " +
    "intervenants surveillant surveillante surveillants vacataire sante travail dating stage stages cev laureats attention date dernier daf jpp anglais espagnol allemand portugais mandarin " +
    "sur pour faire avec sans et en au aux chercher production energie risques sanitaires amenagement reunion science sciences droit gestion histoire geographie lettres economie " +
    "recherche memoire projet atelier conference infocom staps sport sports departement service faculte institut universite iut inspe alternance international environnement prevention batiment bloc niveau serie vague rapport these jury master methodologie presentation"
  ).split(" "),
)
const TEACHER = new RegExp(
  `^[${CAPITALS}][${CAPITALS}'’-]+(?: [${CAPITALS}][${CAPITALS}'’-]*){0,4} (?:[${CAPITALS}][${CAPITALS}'’-]+|[${CAPITALS}][${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)?)$`,
)
/** "DUPONT M (STAPS)", "MARTIN P." */
const TEACHER_WITH_INITIAL = new RegExp(
  `^[${CAPITALS}]{3,}(?:-[${CAPITALS}]{2,})? [${CAPITALS}]\\.?$`,
)

const isName = (name: string) =>
  !fold(name)
    .split(/[ '’-]+/)
    .some((word) => NOT_A_NAME.has(word))

/**
 * "LAST FIRST" and "LAST First", without the mark of the staff ("*") and the
 * service ("(STAPS)", "FDE"). "First LAST" is an invigilator or a student who
 * gives a tutorial: it stays in the notes.
 */
const readTeacher = (line: string): string | null => {
  const name = line
    .replace(/ ?\([^)]*\)$/, "")
    .replace(/ ?\*$/, "")
    .replace(/ FDE$/, "")
  if (name.length > 50) return null
  if (!TEACHER.test(name) && !TEACHER_WITH_INITIAL.test(name)) return null
  return isName(name) ? name : null
}

const GROUP_WORD =
  /^(?:cm|td|tp|ss|lve|grpe?|groupe|gr|licence|l\.as|lap|mineure|mention|du|diu|ue|tutorat|but|cpes|hb|option|dfa?gsm|dfasm|master|module|erasmus|pix|classe|formation|tous les|[a-z]{2} \d - td|[12] ?e[rm]e annee|[a-z]\d{4} diu)(?![a-z])/
const YEAR_OR_GROUP =
  /(?:^|[^a-z0-9])(?:[lm] ?[1-3](?!\d)|(?:td|tp|cm|gr|grpe?|groupe|las|g|but|cpes|dfgsm|dfasm|du) ?\d|\d(?:gema|gc|gb|rt|hse|cs|tc|gprh)\d?|dfgsma)/
const EXAM_NOTE =
  /^[^a-z]*(?:cc|ct|c1|qcm|epreuves?|examens?|exam|controles? (?:continue?|terminal)|evaluations?|oral|regime derogatoire|tiers[ -]temps|1\/3 ?temps|session 2|devoir (?:cc|cm|oral))(?![a-z])|(?:tiers[ -]?temps|1\/3 ?temps|regime derogatoire|derogatoires)(?![a-z])/

const isGroup = (line: string) => {
  const folded = fold(line)
  return (
    folded.length <= 90 &&
    !EXAM_NOTE.test(folded) &&
    !/http|@|annul|a composer|pour composer|a la place/.test(folded) &&
    (GROUP_WORD.test(folded) || YEAR_OR_GROUP.test(folded))
  )
}

const readDescription = (description: string) => {
  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  for (const written of linesOf(description)) {
    // "**CONTROLE CONTINU**", "- Séquence 4 -"
    const bare = written.replace(/^[*\s-]+|(?<![*\s-])[*\s-]+$/g, "")
    const line = bare.includes("*") ? written.trim() : bare
    if (/^\W*$/.test(line)) continue
    const teacher = readTeacher(line)
    if (teacher) teachers.push(teacher)
    else if (isGroup(line)) groups.push(line)
    // The export writes one apostrophe as two or four.
    else notes.push(line.replace(/'{2,}/g, "'"))
  }
  return {
    teachers: unique(teachers),
    groups: unique(groups),
    notes: unique(notes),
  }
}

type Description = ReturnType<typeof readDescription>

const CANCELED =
  /[-:* ]*(?:\/!\\ ?)?[* ]*(?:(?<![A-Za-zÀ-ÿ])cours )?(?<![A-Za-zÀ-ÿ])annul[ée]e?s?(?![A-Za-zÀ-ÿ])[-:* ]*/i

const ONLY_CANCELED = /^(?:cours )?annul[ée]?e?[sr]?$/i

/** A defence is not an exam that the student sits. */
const isDefence = (title: string) => /(?<!et de la )soutenance/i.test(title)

const NOT_AN_EXAM =
  /(?<![a-z])(?:corrections?|corrige|revisions?|remises?|rendu|restitution|consultation|tutorat|entrainement|accompagnement|jury|obs partiel|sans examen|hors examen|temps partiel|parcours en distanciel|flash info|positionnement|(?:seance|cours) de rattrapage)(?![a-z])/
const PREPARES_AN_EXAM = /(?<![a-z])(?:preparations?|prepa)(?![a-z])/
/** What leads a title, even "Examen : préparation aux études". */
const STRONG_EXAM =
  /^\W*(?:examens?|galop|ecrite? cc|controle (?:continu|terminal)|cc ?\+)(?![a-z])|- evaluation ?(?:n ?°|"|certif|1\/3|$)|(?<![a-z])cc ?\+ ?\(?(?:rd|re|ct|reg\w+)(?![a-z])/
const EXAM_RULES = [
  /(?<![a-z\d])(?:examens?|exam|galop|partiels?|colles?|qcm|ct[ep] ?\d*|cce ?\d+|cctd|cctp ?\d*)(?![a-z\d])/,
  /(?<![a-z\d.])cc ?\d?(?![a-z\d])/,
  /(?<![a-z])ct(?:$|[-+ ])/,
  /controles? (?:continus?|terminal|terminaux|final|ecrit|oral|n ?°? ?\d)(?![a-z])/,
  /evaluations? (?:n ?°|finale|terminale|ecrite|orale|pratique|session|cc)|(?:- ?|^)evaluations? ?(?:n ?°.*|".*|\(.*|1\/3.*)?$|^eval(?![a-z])|[a-z] evaluation$/,
  /(?<![a-z])(?:2nde|seconde) chance/,
  // Alone, the word is also a class held again.
  /rattrap(?:ages?|e)(?![a-z]).*(?:semestre|s\d|session|ecrit|orale?|eval|evaluations?|devoirs?|tt)(?![a-z])/,
  /(?<![a-z])(?:semestre|session|ecrit|orale?|epreuves?|eval|evaluations?|devoirs?)(?![a-z]).*rattrapage/,
  /tiers[ -]?temps|1\/3 ?t(?:emps?)?(?![a-z])|regime derogatoire/,
  /epreuve (?:ecrite|orale|finale|pratique|terminale)/,
  /session ?2(?!\d)/,
  /^oral(?! (?:\d|et |ecrit|agreg))(?![a-z])|[-(] ?oral\)?$|^devoir (?:sur table|de rattrapage)/,
]

const MOCK_EXAM = /(?<![a-z])(?:concours|ecos|oraux|oral) blancs?(?![a-z])/

const HOUR = 60 * 60 * 1000

/** "EXAMEN SEMESTRE 3 - SESSION 1" is a banner over ten hours of exams. */
const isBanner = (event: FetcherCalendarEvent, title: string) => {
  const hours = (event.end.getTime() - event.start.getTime()) / HOUR
  // An online course that opens in the morning, not a test.
  if (hours > 10) return true
  const hasRoom = readRoom(event.location) !== ""
  const isLong = hours > 6
  return saysTheCourse(title)
    ? isLong && !hasRoom && !ONLINE.test(title)
    : isLong
}

const isExam = (
  event: FetcherCalendarEvent,
  title: string,
  notes: string[],
) => {
  const folded = fold(title)
  if (isBanner(event, title) || isDefence(title)) return false
  if (MOCK_EXAM.test(folded))
    return !/corrections?|preparation|simulation/.test(folded)
  if (NOT_AN_EXAM.test(folded) && !folded.startsWith("examen terminal"))
    return false
  if (STRONG_EXAM.test(folded)) return true
  return (
    !PREPARES_AN_EXAM.test(folded) &&
    (EXAM_RULES.some((rule) => rule.test(folded)) ||
      notes
        .map(fold)
        .some((note) => EXAM_NOTE.test(note) && !NOT_AN_EXAM.test(note)))
  )
}

const TYPES = new Map([
  ["CM", EventType.CM],
  ["TD", EventType.TD],
  ["TP", EventType.TP],
])
const TYPE_WORD = /(?<![A-Za-zÀ-ÿ\d])(CM|TD|TP)(?=s?(?![A-Za-zÀ-ÿ]))/g
const MIXED: Record<string, ReadingLabel> = {
  "CM TD": "CM-TD",
  "CM TP": "CM-TP",
  "TD TP": "TD-TP",
}
/** "UEO L3 SV TP1B" is a half day kept free, not a class. */
const RESERVED =
  /^ueo(?: [lm]\d.*)?$|^(?:- ?)?stages?(?![a-z])|vacances|flash info|rappel (?:yolo|cours|debut)|^periode|^revisions|^semaine|^journee|^reunion|^pre[- ]?rentree/
/** What the group is invited to, which is not its lecture or its tutorial. */
const NOT_A_CLASS =
  /(?<![a-z])(?:tutorat|soutenances?|jurys?|elections?|colloque|(?:journee|enseignement) lycee|plage horaire|creneaux? (?:reserves?|banalises?)|recherche (?:de )?stage|remise (?:des? )?co[ip]+es|consultation|corrections? (?:detaillee )?de|journee d|reunion d)(?![a-z])|^(?:visite|seminaire|conference|autonomie|presentation|entretiens?|diagonale|fete)(?![a-z])/
/** "M1 PE", "M2 DAF": the groups of a master say CM for any class, as online. */
const MASTER = /(?<![a-z])(?:m ?[12]|master)(?![a-z\d])/

const typesIn = (text: string) =>
  unique([...text.matchAll(TYPE_WORD)].map((match) => match[1]))

const readType = (title: string, groups: string[], isOnline: boolean) => {
  if (RESERVED.test(fold(title))) return EventType.CLASS
  const types = typesIn(title)
  if (types.length > 0)
    return types.length === 1 ? TYPES.get(types[0]) : EventType.CLASS
  if (/(?<![A-Za-z])R?\.?SA[ÉE](?![A-Za-zÀ-ÿ])/.test(title))
    return EventType.PROJECT
  if (NOT_A_CLASS.test(fold(title))) return EventType.CLASS
  // The groups tell the type of 98% of the classes, when they agree.
  const ofGroups = unique(groups.flatMap(typesIn))
  if (ofGroups.length !== 1) return EventType.CLASS
  const isWholeYear =
    isOnline || groups.some((group) => MASTER.test(fold(group)))
  if (ofGroups[0] === "CM" && isWholeYear) return EventType.CLASS
  return TYPES.get(ofGroups[0])
}

const ONLINE =
  /(?<![a-zà-ÿ])(?:distanciell?|distantiel|visio(?:conf[ée]rence)?|a?synchronn?e|yolo)(?![a-zà-ÿ])|zoom\.us|webex\.com|meet\.google/i
const ONLINE_FIRST =
  /^(?:\(?(?:100% )?(?:distanciel|visio|a?syn?chronn?e|syncrone)(?: a?syn?ch?ronn?e)?(?: (?:zoom|moodle))?\)?)[ :-]+/i

const CODE =
  /^(?:S(\d{1,2}) ?-? ?(?=R ?\d|UE|ECUE))?((?:(?:ECUE|EC|UE)(?: ?PRO)? ?\d+[A-Z]?(?:[.-][A-Z]?\d+)*(?: RA(?: ?\d)?(?![A-Za-z]))?(?: - \d(?= )| \d(?=-))?|R ?\d\.(?:\d{1,2}|[A-Z\d]{2,5}\.\d{1,2})|[A-Z]{2}\d{4}|[A-Z]\d[A-Z]{2}\d{3}|[A-Z]\d[A-Z]{3,7}\d{0,2}(?=_)|U\dTCS\d+(?= -))(?![A-Za-zÀ-ÿ\d/]|\.[A-Z\d])|(?:ECUE|UE)(?= ?[-:] )|ECUE(?= [A-ZÀ-Þ]))[\s:.,_|–-]*/
const TYPE_BEFORE_CODE = /^((?:TD|TP|CM) ?\d*[a-z]?)[ :-]+(?=(?:UE|R|SAE) ?\d)/

const GROUP = "(?:groupe|grpe|grp|gpe|gp|gr) ?n?°? ?\\d{1,2}[a-z]?"
const SEVERAL = "(?! ?(?:et|à|ou|,|\\+|&|/|-?\\d)(?![a-zà-ÿ]))"
const GROUP_FIRST = new RegExp(
  `^(${GROUP})(?![a-zà-ÿ\\d])${SEVERAL}[ :-]*`,
  "i",
)
const GROUP_LAST = new RegExp(
  `(?<!(?:et|ou|[,+&/]|\\d) ?)[ /-]*(?<![a-zà-ÿ\\d])(${GROUP})$`,
  "i",
)
/** "PRO 3 - Marketing-GR1-GR2", "MATHS 3 GR9-GR10" */
const SEVERAL_GROUPS =
  /(?<![a-z])(?:groupe|grpe?|gpe|gp|gr) ?\d{1,2}[a-z]? ?(?:-|et|[,&+/]) ?(?:groupe|grpe?|gpe|gp|gr)? ?\d/i
const GROUP_IN_BRACKETS = new RegExp(
  `[ -]*\\((${GROUP}|TD ?\\d{1,2}|TP ?\\d{1,2}) ?\\)`,
  "i",
)
const TYPE_AND_NAME =
  /[ -]*\(?(?<![\wÀ-ÿ/+]|(?:et|ou|[+&]) )(CM|TD|TP)(?: ?-? ?(\d{1,2}[A-Za-z]?|G ?\d{1,2}|GR ?\d{1,2}))?\)?(?![\wÀ-ÿ/+]| (?:et|ET|ou|OU|\+) (?:CM|TD|TP|G[Rr]|\d)| d(?:e|u|es) | ?[,&] ?\d)/
const MIXED_TYPES =
  /[ -]*\(?(?<![\wÀ-ÿ])(?:CM|TD|TP) ?(?:[/+-]|et)? ?(?:CM|TD|TP)(?![\wÀ-ÿ])\)?/

// Words that do not say which class it is.
const EMPTY_WORDS =
  /(?<![a-z])(?:autonomie|amphi|salle|examens?|exam|evaluations?|controles?|continu|terminal|rattrapages?|soutenances?|ecrit|oral|session|semestre|tiers|temps|regime|derogatoire|uniquement|distanciel|presentiel|asynchrone|synchrone|moodle|zoom|qcm|groupes?|grpe?|gpe|seance|stage|mixte|projet|odonto|iut|sae|ueo|prepro|simulation|module|supplementaires?|minutes?)(?![a-z])/g
const saysTheCourse = (title: string) =>
  /[a-z]{3}/.test(fold(title).replace(EMPTY_WORDS, ""))

const wordsOf = (name: string) =>
  fold(name)
    .split(/[^a-z]+/)
    .filter(Boolean)
    .sort()
    .join(" ")

/** "Grammaire - Marie DUPONT", "Presse-GROUPE 3-DUPONT Marie" */
const withoutTeacher = (title: string, teachers: string[]) => {
  const words = wordsOf(title.slice(-50)).split(" ")
  for (const teacher of teachers) {
    const name = wordsOf(teacher)
    if (!name.split(" ").every((word) => words.includes(word))) continue
    for (const { index } of title.matchAll(/[ (_-]/g)) {
      if (title.length - index > teacher.length + 4) continue
      const tail = title.slice(index)
      if (/\d/.test(tail) || wordsOf(tail) !== name) continue
      const rest = title.slice(0, index).replace(/[\s(_-]+$/, "")
      if (rest) return rest
    }
  }
  return title
}

const INITIALS_LAST = /[\s(_-]+([A-Z]{2,4})\)?$/

/** "MD", "DM", "JPM" and "MJP" for "DUPONT MARIE" and "MARTIN JEAN-PAUL". */
const isInitials = (tail: string, teacher: string) => {
  const letters = fold(teacher)
    .toUpperCase()
    .split(/[^A-Z]+/)
    .map((word) => word.charAt(0))
  return letters.some((_, index) => {
    const last = letters.slice(0, index)
    const first = letters.slice(index)
    if (index === 0) return false
    return [
      [...first, ...last],
      [...last, ...first],
      [first[0], last[0]],
      [last[0], first[0]],
    ].some((initials) => initials.join("") === tail)
  })
}

/** "Contrôle de gestion TD1 MD", "Business plan - JPM - KC" */
const withoutInitials = (title: string, teachers: string[]) => {
  let rest = title
  let tail = INITIALS_LAST.exec(rest)
  while (tail) {
    const initials = tail[1]
    if (!teachers.some((teacher) => isInitials(initials, teacher))) break
    rest = rest.slice(0, tail.index)
    tail = INITIALS_LAST.exec(rest)
  }
  return rest
}

const FIRST_NAMES = `[${CAPITALS}][${SMALLS}]+(?:[ -][${CAPITALS}][${SMALLS}]+)?`
const NAME_LAST = new RegExp(
  `[ |(-](?! )((?:[${CAPITALS}][${CAPITALS}'’-]+ ){1,3}${FIRST_NAMES})\\)?$`,
)
/** "TUTORAT L1 SPI - DUPONT Marie": only the title names the tutor. */
const readTutor = (title: string) => {
  if (!/^[^:+]{0,60}$/.test(title) || !/tutorat/i.test(title)) return null
  const match = NAME_LAST.exec(title)
  if (!match || !isName(match[1])) return null
  // "TUTORAT Marie DUPONT MARTIN Paul" names two of them.
  const isGlued = new RegExp(`^tutorat ${FIRST_NAMES}$`, "i").test(
    title.slice(0, match.index),
  )
  return isGlued ? null : match[1]
}

const STUDENT = new RegExp(
  `^(soutenance(?: (?:de )?th[èe]se)?)(?: de)?[ :(-]+((?:[${CAPITALS}][${CAPITALS}${SMALLS}'’-]*(?: |\\)?$|(?= - ))){2,5})`,
  "i",
)
/** Nobody needs the name of the only student of a defence. */
const withoutStudent = (title: string) => {
  const match = STUDENT.exec(title)
  if (!match) return title
  const name = match[2]
  const isPerson =
    new RegExp(`^(?:[${CAPITALS}][^ ]* ?)+$`).test(name) &&
    /[a-zà-ÿ]{2}/.test(name) &&
    isName(squeeze(name.replace(")", "")))
  return isPerson
    ? `${match[1]}${title.slice(match[0].length).replace(/^ *-/, " -")}`
    : title
}

/** "S3 R3.06 - Contr. de gestion 2GEMA1_MD": the class, then the initials. */
const withoutClassAndInitials = (title: string, groups: string[]) => {
  const rest = title.replace(
    /(?<=(?:CM|TD ?\d*|TP ?\d*|[A-Z\d]{4}\d?)(?: mixte)?)(?:_[A-Z]{2,5})?(?:[_ ]\d{1,2} ?[hH])?$/,
    "",
  )
  const tail = /[\s_-]+(?:TD )?(\d?[A-Z]{2,4}\d?[A-Z]?\d?)$/.exec(rest)
  if (!tail || !/\d/.test(tail[1]) || !/[A-Z]{2}/.test(tail[1])) return rest
  return groups.some((group) => group.split(/[ _-]/)[0].endsWith(tail[1]))
    ? rest.slice(0, tail.index)
    : rest
}

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1)

const readTitle = (raw: string, { teachers, groups }: Description) => {
  const foundGroups: string[] = []
  const notes: string[] = []
  const addGroup = (text: string) => {
    const number = /(\d+)[a-z]?$/i.exec(text)?.[1] ?? ""
    const isKnown = groups.some((group) =>
      new RegExp(
        `(?<![a-z])(?:groupe|grpe|grp|gpe|gp|gr|g|td|tp)[ -]*0?${Number(number)}(?!\\d)`,
        "i",
      ).test(group),
    )
    if (!isKnown) foundGroups.push(capitalize(text))
  }

  const link = /\(?https?:\/\/\S+/.exec(raw)
  let title = raw
  if (link) {
    notes.push(link[0].replace(/^\(|\)$/g, ""))
    title = squeeze(title.replace(link[0], ""))
  }
  title = withoutTeacher(title, teachers)
  const unsigned = withoutInitials(title, teachers)
  // "S4 R.SAE 4.01_2GEMA2_FI_MD" only has its class to name it.
  const whole =
    unsigned === title ? raw : squeeze(unsigned.replace(/_/g, " - "))
  title = unsigned
  title = withoutClassAndInitials(title, groups)

  const online = ONLINE_FIRST.exec(title)
  if (online) {
    notes.push(capitalize(online[0].toLowerCase().replace(/[\s:()-]+$/g, "")))
    title = title.slice(online[0].length)
  }
  const early = TYPE_BEFORE_CODE.exec(title)
  if (early) {
    if (/\d/.test(early[1])) addGroup(early[1])
    title = title.slice(early[0].length)
  }
  const cutFirstGroup = () => {
    const firstGroup = GROUP_FIRST.exec(title)
    if (!firstGroup) return
    addGroup(firstGroup[1])
    title = title.slice(firstGroup[0].length)
  }
  cutFirstGroup()
  const code = CODE.exec(title)
  if (code && saysTheCourse(title.slice(code[0].length))) {
    if (code[1]) notes.push(`Semestre ${code[1]}`)
    if (/\d/.test(code[2])) notes.push(code[2])
    title = title.slice(code[0].length)
  }
  for (const rule of SEVERAL_GROUPS.test(title)
    ? []
    : [GROUP_IN_BRACKETS, GROUP_LAST]) {
    const group = rule.exec(title)
    if (!group) continue
    addGroup(group[1])
    title = `${title.slice(0, group.index)}${title.slice(group.index + group[0].length)}`
  }
  const mixed = MIXED_TYPES.exec(title)
  const type = mixed ?? TYPE_AND_NAME.exec(title)
  // "(examen TP)" keeps its bracket.
  if (type && type[0].includes("(") === type[0].includes(")")) {
    if (!mixed && type[2]) addGroup(`${type[1]} ${type[2]}`)
    const before = title.slice(0, type.index)
    const after = title.slice(type.index + type[0].length)
    // "L1-TD-Grammaire" becomes "L1 - Grammaire".
    title =
      `${before} ${before && /^ ?-/.test(after) ? "- " : ""}${after.replace(/^[ -]+/, "")}`.trim()
    if (!before) cutFirstGroup()
  }
  title = squeeze(
    title
      .replace(/(?<!(?:^| )[A-Z])_/g, " - ")
      .replace(/\*/g, "")
      .replace(/\(\s*\)/g, " ")
      .replace(/ - ?(?:- ?)+/g, " - "),
  ).replace(/^[\s:.,;/|–-]+|[\s:,;/|–-]+$/g, "")
  return saysTheCourse(title)
    ? { title: capitalize(title), groups: foundGroups, notes }
    : { title: whole, groups: [], notes: [] }
}

const readRoom = (location: string) => {
  const room = squeeze(location.replace(/,(?! )/g, ", "))
  if (/en attente/i.test(room)) return "Salle à confirmer"
  if (/distanciel/i.test(room))
    return capitalize(room.replace(/^[\s*-]+|[\s*-]+$/g, ""))
  return /^[\s-]+$/.test(room) ? "" : room.replace(/ - EXCLU .*$/, "")
}

const RATTRAPAGE = /rattrapage|(?:2nde|seconde) chance|session ?2(?!\d)/i

const isHeldOnline = ({ title, location, description }: FetcherCalendarEvent) =>
  [title, location, description].some((text) => ONLINE.test(text))

const readLabels = (event: FetcherCalendarEvent, exam: boolean) => {
  const { title } = event
  const types = typesIn(title)
  const labels: ReadingLabel[] = []
  if (!exam && types.length === 2) labels.push(MIXED[types.sort().join(" ")])
  if (isHeldOnline(event)) labels.push("À distance")
  if (/autonomie/i.test(title)) labels.push("En autonomie")
  if (isDefence(title)) labels.push("Soutenance")
  if (RATTRAPAGE.test(title)) labels.push("Rattrapage")
  if (exam) {
    if (
      /(?<![a-zà-ÿ])(?:examen|session 2|[ée]preuve|[ée]valuation (?:n ?° ?\d ?-? ?)?)[ -]*orale?(?![a-zà-ÿ])|^oral(?![a-zà-ÿ])|[-(] ?oral\)?$/i.test(
        title,
      )
    )
      labels.push("Oral")
  }
  if (
    /^\W*(?:tiers[ -]temps|1\/3 ?temps)|- (?:tiers[ -]temps|1\/3 ?temps)$/i.test(
      title,
    )
  )
    labels.push("Tiers temps")
  return labels
}

export const univreunionReader: SchoolReader = (event): Reading => {
  const description = readDescription(event.description)
  const marked = squeeze(event.title)
    .replace(/^(?:[*.\s-]|\/!\\)+/, "")
    .replace(/(?:[*\s-]|\/!\\)+$/, "")
    .replace(/[ -]*\/!\\[ -]*/g, " - ")
  const isMarked = CANCELED.test(marked)
  const written =
    (isMarked &&
      squeeze(marked.replace(CANCELED, " ")).replace(/^[- :*]+/, "")) ||
    marked
  const tutor = readTutor(written)
  const raw = withoutStudent(tutor ? withoutTeacher(written, [tutor]) : written)
  const canceled =
    isMarked || description.notes.some((note) => CANCELED.test(note))

  const exam = isExam(event, raw, description.notes)
  const title = readTitle(raw, description)
  return {
    title: title.title,
    location: readRoom(event.location),
    teachers: tutor
      ? unique([...description.teachers, tutor])
      : description.teachers,
    type: exam
      ? EventType.EXAM
      : readType(raw, description.groups, isHeldOnline(event)),
    labels: readLabels(event, exam),
    groups: [...description.groups, ...title.groups],
    canceled: canceled || undefined,
    notes: [
      ...title.notes,
      ...description.notes.filter((note) => !ONLY_CANCELED.test(note)),
    ],
  }
}
