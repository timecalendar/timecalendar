import { randomUUID } from "node:crypto"
import {
  type ClassCopy,
  getClassMarkKey,
} from "@timecalendar/client-core/classes"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import {
  type Edit,
  type FieldsByKind,
  getSubjectRecordId,
  type KindName,
} from "@timecalendar/client-core/sync"

/** An item that did not exist. */
export type Creation = Extract<Edit, { do: "create" }>

// What a student makes, for the phones: each function gives an edit to save.

const create = <K extends KindName>(
  kind: K,
  fields: Partial<FieldsByKind[K]>,
  record: string = randomUUID(),
): Creation => ({
  do: "create",
  kind,
  record,
  fields: fields as Creation["fields"],
})

/** A class of the school, as a phone keeps it. */
export const schoolClass = (title: string, start: string): ClassCopy => ({
  uid: `${title} ${start}`,
  title,
  titleKey: normalizeSubjectKey(title),
  start,
  end: null,
  location: "Salle 12",
  calendarId: null,
  hadTwin: false,
})

export const newTask = (
  text: string,
  owner: FieldsByKind["task"]["owner"],
): Creation => create("task", { owner, text, done: false, position: "V" })

export const newEvent = (title: string, startsAt: string): Creation =>
  create("personalEvent", {
    title,
    color: "#2563EB",
    time: {
      startsAt,
      endsAt: new Date(Date.parse(startsAt) + 3_600_000).toISOString(),
    },
  })

/** The colour, the name or the note that a student gives to a subject. */
export const styleSubject = (
  rawTitle: string,
  style: Partial<FieldsByKind["subject"]>,
): Creation =>
  create(
    "subject",
    { rawTitle, ...style },
    getSubjectRecordId(normalizeSubjectKey(rawTitle)) ?? undefined,
  )

export const markClass = (
  one: ClassCopy,
  mark: Omit<Partial<FieldsByKind["classMark"]>, "class">,
): Creation =>
  create(
    "classMark",
    { class: one, ...mark },
    getClassMarkKey(one) ?? undefined,
  )
