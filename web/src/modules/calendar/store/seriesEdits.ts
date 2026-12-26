import {
  askAbout,
  type AskedQuestion,
  type DateOf,
  type EventFields,
  eventsOfDate,
  familyOf,
  findDate,
  findShown,
  intlClock,
  isOnDay,
  isSameValue,
  planAnswer,
  planOwnDate,
  type SeenDate,
  seenOf,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEvent,
  type SeriesEventFields,
  type SeriesIds,
  type SeriesPlan,
  type SeriesRequest,
  type SeriesWrite,
  shownAfter,
  shownAfterUndo,
  stateOfSeen,
} from "@timecalendar/client-core/events"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import { browserClock } from "../business/dateHelpers"
import { eventFieldsOfRow } from "../business/personalEvents"
import { rowOfTask } from "../business/tasks"
import { UndoRefusedError } from "./storeErrors"
import {
  addPersonalEvent,
  changePersonalEvent,
  type NewEventFields,
  newId,
  rowTime,
} from "./workspaceEdits"
import type { DateMarkRow, PersonalEventRow, TaskRow } from "./workspaceRows"
import type { WorkspaceTransaction, WorkspaceWork } from "./workspaceWriter"

// What the student does to one date of an event that repeats, the following ones or all
// of them. `client-core` says what to ask and what to write, and this file has no rule of
// its own. The rows are read in the transaction that writes, never on the screen.

/** The rows that say which dates show, with their tasks. */
export type SeriesRows = {
  personalEvents: readonly PersonalEventRow[]
  dateMarks: readonly Omit<DateMarkRow, "id">[]
  tasks: readonly TaskRow[]
}

const EXAMS = { forced: "yes", dismissed: "no" } as const
const EXAM_MARKS = { yes: "forced", no: "dismissed" } as const

const toSeriesEvent = (row: PersonalEventRow): SeriesEvent => ({
  ...eventFieldsOfRow(row),
  id: row.id,
  repeat: row.repeat,
  partOf: row.partOf,
  exam: row.exam && EXAMS[row.exam],
})

export const seriesContentOf = (rows: SeriesRows): SeriesContent => ({
  events: rows.personalEvents.map(toSeriesEvent),
  marks: rows.dateMarks,
  tasks: rows.tasks.flatMap(({ owner, ...task }) =>
    typeof owner === "string"
      ? [{ ...task, owner: { personalEvent: owner } }]
      : [],
  ),
})

const readRows = async (tx: WorkspaceTransaction): Promise<SeriesRows> => ({
  personalEvents: await tx.all("personalEvents"),
  dateMarks: await tx.all("dateMarks"),
  tasks: await tx.all("tasks"),
})
const readContent = async (tx: WorkspaceTransaction) =>
  seriesContentOf(await readRows(tx))

/** What to ask before an edit is written. */
export const askSeries =
  (request: SeriesRequest): WorkspaceWork<AskedQuestion | null> =>
  async (tx) =>
    askAbout(await readContent(tx), request, browserClock, new Date())

const createIds = (): SeriesIds => ({
  dateMark: ({ event, day }) => getDerivedId("dateMark", event, day),
  changedDate: ({ event, day }) => getDerivedId("changedDate", event, day),
  newId,
})

const TABLES = {
  personalEvent: "personalEvents",
  dateMark: "dateMarks",
  task: "tasks",
} as const

/** The fields of a row, in the same order: the other devices receive them in it. */
const rowFieldsOf = (fields: Partial<SeriesEventFields>) =>
  Object.fromEntries(
    Object.entries(fields).map(([name, value]) => {
      if (name === "time" && fields.time) return [name, rowTime(fields.time)]
      if (name === "exam" && fields.exam) return [name, EXAM_MARKS[fields.exam]]
      return [name, value]
    }),
  ) as Partial<PersonalEventRow>

/** Each record is an edit of its own: a device can receive one without the next. */
async function applyWrites(
  tx: WorkspaceTransaction,
  writes: readonly SeriesWrite[],
) {
  for (const write of writes) {
    tx.separate()
    const { kind, record } = write
    if (write.do === "delete") {
      if (write.kind === "personalEvent")
        for (const task of write.tasks) await tx.remove("tasks", task)
      await tx.remove(TABLES[kind], record)
    } else if (write.kind === "task") {
      if (write.do === "create")
        await tx.add("tasks", rowOfTask({ id: record, ...write.fields }))
      else {
        const { owner } = write.fields
        if ("personalEvent" in owner)
          await tx.set("tasks", record, { owner: owner.personalEvent })
      }
    } else if (write.kind === "dateMark") {
      if (write.do === "create")
        await tx.add("dateMarks", { id: record, ...write.fields })
      else await tx.set("dateMarks", record, write.fields)
    } else if (write.do === "create") {
      const fields = rowFieldsOf(write.fields)
      const row = { id: record, ...fields } as PersonalEventRow
      if (write.by === "repair") await tx.fill("personalEvents", row)
      else await tx.add("personalEvents", row)
    } else {
      const fields = rowFieldsOf(write.fields)
      if (write.by === "repair")
        await tx.repair("personalEvents", record, fields)
      else await tx.set("personalEvents", record, fields)
    }
  }
  tx.separate()
}

type Row = Record<string, unknown>
const isSameField = (a: Row, b: Row, name: string) =>
  isSameValue(a[name] ?? null, b[name] ?? null)
const isSameRow = (a: Row, b: Row) =>
  Object.keys({ ...a, ...b }).every((name) => isSameField(a, b, name))

/** What says which dates these families show, by event and by mark. */
function placesOf(
  { events, marks }: SeriesContent,
  families: ReadonlySet<string>,
): ReadonlyMap<string, Row> {
  const places = new Map<string, Row>()
  for (const event of events) {
    const { id, time, repeat, partOf } = event
    if (families.has(familyOf(event))) places.set(id, { time, repeat, partOf })
  }
  for (const { date, hidden } of marks)
    if (families.has(date.event))
      places.set(`${date.event} ${date.day}`, { hidden })
  return places
}

/** What an undo needs to know of the edit. */
type Left = {
  families: ReadonlySet<string>
  places: ReadonlyMap<string, Row>
  /** The rows that the undo writes, as the edit left them. */
  rows: ReadonlyMap<string, Row>
}

async function readLeft(
  tx: WorkspaceTransaction,
  edited: SeriesEvent,
  { writes, undo }: Pick<SeriesPlan, "undo" | "writes">,
): Promise<Left> {
  const content = await readContent(tx)
  const written = new Set(writes.map(({ record }) => record))
  // A part can leave its family with the edit.
  const others = content.events.filter(({ id }) => written.has(id))
  const families = new Set([edited, ...others].map(familyOf))
  const rows = new Map<string, Row>()
  for (const { kind, record } of undo) {
    const row = await tx.get(TABLES[kind], record)
    if (row) rows.set(record, row)
  }
  return { families, places: placesOf(content, families), rows }
}

/** The date that an edit was about. */
type EditedDate = {
  from: SeenDate
  /** Where the edit left it. */
  to: SeenDate | null
  /** The event that the plan put it in. */
  event: string | null
}

/**
 * All of the edit is taken back, or nothing is: half of an undo would leave a date twice or
 * none. What its writes give depends on the whole family, so it is refused once an event or
 * a mark of the family is gone, new or elsewhere. A title or a note that changed since is
 * left as it is, and so is a task that has another place. But an event that the undo would
 * delete holds them: with one of its own since, it stays, and the undo is refused.
 */
const undoSeries =
  (
    undo: readonly SeriesWrite[],
    left: Left,
    /** Nothing for an edit that only adds: no date was there before. */
    edited?: EditedDate,
  ): WorkspaceWork<void> =>
  async (tx) => {
    const places = placesOf(await readContent(tx), left.families)
    const isInPlace =
      places.size === left.places.size &&
      [...places].every(([name, place]) => {
        const was = left.places.get(name)
        return was !== undefined && isSameRow(place, was)
      })
    if (!isInPlace) throw new UndoRefusedError()
    const tasks = await tx.all("tasks")
    const undone = new Set(undo.map(({ record }) => record))

    const prepare = (write: SeriesWrite, row?: Row): SeriesWrite | null => {
      const was = left.rows.get(write.record)
      if (write.do === "create") return write
      // Only a task can be gone.
      if (!row || !was) return null
      if (write.do === "delete") {
        const hasOthers =
          write.kind === "personalEvent" &&
          tasks.some(
            ({ id, owner }) =>
              owner === write.record &&
              !write.tasks.includes(id) &&
              !undone.has(id),
          )
        if (isSameRow(row, was) && !hasOthers) return write
        throw new UndoRefusedError()
      }
      if (write.kind === "task")
        return isSameField(row, was, "owner") ? write : null
      if (write.kind === "dateMark") return write
      const kept = Object.entries(write.fields).filter(([name]) =>
        isSameField(row, was, name),
      )
      const fields = Object.fromEntries(kept) as Partial<SeriesEventFields>
      return { ...write, fields }
    }

    const ready: SeriesWrite[] = []
    for (const write of undo) {
      const row = await tx.get(TABLES[write.kind], write.record)
      const prepared = prepare(write, row)
      if (prepared) ready.push(prepared)
    }
    await applyWrites(tx, ready)
    if (!edited?.to || !edited.event) return
    const { from, to, event } = edited
    const content = await readContent(tx)
    const again = shownAfterUndo(content, from, event, browserClock)
    tx.moved({ from: to, to: again })
  }

/**
 * Changes an event that shows once, as the student saw it. False when it is not that one any
 * more: it can repeat since, and all of its dates would change without a word.
 */
export const changeOnce =
  (seen: SeenDate, changes: Partial<EventFields>): WorkspaceWork<boolean> =>
  async (tx) => {
    const date = findShown(await readContent(tx), seen, browserClock)
    if (!date || date.event.repeat) return false
    return changePersonalEvent(date.event.id, changes)(tx)
  }

/**
 * Whether the series of a date is there, with or without that date: the one that it names,
 * or the one that its own event started since, when another place made it repeat. After
 * "Jamais", an event still names the series before.
 */
export const hasSeriesOf = (
  { events }: SeriesContent,
  { event: id, name }: SeenDate,
): boolean =>
  events.some((event) => {
    const family = familyOf(event)
    return event.repeat && (family === id || family === name?.event)
  })

/** An event that is gone, and is added again. */
export type LostEvent = {
  seen: SeenDate
  /** The rule is the one of its series, which must be gone too. */
  withItsSeries: boolean
}

/**
 * Adds again an event that is gone, and nothing (null) while something of it shows: its
 * date, or its series when that one would be added too. The screen can hear of it later.
 */
export const whenGone =
  <R>(
    { seen, withItsSeries }: LostEvent,
    add: WorkspaceWork<R>,
  ): WorkspaceWork<R | null> =>
  async (tx) => {
    const content = await readContent(tx)
    const { is } = stateOfSeen(content, seen, browserClock)
    if (is !== "gone") return null
    return withItsSeries && hasSeriesOf(content, seen) ? null : add(tx)
  }

/** Adds an event that repeats, and gives what takes it back while nothing of it changed. */
export const addSeries =
  (
    fields: NewEventFields,
  ): WorkspaceWork<{ id: string; undo: WorkspaceWork<void> }> =>
  async (tx) => {
    const id = await addPersonalEvent(fields)(tx)
    const undo: SeriesWrite[] = [
      { do: "delete", kind: "personalEvent", record: id, tasks: [] },
    ]
    const added = (await readContent(tx)).events.find((one) => one.id === id)!
    const left = await readLeft(tx, added, { writes: [], undo })
    return { id, undo: undoSeries(undo, left) }
  }

export type SeriesResult =
  | {
      status: "saved"
      /** The date where the edit left it. Null once it is deleted. */
      shown: SeenDate | null
      undo: WorkspaceWork<void>
    }
  /** The rows changed since the question: nothing is written. */
  | {
      status: "changed"
      /** To ask again. Null when the edit can no longer be written. */
      asked: AskedQuestion | null
    }

/**
 * Writes an edit with the answer of the student, and gives what takes all of it back. When
 * the dates or the tasks are no longer those that the question told, it writes nothing.
 */
export const editSeries =
  (
    request: SeriesRequest,
    asked: AskedQuestion,
    answer: SeriesAnswer,
  ): WorkspaceWork<SeriesResult> =>
  async (tx) => {
    const content = await readContent(tx)
    const answered = planAnswer(
      content,
      request,
      { asked, answer, ids: createIds() },
      browserClock,
    )
    if (!answered)
      return {
        status: "changed",
        asked: askAbout(content, request, browserClock, new Date()),
      }
    const { plan, date } = answered
    await applyWrites(tx, plan.writes)
    const left = await readLeft(tx, date.event, plan)
    const shown =
      plan.event === null
        ? null
        : shownAfter(
            await readContent(tx),
            plan.event,
            { day: date.day, edit: request.edit },
            intlClock,
          )
    // The screen can be older than what is stored: it goes there from where it is.
    for (const from of [seenOf(date), request]) tx.moved({ from, to: shown })
    const edited = { from: seenOf(date), to: shown, event: plan.event }
    return { status: "saved", shown, undo: undoSeries(plan.undo, left, edited) }
  }

/**
 * The event that a task of this date belongs to. A date that a series gives becomes an
 * event of its own first, and the undo of the task leaves it so: nothing of it shows. Null
 * when the date shows no more, or left the day where the student saw it.
 */
export async function holdDate(
  tx: WorkspaceTransaction,
  seen: SeenDate,
): Promise<string | null> {
  const content = await readContent(tx)
  const plan = planOwnDate(content, seen, browserClock, createIds())
  if (!plan?.event) return null
  await applyWrites(tx.withoutUndo, plan.writes)
  const from = findShown(content, seen, browserClock)
  if (from && from.event.id !== plan.event) {
    const edited = { day: from.day, edit: { do: "own" } } as const
    const now = await readContent(tx)
    const to = shownAfter(now, plan.event, edited, intlClock)
    tx.moved({ from: seenOf(from), to })
  }
  return plan.event
}

/** Where the tasks of an event show. Null when it shows no date. */
export function dateOfTasks(rows: SeriesRows, id: string): SeenDate | null {
  const open = { event: id, day: null }
  const date = findDate(seriesContentOf(rows), open, intlClock)
  return date?.event.id === id ? seenOf(date) : null
}

/** That date, when it is still on the day where the student saw it. */
export function findOnDay(rows: SeriesRows, seen: SeenDate) {
  const date = findShown(seriesContentOf(rows), seen, browserClock)
  return date && isOnDay(date, seen, browserClock) ? date : null
}

/** The ids of the events that show the date of this name: more than one when parts share it. */
export const eventsNamed = (rows: SeriesRows, name: DateOf) =>
  eventsOfDate(seriesContentOf(rows), name, intlClock).map(({ id }) => id)

/**
 * Whether this event is there apart from the date of this name, which another one shows: it
 * shows a date of that name too, or it left that family.
 */
export function hasOwnDate(rows: SeriesRows, id: string, name: DateOf) {
  const event = seriesContentOf(rows).events.find((one) => one.id === id)
  if (!event) return false
  return familyOf(event) !== name.event || eventsNamed(rows, name).includes(id)
}

/** Whether this event shows that date, and no other one. */
export async function isOnlyDate(
  tx: WorkspaceTransaction,
  id: string,
  seen: SeenDate,
): Promise<boolean> {
  const date = findOnDay(await readRows(tx), seen)
  return date?.event.id === id && !date.event.repeat
}
