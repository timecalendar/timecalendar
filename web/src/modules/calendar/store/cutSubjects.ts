import { cutKeyOf, subjectKeyOf } from "../business/longTitles"
import type { SubjectRow, TimetableRow } from "./workspaceRows"

// The subjects saved by the versions before under a title cut at 300
// characters. Each one is copied to every whole title that it stood for, once a
// timetable shows that title, even one that a full storage did not save. The row
// under the cut title stays: a timetable that was not refreshed since still
// shows cut titles, and a title can come back later.

/** The long titles of `timetables`, each with the key that it had once cut. */
export function longTitlesOf(
  timetables: readonly Pick<TimetableRow, "events">[],
): Map<string, string> {
  const longTitles = new Map<string, string>()
  for (const { events } of timetables)
    for (const { title } of events) {
      const cutKey = cutKeyOf(title)
      if (cutKey) longTitles.set(title.trim(), cutKey)
    }
  return longTitles
}

/** Spares a read of the timetables: every cut title ends this way. */
export const canBeCut = (key: string) => key.endsWith("…")

/**
 * What the long titles of `timetables` take from the subjects saved under their
 * cut title: the rows to add, and those to complete. What a student set or
 * cleared on the whole title stays. `readSubjects` is not called without a long
 * title.
 */
export async function copyCutSubjects(
  timetables: readonly Pick<TimetableRow, "events">[],
  readSubjects: () => Promise<readonly SubjectRow[]>,
): Promise<SubjectRow[]> {
  const longTitles = longTitlesOf(timetables)
  if (longTitles.size === 0) return []
  const saved = new Map((await readSubjects()).map((row) => [row.key, row]))
  const copies = new Map<string, SubjectRow>()
  for (const [rawTitle, cutKey] of longTitles) {
    const cut = saved.get(cutKey)
    const key = subjectKeyOf(rawTitle)
    if (cut && !copies.has(key))
      copies.set(key, { ...cut, rawTitle, ...saved.get(key), key })
  }
  return [...copies.values()]
}

/** The subjects of the whole titles that `key`, once cut, stood for. */
export const copiesOf = (subjects: readonly SubjectRow[], key: string) =>
  subjects.filter((row) => row.rawTitle && cutKeyOf(row.rawTitle) === key)
