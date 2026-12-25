import { EventType } from "modules/fetch/models/event.model"
import { SchoolReader } from "modules/fetch/readers/school-reader"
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
 * ADE. The group stands in brackets after the course, sometimes with the name of
 * the course again, and the teachers have a comma:
 *
 *   title: TD Anglais 2 (GR04 Anglais 2)
 *   GR04 Anglais 2
 *   DUPONT, MARIE
 *   S5 Anglais
 */

const TITLE = /^(CM|TD|TP) (.+) \(((?:[^()]|\([^()]*\))+)\)$/
const TEST =
  /^(?:Contrôle (?!de |des )|Examen (?:de |TOEIC)|[Tt]est (?:de positionnement|niveau |LV\d))/
// "Eval. Enseign." asks the students what they think of the courses.
const TEST_LINE =
  /^(?:controle|evaluation|eval\b(?!\.? enseign).*|devoir(?: ?:.*)?)$/
// "Oraux TP DRX", and the written part of a course taken again. "Oraux blancs"
// fills whole days, where each student has a time of his own.
const TEST_NAME = /^oraux (?!blancs)|^rattrapage .*\b(?:ecrit|oral)$/
const CATCH_UP = /^rattrapages?\b(?! fin)/

const TYPES = new Map([
  ["CM", EventType.CM],
  ["TD", EventType.TD],
  ["TP", EventType.TP],
])

const TEACHER = new RegExp(
  `^(?:(?:M|MME) )?([${CAPITALS}][${CAPITALS}'’ -]+, [${CAPITALS}][${CAPITALS}${SMALLS}'’. -]*)$`,
)
// "Marie DUPONT" or "M. DUPONT", for a teacher that is not in the directory.
const GUEST = new RegExp(
  `^[${CAPITALS}](?:\\.|[${SMALLS}]+(?:-[${CAPITALS}][${SMALLS}]+)?) [${CAPITALS}][${CAPITALS}'’-]{2,}$`,
)
// "DUPONT Marie", typed without the comma.
const PLAIN_NAME = new RegExp(
  `^(?!(?:PASS|SALLE|DEVOIR|EVAL|PTUT|PROJET|EXAMEN|TUTORAT) )[${CAPITALS}-]{4,} [${CAPITALS}][${SMALLS}]{2,}$`,
)
// The folders where the planner of the engineering school files an event.
const FOLDER =
  /^(?:scolarite \/ reunions|reunions, tests, biblio de debut d'annee|reunions bilan et evaluations fin de semestres|manifestations pedagogiques internes a l'ecole)$/
// What the planning software calls a course: "R4.08 PEB2", "BC5", "Contr2".
// A bare "SAÉ4.03" stays: it can be all that tells what a slot is for.
const PLANNING_CODE =
  /^(?:R\d\.\d\d(?: [A-Z]+\d?)?|BC\d|Contr\d|Transversaux|\d{10,})$/
// "GR01", "GR1+2", "PASS Informatique", "CER S9 C09", "41A", "99A-ALT"
const GROUP =
  /^(?:GR(?:\d|[A-H]\b)|(?:TD|TP|CM)\d? [A-Z0-9]{2}|(?:PASS|LAS) |[A-Z]{2,3} (?:S\d+ )?(?:CM|TD\d|TP\d|C\d)|[A-Z]{3}S\d T[DP]\d|\d\d[A-Z]?(?:-ALT)?$)/

// "CM Histoire de l'art": the course again, and no group.
const LECTURE = /^(?:CM|TD|TP) (?!dans )(?=\S?\S?[a-zà-ÿ])/

/** "GR04 Anglais 2" is the group "GR04" of the course "Anglais 2". */
const readGroup = (group: string, course: string): string => {
  const found = /^(\S+) (\S.{4,})$/.exec(group)
  const isCourse = found && fold(course).startsWith(fold(found[2]).slice(0, 12))
  return isCourse ? found[1] : group
}

/** The letters of a name, without the plurals: two names typed by two people. */
const lettersOf = (text: string): string =>
  fold(text)
    .replace(/s\b/g, "")
    .replace(/[^a-z0-9]+/g, "")

/** "théories subalternes" repeats "théor subalt", "XVIIe 2" says "XVIIe S2". */
const repeats = (line: string, title: string): boolean => {
  const read = (text: string) =>
    wordsOf(text)
      .filter((word) => !/^(?:et|des?|du|la|les?|l|d)$/.test(word))
      .map((word) => word.replace(/^s(?=\d$)|s$/g, ""))
  const words = read(title)
  return read(line).every((part) =>
    words.some(
      (word) => word === part || (word.length > 4 && part.startsWith(word)),
    ),
  )
}

const readRoom = (room: string): string =>
  squeeze(room.replace(/ \(\d+\)$/, "").replace(/ -(?=\S)/g, " - "))

export const univlimogesReader: SchoolReader = (event) => {
  const full = squeeze(event.title)
  const found = TITLE.exec(full)
  const kind = found?.[1] ?? /^(CM|TD|TP) (?=\S{3})/.exec(full)?.[1]
  const title =
    found?.[2] ??
    (kind
      ? full.slice(kind.length + 1)
      : full.replace(/^Contrôle (?!des? )/, ""))

  const lines = unique([
    ...(found ? [found[3]] : []),
    ...linesOf(event.description),
  ])
  const isExam =
    (!kind && (TEST.test(full) || TEST_NAME.test(fold(full)))) ||
    lines.some((line) => TEST_LINE.test(fold(line)))
  const isTeacher = (line: string) =>
    TEACHER.test(line) || GUEST.test(line) || PLAIN_NAME.test(line)
  const teachers = lines
    .filter(isTeacher)
    .map((line) => TEACHER.exec(line)?.[1] ?? line)
  const isGroup = (line: string) =>
    line === found?.[3] ? !LECTURE.test(line) : GROUP.test(line)
  const said = lettersOf(title)
  const others = lines
    .filter(
      (line) =>
        !isTeacher(line) &&
        !isGroup(line) &&
        !PLANNING_CODE.test(line) &&
        !FOLDER.test(fold(line)) &&
        !/^(?:controle|evaluation|devoir)$/.test(fold(line)),
    )
    .map((line) => line.replace(LECTURE, "").replace(/^(Séance \d+)_.+$/, "$1"))
    .filter((line) => !said.includes(lettersOf(line.replace(/^S\d+L? /, ""))))
    .filter((line) => !repeats(line, title))
  return {
    title,
    location: event.location.split(",").map(readRoom).join(", "),
    teachers: teachers.map((name) => name.replace(", ", " ")),
    type: isExam ? EventType.EXAM : (TYPES.get(kind ?? "") ?? EventType.CLASS),
    labels: CATCH_UP.test(fold(title)) ? ["Rattrapage"] : [],
    groups: lines.filter(isGroup).map((group) => readGroup(group, title)),
    notes: others,
  }
}
