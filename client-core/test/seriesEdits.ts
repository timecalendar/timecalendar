import examples from "../examples/repeats.json"
import * as events from "../src/events"

// What a student and the other devices see of an edit, for the tests of `planSeriesEdit`.

export const clock = events.intlClock

type Stored = Omit<events.SeriesEvent, "id" | "time"> & { time: StoredTime }
type StoredTime = { startsAt: string; endsAt: string }

const { edited, edits } = examples
const storedEvents = edited.events as Record<string, Stored>
const storedTasks = edited.tasks as Record<
  string,
  Omit<events.SeriesTask, "id">
>

const readTime = ({ startsAt, endsAt }: StoredTime): events.EventTime => ({
  startsAt: new Date(startsAt),
  endsAt: new Date(endsAt),
})

type StoredForm = Omit<events.EventFormValues, "startsAt" | "endsAt"> &
  StoredTime
type StoredEdit =
  | (Omit<Extract<events.SeriesEdit, { do: "change" }>, "form"> & {
      /** `saved` has only what differs. */
      form: { opened: StoredForm; saved: Partial<StoredForm> }
    })
  | Exclude<events.SeriesEdit, { do: "change" }>

export type Step = {
  open: events.OpenDate
  edit: StoredEdit
  /** What was asked, when the content changed since. */
  asked?: events.SeriesQuestion
  question: events.SeriesQuestion | null
  answer: events.SeriesAnswer
  event: string | null
  /** When that date starts, where the form or the content said something else. */
  startsAt?: string
  writes: unknown[] | null
  calendar: string[] | null
  undo?: unknown[]
}

export type Example = {
  name: string
  events: string[]
  marks: events.DateMark[]
  tasks: string[]
  from: string
  to: string
  steps: Step[]
}

export const EXAMPLES = edits as unknown as Example[]

export function contentOf(example: Example): events.SeriesContent {
  return {
    events: example.events.map((id) => {
      const event = storedEvents[id]
      if (!event) throw new Error(`Unknown event ${id}`)
      return { ...event, id, time: readTime(event.time) }
    }),
    marks: example.marks,
    tasks: example.tasks.map((id) => {
      const task = storedTasks[id]
      if (!task) throw new Error(`Unknown task ${id}`)
      return { ...task, id }
    }),
  }
}

export const editOf = ({ edit }: Step): events.SeriesEdit => {
  if (edit.do !== "change") return edit
  const { opened, saved } = edit.form
  const read = (form: StoredForm) => ({ ...form, ...readTime(form) })
  return {
    ...edit,
    form: {
      opened: read(opened),
      saved: read({ ...opened, ...saved }),
      zone: "Europe/Paris",
    },
  }
}

/** Also when nothing should be asked: nothing may be written then. */
export const askedIn = ({
  asked,
  question,
  answer,
}: Step): events.SeriesQuestion =>
  asked ??
  question ?? { ask: "nothing", answer, dates: 1, tasks: 0, sentence: null }

/** Ids that say what they are for. */
export function createIds(): events.SeriesIds {
  let count = 0
  return {
    dateMark: ({ event, day }) => `mark of ${event} ${day}`,
    changedDate: ({ event, day }) => `date of ${event} ${day}`,
    newId: () => `new ${(count += 1)}`,
  }
}

/** The marks have no id in what the apps give. */
const isMark =
  (record: string) =>
  ({ date }: events.DateMark) =>
    record === createIds().dateMark(date)

/**
 * The content once another device received a record. `refused` holds the ids that the
 * account does not have, because it refused to create them.
 */
export function receive(
  { events: all, marks, tasks }: events.SeriesContent,
  write: events.SeriesWrite,
  refused: ReadonlySet<string> = new Set(),
): events.SeriesContent {
  const { kind, record } = write
  if (refused.has(record)) return { events: all, marks, tasks }
  const has = {
    personalEvent: all.some(({ id }) => id === record),
    dateMark: marks.some(isMark(record)),
    task: tasks.some(({ id }) => id === record),
  }[kind]
  if (has === (write.do === "create"))
    throw new Error(`Cannot ${write.do} ${kind} ${record}`)
  if (write.kind === "personalEvent") {
    const others = all.filter(({ id }) => id !== record)
    if (write.do === "delete") {
      const owned = tasks.filter(
        ({ owner }) =>
          "personalEvent" in owner && owner.personalEvent === record,
      )
      if (owned.map(({ id }) => id).join() !== write.tasks.join())
        throw new Error(`Other tasks than those of ${record}`)
      return {
        events: others,
        marks,
        tasks: tasks.filter((task) => !owned.includes(task)),
      }
    }
    const event =
      write.do === "create"
        ? { id: record, ...write.fields }
        : { ...all.find(({ id }) => id === record), ...write.fields }
    return { events: [...others, event as events.SeriesEvent], marks, tasks }
  }
  if (write.kind === "dateMark")
    return {
      events: all,
      marks:
        write.do === "create"
          ? [...marks, write.fields]
          : marks.map((mark) =>
              isMark(record)(mark) ? { ...mark, ...write.fields } : mark,
            ),
      tasks,
    }
  if (write.do === "delete")
    return {
      events: all,
      marks,
      tasks: tasks.filter(({ id }) => id !== record),
    }
  return {
    events: all,
    marks,
    tasks:
      write.do === "create"
        ? [...tasks, { id: record, ...write.fields }]
        : tasks.map((task) =>
            task.id === record ? { ...task, ...write.fields } : task,
          ),
  }
}

export const receiveAll = (
  content: events.SeriesContent,
  writes: readonly events.SeriesWrite[],
  refused?: ReadonlySet<string>,
) => writes.reduce((before, write) => receive(before, write, refused), content)

/** What the account holds once two devices wrote without having seen each other. */
export function receiveBoth(
  content: events.SeriesContent,
  [first, second]: readonly [events.SeriesWrite[], events.SeriesWrite[]],
) {
  const typed = new Set(
    first.flatMap((write) =>
      write.do === "change" && write.by === "student"
        ? Object.keys(write.fields).map((name) => `${write.record} ${name}`)
        : [],
    ),
  )
  return second.reduce(
    (present, write) => {
      const { do: action, kind, record } = write
      const { events: all, tasks, marks } = present
      const has =
        kind === "dateMark"
          ? marks.some(({ date }) => createIds().dateMark(date) === record)
          : [...all, ...tasks].some(({ id }) => id === record)
      if (action !== "create" && !has) return present
      if (kind === "dateMark" && has) {
        const { hidden } = write.fields
        return receive(present, { ...write, do: "change", fields: { hidden } })
      }
      // Both made the same date an event of its own: the copies are the same.
      if (action === "create" && has) return present
      if (kind !== "personalEvent" || action === "create")
        return receive(present, write)
      if (action === "change") {
        // What was typed on the other device wins over a repair.
        const fields = Object.fromEntries(
          Object.entries(write.fields).filter(
            ([name]) =>
              write.by === "student" || !typed.has(`${record} ${name}`),
          ),
        )
        return receive(present, { ...write, fields })
      }
      const owned = tasks.filter(
        ({ owner }) =>
          "personalEvent" in owner && owner.personalEvent === record,
      )
      return receive(present, { ...write, tasks: owned.map(({ id }) => id) })
    },
    receiveAll(content, first),
  )
}

/** The content without the tasks that these records delete by themselves. */
export const withoutTasksOf = (
  content: events.SeriesContent,
  writes: readonly events.SeriesWrite[],
): events.SeriesContent => ({
  ...content,
  tasks: content.tasks.filter(
    ({ id }) =>
      !writes.some(
        ({ do: action, kind, record }) =>
          action === "delete" && kind === "task" && record === id,
      ),
  ),
})

/**
 * The tasks of the account once the queue of a device sent these records, each with its
 * event. It sends only the last move of a task, and none for those of a deleted event. The
 * account then deletes the tasks that it has on that event, and not those of the device.
 */
export function tasksInAccount(
  { tasks }: events.SeriesContent,
  writes: readonly events.SeriesWrite[],
): string[] {
  const sent = writes.filter(
    (write, rank) =>
      write.kind !== "task" ||
      write.do === "delete" ||
      !writes
        .slice(rank + 1)
        .some(
          (later) =>
            (later.kind === "task" && later.record === write.record) ||
            (later.kind === "personalEvent" &&
              later.do === "delete" &&
              later.tasks.includes(write.record)),
        ),
  )
  const ownerOf = ({ owner }: Pick<events.SeriesTask, "owner">) =>
    "personalEvent" in owner ? owner.personalEvent : ""
  const owners = new Map(tasks.map((task) => [task.id, ownerOf(task)]))
  for (const write of sent)
    if (write.kind === "task") {
      const { record } = write
      if (write.do === "delete") owners.delete(record)
      else if (write.do === "create" || owners.has(record))
        owners.set(record, ownerOf(write.fields))
    } else if (write.kind === "personalEvent" && write.do === "delete")
      for (const [id, owner] of owners)
        if (owner === write.record) owners.delete(id)
  return [...owners].map(([id, owner]) => `${id} on ${owner}`).sort()
}

/** Those of the device itself. */
export const tasksOnDevice = (
  content: events.SeriesContent,
  writes: readonly events.SeriesWrite[],
) => tasksInAccount(receiveAll(content, writes), [])

const fieldOf = (name: string, value: unknown): object => ({ [name]: value })

/** A message can also end between two fields of one change. */
export const piecesOf = (
  writes: readonly events.SeriesWrite[],
): events.SeriesWrite[] =>
  writes.flatMap((write): events.SeriesWrite[] =>
    write.do === "change" && write.kind === "personalEvent"
      ? Object.entries(write.fields).map(([name, value]) => ({
          ...write,
          fields: fieldOf(name, value) as Partial<events.SeriesEventFields>,
        }))
      : [write],
  )

/** Up to the record that gives a part of the same day as another one a family of its own. */
export const leavingWrites = (writes: readonly events.SeriesWrite[]) =>
  writes.slice(
    0,
    1 +
      writes.findLastIndex(
        (write) =>
          write.do === "change" &&
          write.kind === "personalEvent" &&
          Object.keys(write.fields).join() === "partOf" &&
          write.fields.partOf === null,
      ),
  )

export type Range = { from: Date; to: Date }

export type Row = {
  date: events.ShownDate<events.SeriesEvent>
  tasks: events.SeriesTask[]
}

/**
 * The dates of a range that holds the first one of every series, with their tasks.
 * `refused` holds what the account does not have.
 */
export function calendarOf(
  content: events.SeriesContent,
  range: Range,
  refused: ReadonlySet<string> = new Set(),
): Row[] {
  const rows = events
    .datesBetween(content, range, clock)
    .map((date): Row => ({ date, tasks: [] }))
  // The date where the apps show the tasks of each event.
  const holders = events.firstDate(content, clock)
  for (const task of content.tasks) {
    const { owner, text } = task
    const id = "personalEvent" in owner ? owner.personalEvent : ""
    if (!refused.has(id) && !content.events.some((event) => event.id === id))
      throw new Error(`${text} belongs to an event that is gone`)
    const holder = holders.get(id)
    rows
      .find(
        ({ date }) =>
          date.event.id === holder?.event.id && date.day === holder.day,
      )
      ?.tasks.push(task)
  }
  return rows
}

const minute = (date: Date) => `${date.toISOString().slice(0, 16)}Z`

/** What the student reads of a date. */
export const textOf = ({ date, tasks }: Row): string => {
  const { title, location } = date.event
  const texts = tasks.map(({ text }) => text).sort()
  const held = texts.length > 0 ? ` [${texts.join(", ")}]` : ""
  return `${minute(date.startsAt)} to ${minute(date.endsAt)}: ${title}, ${location ?? "no place"}${held}`
}

/** The same with the event that holds it, and the name of the date. */
export const lineOf = (row: Row): string => {
  const { event, day } = row.date
  return `${textOf(row)} (${event.id}${day ? ` ${day}` : ""})`
}

/** All that the student sees of a date, and not only what tells it from the others. */
export const detailsOf = (row: Row): string => {
  const { color, description, exam } = row.date.event
  const tasks = row.tasks
    .map(({ text, done, position }) => `${text} ${position} ${done}`)
    .sort()
  return JSON.stringify([
    textOf(row),
    color,
    description,
    exam ?? null,
    ...tasks,
  ])
}

const countOf = (values: readonly string[]) => {
  const count = new Map<string, number>()
  for (const value of values) count.set(value, (count.get(value) ?? 0) + 1)
  return count
}

const inZone = new Map<string, Intl.DateTimeFormat>()

/** The day and the hour on the clock of the rule. */
export const wallOf = (
  date: Date,
  zone: string,
): [day: string, hour: string] => {
  let format = inZone.get(zone)
  if (!format) {
    format = new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone,
      dateStyle: "short",
      timeStyle: "short",
    })
    inZone.set(zone, format)
  }
  const [day = "", hour = ""] = format.format(date).split(" ")
  return [day, hour]
}

/** The name of a date, whatever event holds it. Null for an ordinary event. */
function nameOf({ date }: Row): string | null {
  const { event, day } = date
  const partOf = event.partOf as { event: string; day: string } | null
  if (event.repeat) return `${partOf?.event ?? event.id} ${day}`
  return partOf ? `${partOf.event} ${partOf.day}` : null
}

/**
 * Without its mark, a date shows once more, and without its event, the tasks of a first
 * date go to the next one: nothing of the student is lost.
 */
export const isLoss = (write: events.SeriesWrite, fault: string) =>
  fault.endsWith("missing") ||
  (write.kind !== "dateMark" && !fault.startsWith("task "))

/**
 * The tasks that a new series takes. They can only name it once it is there: until the
 * next record, they show on another date of the old series. An account that refuses this
 * series keeps them without an event, as those of a changed date.
 */
export const tasksOfNewSeries = (
  { tasks }: events.SeriesContent,
  writes: readonly events.SeriesWrite[],
): ReadonlySet<string> => {
  const made = new Set(
    writes.flatMap((write) =>
      write.kind === "personalEvent" &&
      write.do === "create" &&
      write.fields.repeat
        ? [write.record]
        : [],
    ),
  )
  return new Set(
    writes.flatMap((write) => {
      if (write.kind !== "task" || write.do !== "change") return []
      const { owner } = write.fields
      return "personalEvent" in owner && made.has(owner.personalEvent)
        ? tasks.flatMap(({ id, text }) => (id === write.record ? [text] : []))
        : []
    }),
  )
}

/** How many times more a task can show: one is made again just before the other goes. */
export const moreTasksIn = (writes: readonly events.SeriesWrite[]) =>
  ["create", "delete"].every((action) =>
    writes.some((write) => write.kind === "task" && write.do === action),
  )
    ? 1
    : 0

type Calendars = { before: Row[]; now: Row[]; after: Row[] }

/**
 * What is wrong in a calendar in between: a date is missing, comes back or shows twice.
 * The day and the hour can come in two messages, so each is read alone.
 */
export function faultsBetween(
  { before, now, after }: Calendars,
  {
    zone = "Europe/Paris",
    missing = 0,
    missingTasks = missing > 0 ? Number.POSITIVE_INFINITY : 0,
    moreTasks = 0,
    moving = new Set(),
  }: {
    zone?: string
    missing?: number
    missingTasks?: number
    moreTasks?: number
    moving?: ReadonlySet<string>
  } = {},
): string[] {
  const faults: string[] = []
  const compare = (
    what: string,
    read: (rows: Row[]) => string[],
    { less = missing, more = 0 }: { less?: number; more?: number } = {},
  ) => {
    const old = countOf(read(before))
    const present = countOf(read(now))
    const next = countOf(read(after))
    let lost = 0
    for (const value of new Set([...old.keys(), ...present.keys()])) {
      const counts = [old.get(value) ?? 0, next.get(value) ?? 0]
      const count = present.get(value) ?? 0
      if (count > Math.max(...counts) + more)
        faults.push(`${what} ${value} shows ${count} times`)
      lost += Math.max(0, Math.min(...counts) - count)
    }
    if (lost > less) faults.push(`${lost} of ${what} missing`)
  }
  compare("date", (rows) => rows.flatMap((one) => nameOf(one) ?? []))
  // A changed date that follows can come one message after its series.
  const dayOf = ({ date }: Pick<Row, "date">) => wallOf(date.startsAt, zone)[0]
  // A changed date can get its new day one message before the name of that day.
  const renamed = before.flatMap((one) => {
    const next = after.find(({ date }) => date.event.id === one.date.event.id)
    if (!next || one.date.event.repeat || next.date.event.repeat) return []
    const names = [nameOf(one), nameOf(next)]
    return names.includes(null) || names[0] === names[1]
      ? []
      : [[one, next] as const]
  })
  const days = new Set([
    ...[...before, ...after].flatMap((one) => [
      `${nameOf(one)} on ${dayOf(one)}`,
      `an event on ${dayOf(one)}`,
    ]),
    ...renamed.flatMap(([one, next]) => [
      `${nameOf(one)} on ${dayOf(next)}`,
      `${nameOf(next)} on ${dayOf(one)}`,
    ]),
  ])
  for (const one of now) {
    const name = one.date.day === null ? "an event" : nameOf(one)
    const day = `${name} on ${dayOf(one)}`
    if (!days.has(day)) faults.push(`nothing shows ${day}`)
  }
  compare(
    "task",
    (rows) => rows.flatMap(({ tasks }) => tasks.map(({ text }) => text)),
    { less: missingTasks, more: moreTasks },
  )
  // Tasks go with their date: its name or its day can change first, and not both.
  const placesOf = (rows: Row[]) =>
    rows.flatMap((one) =>
      one.tasks.map(({ text }) => ({
        text,
        name: nameOf(one),
        day: dayOf(one),
      })),
    )
  const places = placesOf([...before, ...after])
  for (const { text, name, day } of placesOf(now))
    if (
      !moving.has(text) &&
      !places.some(
        (one) =>
          one.text === text &&
          (one.day === day || (name !== null && one.name === name)),
      )
    )
      faults.push(`task ${text} shows on ${day}`)
  // An event that repeats no more has another name, and must not show under both. The day
  // that the open date leaves for one of a new repetition can show until the series comes.
  compare("calendar", (rows) => rows.map(() => "dates"), {
    more: renamed.length,
  })
  const hoursOf = (rows: Row[]) =>
    rows.map(({ date }) => wallOf(date.startsAt, zone)[1])
  const known = new Set(hoursOf([...before, ...after]))
  for (const hour of new Set(hoursOf(now)))
    if (!known.has(hour)) faults.push(`nothing starts at ${hour}`)
  return faults
}
