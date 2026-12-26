import type { Day } from "@timecalendar/client-core/events"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import {
  firstDates,
  inOrder,
  splitEvents,
  type StoredEvents,
  type TimetableEvents,
} from "../business/eventDates"
import {
  matchWorkspaceTasks,
  tasksByDate,
  withTaskCounts,
} from "../business/tasks"
import type { WorkspaceBackend } from "../store/workspaceBackend"
import type { TaskRow } from "../store/workspaceRows"
import { writeWorkspace } from "../store/workspaceWriter"
import type { WorkspaceEvent } from "../types"

// Basketball, every Thursday from 15 October to 17 December 2026, 18:30 to 20:00 in
// Paris. The practice of 22 October is moved to Friday 23, and the one of 5 November is
// removed.

type StoredRow = StoredEvents["rows"][number]

export const BASKET: StoredRow = {
  id: "basket",
  title: "Basket",
  color: "#E91E63",
  time: { start: "2026-10-15T16:30:00.000Z", end: "2026-10-15T18:00:00.000Z" },
  location: "Gymnase",
  repeat: {
    from: "2026-10-15",
    shift: 0,
    every: 1,
    unit: "week",
    weekdays: null,
    until: "2026-12-17",
    zone: "Europe/Paris",
  },
}

export const ON_FRIDAY: StoredRow = {
  ...BASKET,
  id: "friday-23",
  time: { start: "2026-10-23T16:30:00.000Z", end: "2026-10-23T18:00:00.000Z" },
  repeat: null,
  partOf: { event: "basket", day: "2026-10-22" },
}

/** An event that does not repeat, in the middle of the series. */
export const DENTIST: StoredRow = {
  ...BASKET,
  id: "dentist",
  title: "Dentiste",
  time: { start: "2026-10-27T09:00:00.000Z", end: "2026-10-27T09:30:00.000Z" },
  location: null,
  repeat: null,
}

export const hideDate = (day: Day) => ({
  date: { event: "basket", day },
  hidden: true,
})

export const WEEKLY_SERIES: StoredEvents = {
  rows: [BASKET, DENTIST, ON_FRIDAY],
  marks: [hideDate("2026-11-05")],
}

/** Another tab adds these events and marks to the browser. */
export const storeSeries = (
  tab: WorkspaceBackend,
  { rows = [], marks = [] }: Partial<StoredEvents>,
) =>
  writeWorkspace(tab, async (tx) => {
    for (const row of rows) await tx.add("personalEvents", row)
    for (const mark of marks) {
      const { event, day } = mark.date
      const id = getDerivedId("dateMark", event, day)
      await tx.add("dateMarks", { ...mark, id })
    }
  })

const taskRow = (owner: string, text: string): TaskRow => ({
  id: text,
  owner,
  text,
  done: false,
  position: text,
})

/** The timetable and its tasks, as `useWorkspaceEvents` makes them. */
export function readTimetableOf(
  stored: StoredEvents,
  {
    classes = [],
    tasks: texts = [],
  }: {
    classes?: readonly WorkspaceEvent[]
    /** The id of an event, then a text. */
    tasks?: readonly (readonly [owner: string, text: string])[]
  } = {},
) {
  const { once, series } = splitEvents(stored, "Événements personnels")
  const first = firstDates(series)
  const rows = texts.map(([owner, text]) => taskRow(owner, text))
  const tasks = tasksByDate(
    matchWorkspaceTasks(rows, [], {}, stored.rows),
    first,
  )
  const events: TimetableEvents = {
    once: withTaskCounts(inOrder(classes, once), tasks),
    series,
    tasksOf: tasks.tasksOf,
  }
  return { events, tasks, firstDates: first }
}

/** A timetable where nothing repeats. */
export const showOnce = (
  events: readonly WorkspaceEvent[],
): TimetableEvents => ({
  once: events,
  series: { events: [], marks: [] },
  tasksOf: () => [],
})
