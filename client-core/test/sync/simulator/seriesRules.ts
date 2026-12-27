import type { DateOf, Repeat } from "../../../src/events"
import type {
  AnyChange,
  Fields,
  Json,
  LocalRecord,
  QueueRow,
} from "../../../src/sync/contract"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"
import { getEarlierId } from "../../../src/sync/engine/earlierOffers"
import { isDateOf, isRepeat } from "../dateParts"
import type { App } from "./apps"
import {
  canMeet,
  hasSameDescription,
  isBeginning,
  moveDay,
  moveRule,
  placeOf,
} from "./joining"
import { type Dump, Violation } from "./judge"
import { hasFamily, markOf } from "./series"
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
const REQUIRED = ["date", "hidden"]
const fail = (message: string): never => {
  throw new Violation("SERIES", message)
}
const isMark = ({ kind }: Pick<LocalRecord, "kind">) => kind === "dateMark"
/** The server takes no event without one of these. */
const CREATED = ["title", "color", "time"]
const isCreation = ({ kind, set = {} }: AnyChange) =>
  kind === "personalEvent" && CREATED.every((name) => name in set)

type Side = { readonly dump: Dump; readonly first: readonly LocalRecord[] }

/**
 * The pairs that the two sides may be: equal series, each with one other at most. Those
 * with equal notes come first, and one that is left may meet one without notes, or the
 * other way round (D04). Of several equal ones on a side, nobody can say which meets.
 */
function pairSeries(here: Side, there: Side): [LocalRecord, LocalRecord][] {
  const meets = (was: LocalRecord, now: LocalRecord) =>
    canMeet([was, here.dump], [now, there.dump])
  const pairs = here.first.flatMap((was) =>
    there.first
      .filter((now) => meets(was, now))
      .map((now): [LocalRecord, LocalRecord] => [was, now]),
  )
  const same = pairs.filter(([was, now]) => hasSameDescription(was, now))
  const isLeft = (one: LocalRecord, side: 0 | 1) => {
    const others = same.filter((pair) => pair[side] === one)
    const [other] = others.map((pair) => pair[side === 0 ? 1 : 0])
    const rivals = same.filter((pair) => pair[side === 0 ? 1 : 0] === other)
    return rivals.length > others.length || others.length === 0
  }
  return pairs.filter(
    (pair) => same.includes(pair) || (isLeft(pair[0], 0) && isLeft(pair[1], 1)),
  )
}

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
  /** Those that came back and repeated, on any device. */
  readonly #backAsSeries = new Set<string>()
  /** The rules of the series of each family, and those that a joining made of them. */
  readonly #rules: { family: string; rule: Repeat; isMoved: boolean }[] = []
  /** What each device held a moment ago. */
  readonly #before = new Map<string, Dump>()
  /** Scripts look here for what really happened in them. */
  readonly met = { series: 0, changedDates: 0, marks: 0 }

  /** Whatever a student wrote: the only values that may ever be somewhere. */
  typed(
    items: readonly { do?: string; kind: string; fields?: Fields }[],
  ): void {
    for (const { do: action, kind, fields = {} } of items) {
      if (action === "create" && fields.partOf && fields.repeat === undefined)
        fail(`a new ${kind} has a name, and does not say whether it repeats`)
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
   * A line may hold another text of a series, under an id that no device ever had. And a
   * text comes back under such an id beside another one that is back already.
   */
  mayComeBack(offer: LocalRecord): void {
    const { kind, record, fields } = offer
    if (kind !== "personalEvent" || !fields.repeat) return
    const seen = new Set(this.#cameFrom.values())
    const isOf = (one: string) =>
      getEarlierId({ ...offer, record: one }) === record
    const from = [...seen].find(isOf) ?? record
    for (const one of [record, getEarlierId(offer)])
      this.#cameFrom.set(getRestoredId({ kind, record: one }), from)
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
    const listFirst = (one: Dump, other: Dump): Side => ({
      dump: one,
      first: [...one].flatMap(([key, item]) =>
        !other.has(key) && isBeginning(item, one) ? [item] : [],
      ),
    })
    const pairs = pairSeries(listFirst(before, dump), listFirst(dump, before))
    for (const [was, now] of pairs) this.#meet(was, now)
  }

  /**
   * One series took the place of an equal one on a device, and both begin their family:
   * the two families met. What the student named in the first one has a name in the second
   * one now, and its later series stay on their days.
   */
  #meet(was: LocalRecord, now: LocalRecord): void {
    const [from, to] = [placeOf(was), placeOf(now)]
    const [rule, other] = [was, now].map(
      ({ fields }) => fields.repeat as Repeat | null | undefined,
    )
    // One that came back is in the family that it began, and has nothing new to say.
    if (!from || !to || !rule || !other || from.event === to.event) return
    const days = rule.shift - other.shift
    const names = this.#named.filter(({ date }) => date.event === from.event)
    for (const { field, date } of names)
      this.#name(field, { event: to.event, day: moveDay(date, days) })
    for (const one of this.#rules.filter(({ family }) => family === from.event))
      this.#addRule(to.event, moveRule(one.rule, days), true)
  }

  #addRule(family: string, rule: Repeat, isMoved: boolean): void {
    const isThere = this.#rules.some(
      (one) =>
        one.family === family &&
        one.isMoved === isMoved &&
        toText(one.rule) === toText(rule),
    )
    if (!isThere) this.#rules.push({ family, rule, isMoved })
  }

  /**
   * A series that was in a family before that one met another: it stays on its days. The
   * first series says its family then, and the name of its first date, as any other.
   */
  #isMoved({ repeat, partOf }: Fields): boolean {
    if (!repeat || !partOf) return false
    const { event } = partOf as DateOf
    const start = placeOf({ record: event, fields: { repeat } })
    return (
      toText(start) === toText(partOf) &&
      this.#rules.some(
        ({ family, rule, isMoved }) =>
          isMoved && family === event && toText(rule) === toText(repeat),
      )
    )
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

  /**
   * A series that came back names the first date of the family that it began, also after
   * "Jamais" on it.
   */
  #isBack({ record, fields }: LocalRecord): boolean {
    if (!this.#began.has(toText(fields.partOf ?? null))) return false
    const { event } = fields.partOf as DateOf
    let one = this.#cameFrom.get(record)
    while (one !== undefined && one !== event) one = this.#cameFrom.get(one)
    if (one !== event) return false
    if (fields.repeat) this.#backAsSeries.add(record)
    return this.#backAsSeries.has(record)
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
          (name === "partOf" && this.#isBack(item)) ||
          (["repeat", "partOf"].includes(name) && this.#isMoved(fields))
        if (!isValid(value) || !isTyped)
          fail(`${where} has ${toText(value)} for ${key}.${name}, never typed`)
      }
      const family = kind === "personalEvent" ? placeOf(item)?.event : null
      if (family && fields.repeat)
        this.#addRule(family, fields.repeat as Repeat, false)
      if (!isMark({ kind })) continue
      if (REQUIRED.some((name) => fields[name] === undefined))
        fail(`${where} has half of ${key}`)
      if (record !== markOf(fields.date as DateOf))
        fail(
          `${where} has ${key}, whose date is ${toText(fields.date ?? null)}`,
        )
    }
  }

  /**
   * Nobody deletes a mark, so a download or a request never takes one away. Only a joining
   * leaves out those whose family has no event on the device. See `checkAdded`.
   */
  keeps(
    where: string,
    before: Dump,
    after: Dump,
    { isJoining = false } = {},
  ): void {
    for (const [key, item] of before) {
      if (!isMark(item) || after.has(key)) continue
      if (isJoining && !hasFamily(before, item.fields)) continue
      fail(`${where} had ${key}, and nobody deletes a mark`)
    }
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
