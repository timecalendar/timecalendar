import type { OfferedText } from "../../../src/sync/contract"
import { checkDates, type Met } from "./calendarEnd"
import { checkTexts } from "./calendarTexts"
import { keyOfDate, readDate, type ShownDate } from "./calendar"
import {
  checkEdit,
  findAfter,
  findOpen,
  type PlannedEdit,
  type Records,
  type Screen,
  screenOf,
  textsOf,
} from "./calendarStep"
import { checkUndo } from "./calendarUndo"
import { Violation } from "./judge"
import { toText } from "./toText"

// What the devices show at the end, when each has everything: all the same, each date
// once, and everything that was typed where the student typed it. It reads the records
// day by day and knows nothing of `planSeriesEdit` nor of `datesBetween`.

/** What a student did in one tap, for the judge. */
export type Did =
  | ({ do: "edit" } & PlannedEdit)
  /** The last edit of this device is taken back, all of it. */
  | { do: "undo" }
  | { do: "other" }

type Course = { readonly epoch: string; readonly position: number }
export type Log = {
  readonly id: number
  readonly device: number
  readonly did: Did
  /** The earlier ones that its device had, whole. */
  readonly seen: ReadonlySet<number>
  readonly before: Screen
  readonly after: Screen
  /** The date that the student had open. */
  readonly open: ShownDate | null
}

/** All that the students did, and how many of the first ones were before a restore. */
export type Story = {
  readonly logs: readonly Log[]
  readonly forgotten: number
  /** Those of them that the restore can have taken back: `isContested`. */
  readonly contested: ReadonlySet<number>
  /** The account refused new items: they stay on the device where they were made. */
  readonly wasFull: boolean
}

/** What a device holds once everybody has synced. */
export type Holder = {
  readonly id: number
  readonly records: Records
  readonly offers: readonly OfferedText[]
}

const fail = (message: string): never => {
  throw new Violation("CALENDAR", message)
}

/** Without the ids: an undo makes a deleted event again under a new one. */
const linesOf = ({ calendar, records }: Screen) =>
  calendar.dates
    .map((date) => toText([readDate(date), textsOf(records, date.tasks)]))
    .toSorted()
const isSame = (one: Screen, other: Screen) =>
  toText(linesOf(one)) === toText(linesOf(other))
/** What came meanwhile can show nothing new yet: a new end, or a hidden date. */
const isUntouched = (one: Screen, other: Screen) => {
  const fieldsIn = ({ records }: Screen) =>
    toText(
      Object.fromEntries(
        [...records].map(([key, { fields }]) => [key, fields]),
      ),
    )
  return fieldsIn(one) === fieldsIn(other)
}

/**
 * After a restore, the first device to sync decides, when devices hold different values. So
 * one of them has another value than this edit wrote, or it deleted an item, which the
 * backup still has.
 */
const isContested = (
  { before, after }: Log,
  held: readonly Records[],
): boolean =>
  [...before.records.keys()].some((key) => !after.records.has(key)) ||
  [...after.records].some(([key, { fields }]) =>
    Object.entries(fields).some(([name, value]) => {
      const written = toText(value ?? null)
      const valueIn = (records: Records) =>
        toText(records.get(key)?.fields[name] ?? null)
      return (
        valueIn(before.records) !== written &&
        held.some((one) => one.has(key) && valueIn(one) !== written)
      )
    }),
  )

const writtenIn = ({
  before,
  after,
}: {
  readonly before: Records
  readonly after: Records
}): Records =>
  new Map(
    [...after].filter(
      ([key, { fields }]) =>
        toText(fields) !== toText(before.get(key)?.fields ?? null),
    ),
  )

export class CalendarJudge {
  readonly #logs: Log[] = []
  readonly #known = new Map<number, Set<number>>()
  /** Where each edit was whole in the account, by epoch. */
  readonly #landed = new Map<number, Map<string, number>>()
  /** Two names of one date: an event that leaves its family keeps its date. */
  readonly #sames = new Map<string, string>()
  /** How many edits the server may have forgotten, when it came back from a backup. */
  #forgotten = 0
  readonly #contested = new Set<number>()
  #wasFull = false
  /** The cases that nothing prevents, and in how many dates each was met. */
  readonly met: Met = new Map()

  #knownBy(device: number): Set<number> {
    const known = this.#known.get(device) ?? new Set()
    this.#known.set(device, known)
    return known
  }

  /** What this device has received of the account. */
  heard(device: number, heard: Course | null): void {
    if (!heard) return
    const known = this.#knownBy(device)
    for (const [id, landed] of this.#landed)
      if (
        (landed.get(heard.epoch) ?? Number.POSITIVE_INFINITY) <= heard.position
      )
        known.add(id)
  }

  /** Nothing waits on this device: the account has all that it knows. */
  sentAll(device: number, heard: Course | null, course: Course | null): void {
    // After a restore, it sends again what the account lost only once it has read it.
    if (!course || heard?.epoch !== course.epoch) return
    for (const id of this.#knownBy(device)) {
      const landed = this.#landed.get(id) ?? new Map<string, number>()
      this.#landed.set(id, landed)
      if (!landed.has(course.epoch)) landed.set(course.epoch, course.position)
    }
  }

  accountFull(): void {
    this.#wasFull = true
  }
  /** `held`: what each device has just then. */
  serverRestored(held: readonly Records[]): void {
    this.#forgotten = this.#logs.length
    this.#contest(this.#logs, held)
  }
  #contest(logs: readonly Log[], held: readonly Records[]): void {
    for (const log of logs)
      if (isContested(log, held)) this.#contested.add(log.id)
  }

  #keyOf = (date: Pick<ShownDate, "event" | "date">): string => {
    let key = keyOfDate(date)
    for (;;) {
      const same = this.#sames.get(key)
      if (same === undefined) return key
      key = same
    }
  }
  #join(one: ShownDate, other: ShownDate): void {
    const [from, to] = [this.#keyOf(one), this.#keyOf(other)]
    if (from !== to) this.#sames.set(from, to)
  }

  /** One write of a student, with what the device held just before and just after. */
  wrote(
    device: number,
    did: Did,
    records: { readonly before: Records; readonly after: Records },
  ): void {
    const [before, after] = [screenOf(records.before), screenOf(records.after)]
    const last = this.#logs.findLast(
      (one) => one.device === device && one.did.do === "edit",
    )
    if (did.do === "edit") {
      const faults = checkEdit(before, after, did)
      if (faults.length > 0)
        fail(`device ${device}, ${toText(did)}: ${faults.join("; ")}`)
    }
    const faults =
      did.do === "undo" && last ? checkUndo(last, { before, after }) : []
    if (faults.length > 0) fail(`an undo writes more: ${faults.join("; ")}`)
    // When nothing else came meanwhile, the screen is again the one of before the edit.
    if (did.do === "undo" && last && isUntouched(last.after, before))
      if (!isSame(last.before, after))
        fail(
          `an undo leaves ${toText(linesOf(after))}, not ${toText(linesOf(last.before))}`,
        )

    const open = did.do === "edit" ? findOpen(before, did) : undefined
    const typed =
      did.do === "edit" && did.edit.do === "change"
        ? did.edit.form.saved.startsAt.getTime()
        : undefined
    const { dates } = after.calendar
    for (const date of before.calendar.dates) {
      const now =
        findAfter(date, before, after) ??
        // It begins to repeat, or no longer does, on the day that the student gave it.
        (date === open
          ? dates.find(
              (one) =>
                one.event === date.event &&
                one.isRepeated !== date.isRepeated &&
                one.startsAt === typed,
            )
          : undefined)
      if (now) this.#join(date, now)
    }
    if (did.do === "undo" && last) this.#joinMadeAgain(last, after)

    const known = this.#knownBy(device)
    const id = this.#logs.length
    const seen = new Set(known)
    this.#logs.push({
      id,
      device,
      did,
      seen,
      before,
      after,
      open: open ?? null,
    })
    known.add(id)
    // An edit made since the restore can reach the account before what it lost comes back.
    const lost = this.#logs.slice(0, this.#forgotten)
    this.#contest(
      lost.filter((one) => !seen.has(one.id)),
      [writtenIn(records)],
    )
  }

  /** The dates of an event that an undo made again under a new id. */
  #joinMadeAgain(last: Log, { records, calendar }: Screen): void {
    const isNew = ({ event }: ShownDate) =>
      !last.after.records.has(`personalEvent/${event}`)
    for (const date of calendar.dates.filter(isNew)) {
      const was = last.before.calendar.dates.find(
        (one) =>
          toText(readDate(one)) === toText(readDate(date)) &&
          !records.has(`personalEvent/${one.event}`),
      )
      if (was) this.#join(was, date)
    }
  }

  /** What is wrong at the end, first the history of the date that it is about. */
  finish(devices: readonly Holder[]): readonly string[] {
    const [first] = devices
    if (!first) return []
    const story = {
      logs: this.#logs,
      forgotten: this.#forgotten,
      contested: this.#contested,
      wasFull: this.#wasFull,
    }
    const { faults, accepted } = checkTexts(
      story,
      devices,
      this.#keyOf,
      this.met,
    )
    // The date that only one device has says nothing of the calendar of the others.
    if (this.met.has("accountFull")) return faults
    return [
      ...faults,
      ...checkDates(
        story,
        devices,
        screenOf(first.records),
        this.#keyOf,
        this.met,
        accepted,
      ),
    ]
  }
}
