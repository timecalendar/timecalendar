import type { DateOf } from "../../../src/events"
import type {
  AnyChange,
  Fields,
  Json,
  LocalRecord,
  RecordRef,
} from "../../../src/sync/contract"
import { isDateOf, isRepeat } from "../dateParts"
import type { App } from "./apps"
import { type Dump, Violation } from "./judge"
import { markOf } from "./series"

// What the judge asks of repeating events, besides what it asks of every field: a
// rule or a name goes everywhere as it was typed, also through a device that knows
// neither.

/** What format 2 adds, and the values that each may have. */
const CHECKS: Readonly<Record<string, (value: Json) => boolean>> = {
  "personalEvent.repeat": (value) => value === null || isRepeat(value),
  // Null for a changed date that begins a family of its own.
  "personalEvent.partOf": (value) => value === null || isDateOf(value),
  "dateMark.date": isDateOf,
  "dateMark.hidden": (value) => typeof value === "boolean",
}
const REQUIRED = ["date", "hidden"]
const fail = (message: string): never => {
  throw new Violation("SERIES", message)
}
const isMark = ({ kind }: Pick<LocalRecord, "kind">) => kind === "dateMark"
/** The parts of a rule may travel in any order. */
const encode = (value: Json) =>
  JSON.stringify(
    typeof value === "object" && value !== null
      ? Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1))
      : value,
  )

export class SeriesRules {
  readonly #typed = new Set<string>()
  /** By device, the items that may be created with fields that its app does not know. */
  readonly #whole = new Map<number, Set<string>>()
  /** Scripts look here for what really happened in them. */
  readonly met = { series: 0, changedDates: 0, marks: 0 }

  /** Whatever a student wrote: the only values that may ever be somewhere. */
  typed(items: readonly { kind: string; fields?: Fields }[]): void {
    for (const { kind, fields = {} } of items) {
      if (isMark({ kind })) this.met.marks += 1
      else if (fields.repeat) this.met.series += 1
      else if (fields.partOf) this.met.changedDates += 1
      for (const [name, value] of Object.entries(fields))
        if (CHECKS[`${kind}.${name}`])
          this.#typed.add(`${kind}.${name} ${encode(value)}`)
    }
  }

  /** On a device or in an account, at any moment. */
  holds(where: string, dump: Dump): void {
    for (const [key, { kind, record, fields }] of dump) {
      for (const [name, value] of Object.entries(fields)) {
        const isValid = CHECKS[`${kind}.${name}`]
        if (!isValid) continue
        const isTyped = this.#typed.has(`${kind}.${name} ${encode(value)}`)
        if (!isValid(value) || !isTyped)
          fail(`${where} has ${encode(value)} for ${key}.${name}, never typed`)
      }
      if (!isMark({ kind })) continue
      if (REQUIRED.some((name) => fields[name] === undefined))
        fail(`${where} has half of ${key}`)
      if (record !== markOf(fields.date as DateOf))
        fail(
          `${where} has ${key}, whose date is ${encode(fields.date ?? null)}`,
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
   * These items are whole on the device, so its app may create them with fields that it
   * does not know: the student brought them back, by an undo or from an offer, or a
   * newer version created them and was taken back before it sent them.
   */
  mayCreate(device: number, items: readonly RecordRef[]): void {
    const whole = this.#whole.get(device) ?? new Set()
    for (const { kind, record } of items) whole.add(`${kind}/${record}`)
    this.#whole.set(device, whole)
  }

  /** A copy of a device holds the same items. */
  copied(from: number, to: number): void {
    this.#whole.set(to, new Set(this.#whole.get(from)))
  }

  /**
   * An app without a place for them sends back what it kept, and says nothing of its
   * own about it. The one from before does not even know their names.
   */
  sent(device: number, app: App, changes: readonly AnyChange[]) {
    for (const { kind, record, at, set = {} } of changes) {
      const names = Object.keys(set)
      const mayBeSaid = at === null ? app.knows : app.shows
      const unknown = names.filter(
        (name) => CHECKS[`${kind}.${name}`] && !mayBeSaid(kind, name),
      )
      const isCreation = names.includes("title") && names.includes("time")
      const isWhole = this.#whole.get(device)?.has(`${kind}/${record}`)
      if (unknown.length > 0 && !(isCreation && isWhole))
        fail(
          `device ${device}, in format ${app.format}, says ${unknown.join(", ")} of ${kind}/${record}`,
        )
    }
  }
}
