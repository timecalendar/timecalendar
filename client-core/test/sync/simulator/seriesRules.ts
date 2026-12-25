import type { DateOf } from "../../../src/events"
import type {
  AnyChange,
  Fields,
  Json,
  LocalRecord,
  QueueRow,
} from "../../../src/sync/contract"
import { isDateOf, isRepeat } from "../dateParts"
import type { App } from "./apps"
import { type Dump, Violation } from "./judge"
import { markOf } from "./series"
import { toText } from "./toText"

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
  /** The values that a student typed in each field of each item. */
  readonly #byHand = new Set<string>()
  /** Those that a device wrote by itself, with what it showed until then. */
  readonly #byDevice = new Map<string, ReadonlySet<string>>()
  readonly #before = new Map<
    number,
    { epoch: string | undefined; live: Dump }
  >()
  /** Scripts look here for what really happened in them. */
  readonly met = { series: 0, changedDates: 0, marks: 0 }

  /**
   * Whatever a student wrote: the only values that may ever be somewhere. `shown`: what
   * the device had until then.
   */
  typed(
    items: readonly {
      kind: string
      record?: string
      fields?: Fields
      isRepair?: true | undefined
    }[],
    shown: readonly LocalRecord[] = [],
  ): void {
    for (const { kind, record, fields = {}, isRepair } of items) {
      const present = shown.find(
        (one) => one.kind === kind && one.record === record,
      )
      for (const [name, value] of Object.entries(fields)) {
        const [now, then] = [value, present?.fields[name]].map(
          (one) => `${kind}/${record}.${name} ${toText(one ?? null)}`,
        ) as [string, string]
        if (!isRepair) this.#byHand.add(now)
        else
          this.#byDevice.set(
            now,
            new Set([
              ...(this.#byDevice.get(now) ?? []),
              ...(present?.fields[name] === undefined ? [] : [then]),
              ...(this.#byDevice.get(then) ?? []),
            ]),
          )
      }
      if (isMark({ kind })) this.met.marks += 1
      else if (fields.repeat) this.met.series += 1
      else if (fields.partOf) this.met.changedDates += 1
      for (const [name, value] of Object.entries(fields))
        if (CHECKS[`${kind}.${name}`])
          this.#typed.add(`${kind}.${name} ${toText(value)}`)
    }
  }

  /** On a device or in an account, at any moment. */
  holds(where: string, dump: Dump): void {
    for (const [key, { kind, record, fields }] of dump) {
      for (const [name, value] of Object.entries(fields)) {
        const isValid = CHECKS[`${kind}.${name}`]
        if (!isValid) continue
        const isTyped = this.#typed.has(`${kind}.${name} ${toText(value)}`)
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

  /**
   * What a device writes by itself takes the place of what it showed, and of nothing else
   * that a student typed, whichever reaches the account first.
   */
  stays(account: number, epoch: string | undefined, live: Dump): void {
    const before = this.#before.get(account)
    this.#before.set(account, { epoch, live })
    // A restore brings an earlier value back.
    if (before?.epoch !== epoch) return
    for (const [key, { fields }] of live)
      for (const [name, value] of Object.entries(fields)) {
        const was = before?.live.get(key)?.fields[name]
        if (was === undefined || toText(was) === toText(value)) continue
        const [now, then] = [value, was].map(
          (one) => `${key}.${name} ${toText(one)}`,
        ) as [string, string]
        const isTyped = (text: string) =>
          this.#byHand.has(text) || !this.#byDevice.has(text)
        if (
          !isTyped(now) &&
          isTyped(then) &&
          !this.#byDevice.get(now)?.has(then)
        )
          fail(
            `account ${account} had ${toText(was)} for ${key}.${name}, and ${toText(value)} took its place, which nobody typed`,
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
