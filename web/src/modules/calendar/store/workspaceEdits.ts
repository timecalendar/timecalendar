import type { ExamMark } from "@timecalendar/client-core/classes"
import {
  type ExamResolution,
  type SubjectExamOverride,
} from "@timecalendar/client-core/exams"
import type {
  EventFields,
  Repeat,
  SeenDate,
} from "@timecalendar/client-core/events"
import type { SubjectKey } from "@timecalendar/client-core/subjects"
import { isSameDay } from "date-fns"
import type { MarkableClass } from "../business/classMarks"
import { subjectKeyOf } from "../business/longTitles"
import { repeatsOf } from "../business/repeats"
import {
  buildSubjectRule,
  type SubjectRule,
} from "../business/subjectOverrides"
import {
  sanitizeHexColor,
  STORED_CALENDAR_NAME_MAX_LENGTH,
} from "../data/mappers/calendars"
import type {
  EventRepeat,
  NewCalendarInput,
  SavedCalendar,
  SyncedCalendar,
} from "../types"
import { markClass } from "./classMarkEdits"
import { EventChangedError } from "./storeErrors"
import {
  DEFAULT_CALENDAR_NAME,
  MAX_CALENDARS,
  pickCalendarColor,
} from "./workspaceDefaults"
import type { CalendarRow, PersonalEventRow, SubjectRow } from "./workspaceRows"
import { type EventCache, isLater, toSavedCalendars } from "./workspaceView"
import type { WorkspaceTransaction, WorkspaceWork } from "./workspaceWriter"

// Every edit of the workspace, as work for the one write function. Each reads
// what it needs inside the transaction, never from the screen.

/** The workspace already holds `MAX_CALENDARS` calendars. */
export class CalendarLimitError extends Error {
  override name = "CalendarLimitError"
}

/** The calendar is no longer the one that the student saw: nothing is saved. */
export class CalendarChangedError extends Error {
  override name = "CalendarChangedError"
  constructor(
    /** The server has the calendar that is there now. */
    readonly isAvailable: boolean,
  ) {
    super()
  }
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
  ): WorkspaceWork<string[]> =>
  async (tx) => {
    const calendars = await tx.all("calendars")
    const appliedTokens: string[] = []
    for (const { calendar: synced, events } of results) {
      const calendar = calendars.find(({ token }) => token === synced.token)
      if (!calendar) continue
      if (calendar.lastSyncedAt && !isLater(syncedAt, calendar.lastSyncedAt))
        continue
      if (syncedAt !== calendar.lastSyncedAt) {
        await tx.keep("timetables", { token: synced.token, events, syncedAt })
        appliedTokens.push(synced.token)
      }
      await tx.set("calendars", calendar.id, {
        ...(tx.isAccount
          ? {}
          : { name: cleanName(synced.name) || DEFAULT_CALENDAR_NAME }),
        lastSyncedAt: syncedAt,
        ...(calendar.missingAt ? { missingAt: null } : {}),
        ...(synced.schoolId ? { schoolId: synced.schoolId } : {}),
        ...(synced.schoolName ? { schoolName: synced.schoolName } : {}),
      })
    }
    return appliedTokens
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

/**
 * Removes a calendar and its saved events. Rejects with `CalendarChangedError`
 * when it no longer has the token that the student saw.
 */
export const removeCalendar =
  (id: string, seenToken?: string): WorkspaceWork<void> =>
  async (tx) => {
    const calendar = await tx.get("calendars", id)
    if (!calendar) return
    if (seenToken !== undefined && calendar.token !== seenToken)
      throw new CalendarChangedError(!calendar.missingAt)
    await tx.remove("calendars", id)
    await tx.forget("timetables", calendar.token)
  }

const examMark = (isExam: boolean): ExamMark =>
  isExam ? "forced" : "dismissed"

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
    const key = savedKey ?? subjectKeyOf(rawTitle)
    if (!key) return
    const rule = buildSubjectRule({ rawTitle, ...changes })
    const fields: Partial<SubjectRow> = {
      ...("customTitle" in changes ? { title: rule?.customTitle ?? null } : {}),
      ...("customColor" in changes ? { color: rule?.customColor ?? null } : {}),
      ...("emoji" in changes ? { emoji: rule?.emoji ?? null } : {}),
      ...("note" in changes ? { note: rule?.note ?? null } : {}),
      ...(examRule ? { exam: examRule === "auto" ? null : examRule } : {}),
    }
    const created = { key, rawTitle: rawTitle.trim() }
    await tx.set("subjects", key, fields, created)
  }

// "hidden" stays: it is undone from the list of hidden events.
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

/** Which sessions an action applies to: this one, or all with its name. */
export type SessionScope = "occurrence" | "subject"

export type ExamEvent = MarkableClass & {
  examResolution?: Pick<ExamResolution, "autoDetected">
}

/**
 * Makes `event` an exam (or not) for one session or its whole subject. For a
 * single session, the mark is dropped instead when the subject's own mark or
 * automatic detection already gives the wanted status.
 */
export const setEventExamStatus =
  (
    event: ExamEvent,
    isExam: boolean,
    scope: SessionScope,
    held?: EventCache,
  ): WorkspaceWork<void> =>
  async (tx) => {
    const rawTitle = (event.originalTitle ?? event.title).trim()
    const key = subjectKeyOf(rawTitle)
    if (scope === "subject" && key) {
      // An explicit mark: sibling sessions may not share this one's detection.
      const created = { key, rawTitle }
      await tx.set("subjects", key, { exam: examMark(isExam) }, created)
      await markClass(tx, event, { exam: null }, held)
      return
    }
    const subject = await tx.get("subjects", key)
    const wanted = examMark(isExam)
    const otherwise =
      subject?.exam ?? examMark(event.examResolution?.autoDetected ?? false)
    const exam = otherwise === wanted ? null : wanted
    await markClass(tx, event, { exam }, held)
  }

/**
 * Hides one class, or every class with its name. Resolves to false when this
 * class cannot be hidden on its own.
 */
export const hideClass =
  (
    event: MarkableClass,
    scope: SessionScope,
    held?: EventCache,
  ): WorkspaceWork<boolean> =>
  async (tx) => {
    const rawTitle = (event.originalTitle ?? event.title).trim()
    const key = subjectKeyOf(rawTitle)
    if (scope === "occurrence" || !key)
      return markClass(tx, event, { hidden: true }, held)
    await tx.set("subjects", key, { hidden: true }, { key, rawTitle })
    return true
  }

/** Shows again a class that was hidden on its own. */
export const showClass =
  (event: MarkableClass, held?: EventCache): WorkspaceWork<boolean> =>
  (tx) =>
    markClass(tx, event, { hidden: null }, held)

/** Shows again the classes hidden by their name. */
export const showSubject =
  (key: SubjectKey): WorkspaceWork<void> =>
  (tx) =>
    tx.set("subjects", key, { hidden: null })

export const rowTime = ({
  startsAt,
  endsAt,
}: EventFields["time"]): PersonalEventRow["time"] => ({
  start: startsAt.toISOString(),
  end: endsAt.toISOString(),
})

/** An event of the form. With a rule, its time is the one of the first date. */
export type NewEventFields = EventFields & { repeat?: Repeat | null }

/** Adds an event of the student's own, from a valid form. Gives its id. */
export const addPersonalEvent =
  ({
    title,
    color,
    time,
    location,
    description,
    repeat,
  }: NewEventFields): WorkspaceWork<string> =>
  async (tx) => {
    const id = newId()
    await tx.add("personalEvents", {
      id,
      title,
      color,
      time: rowTime(time),
      ...(location === null ? {} : { location }),
      ...(description === null ? {} : { description }),
      ...(repeat ? { repeat, partOf: null } : {}),
    })
    return id
  }

/** Whether the event of a task is there. A class is known by the copy that its task keeps. */
export const hasOwner = async (
  tx: WorkspaceTransaction,
  { owner }: { owner?: unknown },
) =>
  typeof owner !== "string" ||
  (await tx.get("personalEvents", owner)) !== undefined

/** The series of an event as it is saved now: the screen can be older. */
export async function repeatOf(
  tx: WorkspaceTransaction,
  id: string,
): Promise<EventRepeat | undefined> {
  const row = await tx.get("personalEvents", id)
  return row?.repeat || row?.partOf
    ? repeatsOf(await tx.all("personalEvents")).get(id)
    : undefined
}

/**
 * Throws when the event repeats, or is a changed date that a series still gives: without
 * it, the series would show that date.
 */
async function refuseSeries(tx: WorkspaceTransaction, id: string) {
  if (await repeatOf(tx, id)) throw new EventChangedError()
}

/** Whether the event is there to be changed on its own. Throws for one of a series. */
async function isThere(tx: WorkspaceTransaction, id: string) {
  await refuseSeries(tx, id)
  return (await tx.get("personalEvents", id)) !== undefined
}

/** An event that shows once, where these hours put it. */
export const onceAt = (
  event: string,
  { start }: PersonalEventRow["time"],
): SeenDate => ({
  event,
  isOnce: true,
  shownAt: new Date(start),
  name: null,
})

/** Changes fields of an event. False when it no longer exists. */
export const changePersonalEvent =
  (
    id: string,
    { time, ...changes }: Partial<EventFields>,
  ): WorkspaceWork<boolean> =>
  async (tx) => {
    if (!(await isThere(tx, id))) return false
    const { time: was } = (await tx.get("personalEvents", id))!
    const now = time && rowTime(time)
    await tx.set("personalEvents", id, {
      ...changes,
      ...(now && { time: now }),
    })
    if (now) tx.moved({ from: onceAt(id, was), to: onceAt(id, now) })
    return true
  }

/** Where the student saw an event, and the ids of the tasks that they saw with it. */
export type SeenEvent = { shownAt: Date; tasks: readonly string[] }

/**
 * Removes an event with its tasks, in one edit: one undo brings back all of them.
 * False when it no longer exists. Throws when it left the day where the student saw it:
 * the only event left of a series has the id of all its dates. Throws too when it has a
 * task that they did not see, since nothing is asked.
 */
export const removePersonalEvent =
  (id: string, seen?: SeenEvent): WorkspaceWork<boolean> =>
  async (tx) => {
    if (!(await isThere(tx, id))) return false
    const { time } = (await tx.get("personalEvents", id))!
    const tasks = (await tx.all("tasks")).filter(({ owner }) => owner === id)
    const isAsSeen =
      !seen ||
      (isSameDay(time.start, seen.shownAt) &&
        tasks.every((task) => seen.tasks.includes(task.id)))
    if (!isAsSeen) throw new EventChangedError()
    for (const task of tasks) await tx.remove("tasks", task.id)
    await tx.remove("personalEvents", id)
    return true
  }
