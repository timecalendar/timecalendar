import { EventType } from "modules/fetch/models/event.model"
import { isStaffName } from "modules/fetch/readers/celcat"
import { ReadingLabel, SchoolReader } from "modules/fetch/readers/school-reader"
import { fold, linesOf, squeeze, unique } from "modules/fetch/readers/text"

/*
 * Celcat. Title: "Chimie (CHIM0001-A-a); a remark; Travaux pratiques". The
 * description: "DUPONT Marie (u123456); MARTIN Paul (u234567)", then the codes
 * of the courses, with the group after "_", then remarks.
 */

const COURSE = /^(.+) \(([A-Z]{4}\d{4})-[A-Z]-[a-z]\)$/
const STAFF = /^(.+?) ?\([a-z]\d{5,7}\)$/
const COURSE_CODE =
  /^[A-Z]{4}\d{4}(?:-[A-Z]-[a-z]|(?:-\d)?(?:-[A-Z])?)(?:_(.+))?$/
// "MBMEDE009901-START": a year of a degree, for the planners.
const DEGREE_CODE = /^[A-Z]{6}\d{6}(?:-[A-Z]+)?$/
const GROUP_SET = /^V-\S+ /
const LANGUAGE_CODE = /^[A-Z]{4}\d{4}-[A-Z]-[a-z]-/

const CANCELED = /^activite annulee$/
const EXAM = /^(?:examen (?:ecrit|oral|pratique)|interrogation)/
const TP = /^travaux pratiques|^tp en ligne/
const TD = /^repetitions?\b|^travaux diriges/
const LECTURE = /^cours(?: en ligne)?$/
const OTHER =
  /^(?:seminaires?|soutien a la reussite|remediation|questions\/reponses|parrainage|divers|conference|reunion|stage|excursion|visite|projets?|presentation|defense|permanence|accueil|evenement|atelier|laboratoire|clinique|proclamation|seance information)(?:\b|$)/

const TEST = /^(?:interro|interrogation|examen)s?\b/
const NOT_A_TEST = /formatif|correction|consultation|(?<!p)revision/

const TEST_WORDS = ["interro", "interrogation", "examen"]

const GROUP_REMARK = /^Groupe? ?\d+$/
const PLANNER =
  /attendre choix|trop petit|capacite ?\?|rien de libre|^pas d.amphi|^demander local/

// "modif horaire", also "modif horiare", "MODIF HORAI".
const CHANGED_TIME = /^ ?modif hor\p{L}*/iu

interface Category {
  type?: EventType
  labels: ReadingLabel[]
  canceled: boolean
  /** Whether the type says all that the category says. */
  isSaid: boolean
}

const readCategory = (part: string): Category | null => {
  const text = fold(part)
  const labels: ReadingLabel[] = []
  if (text.endsWith(" en ligne")) labels.push("À distance")
  if (CANCELED.test(text)) return { labels, canceled: true, isSaid: true }
  if (EXAM.test(text)) {
    if (/ oral\b/.test(text)) labels.push("Oral")
    const isSaid = !/pratique/.test(text)
    return { type: EventType.EXAM, labels, canceled: false, isSaid }
  }
  const type = TP.test(text)
    ? EventType.TP
    : TD.test(text)
      ? EventType.TD
      : LECTURE.test(text)
        ? EventType.CM
        : undefined
  if (!type && !OTHER.test(text)) return null
  return { type, labels, canceled: false, isSaid: !!type || text === "divers" }
}

/**
 * Celcat cuts long lines in the middle of a letter with an accent, which gives
 * two broken signs. The letter is lost: it is é nearly always, à when alone.
 */
const repair = (text: string) =>
  text
    .replace(/(^|[ '’])\uFFFD\uFFFD(?= )/g, "$1à")
    .replace(/\uFFFD\uFFFD/g, "é")

const withoutPlanner = (remark: string) =>
  remark
    .split(" / ")
    .filter((part) => !PLANNER.test(fold(part.trim())))
    .map((part) => part.replace(CHANGED_TIME, "Horaire modifié"))
    .join(" / ")

const words = (text: string) =>
  fold(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 || /\d/.test(word))

export const univliegeReader: SchoolReader = (event) => {
  const parts = repair(event.title)
    .split(/; (?=\S)| ; /)
    .map(squeeze)
    .filter(Boolean)
  const isCut = /\.{3}$/.test(event.title)
  const category =
    parts.length > 1 ? readCategory(parts[parts.length - 1]) : null
  const categoryName = category ? parts.pop() : undefined

  const courses: string[] = []
  const codes: string[] = []
  const remarks: string[] = []
  for (const part of parts) {
    const course = COURSE.exec(part)
    if (course) {
      courses.push(course[1])
      codes.push(course[2])
    } else remarks.push(part)
  }
  // The end of a title that was cut is half a course or half a remark.
  if (isCut && courses.length > 0) remarks.pop()
  const names = unique(courses)
  if (names.length === 0) names.push(...remarks.splice(0))

  const teachers: string[] = []
  const groups: string[] = []
  const notes: string[] = []
  for (const remark of remarks.map(withoutPlanner)) {
    if (GROUP_REMARK.test(remark)) groups.push(remark)
    else notes.push(remark)
  }
  for (const line of linesOf(repair(event.description))) {
    for (const item of line.split(/; ?/)) {
      if (!item || DEGREE_CODE.test(item)) continue
      const staff = STAFF.exec(item)
      const code = COURSE_CODE.exec(item)
      if (staff) {
        if (isStaffName(staff[1])) teachers.push(staff[1])
      } else if (code) {
        if (code[1])
          groups.push(code[1].replace(GROUP_SET, "").replace(LANGUAGE_CODE, ""))
      } else notes.push(item)
    }
  }

  const isTest = remarks.some((remark) => {
    const text = fold(remark)
    return TEST.test(text) && !NOT_A_TEST.test(text)
  })
  // "Examen écrit en ligne" in a room, "en présentiel et sur PC".
  const isOnSite =
    event.location.trim() !== "" ||
    remarks.some((remark) => /\ben presentiel\b/.test(fold(remark)))
  const labels = (category?.labels ?? []).filter(
    (label) => label !== "À distance" || !isOnSite,
  )
  const isCategoryRepeated =
    categoryName !== undefined &&
    remarks.some((remark) =>
      words(categoryName).every((word) => words(remark).includes(word)),
    )
  const title = names.join("; ")
  const known = new Set([
    ...words([title, ...codes].join(" ")),
    "cours",
    ...(isTest || category?.type === EventType.EXAM ? TEST_WORDS : []),
  ])
  const saysMore = (note: string) => {
    const own = words(note)
    return own.length === 0 || own.some((word) => !known.has(word))
  }
  return {
    title,
    location: event.location.split(/; ?/).filter(Boolean).join(", "),
    teachers,
    type: isTest && !category?.canceled ? EventType.EXAM : category?.type,
    labels,
    groups,
    ...(category?.canceled ? { canceled: true } : {}),
    notes: [
      ...(categoryName && !category?.isSaid && !isCategoryRepeated
        ? [categoryName]
        : []),
      ...unique(
        notes.map((note) => note.split(" / ").filter(saysMore).join(" / ")),
      ).filter(Boolean),
      ...(codes.length > 0 ? [`Code : ${unique(codes).join(", ")}`] : []),
    ],
  }
}
