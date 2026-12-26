import { EventType } from "modules/fetch/models/event.model"
import { SchoolReader } from "modules/fetch/readers/school-reader"
import { fold, linesOf, squeeze } from "modules/fetch/readers/text"

const TYPES: Record<string, EventType> = {
  CM: EventType.CM,
  TD: EventType.TD,
  TP: EventType.TP,
  Projet: EventType.PROJECT,
  "Eval Formative": EventType.EXAM,
}
/** Categories that say nothing to a student. */
const NOISE = /^(?:\d{10,}|Evenement(?:_etudiant)?)$/

/** "TD A Algèbre I2MAAL10", "TD6 A Signal": kind, half of the class, course. */
const KIND_FIRST = /^(CM|TD|TP)(\d{0,2})(?: ([A-D]\d?))? (?=\p{Lu}[\p{L}'’]+)/u
const COURSE_CODE = / I\d[A-Z]{4,}\d{2}(?= |$)/
const KIND_LAST = / - (CM|TD|TP|PROJET)(\d{0,2})$/
/** "TP vibrations", "RSE TD A": they give the kind, but stay in the title. */
const KIND_KEPT =
  /^(TD|TP) (?!de |d['’]|du |des )|^(?!pr[ée]sentation).* (TD|TP) ?(?:G?\d|[A-D](?: et [A-D])?)$/i
// "Evaluation de performances" is a course, "Placement test" is not graded.
const EXAM =
  /^(?:examens?|exam|partiels?|ds|qcm|cc\d?|test|evaluation(?! d(?:es?|u)? | d['’]))(?![a-z])|\beval$/
/** "1/3 temps Exam Graphes", "Tiers-temps (25 min)", "Examen Signal - TT" */
const EXTRA_TIME = /^(?:1\/3|tiers)[ -]temps(?![a-z])| - TT$/i
/** A teacher that the title marks: "(visio Marie DUPONT)", "M. DUPONT". */
const VISIO_TEACHER = / \(visio (\p{Lu}\p{Ll}+ \p{Lu}{3,})\)$/u
const LAST_TEACHER = / (\p{Lu}\. \p{Lu}{3,})$/u

/** Seats and computers: "GM 116 (B11) 52 Pl 8 Pc", "GM 218 (VP-TB-TN) 30". */
const readRoom = (room: string): string =>
  squeeze(
    room
      .replace(/ (?:\d+|X) ?Pl\b/, "")
      .replace(/ (?:\d+|X) Pc\b/, "")
      .replace(/(\)) (?:\d+|X)$/, "$1")
      .replace(/ \(VP[A-Z-]*\)$/, "")
      .replace(/(\S)\(B(\d+)\)/, "$1 (B$2)"),
  )

export const insatoulouseReader: SchoolReader = ({
  title,
  location,
  description,
}) => {
  const lines = linesOf(description).filter((line) => !NOISE.test(line))
  const category = lines.find((line) => TYPES[line] !== undefined) ?? ""
  const first = KIND_FIRST.exec(title)
  const withoutKind = title.replace(KIND_FIRST, "")
  const last = KIND_LAST.exec(withoutKind)
  const course = withoutKind.replace(KIND_LAST, "").replace(COURSE_CODE, "")
  const [, starts, ends] = KIND_KEPT.exec(title) ?? []
  const kind = first?.[1] ?? last?.[1] ?? starts ?? ends ?? ""
  const visio = VISIO_TEACHER.exec(course)?.[1]
  const teacher = visio ?? LAST_TEACHER.exec(course)?.[1]
  const isExtraTime = EXTRA_TIME.test(title)
  const isExam = isExtraTime || EXAM.test(fold(course))
  const type = TYPES[category] ?? TYPES[kind] ?? EventType.CLASS
  const number = first?.[2] || last?.[2]

  return {
    title: teacher
      ? course.replace(VISIO_TEACHER, "").replace(LAST_TEACHER, "")
      : course,
    location: location.split(",").map(readRoom).filter(Boolean).join(", "),
    teachers: teacher ? [teacher] : [],
    type: isExam ? EventType.EXAM : type,
    labels: [
      ...(/\bautonomie\b/.test(fold(title)) ? ["En autonomie" as const] : []),
      ...(visio || /\bdistanciel\b/.test(title) ? ["À distance" as const] : []),
      ...(isExtraTime ? ["Tiers temps" as const] : []),
      ...(/^soutenance/i.test(course) ? ["Soutenance" as const] : []),
    ],
    groups: first?.[3] ? [`${first[1]} ${first[3]}`] : [],
    notes: [
      ...(number && kind !== "PROJET" ? [`${kind} ${number}`] : []),
      ...(category === "Eval Formative" ? ["Évaluation formative"] : []),
      ...lines.filter((line) => line !== category),
    ],
  }
}
