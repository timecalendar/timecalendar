import type { ClassMarkRecord } from "@timecalendar/client-core/classes"

/** What the student hid, in the shape every filter reads. */
export interface HiddenEventsSet {
  /** Ids of the classes of today that are hidden. */
  uidHiddenEvents: string[]
  /** Titles of today whose subject is hidden, as the school writes them. */
  namedHiddenEvents: string[]
}

export const emptyHiddenEvents = (): HiddenEventsSet => ({
  uidHiddenEvents: [],
  namedHiddenEvents: [],
})

/** A row of marks, with the plain id of its class when it was marked. */
export type MarkRecord = ClassMarkRecord & { classUid: string | null }

/** `null` takes the mark away. A field left out is not touched. */
export interface Marks {
  hidden?: true | null
  exam?: "forced" | "dismissed" | null
}
