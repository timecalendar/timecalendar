import { hyperplanningAnyCourseReader } from "modules/fetch/readers/hyperplanning"
import { SchoolReader } from "modules/fetch/readers/school-reader"

/** "ANY_MBW_M1_MDP-MQO": several classes together, which the sheet lists. */
const REGROUPING = /^[A-Z]{3}_\S+$/

/** "MBA 1 Suivi Marie": the student who is followed on that hour. */
const FOLLOWED_STUDENT = /(?<= Suivi) \p{Lu}\p{Ll}+(?:-\p{Lu}\p{Ll}+)?$/u

/** "17 SALLES A PREVOIR": for the planners. */
const ROOMS_TO_BOOK = /^\d+ salles? [aà] pr[ée]voir$/i

/** "Cours" is the type of any class, English included. */
export const ipacReader: SchoolReader = (event) => {
  const reading = hyperplanningAnyCourseReader(event)
  const groups = reading.groups?.map((group) =>
    group.replace(FOLLOWED_STUDENT, ""),
  )
  const named = groups?.filter((group) => !REGROUPING.test(group))
  return {
    ...reading,
    groups: named?.length ? named : groups,
    notes: reading.notes?.filter((note) => !ROOMS_TO_BOOK.test(note)),
  }
}
