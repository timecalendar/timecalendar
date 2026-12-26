import { hyperplanningReader } from "modules/fetch/readers/hyperplanning"
import { SchoolReader } from "modules/fetch/readers/school-reader"

/** "EC" is the unit of the programme, as in "EC Droit S7 (app)". */
const UNIT = /^EC (?=\p{Lu})/u
/** The groups say it already. Often cut: "(ap", "(". */
const APPRENTICES = / \((?:app?|a)?\)?$/

export const eniseReader: SchoolReader = (event) => {
  const reading = hyperplanningReader(event)
  const title = reading.title?.replace(UNIT, "").replace(APPRENTICES, "")
  return title ? { ...reading, title } : reading
}
