import type { OfferedText } from "../../../src/sync/contract"
import { checkDates, type Met } from "./calendarEnd"
import { checkTexts } from "./calendarTexts"
import { keyOfDate, readDate, type ShownDate } from "./calendar"
import {
  checkEdit,
  checkHidden,
  findAfter,
  findOpen,
  formNow,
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
  /** The fields with a value that waited on its device: no other one shows there. */
  readonly waits: ReadonlySet<string>
  readonly before: Screen
  readonly after: Screen
  /** The date that the student had open. */
  readonly open: ShownDate | null
}

/** A field that two devices hold with other values. Without a name, the whole item. */
export type Contest = {
  readonly key: string
  readonly name: string | null
  /** What the other devices held, as `toText` writes it. */
  readonly values: readonly string[]
}

/** All that the students did, and how many of the first ones were before a restore. */
export type Story = {
  readonly logs: readonly Log[]
  readonly forgotten: number
  /** What the restore can have taken back of each of them: `contestedIn`. */
  readonly contested: ReadonlyMap<number, readonly Contest[]>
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

/** The value of a field on a device. Nothing when the item is not there. */
type Held = (key: string, name: string) => string | undefined
const heldIn =
  (records: Records): Held =>
  (key, name) => {
    const item = records.get(key)
    return item && toText(item.fields[name] ?? null)
  }
const writtenIn = (records: { before: Records; after: Records }): Held => {
  const [was, is] = [heldIn(records.before), heldIn(records.after)]
  return (key, name) =>
    was(key, name) === is(key, name) ? undefined : is(key, name)
}

/**
 * After a restore, the first device to sync decides, when devices hold different values. So
 * one of them has another value than this edit wrote, or it deleted an item, which the
 * backup still has.
 */
function contestedIn({ before, after }: Log, held: readonly Held[]): Contest[] {
  const wrote = writtenIn({ before: before.records, after: after.records })
  const deleted = [...before.records.keys()]
    .filter((key) => !after.records.has(key))
    .map((key) => ({ key, name: null, values: [] }))
  const changed = [...after.records].flatMap(([key, { fields }]) =>
    Object.keys(fields).flatMap((name) => {
      const written = wrote(key, name)
      if (written === undefined) return []
      const values = held.flatMap((valueIn) => {
        const value = valueIn(key, name)
        return value === undefined || value === written ? [] : [value]
      })
      return values.length > 0 ? [{ key, name, values }] : []
    }),
  )
  return [...deleted, ...changed]
}

export class CalendarJudge {
  readonly #logs: Log[] = []
  readonly #known = new Map<number, Set<number>>()
  /** Where each edit was whole in the account, by epoch. */
  readonly #landed = new Map<number, Map<string, number>>()
  /** Two names of one date: an event that leaves its family keeps its date. */
  readonly #sames = new Map<string, string>()
  /** How many edits the server may have forgotten, when it came back from a backup. */
  #forgotten = 0
  readonly #contested = new Map<number, readonly Contest[]>()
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
    this.#contest(this.#logs, held.map(heldIn))
  }
  #contest(logs: readonly Log[], held: readonly Held[]): void {
    for (const log of logs)
      this.#contested.set(log.id, [
        ...(this.#contested.get(log.id) ?? []),
        ...contestedIn(log, held),
      ])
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
    saved: {
      readonly before: Records
      readonly after: Records
      readonly waits: ReadonlySet<string>
      readonly sent: ReadonlySet<string> | null
    },
  ): void {
    const [before, after] = [screenOf(saved.before), screenOf(saved.after)]
    const last = this.#logs.findLast(
      (one) => one.device === device && one.did.do === "edit",
    )
    if (did.do === "edit") {
      const faults = [
        ...checkEdit(before, after, did),
        ...(saved.sent ? checkHidden(before, after, did, saved.sent) : []),
      ]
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
      open && did.do === "edit" && did.edit.do === "change"
        ? formNow(before, did.edit, open).saved.startsAt.getTime()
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
      waits: saved.waits,
      before,
      after,
      open: open ?? null,
    })
    known.add(id)
    // An edit made since the restore can reach the account before what it lost comes back.
    const lost = this.#logs.slice(0, this.#forgotten)
    this.#contest(
      lost.filter((one) => !seen.has(one.id)),
      [writtenIn(saved)],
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
