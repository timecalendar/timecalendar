import type { Day } from "./days"
import { type DateMark, readDateOf } from "./families"
import type { DateOf } from "./repeat"
import type {
  SeriesContent,
  SeriesEvent,
  SeriesEventFields,
  SeriesIds,
  SeriesPlan,
  SeriesTask,
  SeriesWrite,
  WrittenBy,
} from "./seriesEdit"

type EventWrite = Partial<SeriesEventFields>

/** The order in which a change writes its fields. An undo takes the opposite one. */
const FIELDS = [
  "title",
  "color",
  "location",
  "description",
  "exam",
  "time",
  // Before `repeat`: an event that repeats and still names its date would cut its first
  // series short until the next message.
  "partOf",
  "repeat",
] as const satisfies readonly (keyof SeriesEventFields)[]

export const isSame = (a: unknown, b: unknown): boolean => {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime()
  if (typeof a !== "object" || typeof b !== "object" || !a || !b)
    return (a ?? null) === (b ?? null)
  const names = Object.keys(a) as (keyof typeof a)[]
  return (
    names.length === Object.keys(b).length &&
    names.every((name) => isSame(a[name], b[name]))
  )
}

/**
 * What another event gets of this one. What nobody ever set stays absent: a null says that
 * a student emptied it. After a restore of the server, it would win over the note that
 * another device gives back.
 */
export const copyOf = ({ id: _, ...fields }: SeriesEvent): SeriesEventFields =>
  fields

/**
 * A task that moves to an event which goes in the same edit is deleted instead, by its own
 * record. A device sends nothing more about the tasks of a deleted event, and the account
 * deletes those that it knows there: it would keep this one on the event that it left.
 */
export function deleteMovedTasks(
  writes: readonly SeriesWrite[],
): SeriesWrite[] {
  const moved = new Set(
    writes.flatMap(({ kind, do: action, record }) =>
      kind === "task" && action === "change" ? [record] : [],
    ),
  )
  const lost = new Set(
    writes.flatMap((write) =>
      write.kind === "personalEvent" && write.do === "delete"
        ? write.tasks.filter((task) => moved.has(task))
        : [],
    ),
  )
  return writes.map((write): SeriesWrite => {
    if (write.kind === "task" && lost.has(write.record))
      return { do: "delete", kind: "task", record: write.record }
    return write.kind === "personalEvent" && write.do === "delete"
      ? { ...write, tasks: write.tasks.filter((id) => !lost.has(id)) }
      : write
  })
}

/** The records of one edit in order, each with what takes it back. */
export class SeriesWrites {
  readonly #content: SeriesContent
  readonly #ids: SeriesIds
  /** With the event that has each of them at this point of the edit. */
  #tasks: readonly SeriesTask[]
  readonly #writes: SeriesWrite[] = []
  /** Made at the end, so that the ids of the undo come after those of the edit. */
  readonly #undos: (() => SeriesWrite[])[] = []
  /** The new ids of the deleted events, once an undo has made them again. */
  readonly #madeAgain = new Map<string, string>()
  /** The ids of the changed dates and marks that this edit made. */
  readonly #made = new Set<string>()

  constructor(content: SeriesContent, ids: SeriesIds) {
    this.#content = content
    this.#ids = ids
    this.#tasks = content.tasks
  }

  #add(write: SeriesWrite, undo: () => SeriesWrite[]) {
    this.#writes.push(write)
    this.#undos.push(undo)
  }

  finish(event: string | null, startsAt: Date | null): SeriesPlan {
    const undo = [...this.#undos].reverse().flatMap((make) => make())
    return { writes: this.#writes, undo, event, startsAt }
  }

  createSeries(fields: SeriesEventFields): string {
    const record = this.#ids.newId()
    const kind = "personalEvent"
    this.#add({ do: "create", kind, record, by: "student", fields }, () => [
      { do: "delete", kind, record, tasks: [] },
    ])
    return record
  }

  /**
   * Writes only what differs. A null counts where nothing was ever set: a joining could
   * otherwise take an old value from another device. An undo writes it too, to take a first
   * note away.
   */
  changeEvent(event: SeriesEvent, fields: EventWrite, by: WrittenBy) {
    const names = FIELDS.filter(
      (name) =>
        fields[name] !== undefined &&
        (event[name] === undefined || !isSame(fields[name], event[name])),
    )
    if (names.length === 0) return
    const pick = (from: EventWrite, order: typeof names): EventWrite =>
      Object.fromEntries(order.map((name) => [name, from[name] ?? null]))
    const head = {
      do: "change",
      kind: "personalEvent",
      record: event.id,
      by,
    } as const
    this.#add({ ...head, fields: pick(fields, names) }, () => [
      { ...head, fields: pick(event, [...names].reverse()) },
    ])
  }

  /**
   * Makes a date an event of its own: a copy of the series, which only fills what is
   * missing, then what the student typed. An undo gives it the values of the series
   * again and leaves it there with its mark and its tasks, because its computed id could
   * not be used again.
   */
  createChangedDate(
    date: DateOf,
    copy: SeriesEvent,
    typed: EventWrite,
    hasTasks: boolean,
  ) {
    const computed = this.#ids.changedDate(date)
    const isTaken =
      this.#markOf(date) !== undefined ||
      this.#made.has(computed) ||
      this.#content.events.some(({ id }) => id === computed)
    const id = isTaken ? this.#ids.newId() : computed
    this.#made.add(id)
    const event = {
      ...copyOf(copy),
      // Always both. With `partOf` alone in the account, a joining could take the rule
      // from a device, and this date would become a series that ends the first one.
      partOf: date,
      repeat: null,
    }
    this.#writes.push({
      do: "create",
      kind: "personalEvent",
      record: id,
      by: "repair",
      fields: event,
    })
    // Before it moves: until they name it, they show on the first date of the series.
    if (hasTasks) this.moveTasks(copy.id, id)
    this.changeEvent({ ...event, id }, typed, "student")
    this.#writes.push(...this.#hide(date))
    return id
  }

  #markOf({ event, day }: DateOf): DateMark | undefined {
    return this.#content.marks.find(
      ({ date }) => date.event === event && date.day === day,
    )
  }

  #hide(date: DateOf): SeriesWrite[] {
    const mark = this.#markOf(date)
    const record = this.#ids.dateMark(date)
    if (mark?.hidden || this.#made.has(record)) return []
    this.#made.add(record)
    const head = {
      kind: "dateMark",
      record,
      by: "student",
    } as const
    return [
      mark
        ? { ...head, do: "change", fields: { hidden: true } }
        : { ...head, do: "create", fields: { date, hidden: true } },
    ]
  }

  #setMark(date: DateOf, hidden: boolean): SeriesWrite {
    return {
      do: "change",
      kind: "dateMark",
      record: this.#ids.dateMark(date),
      by: "student",
      fields: { hidden },
    }
  }

  hideDate(date: DateOf) {
    for (const write of this.#hide(date))
      this.#add(write, () => [this.#setMark(date, false)])
  }

  /**
   * For an event that has this date and leaves it: it is deleted, or begins a family. The
   * mark can hide the date already, and another device can have shown it since: it is said
   * again, with the time of now. The apps save nothing for an equal value, so it changes
   * twice. Of the two, the queue only keeps the last one. An undo leaves the date hidden, as
   * it was.
   */
  hideLeftDate(date: DateOf) {
    if (!this.#markOf(date)?.hidden) return this.hideDate(date)
    this.#writes.push(this.#setMark(date, false), this.#setMark(date, true))
  }

  /**
   * A deleted id never comes back, and nothing else says that the computed one of a date
   * was used: its mark can have been lost, or come in a later message.
   */
  keepIdOf({ id, partOf }: SeriesEvent) {
    const date = readDateOf(partOf)
    if (!date || id !== this.#ids.changedDate(date) || this.#markOf(date))
      return
    const record = this.#ids.dateMark(date)
    if (this.#made.has(record)) return
    this.#made.add(record)
    this.#writes.push({
      do: "create",
      kind: "dateMark",
      record,
      by: "student",
      fields: { date, hidden: false },
    })
  }

  /** The date that this event leaves for another one can show again. */
  freeDate(event: SeriesEvent) {
    const date = readDateOf(event.partOf)
    if (date && this.#markOf(date)?.hidden)
      this.#add(this.#setMark(date, false), () => [this.#setMark(date, true)])
    this.keepIdOf(event)
  }

  /** The dates of this family that a mark hides, set back to visible. */
  showDates(family: string, isShown: (day: Day) => boolean) {
    for (const { date, hidden } of this.#content.marks)
      if (hidden && date.event === family && isShown(date.day))
        this.#add(this.#setMark(date, false), () => [this.#setMark(date, true)])
  }

  #tasksOf(event: string) {
    return this.#tasks.filter(
      ({ owner }) => "personalEvent" in owner && owner.personalEvent === event,
    )
  }

  #giveTask(record: string, event: string): SeriesWrite {
    const fields = { owner: { personalEvent: event } }
    return { do: "change", kind: "task", record, by: "student", fields }
  }

  /** An undo leaves them there when they still show on the same date. */
  moveTasks(from: string, to: string, isSameDate = true) {
    const moved = this.#tasksOf(from)
    for (const task of moved)
      this.#add(this.#giveTask(task.id, to), () => {
        if (isSameDate) return []
        const again = this.#madeAgain.get(from)
        if (!again) return [this.#giveTask(task.id, from)]
        // Another one: a device sends the last move only, and the account would delete the
        // task with the first event before it comes.
        return [
          this.#makeTask(task, again),
          { do: "delete", kind: "task", record: task.id },
        ]
      })
    this.#tasks = this.#tasks.map((task) =>
      moved.includes(task) ? { ...task, owner: { personalEvent: to } } : task,
    )
  }

  #makeTask({ id: _, ...task }: SeriesTask, event: string): SeriesWrite {
    return {
      do: "create",
      kind: "task",
      record: this.#ids.newId(),
      by: "student",
      fields: { ...task, owner: { personalEvent: event } },
    }
  }

  #makeTasksAgain(from: string, event: string): SeriesWrite[] {
    return this.#tasksOf(from).map((task) => this.#makeTask(task, event))
  }

  deleteTasks(event: string) {
    const tasks = this.#tasksOf(event)
    tasks.forEach(({ id }, rank) => {
      this.#add({ do: "delete", kind: "task", record: id }, () =>
        // All of them at once, in their order.
        rank === 0 ? this.#makeTasksAgain(event, event) : [],
      )
    })
  }

  /**
   * A deleted id never comes back, so an undo makes the event again under a new one.
   * `partOf` says the family and the day of a first series, which its dates still name.
   */
  deleteEvent(event: SeriesEvent, partOf: DateOf | null = null) {
    const kind = "personalEvent"
    this.keepIdOf(event)
    const tasks = this.#tasksOf(event.id).map(({ id }) => id)
    this.#add({ do: "delete", kind, record: event.id, tasks }, () => {
      const record = this.#ids.newId()
      this.#madeAgain.set(event.id, record)
      return [
        {
          do: "create",
          kind,
          record,
          by: "student",
          fields: {
            ...copyOf(event),
            ...(partOf && !event.partOf && { partOf }),
          },
        },
        ...this.#makeTasksAgain(event.id, record),
      ]
    })
  }
}
