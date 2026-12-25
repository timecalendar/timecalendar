import type { Day } from "./days"
import { type DateMark, readDateOf } from "./families"
import type { DateOf } from "./repeat"
import type {
  SeriesContent,
  SeriesEvent,
  SeriesEventFields,
  SeriesIds,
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

/** What is stored now, with a null where nothing was ever set. */
export const fieldsOf = ({
  id: _,
  ...event
}: SeriesEvent): SeriesEventFields => ({
  ...event,
  exam: event.exam ?? null,
  repeat: event.repeat ?? null,
  partOf: event.partOf ?? null,
})

/** The records of one edit in order, each with what takes it back. */
export class SeriesWrites {
  readonly #content: SeriesContent
  readonly #ids: SeriesIds
  readonly #writes: SeriesWrite[] = []
  /** Made at the end, so that the ids of the undo come after those of the edit. */
  readonly #undos: (() => SeriesWrite[])[] = []
  /** The ids of the changed dates and marks that this edit made. */
  readonly #made = new Set<string>()

  constructor(content: SeriesContent, ids: SeriesIds) {
    this.#content = content
    this.#ids = ids
  }

  #add(write: SeriesWrite, undo: () => SeriesWrite[]) {
    this.#writes.push(write)
    this.#undos.push(undo)
  }

  finish(event: string | null) {
    const undo = [...this.#undos].reverse().flatMap((make) => make())
    return { writes: this.#writes, undo, event }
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
   * otherwise take an old value from another device.
   */
  changeEvent(event: SeriesEvent, fields: EventWrite, by: WrittenBy) {
    const before = fieldsOf(event)
    const names = FIELDS.filter(
      (name) =>
        fields[name] !== undefined &&
        (event[name] === undefined || !isSame(fields[name], event[name])),
    )
    if (names.length === 0) return
    const pick = (from: EventWrite, order: typeof names): EventWrite =>
      Object.fromEntries(order.map((name) => [name, from[name]]))
    const head = {
      do: "change",
      kind: "personalEvent",
      record: event.id,
      by,
    } as const
    this.#add({ ...head, fields: pick(fields, names) }, () => [
      { ...head, fields: pick(before, [...names].reverse()) },
    ])
  }

  /**
   * Makes a date an event of its own: a copy of the series, which only fills what is
   * missing, then what the student typed. An undo gives it the values of the series
   * again and leaves it there with its mark and its tasks, because its computed id could
   * not be used again.
   */
  createChangedDate(date: DateOf, copy: SeriesEvent, typed: EventWrite) {
    const computed = this.#ids.changedDate(date)
    const isTaken =
      this.#markOf(date) !== undefined ||
      this.#made.has(computed) ||
      this.#content.events.some(({ id }) => id === computed)
    const id = isTaken ? this.#ids.newId() : computed
    this.#made.add(id)
    const event = {
      ...fieldsOf(copy),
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

  /** An undo can only give this date back as an event of its own. */
  undoWithEvent(date: DateOf, copy: SeriesEvent) {
    this.#undos.push(() => [
      {
        do: "create",
        kind: "personalEvent",
        record: this.#ids.newId(),
        by: "student",
        fields: { ...fieldsOf(copy), partOf: date, repeat: null },
      },
    ])
  }

  /** The dates of this family that a mark hides, set back to visible. */
  showDates(family: string, isShown: (day: Day) => boolean) {
    for (const { date, hidden } of this.#content.marks)
      if (hidden && date.event === family && isShown(date.day))
        this.#add(this.#setMark(date, false), () => [this.#setMark(date, true)])
  }

  #tasksOf(event: string) {
    return this.#content.tasks.filter(
      ({ owner }) => "personalEvent" in owner && owner.personalEvent === event,
    )
  }

  /** An undo leaves them there: they still show on the same date. */
  moveTasks(from: string, to: string) {
    for (const { id } of this.#tasksOf(from))
      this.#writes.push({
        do: "change",
        kind: "task",
        record: id,
        by: "student",
        fields: { owner: { personalEvent: to } },
      })
  }

  #makeTasksAgain(from: string, event: string): SeriesWrite[] {
    return this.#tasksOf(from).map(({ id: _, ...task }) => ({
      do: "create",
      kind: "task",
      record: this.#ids.newId(),
      by: "student",
      fields: { ...task, owner: { personalEvent: event } },
    }))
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
   * `isEmptied` says that its tasks were moved before.
   */
  deleteEvent(
    event: SeriesEvent,
    { partOf, isEmptied }: { partOf?: DateOf; isEmptied?: boolean } = {},
  ) {
    const kind = "personalEvent"
    this.keepIdOf(event)
    const tasks = isEmptied ? [] : this.#tasksOf(event.id).map(({ id }) => id)
    this.#add({ do: "delete", kind, record: event.id, tasks }, () => {
      const record = this.#ids.newId()
      const fields = fieldsOf(event)
      return [
        {
          do: "create",
          kind,
          record,
          by: "student",
          fields: { ...fields, partOf: fields.partOf ?? partOf ?? null },
        },
        ...(isEmptied ? [] : this.#makeTasksAgain(event.id, record)),
      ]
    })
  }
}
