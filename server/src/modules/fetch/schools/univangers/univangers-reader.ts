import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import {
  isStaffName,
  readCategory,
  readStaff,
} from "modules/fetch/readers/celcat"
import { Reading, SchoolReader } from "modules/fetch/readers/school-reader"
import { fold, linesOf, squeeze, unique } from "modules/fetch/readers/text"

/*
 * Celcat writes six labelled lines, and a title that is only their sum:
 * "TD - Room - Subject - Group". The title is built again from the lines.
 */

const FIELD = /^(Catégorie|Salle|Matière|Groupe|Personnel) ?:(.*)$/
const REMARKS = /^Remarques ?:/

/** "l?informatique" and \"projet\": two characters that Celcat breaks. */
const repair = (text: string) =>
  text
    .replace(/\\+"/g, '"')
    .replace(
      /(^|[\s("'])([dlnscjmt]|qu|jusqu|lorsqu|aujourd)\?(?=[a-zà-ÿ])/gi,
      "$1$2'",
    )

/** "Bât J _ Groupe 2": Celcat has no other dash. A link keeps its own. */
const withoutUnderscores = (text: string) =>
  text.includes("http")
    ? text
    : text.replace(/ _ ?|_ /g, " - ").replace(/_/g, " ")

const readFields = (description: string) => {
  const lines = repair(description).split("\n")
  const start = lines.findIndex((line) => REMARKS.test(line))
  const fields = new Map<string, string>()
  for (const line of start < 0 ? lines : lines.slice(0, start)) {
    const field = FIELD.exec(line)
    if (field) fields.set(field[1], squeeze(field[2]))
  }
  const remarks = start < 0 ? "" : lines.slice(start).join("\n")
  return {
    category: fields.get("Catégorie") ?? "",
    subject: withoutUnderscores(fields.get("Matière") ?? "").replace(
      / \*(?=,|$)/g,
      "",
    ),
    group: fields.get("Groupe") ?? "",
    staff: fields.get("Personnel") ?? "",
    remarks: linesOf(remarks.replace(REMARKS, "")).map(withoutUnderscores),
  }
}

// "Licence 1 Sciences, technologies" is one group: a new one starts with a
// capital or a digit.
const readGroups = (group: string) => group.split(/,\s*(?=[^a-zà-ÿ\s])/)

const NO_ROOM = /^(?:pas de salle|sans salle)/

const cleanRoom = (room: string) =>
  squeeze(
    room
      .replace(/\s*\(\d+(?:\s*\+\s*\d+)?(?: (?:postes|places|pl))?\)/g, " ")
      .replace(/[\s-]*- ?équipée?s?(?![a-zà-ÿ]).*$/i, "")
      .replace(/(?:\s*-\s*réunion)?\s*-\s*vision\/video-proj$/i, "")
      .replace(/\s*-\s*(?:interactive|collaborative)\b.*$/i, "")
      .replace(/\s*-?\s*\b\d+ (?:places|postes)\b/gi, " ")
      .replace(/_/g, " "),
  ).replace(/(?:^[\s-]+|[\s-]+$)/g, "")

const readRooms = (location: string) => {
  const rooms = location.split(/, (?=\S)/)
  return {
    location: rooms
      .filter((room) => !NO_ROOM.test(fold(room)))
      .map(cleanRoom)
      .filter(Boolean)
      .join(", "),
    notes: rooms.some((room) => NO_ROOM.test(fold(room)))
      ? ["Pas de salle disponible"]
      : [],
  }
}

// What the planners tell each other: the seats, a room to find, a clash with
// another class. "PDS" is "pas de salle".
const SEATS = /\(?(?:\b\d{1,3} ?[-+] ?)?\b\d{2,3} ?pl\b\)?/gi
const HEADCOUNT = /\beffectifs? ?:? ?\d+\b(?: [-/] )?/gi
const DOUBLE_BOOKED = /(?:^|[\s-]+)d(?:ou)?b?le edt\b.*$/i
const NO_ROOM_YET = /\bpds\b/i
const WEEKS = /\bs\.? ?\d(?:\d|et\b|[\s.,+-])*/gi
const PLANNING =
  /^(?:pas de salle\b(?: \(|.*\bs(?:emaines? ?)?\d)|cgs \d+ places|indispo creneau|besoin (?:de |d'une )?(?:\d |grande )*salles?\b|salles informatiques obligatoires|(?:faux )?conflit\b|ok avec \w+$|\w+ ok$|(?:dllh|amer|mrgt|geap)$)/

const cleanRemark = (line: string) => {
  if (PLANNING.test(fold(line))) return ""
  const short = line
    .replace(SEATS, " ")
    .replace(HEADCOUNT, " ")
    .replace(DOUBLE_BOOKED, "")
  const rest = NO_ROOM_YET.test(short)
    ? short
        .replace(NO_ROOM_YET, " ")
        .replace(/\(\d+(?:-\d+)?\)/g, " ")
        .replace(WEEKS, " ")
        .replace(/\b(?:conflit|capacité) .*$/i, "")
        .replace(/^\s*amphi(?: \d+)?\s*$/i, "")
    : short
  return rest === line ? line : squeeze(rest).replace(/^[-+/ ]+|[-+/ ]+$/g, "")
}

// The whole line, or it is the name of a topic: "Examen de l'appareil
// locomoteur" is a class of medicine.
const EXAM_REMARK =
  /^(?:examen|(?:examen )?cc(?: ?p?\d+)?(?: commun)?|controle continu|evaluation|partiel)[ .!]*$/
const CANCELED_REMARK =
  /^\W*(?:(?:cours|td|tp|cm|reunion|seance) )?annulee?s?\b(?!.*\b(?:remplac|sauf))/

const isExamRemark = (line: string) => EXAM_REMARK.test(fold(line))
const isCanceledRemark = (line: string) => CANCELED_REMARK.test(fold(line))

const NOT_A_TITLE =
  /^(?:groupes?|grp?|recup\w*|report\w*|[lm][123]|uniquement|rattrapage|duree|salles?|amphi|attention|cours|td|tp|cm|item|partie|semaine|session|tuteur|lieu|indispo|noms|presence|obligatoire|en visio|avec|pas de|sans|voir|annule|de \d)\b|^\W|^\d|\b(?:pl|places)\b/

const isTitle = (line: string) =>
  line.length > 3 &&
  line.length <= 80 &&
  !NOT_A_TITLE.test(fold(line)) &&
  !(isStaffName(line) && /[a-zà-ÿ]/.test(line))

const withoutType = (line: string) =>
  line.replace(/^(?:CM|TD|TP) (?=\S{4})/, "")

/** "TD annulé (abs)": the reason is not for the students. */
const withoutMark = (detail: string | null) =>
  detail && squeeze(detail.replace(/\((?:abs|récup)\)/gi, " "))

/** Without a subject, the first remark names the class: "Tutorat : Anatomie". */
const readTitle = (subject: string, category: string, remarks: string[]) => {
  if (subject) return { title: subject, remarks }
  const { type, detail: whole } = readCategory(category)
  const detail = withoutMark(whole)
  const [line = "", ...others] = remarks
  const first = withoutType(line)
  if (!isTitle(first))
    return { title: withoutMark(category) || "Cours", remarks }
  const name = first.replace(/[\s,;:-]+$/, "")
  const isNamed =
    type !== EventType.CLASS ||
    detail === null ||
    fold(first).includes(fold(detail).slice(0, 5))
  return { title: isNamed ? name : `${detail} : ${name}`, remarks: others }
}

const isRemote = (location: string, remarks: string[]) =>
  /\bteams\b/i.test(location) ||
  remarks.some((line) =>
    /^(?:(?:cours|cm|td) )?(?:en )?(?:distanciel|visio(?:conference)?)\b(?!.*presentiel)/.test(
      fold(line),
    ),
  )

// Every group and every room of the faculty.
const NO_CLASS = /^(?:ferie|conges?|vacances|interruption|fermeture)/
const SAYS_MAKE_UP = /recup|rattrap|report/
// "Tiers temps : DUPONT Marie": one student.
const isAboutOneStudent = (line: string) =>
  /tiers[ -]?temps|1\/3 temps/i.test(line) &&
  line.split(/[:,;()]/).some((part) => isStaffName(squeeze(part)))

const hoursOf = (event: FetcherCalendarEvent) =>
  (event.end.getTime() - event.start.getTime()) / 3_600_000

// Without a course, a whole day is a period of exams.
const isRealTest = (subject: string, event: FetcherCalendarEvent) =>
  (subject !== "" && !fold(subject).startsWith("periode d'examens")) ||
  hoursOf(event) <= 6

/** "CC P9", when the category and the name of the course say the same. */
const isSameTest = (line: string, detail: string | null, subject: string) => {
  const test = /^cc(?: ?(p\d+))?$/.exec(fold(line))
  return (
    test !== null &&
    fold(detail ?? "") === "controle continu" &&
    (!test[1] || fold(subject).endsWith(` ${test[1]}`))
  )
}

// "ESTHUA - Pôle formation 12" runs the class: it is not a person.
const readTrainingBody = (staff: string) =>
  staff
    .split(",")
    .map(squeeze)
    .filter((name) => /\bpole formation\b/.test(fold(name)))

const read = (event: FetcherCalendarEvent): Reading => {
  const fields = readFields(event.description)
  const category = readCategory(fields.category)
  const rooms = readRooms(event.location)
  const isHoliday = NO_CLASS.test(fold(fields.category))
  const { title, remarks } = readTitle(
    fields.subject,
    fields.category,
    fields.remarks.map(cleanRemark).filter(Boolean),
  )
  const isExam =
    category.type === EventType.EXAM
      ? isRealTest(fields.subject, event)
      : category.type !== EventType.CLASS && fields.remarks.some(isExamRemark)
  const isMakeUp =
    /recup/.test(fold(fields.category)) &&
    !SAYS_MAKE_UP.test(fold(fields.remarks.join(" ")))
  const isAway =
    category.labels.includes("À distance") ||
    isRemote(event.location, fields.remarks)
  const detail = withoutMark(category.detail)
  const isDetailUseful =
    detail && detail !== title && !title.startsWith(`${detail} :`)

  return {
    title,
    location: isHoliday ? "" : rooms.location,
    teachers: readStaff(
      fields.staff.replace(/\bESTHUA - (?=[A-Z]{2})/g, ""),
      /\s*,\s*/,
    ),
    type: isExam
      ? EventType.EXAM
      : category.type === EventType.EXAM
        ? EventType.CLASS
        : category.type,
    labels: unique([
      ...category.labels,
      ...(isAway ? ["À distance" as const] : []),
    ]),
    groups: isHoliday ? [] : readGroups(fields.group),
    canceled: category.canceled || fields.remarks.some(isCanceledRemark),
    notes: [
      ...(isDetailUseful && !/^(?:CM|TD|TP)$/.test(detail) ? [detail] : []),
      ...(isMakeUp ? ["Séance de récupération"] : []),
      ...(isAway ? [] : rooms.notes),
      ...readTrainingBody(fields.staff),
      ...remarks.filter(
        (line) =>
          !isAboutOneStudent(line) && !isSameTest(line, detail, fields.subject),
      ),
    ],
  }
}

export const univangersReader: SchoolReader = (event) =>
  FIELD.test(event.description.split("\n")[0]) ? read(event) : {}
