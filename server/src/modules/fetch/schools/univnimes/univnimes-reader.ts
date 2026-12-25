import { EventType } from "modules/fetch/models/event.model"
import { hyperplanningReader } from "modules/fetch/readers/hyperplanning"
import { SchoolReader } from "modules/fetch/readers/school-reader"
import { fold, squeeze } from "modules/fetch/readers/text"

/*
 * Hyperplanning cuts the name of a course after 30 letters. Nîmes repeats the
 * course in the groups, with its whole name:
 *
 *   Matière : CHIMIE GENERALE ET INORGANIQU
 *   TD : CM : CHIMIE GENERALE ET INORGANIQUE
 *
 * The other groups are "TD GR 1". The kind is always the one of the class.
 */

const GROUPS_FIELD = /^TD ?: ?(.+)$/m
const COURSE = /^(CM|TD|TP) : (.+?)(?: - (?:CM|TD|TP))?$/
const KIND = /^(CM|TD|TP)(?= |$)/
const TYPES = new Map([
  ["CM", EventType.CM],
  ["TD", EventType.TD],
  ["TP", EventType.TP],
])
// "Ouverture des sujets Madame Dupont": who opens the papers of an exam.
const STAFF_MEMO = /^ouverture des sujets\b/i
const THIRD_TIME = "tiers temps"

export const univnimesReader: SchoolReader = (event) => {
  const sheet = hyperplanningReader(event)
  const reading = {
    ...sheet,
    notes: sheet.notes?.filter((note) => !STAFF_MEMO.test(note)),
  }
  const field = GROUPS_FIELD.exec(event.description)?.[1]
  if (reading.title === undefined || field === undefined) return reading

  const entries = field.split(", ").map(squeeze)
  const title = fold(reading.title)
  const isLonger = (name: string) =>
    title === THIRD_TIME ||
    (name.length > title.length && fold(name).startsWith(title))
  const names = entries.flatMap((entry) => COURSE.exec(entry)?.[2] ?? [])
  const isSame = (name: string) =>
    isLonger(name) || title.startsWith(fold(name))

  const kinds = new Set(entries.map((entry) => KIND.exec(entry)?.[1]))
  const [kind] = kinds
  const isPlain =
    (reading.type ?? EventType.CLASS) === EventType.CLASS &&
    (reading.labels ?? []).every((label) => label === "Rattrapage")
  const isKnown =
    isPlain && kinds.size === 1 && !/^Type ?:/m.test(event.description)
  const groups = reading.groups?.filter((group) => !COURSE.test(group))
  return {
    ...reading,
    title: names.find(isLonger) ?? reading.title,
    type: (isKnown && kind && TYPES.get(kind)) || reading.type,
    groups,
    // A class that two courses share.
    notes: reading.notes && [
      ...reading.notes,
      ...names.filter((name) => !isSame(name)),
    ],
  }
}
