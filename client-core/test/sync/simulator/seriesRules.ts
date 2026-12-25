import type { DateOf } from "../../../src/events"
import type {
  AnyChange,
  Fields,
  Json,
  LocalRecord,
} from "../../../src/sync/contract"
import { isDateOf, isRepeat } from "../dateParts"
import type { App } from "./apps"
import { type Dump, Violation } from "./judge"
import { markOf } from "./series"

// What the judge asks of repeating events, besides what it asks of every field: a
// rule or a name goes everywhere as it was typed, also through a device that knows
// neither.

const OF_FORMAT_2 = ["repeat", "partOf", "date"] as const
const isNew = (name: string) => OF_FORMAT_2.some((one) => one === name)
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
  /** Scripts look here for what really happened in them. */
  readonly met = { series: 0, changedDates: 0, marks: 0 }

  /** Whatever a student wrote: the only values that may ever be somewhere. */
  typed(items: readonly { kind: string; fields?: Fields }[]): void {
    for (const { kind, fields = {} } of items) {
      if (isMark({ kind })) this.met.marks += 1
      else if (fields.repeat) this.met.series += 1
      else if (fields.partOf) this.met.changedDates += 1
      for (const name of OF_FORMAT_2)
        if (fields[name]) this.#typed.add(encode(fields[name]))
    }
  }

  /** On a device or in an account, at any moment. */
  holds(where: string, dump: Dump): void {
    for (const [key, { kind, record, fields }] of dump) {
      for (const name of OF_FORMAT_2) {
        const value = fields[name]
        if (value === undefined || (value === null && name === "repeat"))
          continue
        const isWhole = name === "repeat" ? isRepeat(value) : isDateOf(value)
        if (!isWhole || !this.#typed.has(encode(value)))
          fail(`${where} has ${encode(value)} for ${key}.${name}, never typed`)
      }
      if (!isMark({ kind })) continue
      if (typeof fields.hidden !== "boolean" || !fields.date)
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
   * An app without a place for them sends back what it kept, and says nothing of its
   * own about it. The one from before does not even know their names: only an event
   * that it adds again, after an undo for example, takes them along.
   */
  sent(where: string, app: App, changes: readonly AnyChange[]) {
    for (const { kind, record, at, set = {} } of changes) {
      const names = Object.keys(set)
      const isWhole = names.includes("title") && names.includes("time")
      const mayBeSaid = at === null ? app.knows : app.shows
      if (
        !isWhole &&
        names.some((name) => isNew(name) && !mayBeSaid(kind, name))
      )
        fail(
          `${where}, in format ${app.format}, says ${names.join(", ")} of ${kind}/${record}`,
        )
    }
  }
}
