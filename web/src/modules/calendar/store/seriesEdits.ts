import {
  type AnswerDates,
  datesBetween,
  datesOfAnswer,
  findDate,
  intlClock,
  isSameValue,
  type OpenDate,
  planSeriesEdit,
  questionOfSeriesEdit,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEdit,
  type SeriesEvent,
  type SeriesEventFields,
  type SeriesIds,
  type SeriesQuestion,
  type SeriesWrite,
  type ShownDate,
} from "@timecalendar/client-core/events"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import { isSameDay } from "date-fns"
import { eventFieldsOfRow } from "../business/personalEvents"
import { rowOfTask } from "../business/tasks"
import { UndoRefusedError } from "./storeErrors"
import { newId, rowTime } from "./workspaceEdits"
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

const readContent = async (tx: WorkspaceTransaction) =>
  seriesContentOf({
    personalEvents: await tx.all("personalEvents"),
    dateMarks: await tx.all("dateMarks"),
    tasks: await tx.all("tasks"),
  })

/** What the student does, and on which date. */
export type SeriesRequest = {
  open: OpenDate
  /** When this date started on the screen. */
  shownAt: Date
  edit: SeriesEdit
}

/** A question and all that it says, from the same rows. */
export type AskedQuestion = {
  question: SeriesQuestion
  /** What each answer is about. */
  dates: Partial<Record<SeriesAnswer, AnswerDates>>
}

const answersOf = (question: SeriesQuestion): readonly SeriesAnswer[] =>
  question.ask === "choose"
    ? question.answers.map(({ answer }) => answer)
    : [question.answer]

/**
 * The date of the screen, where it is now. A series that repeats no more keeps its id, and
 * its only event can be on another day: that is not the date that was open.
 */
export function findShown(
  content: SeriesContent,
  { open, shownAt }: Pick<SeriesRequest, "open" | "shownAt">,
): ShownDate<SeriesEvent> | null {
  const date = findDate(content, open, intlClock)
  const isElsewhere =
    open.day !== null &&
    date?.day === null &&
    !isSameDay(date.startsAt, shownAt)
  return date && !isElsewhere ? date : null
}

/** The date can be in another series since, when its own was cut elsewhere. */
const followDate = (
  open: OpenDate,
  { event, day }: ShownDate<SeriesEvent>,
): OpenDate =>
  open.day !== null && day !== null ? { event: event.id, day } : open

/** Null when the edit cannot be written: often, the date shows no more. */
export function askAbout(
  content: SeriesContent,
  request: SeriesRequest,
): AskedQuestion | null {
  const shown = findShown(content, request)
  if (!shown) return null
  const open = followDate(request.open, shown)
  const input = { open, edit: request.edit, content, clock: intlClock }
  const question = questionOfSeriesEdit(input)
  if (!question) return null
  const now = new Date()
  const dates: AskedQuestion["dates"] = {}
  for (const answer of answersOf(question))
    dates[answer] = datesOfAnswer({ ...input, now }, answer) ?? undefined
  return { question, dates }
}

/** What to ask before an edit is written. */
export const askSeries =
  (request: SeriesRequest): WorkspaceWork<AskedQuestion | null> =>
  async (tx) =>
    askAbout(await readContent(tx), request)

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

/** The rows that an undo is about, as the edit left them. */
async function readLeft(
  tx: WorkspaceTransaction,
  undo: readonly SeriesWrite[],
): Promise<ReadonlyMap<string, Row>> {
  const left = new Map<string, Row>()
  for (const { kind, record } of undo) {
    const row = await tx.get(TABLES[kind], record)
    if (row) left.set(record, row)
  }
  return left
}

/**
 * All of the edit is taken back, or nothing is: half of an undo would leave a date twice or
 * none. So it is refused once another device or tab changed what it is about. What only
 * followed the series is let go instead, and so is a task that has another place since.
 */
const undoSeries =
  (
    undo: readonly SeriesWrite[],
    left: ReadonlyMap<string, Row>,
  ): WorkspaceWork<void> =>
  async (tx) => {
    const events = new Set((await tx.all("personalEvents")).map(({ id }) => id))
    for (const { do: action, kind, record } of undo)
      if (action === "create" && kind === "personalEvent") events.add(record)
    const tasks = await tx.all("tasks")
    const undone = new Set(undo.map(({ record }) => record))

    const isHere = (owner: SeriesOwner) =>
      "personalEvent" in owner && events.has(owner.personalEvent)
    const prepare = (write: SeriesWrite, row?: Row): SeriesWrite | null => {
      const { kind } = write
      const was = left.get(write.record)
      if (write.do === "create") {
        if (kind !== "task" || isHere(write.fields.owner)) return write
        throw new UndoRefusedError()
      }
      if (kind === "task" && write.do === "change") {
        if (!row || !was || !isSameField(row, was, "owner")) return null
        if (isHere(write.fields.owner)) return write
        throw new UndoRefusedError()
      }
      const isRepair = "by" in write && write.by === "repair"
      if (!row || !was) {
        if (isRepair) return null
        throw new UndoRefusedError()
      }
      if (write.do === "delete") {
        const hasOthers =
          kind === "personalEvent" &&
          tasks.some(
            ({ id, owner }) =>
              owner === write.record &&
              !write.tasks.includes(id) &&
              !undone.has(id),
          )
        if (isSameRow(row, was) && !hasOthers) return write
        throw new UndoRefusedError()
      }
      const kept = Object.entries(write.fields).filter(([name]) =>
        isSameField(row, was, name),
      )
      if (isRepair) return { ...write, fields: Object.fromEntries(kept) }
      if (kept.length === Object.keys(write.fields).length) return write
      throw new UndoRefusedError()
    }

    const ready: SeriesWrite[] = []
    for (const write of undo) {
      const row = await tx.get(TABLES[write.kind], write.record)
      const prepared = prepare(write, row)
      if (prepared) ready.push(prepared)
    }
    await applyWrites(tx, ready)
  }

type SeriesOwner = SeriesContent["tasks"][number]["owner"]

export type SeriesResult =
  | {
      status: "saved"
      /** The date where the edit left it. Null once it is deleted. */
      shown: OpenDate | null
      undo: WorkspaceWork<void>
    }
  /** The rows changed since the question: nothing is written. */
  | {
      status: "changed"
      /** To ask again. Null when the edit can no longer be written. */
      asked: AskedQuestion | null
    }

/** The date that an edit leaves open, by the event that holds it now. */
function shownAfter(
  content: SeriesContent,
  event: string,
  { open, edit }: SeriesRequest,
): OpenDate {
  if (edit.do !== "change") return { ...open, event }
  const { startsAt, endsAt } = edit.form.saved
  const range = { from: startsAt, to: new Date(endsAt.getTime() + 1) }
  const date = datesBetween(content, range, intlClock).find(
    (one) =>
      one.event.id === event && one.startsAt.getTime() === startsAt.getTime(),
  )
  return { event, day: date ? date.day : open.day }
}

/**
 * Writes an edit with the answer of the student, and gives what takes all of it back. When
 * the dates or the tasks are no longer those that the question told, it writes nothing.
 */
export const editSeries =
  (
    request: SeriesRequest,
    asked: SeriesQuestion,
    answer: SeriesAnswer,
  ): WorkspaceWork<SeriesResult> =>
  async (tx) => {
    const content = await readContent(tx)
    const date = findShown(content, request)
    const { edit } = request
    const plan =
      date &&
      planSeriesEdit({
        open: followDate(request.open, date),
        edit,
        content,
        clock: intlClock,
        question: asked,
        answer,
        ids: createIds(),
      })
    if (!plan) return { status: "changed", asked: askAbout(content, request) }
    await applyWrites(tx, plan.writes)
    const left = await readLeft(tx, plan.undo)
    const shown =
      plan.event === null
        ? null
        : shownAfter(await readContent(tx), plan.event, request)
    return { status: "saved", shown, undo: undoSeries(plan.undo, left) }
  }

/**
 * The event that a task of this date belongs to. A date that a series gives becomes an
 * event of its own first: the tasks of a series show on its first date. The undo of the
 * task leaves it so, and nothing of it shows. Null when the date shows no more.
 */
export async function holdDate(
  tx: WorkspaceTransaction,
  open: OpenDate,
): Promise<string | null> {
  const content = await readContent(tx)
  const date = findDate(content, open, intlClock)
  if (!date) return null
  const input = {
    open: followDate(open, date),
    edit: { do: "own" } as const,
    content,
    clock: intlClock,
  }
  const question = questionOfSeriesEdit(input)
  if (!question || question.ask === "choose") return null
  const plan = planSeriesEdit({
    ...input,
    question,
    answer: question.answer,
    ids: createIds(),
  })
  if (!plan) return null
  await applyWrites(tx.withoutUndo, plan.writes)
  return plan.event
}

/** The date of a series that shows on a day of the student. */
export async function findDateOn(
  tx: WorkspaceTransaction,
  event: string,
  day: { from: Date; to: Date },
): Promise<OpenDate | null> {
  const dates = datesBetween(await readContent(tx), day, intlClock)
  const date = dates.find(
    (one) => one.event.id === event && one.startsAt >= day.from,
  )
  return date ? { event, day: date.day } : null
}
