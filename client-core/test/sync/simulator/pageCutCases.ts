import {
  add,
  bringBack,
  CALENDAR,
  calendarName,
  type Case,
  color,
  define,
  EVENT,
  note,
  remove,
  script,
  step,
  sync,
  title,
  type,
} from "./cases"
import { makeRefused } from "./judge"
import type { Action } from "./script"

// An answer that is full: a change is answered with all the records that must come
// with it, or left for the next request. An edit of a calendar that was merged needs
// the marker and the calendar that stays. The real server never cut between them,
// the one of the simulator did (review of the lines between two pages).

const lose: Action = { a: "loseCalendar", n: 0, several: true }
const addAgain: Action = { a: "addAgain", d: 1, n: 0 }
const edit = (d: number, field: number, value?: string): Action => ({
  a: "edit",
  d,
  kind: 0,
  n: 0,
  field,
  ...(value !== undefined && { value }),
})
const nameCalendar = (d: number, value: string): Action => ({
  a: "edit",
  d,
  kind: 1,
  n: 0,
  field: calendarName,
  value,
})

/** An event that came back, and an old calendar, both edited before the last sync. */
const editedAfterMerge = [
  add(1, 1, 0),
  sync(1),
  lose,
  sync(0),
  add(0, 1, 0),
  sync(0),
  sync(1),
  add(0, 0, 0),
  sync(0),
  sync(1),
  type(0, "v1"),
  sync(0),
  remove(1),
  sync(1),
  type(0, makeRefused(1), title),
  type(0, "d0 secret note", note),
  sync(0),
  bringBack(0),
  sync(0),
  bringBack(1),
  edit(1, note, "d1 note"),
  sync(1),
  step(0),
  edit(0, title, "fixed title"),
  nameCalendar(0, "my calA name"),
  addAgain,
  sync(1),
  edit(1, color),
  sync(1),
  step(0),
]

const inPagesOf = (page: number, last: readonly Action[]) =>
  script([EVENT, CALENDAR], 0, [...editedAfterMerge, ...last], { page })

export const PAGE_CUT_CASES: readonly Case[] = [1, 2, 3].flatMap((page) => [
  define(
    `full page: the changes before an edit of a merged calendar keep their records, in pages of ${page}`,
    inPagesOf(page, [sync(0)]),
  ),
  define(
    `full page: the same, and the event is deleted meanwhile, in pages of ${page}`,
    inPagesOf(page, [sync(1), remove(1), sync(1), sync(0)]),
  ),
])
