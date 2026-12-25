import type { DateOf, Repeat } from "../../../src/events"
import type {
  AnyChange,
  Fields,
  Json,
  LocalRecord,
  QueueRow,
} from "../../../src/sync/contract"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"
import { isDateOf, isRepeat } from "../dateParts"
import type { App } from "./apps"
import { isBeginning, placeOf } from "./joining"
import { type Dump, Violation } from "./judge"
import { markOf } from "./series"
import { toText } from "./toText"

// What the judge asks of repeating events, besides what it asks of every field: a
// rule or a name goes everywhere as it was typed, also through a device that knows
// neither.

const isName = (value: Json) => typeof value === "string"

/** What format 2 adds, and the values that each may have. */
const CHECKS: Readonly<Record<string, (value: Json) => boolean>> = {
  "personalEvent.repeat": (value) => value === null || isRepeat(value),
  // Null for a changed date that begins a family of its own.
  "personalEvent.partOf": (value) => value === null || isDateOf(value),
  "dateMark.date": isDateOf,
  "dateMark.hidden": (value) => typeof value === "boolean",
  // The names of `invented.ts`.
  "personalEvent.later": (value) => value === null || isName(value),
  "calendar.later": (value) => value === null || isName(value),
  "laterMark.event": (value) => isName(value),
  "laterMark.hidden": (value) => typeof value === "boolean",
}
/** What says the name of a date. */
const NAMES = ["personalEvent.partOf", "dateMark.date"]
const DAY = 24 * 60 * 60 * 1000
const REQUIRED = ["date", "hidden"]
const fail = (message: string): never => {
  throw new Violation("SERIES", message)
}
const isMark = ({ kind }: Pick<LocalRecord, "kind">) => kind === "dateMark"
/** The server takes no event without one of these. */
const CREATED = ["title", "color", "time"]
const isCreation = ({ kind, set = {} }: AnyChange) =>
  kind === "personalEvent" && CREATED.every((name) => name in set)

export class SeriesRules {
  readonly #typed = new Set<string>()
  /** The changes that create a whole item, by id, with what they have to say of it. */
  readonly #whole = new Map<string, readonly string[]>()
  /** What each change said of a series, by id. */
  readonly #said = new Map<string, readonly string[]>()
  /** The names that a student wrote, and those that a joining made of them. */
  readonly #named: { field: string; date: DateOf }[] = []
  /** The name of the first date of each family. */
  readonly #began = new Set<string>()
  /** The series that a series is when it comes back, by the id that it has then. */
  readonly #cameFrom = new Map<string, string>()
  /** What each device held a moment ago. */
  readonly #before = new Map<string, Dump>()
  /** Scripts look here for what really happened in them. */
  readonly met = { series: 0, changedDates: 0, marks: 0 }

  /** Whatever a student wrote: the only values that may ever be somewhere. */
  typed(items: readonly { kind: string; fields?: Fields }[]): void {
    for (const { kind, fields = {} } of items) {
      if (isMark({ kind })) this.met.marks += 1
      else if (fields.repeat) this.met.series += 1
      else if (fields.partOf) this.met.changedDates += 1
      for (const [name, value] of Object.entries(fields)) {
        const field = `${kind}.${name}`
        if (CHECKS[field]) this.#typed.add(`${field} ${toText(value)}`)
        if (NAMES.includes(field) && value) this.#name(field, value as DateOf)
      }
    }
  }

  /**
   * The names that nobody typed, and that an app may write by itself: see `#isNamed`.
   */
  #learn(where: string, dump: Dump): void {
    for (const event of dump.values()) {
      const { kind, record, fields } = event
      if (kind !== "personalEvent" || !fields.repeat) continue
      this.#cameFrom.set(getRestoredId({ kind, record }), record)
      if (!fields.partOf) this.#began.add(toText(placeOf(event)))
    }
    if (where.startsWith("account")) return
    const before = this.#before.get(where) ?? new Map<string, LocalRecord>()
    this.#before.set(where, dump)
    for (const [key, was] of before)
      if (!dump.has(key) && isBeginning(was, before))
        for (const [other, now] of dump)
          if (!before.has(other) && isBeginning(now, dump)) this.#meet(was, now)
  }

  /**
   * One series took the place of another one on a device, both begin their family, and
   * they repeat on the same days: the two families met. What the student named in the
   * first one has a name in the second one now.
   */
  #meet(was: LocalRecord, now: LocalRecord): void {
    const [from, to] = [placeOf(was), placeOf(now)]
    const [rule, other] = [was, now].map(
      ({ fields }) => fields.repeat as Repeat | null | undefined,
    )
    if (!from || !to || !rule || !other) return
    if (toText({ ...rule, shift: 0 }) !== toText({ ...other, shift: 0 })) return
    const days = rule.shift - other.shift
    const names = this.#named.filter(({ date }) => date.event === from.event)
    for (const { field, date } of names) {
      const time = Date.parse(date.day) + days * DAY
      const day = new Date(time).toISOString().slice(0, 10)
      this.#name(field, { event: to.event, day })
    }
  }

  #name(field: string, date: DateOf): void {
    if (!this.#isNamed(field, date)) this.#named.push({ field, date })
  }

  /** The student named this date in this field, or did so before its family met another. */
  #isNamed(field: string, value: Json): boolean {
    const text = toText(value)
    return this.#named.some(
      (one) => one.field === field && toText(one.date) === text,
    )
  }

  /** A series that came back names the first date of the family that it began. */
  #isBack({ record, fields }: LocalRecord): boolean {
    if (!fields.repeat || !this.#began.has(toText(fields.partOf ?? null)))
      return false
    const { event } = fields.partOf as DateOf
    let one = this.#cameFrom.get(record)
    while (one !== undefined && one !== event) one = this.#cameFrom.get(one)
    return one === event
  }

  /** On a device or in an account, at any moment. */
  holds(where: string, dump: Dump): void {
    this.#learn(where, dump)
    for (const [key, item] of dump) {
      const { kind, record, fields } = item
      for (const [name, value] of Object.entries(fields)) {
        const isValid = CHECKS[`${kind}.${name}`]
        if (!isValid) continue
        const isTyped =
          this.#typed.has(`${kind}.${name} ${toText(value)}`) ||
          // An event that names a date always says that it does not repeat.
          (name === "repeat" && value === null && Boolean(fields.partOf)) ||
          (value !== null && this.#isNamed(`${kind}.${name}`, value)) ||
          (name === "partOf" && this.#isBack(item))
        if (!isValid(value) || !isTyped)
          fail(`${where} has ${toText(value)} for ${key}.${name}, never typed`)
      }
      if (!isMark({ kind })) continue
      if (REQUIRED.some((name) => fields[name] === undefined))
        fail(`${where} has half of ${key}`)
      if (record !== markOf(fields.date as DateOf))
        fail(
          `${where} has ${key}, whose date is ${toText(fields.date ?? null)}`,
        )
    }
  }

  /** Nobody deletes a mark, so a download or a request never takes one away. */
  keeps(where: string, before: Dump, after: Dump): void {
    for (const [key, item] of before)
      if (isMark(item) && !after.has(key))
        fail(`${where} had ${key}, and nobody deletes a mark`)
  }

  /**
   * These rows create items that are whole on the device. So its app may name fields that
   * it does not know, and has to: the student added the item, by an undo or from an offer
   * too. It holds for these changes, and for the same ones sent again, not for a later
   * repair of the item.
   */
  mayCreate(
    rows: readonly QueueRow[],
    items: readonly Omit<LocalRecord, "calendar">[],
  ): void {
    for (const row of rows) {
      const { id, kind, record, action, accepted } = row
      if (action !== "create" || this.#whole.has(id)) continue
      const isSame = (one: Pick<LocalRecord, "kind" | "record">) =>
        one.kind === kind && one.record === record
      // Typed since, it has an edit of its own.
      const isElsewhere = (name: string) =>
        !row.fields.includes(name) &&
        rows.some((one) => isSame(one) && one.fields.includes(name))
      const item = items.find(isSame)
      // Without its item, a creation goes again, and names the one before.
      if (!item) continue
      const names = Object.keys(item.fields).filter(
        (name) => CHECKS[`${kind}.${name}`] && !isElsewhere(name),
      )
      this.#whole.set(id, accepted === null ? names : [])
    }
  }

  /**
   * A newer version was taken back: the creations that it queued may go as they are. One
   * that the older version queued at a joining says nothing of a series.
   */
  takenBack(rows: readonly QueueRow[]): void {
    for (const { id, kind, action, fields, accepted } of rows) {
      const names = fields.filter((name) => CHECKS[`${kind}.${name}`])
      if (action !== "create" || names.length === 0) continue
      if (!this.#whole.has(id))
        this.#whole.set(id, accepted === null ? names : [])
    }
  }

  /**
   * An app without a place for them sends back what it kept, and says nothing of its
   * own about it. The one from before does not even know their names. `inAccount`: the
   * items that the account has when the request arrives.
   */
  sent(
    device: number,
    app: App,
    changes: readonly AnyChange[],
    inAccount: ReadonlySet<string> = new Set(),
  ) {
    for (const change of changes) {
      const { id, kind, record, at, set = {}, replaces = [] } = change
      const who = `device ${device}, in format ${app.format}`
      // Sent again, a creation has another id, and lists the ones before.
      const whole = isCreation(change)
        ? [id, ...replaces].filter((one) => this.#whole.has(one))
        : []
      const mayBeSaid = at === null ? app.knows : app.shows
      const unknown = Object.keys(set).filter(
        (name) => CHECKS[`${kind}.${name}`] && !mayBeSaid(kind, name),
      )
      if (unknown.length > 0 && whole.length === 0)
        fail(`${who}, says ${unknown.join(", ")} of ${kind}/${record}`)
      // After a lost answer the account has the item, and the server knows this id. It
      // may have forgotten it too, so the change says the same as the first time.
      const said = this.#said.get(id) ?? []
      const unsaid = said.filter((name) => !(name in set))
      if (unsaid.length > 0)
        fail(`${who}, sends ${kind}/${record} again without ${unsaid.join()}`)
      this.#said.set(
        id,
        Object.keys(set).filter((name) => CHECKS[`${kind}.${name}`]),
      )
      // At once: until an update repairs it, the others would see another event. A
      // refused creation, or one whose answer was lost, brought nothing: it is asked
      // again, until the account has the item.
      if (inAccount.has(`${kind}/${record}`)) continue
      const left = whole
        .flatMap((one) => this.#whole.get(one) ?? [])
        .filter((name) => !(name in set))
      if (left.length > 0)
        fail(`${who}, creates ${kind}/${record} without ${left.join(", ")}`)
    }
  }
}
