import type { TimetableClass } from "@timecalendar/client-core/classes"

/** The screens show the texts of the school without the spaces around them. */
const isSameText = (a?: string | null, b?: string | null) =>
  (a ?? "").trim() === (b ?? "").trim()

/**
 * The class of a list that the student picked, as the sheet showed it: the same title at the
 * same time, in the same place, or under the same id when only the room changed. A saved task
 * has to guess more (`findClass`). Here the student is there to pick again.
 */
export function findPickedClass<T extends TimetableClass>(
  picked: TimetableClass,
  classes: readonly T[],
): T | undefined {
  const start = Date.parse(picked.start)
  const same = classes.filter(
    (one) =>
      isSameText(one.title, picked.title) && Date.parse(one.start) === start,
  )
  const inPlace = same.filter((one) =>
    isSameText(one.location, picked.location),
  )
  const withId = (list: readonly T[]) =>
    list.find(({ uid }) => isSameText(uid, picked.uid))
  return withId(inPlace) ?? inPlace[0] ?? withId(same)
}
