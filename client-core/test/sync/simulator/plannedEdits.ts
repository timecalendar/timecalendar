import {
  dateFormValuesOf,
  type DateMark,
  datesBetween,
  type Day,
  type EventFormValues,
  familyOf,
  findShown,
  firstDate,
  intlClock,
  isOnDay,
  openOf,
  planSeriesEdit,
  questionOfSeriesEdit,
  type RuleChange,
  type SeenDate,
  seenOf,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEdit,
  type SeriesEvent,
  type SeriesIds,
  type SeriesQuestion,
  type SeriesTask,
  type SeriesWrite,
  type ShownDate,
  type StudentClock,
} from "../../../src/events"
import type {
  Edit,
  ExamChoice,
  Fields,
  LocalRecord,
} from "../../../src/sync/contract"
import { getDerivedId } from "../../../src/sync/engine"
import {
  addDays,
  dayOf,
  numberOf,
  ownerIn,
  toInstant,
  wallAt,
  weekdayOf,
} from "./calendar"
import { toText } from "./toText"

// What an app does between a date on its screen and the records that it writes, as
// `README.md` says: the form, the question, the plan in the transaction that writes, and
// the undo.

const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE

/** What the student does with the form of a date, or with its details. */
export type DateEdit =
  | {
      do: "change"
      title?: string
      place?: string
      notes?: string
      /** How many days later, and the new hour with its length in minutes. */
      days?: number
      hour?: readonly [start: string, minutes: number]
      /** Null is "Jamais". */
      repeat?: RuleChange | null
    }
  | { do: "delete" }
  | { do: "exam"; exam: ExamChoice }
  | { do: "task"; text: string }

export type NewEvent = {
  title: string
  day: Day
  hour: readonly [start: string, minutes: number]
  /** The end is there too: an event without one has no last date to judge. */
  repeat?: RuleChange & { until: Day }
}

type StoredEvent = Omit<SeriesEvent, "id" | "time"> & {
  time: { startsAt: string; endsAt: string }
}

export function contentOf(records: readonly LocalRecord[]): SeriesContent {
  const of = <T extends object>(name: string) =>
    records.flatMap(({ kind, record, fields }) =>
      kind === name ? [{ ...(fields as unknown as T), id: record }] : [],
    )
  return {
    events: of<StoredEvent>("personalEvent").map(({ time, ...event }) => ({
      ...event,
      time: {
        startsAt: new Date(time.startsAt),
        endsAt: new Date(time.endsAt),
      },
    })),
    marks: of<DateMark>("dateMark"),
    tasks: of<Omit<SeriesTask, "id">>("task"),
  }
}

/** With the times in text, as an app saves them. */
const toFields = (fields: object) =>
  JSON.parse(JSON.stringify(fields)) as Fields

/** What the write function of an app gets. A deletion takes the tasks of its event. */
export const toEdit = (write: SeriesWrite): Edit => {
  const { kind, record } = write
  if (write.do === "delete") return { do: "delete", kind, record }
  const isRepair = "by" in write && write.by === "repair"
  return {
    do: write.do,
    kind,
    record,
    fields: toFields(write.fields),
    ...(isRepair && { isRepair }),
  }
}

const createIds = (newId: () => string): SeriesIds => ({
  dateMark: ({ event, day }) => getDerivedId("dateMark", event, day),
  changedDate: ({ event, day }) => getDerivedId("changedDate", event, day),
  newId,
})

// --- The screen ----------------------------------------------------------------

/** No simulated event is outside of these days. */
const RANGE = { from: new Date("2026-08-01"), to: new Date("2027-08-01") }

export type Shown = ShownDate<SeriesEvent>
export const datesOnScreen = (records: readonly LocalRecord[]): Shown[] =>
  datesBetween(contentOf(records), RANGE, intlClock)

/** Where the apps show the tasks of each event. */
export const holdersOnScreen = (records: readonly LocalRecord[]) =>
  firstDate(contentOf(records), intlClock)

/** By its rank on the screen, or the first one of a day. */
export const pickDate = (
  records: readonly LocalRecord[],
  on: number | Day,
): Shown | undefined => {
  const dates = datesOnScreen(records)
  return typeof on === "number"
    ? dates[on % (dates.length || 1)]
    : dates.find(
        ({ startsAt }) =>
          dayOf(Math.floor(wallAt(startsAt.getTime()) / DAY)) === on,
      )
}

// --- The form ------------------------------------------------------------------

type Change = Extract<DateEdit, { do: "change" }>

const lengthOf = ({ startsAt, endsAt }: EventFormValues) =>
  endsAt.getTime() - startsAt.getTime()

/** What the form shows when it is saved. */
function fillForm(
  opened: EventFormValues,
  { title, place, notes, days = 0, hour, repeat }: Change,
): EventFormValues {
  const wall = new Date(wallAt(opened.startsAt.getTime())).toISOString()
  const typed = addDays(wall.slice(0, 10), days)
  // The form moves its day to the first picked one, when the picked days leave it out.
  const picked: readonly number[] = repeat?.weekdays ?? []
  const day =
    [0, 1, 2, 3, 4, 5, 6]
      .map((later) => addDays(typed, later))
      .find((one) => picked.includes(weekdayOf(numberOf(one)))) ?? typed
  const startsAt = new Date(toInstant(day, hour?.[0] ?? wall.slice(11, 16)))
  const isMoved = day !== wall.slice(0, 10) || hour !== undefined
  const length = hour ? hour[1] * MINUTE : lengthOf(opened)
  return {
    ...opened,
    ...(isMoved && {
      startsAt,
      endsAt: new Date(startsAt.getTime() + length),
    }),
    ...(title !== undefined && { title }),
    ...(place !== undefined && { location: place }),
    ...(notes !== undefined && { description: notes }),
  }
}

export type Form = {
  /** The date on screen when the form opened. */
  seen: SeenDate
  edit: SeriesEdit
  /** Written beside it, on the event that then holds the date. */
  task: string | null
}

export function fill(shown: Shown, edit: DateEdit): Form {
  const seen = seenOf(shown)
  if (edit.do === "delete") return { seen, edit, task: null }
  if (edit.do === "exam")
    return { seen, edit: { do: "own", exam: edit.exam }, task: null }
  if (edit.do === "task") return { seen, edit: { do: "own" }, task: edit.text }
  const opened = dateFormValuesOf(shown)
  const { repeat } = edit
  const isNew = !shown.event.repeat && shown.day === null
  return {
    seen,
    edit: {
      do: "change",
      form: { opened, saved: fillForm(opened, edit), zone: "Europe/Paris" },
      ...(repeat !== undefined && {
        repeat: repeat && isNew ? { zone: "Europe/Paris", ...repeat } : repeat,
      }),
    },
    task: null,
  }
}

const dayAt = (at: Date) => Math.floor(wallAt(at.getTime()) / DAY)
const STUDENT: StudentClock = {
  clock: intlClock,
  isSameDay: (a, b) => dayAt(a) === dayAt(b),
}

/** Where the date on screen is now. Null when it is gone. */
function findOpened(content: SeriesContent, { seen, edit }: Form) {
  const found = findShown(content, seen, STUDENT)
  // What can be written without a question goes only to the day on screen.
  const isAsked = edit.do === "change"
  return found && (isAsked || isOnDay(found, seen, STUDENT))
    ? openOf(found)
    : null
}

export function ask(
  records: readonly LocalRecord[],
  form: Form,
): SeriesQuestion | null {
  const content = contentOf(records)
  const open = findOpened(content, form)
  const input = { content, edit: form.edit, clock: intlClock }
  return open && questionOfSeriesEdit({ ...input, open })
}

export const answersTo = (question: SeriesQuestion): SeriesAnswer[] =>
  question.ask === "choose"
    ? question.answers.map(({ answer }) => answer)
    : [question.answer]

export type Plan = {
  /** Of the date, before the edit. */
  family: string
  edits: readonly Edit[]
  undo: readonly SeriesWrite[]
}

/** In the transaction that writes, with what is stored then. Null: ask again. */
export function plan(
  records: readonly LocalRecord[],
  form: Form,
  asked: { question: SeriesQuestion; answer: SeriesAnswer },
  newId: () => string,
): Plan | null {
  const content = contentOf(records)
  const open = findOpened(content, form)
  if (!open) return null
  const { edit, task } = form
  const input = { content, open, edit, ...asked }
  const ids = createIds(newId)
  const planned = planSeriesEdit({ ...input, clock: intlClock, ids })
  if (!planned) return null
  const { writes, undo, event } = planned
  const edits = writes.map(toEdit)
  const opened = content.events.find(({ id }) => id === input.open.event)
  const family = opened ? familyOf(opened) : input.open.event
  if (task === null) return { family, edits, undo }
  if (event === null) return null
  const [kind, record] = ["task", newId()] as const
  const fields = {
    owner: { personalEvent: event },
    text: task,
    done: false,
    position: "a0",
  }
  return {
    family,
    edits: [...edits, { do: "create", kind, record, fields }],
    // The date stays an event of its own, and nothing of it shows.
    undo: [{ do: "delete", kind, record }],
  }
}

/** A new event, with its rule at once when it repeats. */
export function newEvent(
  { title, day, hour: [start, minutes], repeat }: NewEvent,
  record: string,
): Edit {
  const startsAt = toInstant(day, start)
  const { every = 1, unit = "week", weekdays = null, until } = repeat ?? {}
  return {
    do: "create",
    kind: "personalEvent",
    record,
    fields: {
      title,
      color: "#E91E63",
      time: {
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(startsAt + minutes * MINUTE).toISOString(),
      },
      location: "Gymnase",
      // Nothing for the note and the exam mark, as in the apps: a null says "cleared".
      ...(repeat && {
        repeat: {
          from: day,
          shift: 0,
          every,
          unit,
          // One day alone is the one of the date: no rule names it.
          weekdays: weekdays && weekdays.length > 1 ? [...weekdays] : null,
          until: until ?? null,
          zone: "Europe/Paris",
        },
        partOf: null,
      }),
    },
  }
}

// --- The undo ------------------------------------------------------------------

const keyOf = ({ kind, record }: Pick<LocalRecord, "kind" | "record">) =>
  `${kind}/${record}`
const toStored = ({ kind, record, fields }: LocalRecord) =>
  [keyOf({ kind, record }), fields] as const

/** What says which dates these families show, by event and by mark. */
function placesOf(
  records: readonly LocalRecord[],
  families: ReadonlySet<string>,
): string {
  const { events, marks } = contentOf(records)
  const places = [
    ...events
      .filter((event) => families.has(familyOf(event)))
      .map(({ id, time, repeat = null, partOf = null }) =>
        toText({ id, ...toFields(time), repeat, partOf }),
      ),
    ...marks
      .filter(({ date }) => families.has(date.event))
      .map(({ date, hidden }) => toText({ ...date, hidden })),
  ]
  return places.toSorted().join("\n")
}

/**
 * All of an edit is taken back, or nothing is: half of an undo would leave a date twice
 * or none. What its writes give depends on the whole family, so it does nothing once an
 * event or a mark of it is gone, new or elsewhere. A title or a note that changed since is
 * left as it is, and so is a task that has another place. But an event that the undo would
 * delete holds them, so nothing is taken back once it has one of its own.
 * `left`: the records as the edit left them. Null when nothing can be taken back.
 */
export function takeBack(
  { edits: done, undo, family }: Plan,
  left: ReadonlyMap<string, LocalRecord>,
  records: readonly LocalRecord[],
): readonly Edit[] | null {
  const written = new Set(done.map(({ record }) => record))
  const { events } = contentOf([...left.values()])
  // A part can leave its family with the edit.
  const others = events.filter(({ id }) => written.has(id)).map(familyOf)
  const families = new Set([family, ...others])
  // A new task takes nothing of its date back.
  const isAboutDates = undo.some(({ kind }) => kind !== "task")
  const isInPlace =
    placesOf([...left.values()], families) === placesOf(records, families)
  if (isAboutDates && !isInPlace) return null

  const now = new Map(records.map(toStored))
  const undone = new Set(undo.map(({ record }) => record))
  const edits: Edit[] = []
  for (const write of undo) {
    const edit = toEdit(write)
    const [present, was] = [now.get(keyOf(write)), left.get(keyOf(write))]
    if (edit.do === "create") {
      edits.push(edit)
      continue
    }
    // Only a task can be gone.
    if (!present || !was) continue
    if (edit.do === "delete") {
      const isAsLeft = toText(present) === toText(was.fields)
      const hasOthers = records.some(
        ({ kind, record, fields }) =>
          kind === "task" &&
          ownerIn(fields) === write.record &&
          !("tasks" in write && write.tasks.includes(record)) &&
          !undone.has(record),
      )
      if (!isAsLeft || hasOthers) return null
      edits.push(edit)
      continue
    }
    const kept = Object.entries(edit.fields).filter(
      ([name]) =>
        toText(present[name] ?? null) === toText(was.fields[name] ?? null),
    )
    if (kept.length > 0)
      edits.push({ ...edit, fields: Object.fromEntries(kept) })
  }
  return edits
}
