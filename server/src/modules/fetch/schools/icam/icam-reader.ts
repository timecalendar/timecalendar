import { hyperplanningAnyCourseReader } from "modules/fetch/readers/hyperplanning"
import { SchoolReader } from "modules/fetch/readers/school-reader"
import { squeeze } from "modules/fetch/readers/text"

/*
 * The name of a course starts with the place that it has in the programme:
 * "MIS ECO - Mission écologie", "I4.8 HUM - Ethique", "STR-S7 - EC07-SNI-Autom".
 * "Cours" is the type of any class.
 */

const PLACE =
  /^(?:STR-S\d - (EC\d\d)-SNI-|(?:STR-Evenement|MIS ECO|MOD THEM(?: [AI]\d\.\d)?|BVS|LOGF|HUM|[AI]\d\.\d(?: ?-? ?[A-Z]{2,3})?) [-–] )(?=.{3})/
/** "A9" alone is the year of the class. */
const YEAR = /^[AI]\d$/
/** "GPS-A9 G2 Marie DUPONT": the group, then its teacher. */
const TEACHER_OF_GROUP = /( G\d) \p{Lu}\p{Ll}+ \p{Lu}{3,}$/u
const LANGUAGES = /^LV - /
/** "AA-MME-C01-CFA2-03": the number of a skill, often several in a row. */
const SKILL = /\bAA-[A-Z]{2,4}-C\d+-CFA\d+-\d+\b/g

export const icamReader: SchoolReader = (event) => {
  const reading = hyperplanningAnyCourseReader(event)
  if (reading.title === undefined) return reading
  const unit = PLACE.exec(reading.title)?.[1]
  return {
    ...reading,
    title: reading.title
      .replace(PLACE, "")
      .replace(LANGUAGES, "Langue vivante - "),
    groups: reading.teachers?.length
      ? reading.groups?.map((group) => group.replace(TEACHER_OF_GROUP, "$1"))
      : reading.groups,
    notes: [
      ...(reading.notes ?? [])
        .filter((note) => !YEAR.test(note))
        .map((note) => squeeze(note.replace(SKILL, "").replace(PLACE, ""))),
      unit ? `Code : ${unit}` : "",
    ].filter(Boolean),
  }
}
