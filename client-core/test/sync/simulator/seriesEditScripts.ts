import type { SeriesAnswer } from "../../../src/events"
import { readCalendar, wallAt } from "./calendar"
import type { Accepted } from "./calendarEnd"
import {
  type Case,
  define,
  demand,
  offersOf,
  script,
  sync,
  TASK,
} from "./cases"
import type { DateEdit } from "./plannedEdits"
import type { Action } from "./script"
import type { End } from "./world"

// The parts of the scripts where students change the dates of one series: every Thursday
// from October 8 to November 5, at 18:00, in 2026.

export const [laptop, phone] = [0, 1]
export const [first, second, third, fourth, last] = [
  "2026-10-08",
  "2026-10-15",
  "2026-10-22",
  "2026-10-29",
  "2026-11-05",
] as const

type AddEvent = Extract<Action, { a: "addEvent" }>
export const club: AddEvent = {
  a: "addEvent",
  d: laptop,
  title: "Club",
  day: first,
  hour: ["18:00", 90],
  repeat: { until: last },
}
export const plain: AddEvent = {
  a: "addEvent",
  d: laptop,
  title: "Club",
  day: first,
  hour: ["18:00", 90],
}
type DateAction = Extract<Action, { a: "editDate" }>
type On = DateAction["on"]
type Change = Omit<Extract<DateEdit, { do: "change" }>, "do">

export const save = (
  d: number,
  on: On,
  answer: SeriesAnswer | number,
  change: Change,
): DateAction => ({
  a: "editDate",
  d,
  on,
  answer,
  edit: { do: "change", ...change },
})
export const remove = (
  d: number,
  on: On,
  answer: SeriesAnswer | number,
): Action => ({
  a: "editDate",
  d,
  on,
  answer,
  edit: { do: "delete" },
})
export const task = (d: number, on: On, text: string): Action => ({
  a: "editDate",
  d,
  on,
  edit: { do: "task", text },
})
export const exam = (d: number, on: string): Action => ({
  a: "editDate",
  d,
  on,
  answer: "this",
  edit: { do: "exam", exam: "yes" },
})
export const undo = (d: number): Action => ({ a: "undoEdit", d })
export const isFull = (isFull: boolean): Action => ({
  a: "fillAccounts",
  isFull,
})
/** "Jamais": the open date stays, and the following ones go. */
export const never = { repeat: null }
export const weekly = {
  repeat: { unit: "week", every: 1, until: last },
} as const

// --- What the account shows ------------------------------------------------------

/** "10-22 18:00 Club, Gymnase", then its notes, and its tasks in brackets. */
function shownIn({ accounts: [account = []] }: End): string[] {
  const read = (value: unknown) => (typeof value === "string" ? value : "?")
  const textOf = (id: string) =>
    read(account.find((one) => one.record === id)?.fields.text)
  return readCalendar(account).dates.map((date) => {
    const wall = new Date(wallAt(date.startsAt)).toISOString()
    const { title, location, description } = date.fields
    const tasks = date.tasks.map(textOf).toSorted()
    return [
      `${wall.slice(5, 10)} ${wall.slice(11, 16)} ${read(title)}`,
      ...(location === "Gymnase" ? [] : [read(location)]),
      ...(description ? [read(description)] : []),
      ...(tasks.length > 0 ? [`[${tasks.join(", ")}]`] : []),
    ].join(", ")
  })
}
export const shows =
  (...expected: readonly string[]) =>
  (end: End): void => {
    const found = shownIn(end)
    demand(
      JSON.stringify(found) === JSON.stringify(expected),
      `the dates ${expected.join(" | ")}`,
      found,
    )
  }
export const offersPlace = (d: number, place: string) => (end: End) => {
  const found = offersOf(end, d).map(({ fields }) => fields.location)
  const isThere = found.length === 1 && found[0] === place
  demand(isThere, `device ${d} to offer ${place}`, found)
}
/** One task, on a date. */
export const isThere = (end: End) => {
  const found = shownIn(end)
  const { length } = found.filter((date) => date.includes("[Racket]"))
  demand(length === 1, "the task on one date", found)
}
/** The judge met these cases, and no other. */
export const meets =
  (...expected: readonly Accepted[]) =>
  ({ calendarMet }: End): void =>
    demand(
      [...calendarMet.keys()].toSorted().join() ===
        [...expected].toSorted().join(),
      `the judge to accept ${expected.join() || "nothing"}`,
      [...calendarMet],
    )

// --- The scripts -----------------------------------------------------------------

export const devices = (
  name: string,
  actions: readonly Action[],
  check: Case["check"],
  {
    start = club,
    accepts,
    breaks,
    ...options
  }: { start?: Action; page?: number; devices?: number } & Pick<
    Partial<Case>,
    "accepts" | "breaks"
  > = {},
): Case =>
  define(
    `dates: ${name}`,
    script([TASK], 0, [start, sync(laptop), sync(phone), ...actions], options),
    { check, ...(accepts && { accepts }), ...(breaks && { breaks }) },
  )

/** In both orders of arrival. */
export const inBothOrders = (
  name: string,
  edits: Record<"laptop" | "phone", readonly Action[]>,
  check: Case["check"],
  typedFirst: number = laptop,
  start: Action = club,
): Case[] => {
  const typed =
    typedFirst === laptop
      ? [...edits.laptop, ...edits.phone]
      : [...edits.phone, ...edits.laptop]
  return [
    devices(
      `${name}, and the laptop syncs first`,
      [...typed, sync(laptop), sync(phone)],
      check,
      { start },
    ),
    devices(
      `${name}, and the phone syncs first`,
      [...typed, sync(phone), sync(laptop)],
      check,
      { start },
    ),
  ]
}
