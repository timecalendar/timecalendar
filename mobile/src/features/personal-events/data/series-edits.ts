import {
  askAbout,
  type AskedQuestion,
  type EventFormValues,
  type EventTime,
  findDate,
  findShown,
  intlClock,
  isOnDay,
  openOf,
  planAnswer,
  planOwnDate,
  questionOfSeriesEdit,
  type SeenDate,
  seenOf,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEvent,
  type SeriesEventFields,
  type SeriesIds,
  type SeriesRequest,
  type SeriesTask,
  type SeriesWrite,
  shownAfter,
  stateOfSeen,
  type StudentClock,
} from "@timecalendar/client-core/events"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"

import {
  calendarEvents,
  checklistItems,
  dateToIso,
  db,
  eq,
  isoToDate,
  newId,
  placeLearned,
  readFields,
  type RecordFields,
  type StudentEdit,
  type Transaction,
  trimmedId,
  writeStudentEdits,
} from "@/db"

import {
  type DateOnScreen,
  isInSeries,
  isStillThere,
  ofSeenDate,
  type PersonalEventRow,
  rowOf,
  seriesOf,
  type StoredEvents,
  studentClock,
  toDatedEvent,
  toSeenDate,
} from "./dates"
import type { SayMoved } from "./moved-dates"
import { UnknownRuleError } from "./read-only"
import { selectPersonalEventRow, withMarks } from "./repository"

// What the student does to one date of an event that repeats, the following ones or all of
// them. `client-core` says what to ask and what to write, and this file has no rule of its
// own. The rows are read in the transaction that writes, never on the screen.

const EXAMS = { forced: "yes", dismissed: "no" } as const
const EXAM_MARKS = { yes: "forced", no: "dismissed" } as const

function toSeriesEvent(row: PersonalEventRow): SeriesEvent {
  const fields = readFields("personalEvent", row, () => false) as Partial<
    RecordFields["personalEvent"]
  >
  const { exam, location, description } = fields
  const { row: _, repeat, partOf, ...event } = toDatedEvent(row)
  return {
    ...event,
    title: row.title,
    color: row.color,
    // Null is one that the student emptied. What nobody ever set stays out: the plan copies
    // it to other events, and writes null where it is needed.
    ...(location !== undefined && { location }),
    ...(description !== undefined && { description }),
    ...(exam !== undefined && { exam: exam && EXAMS[exam] }),
    ...("repeat" in fields && { repeat }),
    ...("partOf" in fields && { partOf }),
  }
}

/** The tasks of these events. An older version kept only the id of what has them. */
function readTasks(tx: Transaction, events: ReadonlySet<string>): SeriesTask[] {
  const isEvent = (uid: string) =>
    events.has(uid) &&
    // On the same id, a page shows the class.
    tx
      .select({ uid: calendarEvents.uid })
      .from(calendarEvents)
      .where(eq(trimmedId(calendarEvents.uid), uid))
      .get() === undefined
  return tx
    .select()
    .from(checklistItems)
    .all()
    .flatMap((row) => {
      const task = readFields("task", row, isEvent) as Partial<
        RecordFields["task"]
      >
      const { owner, text = "", done = false, position = "" } = task
      return owner &&
        "personalEvent" in owner &&
        events.has(owner.personalEvent)
        ? [{ id: row.uuid, owner, text, done, position }]
        : []
    })
}

export function seriesContentOf(
  tx: Transaction,
  { rows, marks }: StoredEvents,
): SeriesContent {
  // Only the events that an edit can reach, each one once.
  const byId = new Map<string, PersonalEventRow>()
  for (const row of rows) {
    const id = row.uid.trim()
    if (row.uid === id || !byId.has(id)) byId.set(id, row)
  }
  const events = [...byId.values()].map(toSeriesEvent)
  return { events, marks, tasks: readTasks(tx, new Set(byId.keys())) }
}

/** The event, and what is said of its series. Every other series comes with it. */
function readEvent(tx: Transaction, uid: string) {
  const stored = withMarks(selectPersonalEventRow(uid, tx).all(), tx)
  return { stored, series: seriesOf(stored, uid) }
}

/**
 * Whether the screen can show another event, whose id differs by blanks alone from the one
 * that an edit would reach. Only its hours tell them apart, so at the same hour nobody
 * knows.
 */
function isOfAnother(
  { rows }: StoredEvents,
  uid: string,
  shownAt: Date,
): boolean {
  const sameId = rows.filter((row) => row.uid.trim() === uid.trim())
  if (sameId.length < 2) return false
  const own = rowOf(rows, uid)
  if (own === undefined) return false
  const isAtThatHour = (row: PersonalEventRow) =>
    isoToDate(row.startsAt).getTime() === shownAt.getTime()
  return (
    sameId.some((row) => row !== own && isAtThatHour(row)) ||
    (!isInSeries(own) && !isAtThatHour(own))
  )
}

/**
 * Every series with its dates, the event itself, and their tasks. Null when the event of
 * the screen is out of reach.
 */
function readForEdit(
  tx: Transaction,
  { event, shownAt }: SeriesRequest,
): SeriesContent | null {
  const { stored, series } = readEvent(tx, event)
  // Its rule, or that of its series, must not be replaced by accident.
  if (series?.rule === null) throw new UnknownRuleError()
  return isOfAnother(stored, event, shownAt)
    ? null
    : seriesContentOf(tx, stored)
}

/**
 * Whether the other dates cannot follow the hours of the form. The date is found where the
 * write finds it.
 */
export function isOnlyThisDate(
  { rows, marks }: StoredEvents,
  date: DateOnScreen,
  zone: string,
  opened: EventFormValues,
  time: EventTime,
): boolean {
  const content = { events: rows.map(toSeriesEvent), marks, tasks: [] }
  const shown = findShown(content, toSeenDate(date), studentClock(zone))
  if (!shown) return false
  const question = questionOfSeriesEdit({
    open: openOf(shown),
    edit: { do: "change", form: { opened, saved: { ...opened, ...time } } },
    content,
    clock: intlClock,
  })
  return question?.ask === "nothing" && question.sentence === "onlyThisDate"
}

const createIds = (): SeriesIds => ({
  dateMark: ({ event, day }) => getDerivedId("dateMark", event, day),
  changedDate: ({ event, day }) => getDerivedId("changedDate", event, day),
  newId,
})

/** The fields in the same order: the other devices receive them in it. */
const fieldsHere = (fields: Partial<SeriesEventFields>) =>
  Object.fromEntries(
    Object.entries(fields).map(([name, value]) => {
      if (name === "time" && fields.time) {
        const { startsAt, endsAt } = fields.time
        const time = {
          startsAt: dateToIso(startsAt),
          endsAt: dateToIso(endsAt),
        }
        return [name, time]
      }
      if (name === "exam" && fields.exam) return [name, EXAM_MARKS[fields.exam]]
      return [name, value]
    }),
  ) as RecordFields["personalEvent"]

function toStudentEdit(write: SeriesWrite, now: Date): StudentEdit {
  const { record } = write
  // The writer takes the tasks of an event with it.
  if (write.do === "delete") return { do: "delete", kind: write.kind, record }
  if (write.kind === "task")
    return write.do === "create"
      ? { do: "create", kind: "task", record, fields: write.fields }
      : { do: "change", kind: "task", record, fields: write.fields }
  // The id of a mark is made from its date: there is one, set or not.
  if (write.kind === "dateMark")
    return { do: "change", kind: "dateMark", record, fields: write.fields }
  const event = {
    kind: "personalEvent",
    record,
    fields: fieldsHere(write.fields),
    ...(write.by === "repair"
      ? { isRepair: true as const }
      : { details: { exportedAt: dateToIso(now) } }),
  } as const
  // A plan leaves out what the student did not touch.
  return write.do === "create"
    ? { do: "create", ...event }
    : { do: "change", ...event, isCompared: true }
}

/** Each record is an edit of its own: a device can receive one without the next. */
function applyWrites(
  tx: Transaction,
  writes: readonly SeriesWrite[],
  now: Date,
): void {
  for (const write of writes) {
    const { records } = writeStudentEdits([toStudentEdit(write, now)], {
      tx,
      now,
    })
    if (write.do !== "delete" && records[0]?.outcome === "missing")
      throw new Error("The personal event is no longer there")
  }
}

/** What to ask before an edit is written. */
export type Asked =
  | { status: "asked"; asked: AskedQuestion }
  /** The date shows no more, or an ordinary event is on another day. */
  | { status: "changed" }
  /** There is nothing left of the event. */
  | { status: "gone" }

function askIn(
  content: SeriesContent,
  request: SeriesRequest,
  student: StudentClock,
): Asked {
  const asked = askAbout(content, request, student, new Date())
  if (asked) return { status: "asked", asked }
  const isThere =
    content.events.some(({ id }) => id === request.event) ||
    stateOfSeen(content, request, student).is !== "gone"
  return { status: isThere ? "changed" : "gone" }
}

export const askSeries = (request: SeriesRequest, zone: string): Asked =>
  db.transaction((tx) => {
    placeLearned(tx)
    const content = readForEdit(tx, request)
    return content
      ? askIn(content, request, studentClock(zone))
      : { status: "changed" }
  })

export type SeriesResult =
  | {
      status: "saved"
      /** The date where the edit left it. Null once it is deleted. */
      shown: SeenDate | null
    }
  /** The dates or the tasks changed since the question: nothing is written. */
  | Asked

/** Writes an edit with the answer of the student: all of it, or nothing. */
export const editSeries = (
  request: SeriesRequest,
  asked: AskedQuestion,
  answer: SeriesAnswer,
  zone: string,
): SeriesResult =>
  db.transaction((tx) => {
    placeLearned(tx)
    const student = studentClock(zone)
    const content = readForEdit(tx, request)
    if (!content) return { status: "changed" }
    const answered = planAnswer(
      content,
      request,
      { asked, answer, ids: createIds() },
      student,
    )
    if (!answered) return askIn(content, request, student)
    const { plan } = answered
    applyWrites(tx, plan.writes, new Date())
    const shown =
      plan.event === null
        ? null
        : shownAfter(
            seriesContentOf(tx, readEvent(tx, plan.event).stored),
            plan,
            student.clock,
          )
    return { status: "saved", shown }
  })

/** Whether something of this date still shows, as the database has it now. */
export const isDateLeft = (date: DateOnScreen, zone: string): boolean =>
  db.transaction((tx) => {
    placeLearned(tx)
    return isStillThere(readEvent(tx, date.uid).stored, date, zone)
  })

/** A date that a task or an exam mark is put on. */
export interface DateToHold extends DateOnScreen {
  /** Tells which day of the student the screen showed. */
  zone: string
}

/** The date shows no more: nothing is written, and what is typed stays in its field. */
export class EventChangedError extends Error {
  constructor() {
    super("The event no longer shows this date")
    this.name = "EventChangedError"
  }
}

/**
 * Throws when an id is the one of an event that repeats. A task or an exam mark is on one
 * date, and an id alone does not say which: `holdDate` takes the date.
 */
export function refuseManyDates(tx: Transaction, uid: string): void {
  placeLearned(tx)
  const { series } = readEvent(tx, uid)
  if (series && !series.isOwn) throw new EventChangedError()
}

/** The date that shows the tasks of an event: its first one that is left, if any is. */
export interface DateOfTasks {
  event: string
  date: SeenDate | null
}

export function dateOfTasks(tx: Transaction, uid: string): DateOfTasks {
  const event = uid.trim()
  const content = seriesContentOf(tx, readEvent(tx, event).stored)
  const date = findDate(content, { event }, intlClock)
  return { event, date: date ? seenOf(date) : null }
}

/** Throws unless the tasks of the event show on the same date as they did. */
export function refuseOtherDate(
  tx: Transaction,
  { event, date }: DateOfTasks,
  zone: string,
): void {
  const content = seriesContentOf(tx, readEvent(tx, event).stored)
  const isThere = content.events.some(({ id }) => id === event)
  const before = date && findShown(content, date, studentClock(zone))
  const now = findDate(content, { event }, intlClock)
  const isSame =
    before?.event.id === now?.event.id &&
    before?.startsAt.getTime() === now?.startsAt.getTime()
  if (!isThere || (date && !(before && isSame))) throw new EventChangedError()
}

/** Whether the event shows this date, still on its day, and no other one. */
export function isOnlyDate(
  tx: Transaction,
  uid: string,
  { zone, ...shown }: DateToHold,
): boolean {
  const content = seriesContentOf(tx, readEvent(tx, shown.uid).stored)
  const [seen, student] = [toSeenDate(shown), studentClock(zone)]
  const date = findShown(content, seen, student)
  return (
    date !== null &&
    date.event.id === uid.trim() &&
    !date.event.repeat &&
    isOnDay(date, seen, student)
  )
}

/**
 * The event that a task or an exam mark of this date belongs to. A date that a series gives
 * becomes an event of its own first, and an undo leaves it so: nothing of it shows. Throws
 * when the date shows no more, so that nothing is written to an event that is gone. `say`
 * hears of the new event, for the screens that are open on this date.
 */
export function holdDate(
  tx: Transaction,
  { zone, ...date }: DateToHold,
  say?: SayMoved,
): string {
  placeLearned(tx)
  const { stored, series } = readEvent(tx, date.uid)
  if (series?.rule === null) {
    if (!series.isOwn) throw new UnknownRuleError()
    // An event already: the rule of its series is not needed.
    if (!isOnlyDate(tx, date.uid, { zone, ...date }))
      throw new EventChangedError()
    return date.uid.trim()
  }
  if (isOfAnother(stored, date.uid, date.startsAt))
    throw new EventChangedError()
  const content = seriesContentOf(tx, stored)
  const seen = toSeenDate(date)
  const plan = planOwnDate(content, seen, studentClock(zone), createIds())
  if (!plan?.event) throw new EventChangedError()
  const found = findShown(content, seen, studentClock(zone))
  applyWrites(tx, plan.writes, new Date())
  if (say && found && found.event.id !== plan.event) {
    const own = shownAfter(
      seriesContentOf(tx, readEvent(tx, plan.event).stored),
      plan,
      intlClock,
    )
    if (own) say(date, ofSeenDate(own))
  }
  return plan.event
}
