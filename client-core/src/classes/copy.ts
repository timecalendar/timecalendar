import type { SubjectKey } from "../subjects"
import { readClassId, readInstant, repairText, writeInstant } from "./identity"
import { contentOf, type Timetable, type TimetableClass } from "./timetable"

/**
 * A class as it was when the student wrote on it, stored whole in one field and
 * never changed afterwards.
 */
export type ClassCopy = {
  uid: string
  title: string
  titleKey: SubjectKey
  /** UTC, to the second: "2026-12-15T08:00:00Z". */
  start: string
  /** For display only, null when the school gives none. */
  end: string | null
  location: string | null
  /** A hint: the calendar may have been replaced since. */
  calendarId: string | null
  /** Another class had the same title and start. */
  hadTwin: boolean
}

/** A class on a screen, which can be older than the timetable. */
export type ShownClass = TimetableClass & {
  end?: string | null | undefined
  /** As in a copy made when the screen opened it. */
  hadTwin?: boolean | undefined
}

/** A stored copy: an older one, or one from elsewhere, may lack fields. */
export type SavedClass = {
  [Field in keyof ClassCopy]?: ClassCopy[Field] | null | undefined
}

/**
 * The copy to store with an edit on `event`, a class of `timetable`. Null when
 * its id or its start cannot be used: nothing could find it again.
 */
export function copyClass(
  event: ShownClass,
  timetable: Timetable,
): ClassCopy | null {
  const uid = readClassId(event.uid)
  const start = readInstant(event.start)
  if (!uid || start === null) return null
  const titleKey = timetable.keyOf(event.title)
  const end = readInstant(event.end)
  const same = timetable.shelfOf().byContent.get(contentOf(titleKey, start))
  return {
    uid,
    title: repairText(event.title),
    titleKey,
    start: writeInstant(start),
    end: end === null ? null : writeInstant(end),
    location: repairText(event.location ?? "").trim() || null,
    calendarId: event.calendarId || null,
    // `null` stands for several classes.
    hadTwin:
      event.hadTwin ??
      (same === null || (same !== undefined && same.uid !== uid)),
  }
}
