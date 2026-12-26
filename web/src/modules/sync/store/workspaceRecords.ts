import type { ExamMark } from "@timecalendar/client-core/classes"
import type { SubjectKey } from "@timecalendar/client-core/subjects"
import {
  type CalendarOnServer,
  type ExamChoice,
  getSubjectRecordId,
  type Json,
  type KindName,
} from "@timecalendar/client-core/sync"
import { cutClassId } from "../../calendar/business/classId"
import { subjectKeyOf } from "../../calendar/business/longTitles"
import {
  CALENDAR_COLORS,
  DEFAULT_CALENDAR_NAME,
} from "../../calendar/store/workspaceDefaults"
import type {
  ItemTable,
  TaskRow,
  WorkspaceRows,
} from "../../calendar/store/workspaceRows"
import type { JsonFields, LocalPart, RecordRow } from "./accountRows"

// An item as the screens read and write it, and as the account keeps it. Only
// the names and the values that differ are listed here: every other field has
// the same name on both sides, so a new one needs nothing.

/** The fields of a row, those that changed or all of them. */
type Part = Record<string, unknown>

type Translation<T extends ItemTable> = {
  kind: KindName
  /** The id in the account of the row with this key. */
  recordOf: (key: string) => string
  toRow: (record: RecordRow) => WorkspaceRows[T]
  toAccount: (part: Part) => { fields: Part; local?: LocalPart }
  /** What a new record needs and that the row can lack. */
  required?: (key: string) => Part
  /** What a screen shows of a record that says nothing of it. */
  assumed?: Partial<WorkspaceRows[T]>
}

const EXAMS = { yes: "forced", no: "dismissed" } as const
const toMark = (exam: unknown) =>
  exam === "yes" || exam === "no" ? EXAMS[exam] : (exam as ExamMark | null)
const toChoice = (exam: unknown) =>
  exam === "forced" ? "yes" : exam === "dismissed" ? "no" : (exam as ExamChoice)

/** `fields` with one of them translated, when it is there. */
const translate = (
  fields: Part,
  name: string,
  to: (value: unknown) => unknown,
): Part => (name in fields ? { ...fields, [name]: to(fields[name]) } : fields)

const isPart = (value: unknown): value is Part =>
  typeof value === "object" && value !== null

/** The owner of a task. One of a newer version stays as it came. */
const toOwner = (owner: unknown) => {
  if (!isPart(owner)) return owner
  if (typeof owner.personalEvent === "string") return owner.personalEvent
  return owner.class ?? owner
}
const fromOwner = (owner: unknown) => {
  if (typeof owner === "string") return { personalEvent: owner }
  return isPart(owner) && "uid" in owner ? { class: owner } : owner
}

/** The time of an event, with the names of the other side. */
const renameTime =
  (from: [string, string], to: [string, string]) => (time: unknown) =>
    isPart(time) ? { [to[0]]: time[from[0]], [to[1]]: time[from[1]] } : time
const HERE: [string, string] = ["start", "end"]
const THERE: [string, string] = ["startsAt", "endsAt"]

const byItself = (id: string) => id

const NEW_TASK = { done: false, position: "" }

const TRANSLATIONS: { [T in ItemTable]: Translation<T> } = {
  calendars: {
    kind: "calendar",
    recordOf: byItself,
    toRow: ({ record, fields, calendar, local }) => {
      const position = local?.position ?? 0
      return {
        // First, so that nothing of a newer version hides what follows.
        ...(fields as object),
        id: record,
        token: calendar?.token ?? local?.token ?? "",
        name:
          ((fields.name ?? calendar?.name) as string) || DEFAULT_CALENDAR_NAME,
        color:
          (fields.color as string | null) ??
          CALENDAR_COLORS[position % CALENDAR_COLORS.length]!,
        visible: fields.visible !== false,
        position,
        schoolId: calendar?.schoolId ?? local?.schoolId ?? null,
        schoolName: calendar?.schoolName ?? local?.schoolName ?? null,
        ...(local?.lastSyncedAt && { lastSyncedAt: local.lastSyncedAt }),
        ...(local?.missingAt && { missingAt: local.missingAt }),
      }
    },
    toAccount: ({
      id: _,
      position,
      lastSyncedAt,
      missingAt,
      token,
      schoolId,
      schoolName,
      ...fields
    }) => ({
      fields,
      local: Object.fromEntries(
        Object.entries({
          position,
          lastSyncedAt,
          missingAt,
          token,
          schoolId,
          schoolName,
        }).filter(([, value]) => value !== undefined),
      ),
    }),
  },
  subjects: {
    kind: "subject",
    // A key is never blank: a blank title has no subject.
    recordOf: (key) => getSubjectRecordId(key as SubjectKey) ?? key,
    toRow: ({ record, fields, local }) => ({
      ...translate(fields, "exam", toMark),
      key:
        local?.key ??
        (typeof fields.rawTitle === "string"
          ? subjectKeyOf(fields.rawTitle)
          : record),
    }),
    toAccount: ({ key, ...fields }) => ({
      fields: translate(fields, "exam", toChoice),
      local: key ? { key: key as string } : {},
    }),
    // The versions before could mark a subject and not save its title.
    required: (key) => ({ rawTitle: key }),
  },
  classMarks: {
    kind: "classMark",
    recordOf: byItself,
    toRow: ({ record, fields, local }) => {
      const { uid } = (fields.class ?? {}) as { uid?: string }
      return {
        ...translate(fields, "exam", toMark),
        key: record,
        // Without one, no class can have it: the mark waits for its class.
        uid: local?.uid ?? (uid ? cutClassId(uid) : ""),
      }
    },
    toAccount: ({ key: _, uid, ...fields }) => ({
      fields: translate(fields, "exam", toChoice),
      local: uid ? { uid: uid as string } : {},
    }),
  },
  personalEvents: {
    kind: "personalEvent",
    recordOf: byItself,
    toRow: ({ record, fields }) => {
      const row = translate(fields, "time", renameTime(THERE, HERE))
      return {
        ...translate(row, "exam", toMark),
        id: record,
      } as WorkspaceRows["personalEvents"]
    },
    toAccount: ({ id: _, ...fields }) => ({
      fields: translate(
        translate(fields, "time", renameTime(HERE, THERE)),
        "exam",
        toChoice,
      ),
    }),
  },
  dateMarks: {
    kind: "dateMark",
    recordOf: byItself,
    toRow: ({ record, fields }) =>
      ({ ...(fields as object), id: record }) as WorkspaceRows["dateMarks"],
    toAccount: ({ id: _, ...fields }) => ({ fields }),
  },
  tasks: {
    kind: "task",
    recordOf: byItself,
    toRow: ({ record, fields }) =>
      ({
        ...NEW_TASK,
        ...translate(fields, "owner", toOwner),
        id: record,
      }) as TaskRow,
    toAccount: ({ id: _, ...fields }) => ({
      fields: translate(fields, "owner", fromOwner),
    }),
    assumed: NEW_TASK,
  },
}

export const translationOf = <T extends ItemTable>(table: T) =>
  TRANSLATIONS[table] as Translation<T>

/** What this row of a screen shows, and that its record does not say. */
export const assumedIn = (
  table: ItemTable,
  { fields }: Pick<RecordRow, "fields">,
): readonly string[] =>
  Object.keys(translationOf(table).assumed ?? {}).filter(
    (name) => fields[name] === undefined,
  )

/** The fields that were really set: a missing one is not a cleared one. */
export const setFields = (part: Part): JsonFields =>
  Object.fromEntries(
    Object.entries(part).filter(
      (entry): entry is [string, Json] => entry[1] !== undefined,
    ),
  )

/**
 * A calendar that this browser has and that the account never sent. Only its
 * token counts: the account answers with the rest.
 */
export const calendarFromHere = (
  record: string,
  fields: JsonFields,
  { token, schoolId, schoolName }: LocalPart,
  now: string,
): CalendarOnServer => ({
  id: record,
  token: token ?? "",
  name: typeof fields.name === "string" ? fields.name : DEFAULT_CALENDAR_NAME,
  schoolName: schoolName ?? null,
  schoolId: schoolId ?? null,
  lastUpdatedAt: now,
  createdAt: now,
})

/** The calendar behind a subscription, once a screen put another one there. */
export const calendarWithLink = (
  { record, calendar, local: before }: RecordRow,
  local: LocalPart,
  now: string,
): CalendarOnServer => {
  const name = calendar?.name
  const { schoolId, schoolName } = { ...before, ...calendar }
  return calendarFromHere(
    record,
    name === undefined ? {} : { name },
    { schoolId, schoolName, ...local },
    now,
  )
}
