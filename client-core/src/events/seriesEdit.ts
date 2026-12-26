import type { ExamChoice, FieldsByKind } from "../sync/contract"
import type { Day, Weekday } from "./days"
import type { DatedContent, DatedEvent } from "./families"
import type { EventFields, EventFormValues } from "./form"
import type { DateOf, Repeat } from "./repeat"
import type { ZoneClock } from "./zones"

// What a student does to an event that repeats, and what it writes.

export type EventTime = EventFields["time"]

/**
 * A personal event as it is stored, with every field of the account. A field that nobody
 * ever set is absent, and never null: that is one that a student emptied.
 */
export type SeriesEvent = DatedEvent &
  Pick<EventFields, "title" | "color"> &
  Partial<Pick<EventFields, "location" | "description">> & {
    exam?: ExamChoice | null
  }

export type SeriesTask = { id: string } & FieldsByKind["task"]

/**
 * What `datesBetween` is given, with the tasks of these events. The event that is open
 * is there too, also when it does not repeat.
 */
export type SeriesContent = DatedContent<SeriesEvent> & {
  tasks: readonly SeriesTask[]
}

/** The date on screen, as `datesBetween` gives it. */
export type OpenDate = { event: string; day: Day | null }

/** Only the parts of the rule that the student changed. */
export type RuleChange = {
  every?: number
  unit?: Repeat["unit"]
  /** The days picked, one or more. Absent when the student picked none. */
  weekdays?: readonly Weekday[]
  until?: Day | null
  /**
   * Instead of `until`: how many times, from the date that is open. Each answer works out
   * its own last day, with the dates that the series has when it is saved.
   */
  times?: number
  /** The zone that the student sees. Read when an event starts to repeat, and only then. */
  zone?: string
}

export type SeriesEdit =
  | {
      do: "change"
      /**
       * All that the form showed when it opened, and all that it shows when it is saved.
       * The series gets what differs. So does the open date: the day, the start or the
       * length that nobody typed is the one that it has when the edit is saved.
       */
      form: {
        opened: EventFormValues
        saved: EventFormValues
        /** The one where the form shows its days and hours. Without it, the one of the rule. */
        zone?: string
      }
      /** Null is "Jamais". */
      repeat?: RuleChange | null
    }
  | { do: "delete" }
  /** The date gets a task, or its exam mark changes: it becomes an event of its own. */
  | { do: "own"; exam?: ExamChoice | null }

/** "This event", "this event and the following ones", "all the events". */
export type SeriesAnswer = "this" | "following" | "all"

export type SeriesEditInput = {
  content: SeriesContent
  open: OpenDate
  edit: SeriesEdit
  clock: ZoneClock
}

export type SeriesIds = {
  /** `getDerivedId("dateMark", event, day)`. */
  dateMark: (date: DateOf) => string
  /** `getDerivedId("changedDate", event, day)`. */
  changedDate: (date: DateOf) => string
  /** Another one each time. */
  newId: () => string
}

/**
 * Who wrote a value. "repair" is what only follows the series or copies it: it is sent
 * without a time, so that what a student typed on another device wins over it.
 */
export type WrittenBy = "student" | "repair"

export type SeriesEventFields = Omit<SeriesEvent, "id">

/**
 * One record to write, with the names of the contract of the sync. The order of the
 * fields counts too, because a message can end between two of them.
 */
export type SeriesWrite =
  | {
      do: "create"
      kind: "personalEvent"
      record: string
      by: WrittenBy
      /** An event made again by an undo has every field that it had, and no other one. */
      fields: SeriesEventFields
    }
  | {
      do: "change"
      kind: "personalEvent"
      record: string
      by: WrittenBy
      fields: Partial<SeriesEventFields>
    }
  /** Its tasks go with it, in the same edit. */
  | { do: "delete"; kind: "personalEvent"; record: string; tasks: string[] }
  | {
      do: "create"
      kind: "dateMark"
      record: string
      by: "student"
      fields: { date: DateOf; hidden: boolean }
    }
  | {
      do: "change"
      kind: "dateMark"
      record: string
      by: "student"
      fields: { hidden: boolean }
    }
  | {
      do: "create"
      kind: "task"
      record: string
      by: "student"
      fields: Omit<SeriesTask, "id">
    }
  | {
      do: "change"
      kind: "task"
      record: string
      by: "student"
      fields: Pick<SeriesTask, "owner">
    }
  | { do: "delete"; kind: "task"; record: string }

export type SeriesPlan = {
  /** In the order in which the other devices must receive them. */
  writes: SeriesWrite[]
  /** What takes all of it back, in order too. */
  undo: SeriesWrite[]
  /** The event that holds the open date now, for a new task. Null once it is deleted. */
  event: string | null
  /** When that date starts now. */
  startsAt: Date | null
}
