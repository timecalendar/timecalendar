import { isRepeat } from "./sync/dateParts"
import { getDerivedId } from "../src/sync/engine"
import type { QueueRow } from "../src/sync/contract"
import type { SeriesContent } from "../src/events"
import {
  calendarOf,
  contentOf,
  type Example,
  EXAMPLES,
  textOf,
} from "./seriesEdits"

// The examples of edits, for the tests of the store of an app: with ids that an account
// takes, and what its queue then holds.

const NAMES = [
  ...new Set(
    EXAMPLES.flatMap(({ events, tasks, marks, steps }) => [
      ...events,
      ...tasks,
      ...marks.map(({ date }) => date.event),
      ...steps.map(({ open }) => open.event),
    ]),
  ),
].filter((name) => !/^(date of|new) /u.test(name))

export type Ids = Map<string, string>

/** The id of an app for a name of the examples. `chosen` has those of the store. */
function idOf(name: string, chosen: Ids): string {
  const known = chosen.get(name)
  if (known) return known
  const [, event = "", day = ""] = /^date of (.+) (\S+)$/u.exec(name) ?? []
  if (event) return getDerivedId("changedDate", idOf(event, chosen), day)
  const rank = NAMES.indexOf(name)
  if (rank < 0) throw new Error(`Unknown name ${name}`)
  return `7a1f2c3d-0000-4000-8000-${String(rank + 1).padStart(12, "0")}`
}

const IDS = new Set(["id", "event", "personalEvent"])
const DATES = new Set(["startsAt", "endsAt"])
/** With the ids of an app in place of the names. */
export const named = <T>(value: T, chosen: Ids = new Map()): T =>
  JSON.parse(JSON.stringify(value), (key, inside: unknown) => {
    if (typeof inside !== "string") return inside
    if (DATES.has(key)) return new Date(inside)
    return IDS.has(key) ? idOf(inside, chosen) : inside
  }) as T

export const rangeOf = ({ from, to }: Example) => ({
  from: new Date(from),
  to: new Date(to),
})
/** This account does not take a rule of a newer app. */
const isKnown = (example: Example) =>
  [
    ...contentOf(example).events,
    ...example.steps.flatMap(({ writes, undo }) =>
      [...(writes ?? []), ...(undo ?? [])].map(
        (write) => (write as { fields?: object }).fields ?? {},
      ),
    ),
  ].every((one) => {
    const { repeat } = one as { repeat?: unknown }
    return !repeat || isRepeat(repeat as Parameters<typeof isRepeat>[0])
  })

export const KNOWN = EXAMPLES.filter(isKnown).map(
  (it) => [it.name, it] as const,
)

export type Sent = {
  do: string
  kind: string
  record: string
  fields?: object
  /** Those that a deleted event takes with it. */
  tasks?: readonly string[]
  by?: string
}

/** A queue, without the ids. A deletion says how many tasks it names. */
export const linesOfQueue = (
  queue: readonly Pick<QueueRow, "action" | "kind" | "fields" | "at">[],
) =>
  queue.map(({ action, kind, fields, at }) =>
    [
      action,
      kind,
      action === "delete" ? fields.length : fields.toSorted().join(),
      at === null && action !== "delete" ? "repair" : "typed",
    ].join(" "),
  )

/**
 * One row for each record that is made or goes, and for each field that changes. A field
 * goes out once, in its last place, and not at all for an event that goes after it.
 */
export const wantedQueue = (writes: readonly Sent[]) =>
  writes.flatMap(
    (
      { do: action, kind, record, fields = {}, tasks = [], by = "student" },
      rank,
    ) => {
      const later = writes.slice(rank + 1).filter((it) => it.record === record)
      const who = by === "repair" ? "repair" : "typed"
      const names = Object.keys(fields)
      if (action === "delete") return `delete ${kind} ${tasks.length} ${who}`
      if (action !== "change")
        return `${action} ${kind} ${names.toSorted().join()} ${who}`
      return names
        .filter(
          (name) =>
            !later.some(
              (it) => it.do === "delete" || name in (it.fields ?? {}),
            ),
        )
        .map((name) => `set ${kind} ${name} ${who}`)
    },
  )

/** The id at the end of a line of a calendar. */
const HOLDER = / \((?<event>.+?)(?: \d{4}-\d\d-\d\d)?\)$/u
export const withoutIds = (line: string) => line.replace(HOLDER, "")

/**
 * Gives to `chosen` the ids of the store behind the names of a calendar. Two dates at the
 * same time are in the order of their ids, which is not the one of the names.
 */
export function learnIds(
  chosen: Ids,
  example: Example,
  calendar: readonly string[] | null | undefined,
  content: SeriesContent,
): void {
  const shown = calendarOf(content, rangeOf(example))
  for (const line of calendar ?? []) {
    const name = HOLDER.exec(line)?.groups?.event
    const rank = shown.findIndex((one) => textOf(one) === withoutIds(line))
    const [one] = rank < 0 ? [] : shown.splice(rank, 1)
    if (name && one) chosen.set(name, one.date.event.id)
  }
}
