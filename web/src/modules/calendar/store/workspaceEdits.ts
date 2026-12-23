import type { ExamMark } from "@timecalendar/client-core/classes"
import {
  type ExamResolution,
  type SubjectExamOverride,
} from "@timecalendar/client-core/exams"
import {
  normalizeSubjectKey,
  type SubjectKey,
} from "@timecalendar/client-core/subjects"
import {
  buildSubjectRule,
  type SubjectRule,
} from "../business/subjectOverrides"
import {
  sanitizeHexColor,
  STORED_CALENDAR_NAME_MAX_LENGTH,
} from "../data/mappers/calendars"
import type {
  NewCalendarInput,
  SavedCalendar,
  SyncedCalendar,
  WorkspaceEvent,
} from "../types"
import { followCutItems } from "./cutItems"
import {
  DEFAULT_CALENDAR_NAME,
  MAX_CALENDARS,
  pickCalendarColor,
} from "./workspaceDefaults"
import {
  classMarkKey,
  type CalendarRow,
  type SubjectRow,
  type TimetableRow,
} from "./workspaceRows"
import { toSavedCalendars } from "./workspaceView"
import type { WorkspaceTransaction, WorkspaceWork } from "./workspaceWriter"

// Every edit of the workspace, as work for the one write function. Each reads
// what it needs inside the transaction, never from the screen.

/** The workspace already holds `MAX_CALENDARS` calendars. */
export class CalendarLimitError extends Error {
  override name = "CalendarLimitError"
}

export const newId = () =>
  typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `cal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

const cleanName = (name: string) =>
  name.trim().slice(0, STORED_CALENDAR_NAME_MAX_LENGTH)

export const nextPosition = (calendars: readonly CalendarRow[]) =>
  Math.max(-1, ...calendars.map((calendar) => calendar.position)) + 1

/**
 * Saves what the server returned. A result older than the saved one is
 * ignored, and so is one for a calendar removed meanwhile. A blank server name
 * becomes the default one, like on the phone.
 */
export const applySyncResults =
  (
    results: readonly SyncedCalendar[],
    syncedAt: string,
    { keepTimetables = true } = {},
  ): WorkspaceWork<void> =>
  async (tx) => {
    const calendars = await tx.all("calendars")
    const received: Pick<TimetableRow, "token" | "events">[] = []
    for (const { calendar: synced, events } of results) {
      const calendar = calendars.find(({ token }) => token === synced.token)
      if (!calendar) continue
      const { lastSyncedAt = "" } = calendar
      if (syncedAt < lastSyncedAt) continue
      received.push({ token: synced.token, events })
      if (!keepTimetables) await tx.forget("timetables", synced.token)
      else if (syncedAt !== lastSyncedAt)
        await tx.keep("timetables", { token: synced.token, events, syncedAt })
      await tx.set("calendars", calendar.id, {
        name: cleanName(synced.name) || DEFAULT_CALENDAR_NAME,
        lastSyncedAt: syncedAt,
        ...(synced.schoolId ? { schoolId: synced.schoolId } : {}),
        ...(synced.schoolName ? { schoolName: synced.schoolName } : {}),
      })
    }
    await followCutItems(tx, received)
  }

/**
 * Adds a calendar with its first events, or shows the one that already has
 * this token. Rejects with `CalendarLimitError` when the workspace is full.
 */
export const addCalendar =
  (
    input: NewCalendarInput,
    synced?: { result: SyncedCalendar; syncedAt: string },
  ): WorkspaceWork<SavedCalendar> =>
  async (tx) => {
    const calendars = await tx.all("calendars")
    const existing = calendars.find(({ token }) => token === input.token)
    const id = existing?.id ?? newId()
    if (existing) {
      await tx.set("calendars", id, { visible: true })
    } else {
      if (calendars.length >= MAX_CALENDARS) throw new CalendarLimitError()
      await tx.add("calendars", {
        id,
        token: input.token,
        name: cleanName(input.name) || DEFAULT_CALENDAR_NAME,
        color: sanitizeHexColor(input.color, pickCalendarColor(calendars)),
        visible: true,
        position: nextPosition(calendars),
        ...(input.schoolId ? { schoolId: input.schoolId } : {}),
        ...(input.schoolName ? { schoolName: input.schoolName } : {}),
      })
    }
    if (synced) await applySyncResults([synced.result], synced.syncedAt)(tx)
    return toSavedCalendars([(await tx.get("calendars", id))!])[0]!
  }

export const renameCalendar =
  (id: string, name: string): WorkspaceWork<void> =>
  async (tx) => {
    const cleaned = cleanName(name)
    if (cleaned) await tx.set("calendars", id, { name: cleaned })
  }

export const toggleCalendar =
  (id: string): WorkspaceWork<void> =>
  async (tx) => {
    const calendar = await tx.get("calendars", id)
    if (calendar) await tx.set("calendars", id, { visible: !calendar.visible })
  }

export const recolorCalendar =
  (id: string, color: string): WorkspaceWork<void> =>
  async (tx) => {
    const calendar = await tx.get("calendars", id)
    if (calendar)
      await tx.set("calendars", id, {
        color: sanitizeHexColor(color, calendar.color),
      })
  }

/** Removes a calendar and its saved events. */
export const removeCalendar =
  (id: string): WorkspaceWork<void> =>
  async (tx) => {
    const calendar = await tx.get("calendars", id)
    if (!calendar) return
    await tx.remove("calendars", id)
    await tx.forget("timetables", calendar.token)
  }

/** Frees the space of what the server can send again. */
export const forgetTimetables: WorkspaceWork<void> = async (tx) => {
  for (const { token } of await tx.all("calendars"))
    await tx.forget("timetables", token)
}

const examMark = (isExam: boolean): ExamMark =>
  isExam ? "forced" : "dismissed"

const setExamOfClass = (
  tx: WorkspaceTransaction,
  classId: string,
  exam: ExamMark | null,
) => {
  const key = classMarkKey(classId)
  // There is nothing to clear on a class that was never marked.
  return tx.set(
    "classMarks",
    key,
    { exam },
    exam === null ? undefined : { key, uid: classId },
  )
}

/** The editable part of a subject; a missing field is left as it is. */
export type SubjectChanges = Partial<
  Pick<SubjectRule, "customTitle" | "customColor" | "emoji" | "note">
> & { examRule?: SubjectExamOverride }

export type SaveSubjectInput = SubjectChanges & {
  rawTitle: string
  /** The key the subject already has; computed from `rawTitle` without one. */
  key?: SubjectKey
}

export const saveSubject =
  ({ rawTitle, key: savedKey, examRule, ...changes }: SaveSubjectInput) =>
  async (tx: WorkspaceTransaction): Promise<void> => {
    const key = savedKey ?? normalizeSubjectKey(rawTitle)
    if (!key) return
    const rule = buildSubjectRule({ rawTitle, ...changes })
    const fields: Partial<SubjectRow> = {
      ...("customTitle" in changes ? { title: rule?.customTitle ?? null } : {}),
      ...("customColor" in changes ? { color: rule?.customColor ?? null } : {}),
      ...("emoji" in changes ? { emoji: rule?.emoji ?? null } : {}),
      ...("note" in changes ? { note: rule?.note ?? null } : {}),
      ...(examRule ? { exam: examRule === "auto" ? null : examRule } : {}),
    }
    await tx.set("subjects", key, fields, { key, rawTitle: rawTitle.trim() })
  }

const EMPTY_SUBJECT = {
  title: null,
  color: null,
  emoji: null,
  note: null,
  exam: null,
} as const satisfies Partial<SubjectRow>

const emptySubject = async (tx: WorkspaceTransaction, row: SubjectRow) => {
  const set = Object.entries(EMPTY_SUBJECT).filter(
    ([field]) => row[field as keyof SubjectRow] !== undefined,
  )
  await tx.set("subjects", row.key, Object.fromEntries(set))
}

export const resetSubject =
  (key: SubjectKey): WorkspaceWork<void> =>
  async (tx) => {
    const row = await tx.get("subjects", key)
    if (row) await emptySubject(tx, row)
  }

export const resetAllSubjects: WorkspaceWork<void> = async (tx) => {
  for (const row of await tx.all("subjects")) await emptySubject(tx, row)
}

/** Which sessions an exam action applies to. */
export type ExamScope = "occurrence" | "subject"

export type ExamEvent = Pick<
  WorkspaceEvent,
  "uid" | "title" | "originalTitle"
> & { examResolution?: Pick<ExamResolution, "autoDetected"> }

/**
 * Makes `event` an exam (or not) for one session or its whole subject. For a
 * single session, the mark is dropped instead when the subject's own mark or
 * automatic detection already gives the wanted status.
 */
export const setEventExamStatus =
  (event: ExamEvent, isExam: boolean, scope: ExamScope): WorkspaceWork<void> =>
  async (tx) => {
    const rawTitle = event.originalTitle ?? event.title
    const key = normalizeSubjectKey(rawTitle)
    if (scope === "subject" && key) {
      // An explicit mark: sibling sessions may not share this one's detection.
      await tx.set(
        "subjects",
        key,
        { exam: examMark(isExam) },
        { key, rawTitle },
      )
      await setExamOfClass(tx, event.uid, null)
      return
    }
    const subject = key ? await tx.get("subjects", key) : undefined
    const wanted = examMark(isExam)
    const otherwise =
      subject?.exam ?? examMark(event.examResolution?.autoDetected ?? false)
    await setExamOfClass(tx, event.uid, otherwise === wanted ? null : wanted)
  }

export const markExamByUid =
  (uid: string): WorkspaceWork<void> =>
  (tx) =>
    setExamOfClass(tx, uid, "forced")

export const clearExamByUid =
  (uid: string): WorkspaceWork<void> =>
  (tx) =>
    setExamOfClass(tx, uid, null)
