import { EventType } from "modules/fetch/models/event.model"
import { ReadingLabel } from "modules/fetch/readers/school-reader"
import { CAPITALS, fold, SMALLS, squeeze } from "modules/fetch/readers/text"

/*
 * Celcat prints a category, "TD (récup)" or "Examen", and the staff in fields of
 * their own. Each school has its own list of categories, in the same words.
 */

export interface CategoryReading {
  type: EventType
  labels: ReadingLabel[]
  canceled: boolean
  /** The category itself, when it says more than the type and the labels. */
  detail: string | null
}

const NOT_AN_EXAM =
  /consultation|preparation|(?<!p)revision|correction|devoir|surveillance|inscription/
const EXAM =
  /\b(?:examens?|partiels?|contr.{1,2}les?|interrogations?|cc|ct|ds)\b/
// A defence is not a test that the whole class sits.
const DEFENCE = /\bsoutenances?\b/
const PROJECT = /\b(?:projets?|saes?)\b/
const TP = /\btps?\b/
const TD = /\btds?\b/
const LECTURE = /\bcm\b|^cours\b(?! de soutien)/
const MIXED = /\b(?:cm|cours) ?[/-]? ?td\b/
const REMOTE = /a distance|distanciel|^visio/
const ALONE = /travail libre|autonomie/

// What the type and the labels already say.
const SAID =
  /\b(?:cm|td|tp|cours|magistral|examens?|projets?|saes?|soutenances?|lv|a|en|distance|distanciel|visio|travail|libre|autonomie|rattrapage|annule[es]*|annulation|abs)\b/g

const typeOf = (text: string): EventType => {
  if (NOT_AN_EXAM.test(text)) return EventType.CLASS
  if (EXAM.test(text)) return EventType.EXAM
  if (DEFENCE.test(text)) return EventType.CLASS
  if (PROJECT.test(text)) return EventType.PROJECT
  if (MIXED.test(text)) return EventType.CLASS
  if (TP.test(text)) return EventType.TP
  if (TD.test(text)) return EventType.TD
  return LECTURE.test(text) ? EventType.CM : EventType.CLASS
}

export const readCategory = (category: string): CategoryReading => {
  const text = squeeze(fold(category).replace(/_/g, " "))
  const type = typeOf(text)
  const isExam = type === EventType.EXAM
  const labels: ReadingLabel[] = [
    ...(MIXED.test(text) ? ["CM-TD" as const] : []),
    ...(REMOTE.test(text) ? ["À distance" as const] : []),
    ...(ALONE.test(text) ? ["En autonomie" as const] : []),
    ...(DEFENCE.test(text) ? ["Soutenance" as const] : []),
    ...(isExam && /\boral/.test(text) ? ["Oral" as const] : []),
    ...(/\brattrapage/.test(text) ? ["Rattrapage" as const] : []),
  ]
  const isAllSaid = !/[a-z\ufffd?]{2}/.test(text.replace(SAID, " "))
  return {
    type,
    labels,
    canceled: /\bannul/.test(text),
    detail: isAllSaid ? null : squeeze(category),
  }
}

// \uFFFD: an accent that the school broke.
const NAME_WORD = new RegExp(
  `^(?:[dl]['’])?[${CAPITALS}][${CAPITALS}${SMALLS}\uFFFD'’.-]*$`,
)
const PARTICLE = /^(?:de|du|des|la|le|van|von|der|den|da|dos|di|del|el|al|y)$/
const CAPITAL_WORD = new RegExp(
  `^(?:[dl]['’])?[${CAPITALS}](?:[${CAPITALS}'’.-]*[${CAPITALS}'’.])$`,
)
const NOBODY =
  /\b(?:x+|xx.*|ater|vacataires?|intervenants?.*|exterieurs?|enseignants?|personnels?|formation|pole|autonom.*|cours|groupe|amphi|promo|td|tp|cm|fp|inconnu|scolarite|ecole|departement|service|a definir)\b/

/**
 * A name in a field that only holds staff: "DUPONT Jean", "DE LA TOUR Anne".
 * The field also holds "Intervenant 4" or "X-VACATAIRE".
 */
export const isStaffName = (name: string): boolean => {
  if (name.length > 60 || NOBODY.test(fold(name))) return false
  const words = name.split(" ")
  const first = words.find((word) => !PARTICLE.test(word))
  return (
    words.length > 1 &&
    first !== undefined &&
    CAPITAL_WORD.test(first) &&
    words.every((word) => NAME_WORD.test(word) || PARTICLE.test(word))
  )
}

/** The people of a staff field, without the notes in brackets. */
export const readStaff = (field: string, separator: RegExp): string[] =>
  field
    .split(separator)
    .map((name) => squeeze(name.replace(/\([^)]*\)/g, " ")))
    .filter(isStaffName)
