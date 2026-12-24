import { ACCOUNT_LIMITS } from "../../src/limits"
import type {
  AnyChange,
  AnyRecord,
  ChangeResult,
  Fields,
  Json,
  KindName,
  Refusal,
  RefusalReason,
  SyncAnswer,
  SyncRequest,
} from "../../src/sync/contract"
import { isKnownKind, KINDS } from "../../src/sync/contract"
import type { ServerState, StoredRecord } from "./examples"

// The rules of design.md and D02, in memory and without a page limit. It proves
// that the answers of the examples are the ones the rules give. The server has
// its own code: this is not a copy to import.

const time = (instant: string) => Date.parse(instant)
/** An instant as the examples write it: no milliseconds when there are none. */
const instant = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z")

const clean = (value: Json): Json =>
  typeof value === "string"
    ? value
        .replaceAll("\0", "")
        .replace(/[\ud800-\udfff]/gu, "")
        .normalize("NFC")
    : value

const CAN_BE_NULL: Record<string, readonly string[]> = {
  calendar: ["color"],
  subject: ["title", "color", "emoji", "note", "exam", "hidden"],
  classMark: ["hidden", "exam"],
  personalEvent: ["location", "description"],
  task: [],
}

const isObject = (value: Json) => typeof value === "object" && value !== null

function isValid(field: string, value: Json): boolean {
  switch (field) {
    case "visible":
    case "done":
    case "hidden":
      return typeof value === "boolean"
    case "exam":
      return value === "yes" || value === "no"
    case "color":
      return typeof value === "string" && /^#[\dA-F]{6}$/iu.test(value)
    case "position":
      return typeof value === "string" && /^[\dA-Za-z]+$/u.test(value)
    case "class":
    case "owner":
    case "time":
      return isObject(value)
    default:
      return typeof value === "string"
  }
}

function whyRefused(
  kind: KindName,
  field: string,
  value: Json,
): RefusalReason | null {
  const known: readonly string[] = KINDS[kind].fields
  if (!known.includes(field)) return "unknown_field"
  if (value === null)
    return CAN_BE_NULL[kind]?.includes(field) ? null : "invalid"
  if (!isValid(field, value)) return "invalid"
  const texts: Record<string, Record<string, number>> = ACCOUNT_LIMITS.texts
  const limit = texts[kind]?.[field]
  const isTooLong =
    limit !== undefined &&
    typeof value === "string" &&
    Array.from(value).length > limit
  return isTooLong ? "too_long" : null
}

const valuesOf = (record: StoredRecord): Fields =>
  "fields" in record
    ? Object.fromEntries(
        Object.entries(record.fields).map(([name, { value }]) => [name, value]),
      )
    : {}

/** A result without the id of its change. */
type Outcome = ChangeResult extends infer R
  ? R extends ChangeResult
    ? Omit<R, "id">
    : never
  : never

const refuseAll = (reason: RefusalReason): Outcome => ({
  status: "refused",
  refused: [{ field: null, reason }],
})

type LiveRecord = Extract<StoredRecord, { fields: unknown }>

const isLive = (record: StoredRecord | undefined): record is LiveRecord =>
  record !== undefined && "fields" in record

const ownerEventOf = (fields: Fields) =>
  (fields as { owner?: { personalEvent?: string } }).owner?.personalEvent

class Server {
  readonly #state: ServerState
  readonly #request: SyncRequest<AnyChange>

  constructor(before: ServerState, request: SyncRequest<AnyChange>) {
    this.#state = structuredClone(before)
    this.#request = request
  }

  #find(kind: string, id: string) {
    return this.#state.records.find(
      (record) => record.kind === kind && record.record === id,
    )
  }

  #store(record: StoredRecord) {
    this.#state.records = [
      ...this.#state.records.filter(
        ({ kind, record: id }) => kind !== record.kind || id !== record.record,
      ),
      record,
    ]
  }

  #addressOf(calendarId: string | null | undefined) {
    return this.#state.calendars.find(
      ({ calendar }) => calendar.id === calendarId,
    )?.address
  }

  /** The device's own edits count as seen, even when it does not know it. */
  #seenBy({ seen, replaces = [] }: AnyChange) {
    const replaced = this.#state.accepted.map((result) =>
      replaces.includes(result.id) && "version" in result ? result.version : 0,
    )
    return Math.max(seen, ...replaced)
  }

  /** Writes the fields that win. Returns the version, null when none does. */
  #write(change: AnyChange, fields: Fields, record: LiveRecord): number | null {
    const now = time(this.#state.now)
    const typed =
      change.at === null
        ? 0
        : Math.min(now, now - (time(this.#request.sentAt) - time(change.at)))
    const seen = this.#seenBy(change)
    const winning = Object.entries(fields).filter(([name]) => {
      const present = record.fields[name]
      if (!present) return true
      if (name === "class") return false
      const isNewerHere = present.version > seen
      return !(
        isNewerHere &&
        (change.at === null || time(present.typed) > typed)
      )
    })
    if (winning.length === 0) return null
    const version = ++this.#state.account.version
    const written = winning.map(([name, value]) => {
      const present = record.fields[name]
      const least = present ? time(present.typed) + 1 : 0
      const saved = { value, version, typed: instant(Math.max(typed, least)) }
      return [name, saved] as const
    })
    this.#store({
      ...record,
      version,
      fields: { ...record.fields, ...Object.fromEntries(written) },
    })
    return version
  }

  /** Leaves a marker, also for an item the server never knew. */
  #remove(kind: KindName, id: string, seen: number): number {
    const present = this.#find(kind, id)
    const version = ++this.#state.account.version
    const hasUnseenText =
      isLive(present) &&
      KINDS[kind].offeredBack.some(
        (name: string) => (present.fields[name]?.version ?? 0) > seen,
      )
    this.#store({
      kind,
      record: id,
      version,
      deleted: true,
      ...(hasUnseenText && { discarded: valuesOf(present) }),
    })
    if (kind === "personalEvent") {
      const tasks = this.#state.records
        .filter((task) => ownerEventOf(valuesOf(task)) === id)
        .map(({ record }) => record)
      for (const task of tasks.toSorted()) this.#remove("task", task, seen)
    }
    return version
  }

  #delete(change: AnyChange, kind: KindName): Outcome {
    if (!KINDS[kind].deletable) return refuseAll("not_deletable")
    const present = this.#find(kind, change.record)
    const isDeleted = present !== undefined && !isLive(present)
    const version = isDeleted
      ? present.version
      : this.#remove(kind, change.record, this.#seenBy(change))
    return { status: "ok", version }
  }

  /** Null when the calendar is a new one for this account. */
  #merge(change: AnyChange, fields: Fields, calendar: string): Outcome | null {
    const kept = this.#state.records.find(
      (record): record is LiveRecord =>
        isLive(record) &&
        record.kind === "calendar" &&
        this.#addressOf(record.calendar) === this.#addressOf(calendar),
    )
    if (!kept) return null
    const missing = Object.entries(fields).filter(
      ([name]) => !(name in kept.fields),
    )
    this.#write(change, Object.fromEntries(missing), kept)
    this.#store({
      kind: "calendar",
      record: change.record,
      version: ++this.#state.account.version,
      deleted: true,
      mergedInto: kept.record,
    })
    return { status: "merged", into: kept.record }
  }

  #create(change: AnyChange, kind: KindName, fields: Fields): Outcome {
    const { record } = change
    const created: LiveRecord = { kind, record, version: 0, fields: {} }
    if (kind === "calendar") {
      const known = this.#state.calendars.find(
        ({ calendar }) => calendar.token === change.link,
      )
      if (!known) return refuseAll("calendar_not_found")
      created.calendar = known.calendar.id
      const merged = this.#merge(change, fields, known.calendar.id)
      if (merged) return merged
    }
    const event = this.#find("personalEvent", ownerEventOf(fields) ?? "")
    if (event && !isLive(event)) {
      const version = this.#remove(kind, record, this.#seenBy(change))
      return { status: "gone", version }
    }
    const version = this.#write(change, fields, created)
    return version === null
      ? refuseAll("incomplete")
      : { status: "ok", version }
  }

  #set(change: AnyChange, kind: KindName): Outcome {
    const present = this.#find(kind, change.record)
    if (present && !isLive(present))
      return present.mergedInto
        ? { status: "merged", into: present.mergedInto }
        : { status: "gone", version: present.version }

    const fields = Object.fromEntries(
      Object.entries(change.set ?? {}).map(([name, value]) => [
        name,
        clean(value),
      ]),
    )
    const required: readonly string[] = KINDS[kind].required
    const hasAll =
      required.every((name) => name in fields) &&
      (kind !== "calendar" || change.link !== undefined)
    if (!present && !hasAll) return refuseAll("incomplete")

    const refused = Object.entries(fields).flatMap(
      ([field, value]): Refusal[] => {
        const reason = whyRefused(kind, field, value)
        return reason ? [{ field, reason }] : []
      },
    )
    const isRefused = (name: string) =>
      refused.some(({ field }) => field === name)
    const valid = Object.fromEntries(
      Object.entries(fields).filter(([name]) => !isRefused(name)),
    )
    const isNothingLeft = Object.keys(valid).length === 0
    if (isNothingLeft || (!present && required.some(isRefused)))
      return { status: "refused", refused }

    const outcome = present
      ? this.#change(change, valid, present)
      : this.#create(change, kind, valid)
    return outcome.status === "ok" && refused.length > 0
      ? { ...outcome, refused }
      : outcome
  }

  #change(change: AnyChange, fields: Fields, present: LiveRecord): Outcome {
    const version = this.#write(change, fields, present)
    if (version !== null) return { status: "ok", version }
    const versions = Object.keys(fields).map(
      (name) => present.fields[name]?.version ?? 0,
    )
    return { status: "older", version: Math.max(...versions) }
  }

  /** The result, and whether the present state of the record goes with it. */
  #apply(change: AnyChange): { result: ChangeResult; isShown: boolean } {
    const { accepted } = this.#state
    const first = accepted.find(({ id }) => id === change.id)
    if (first) return { result: first, isShown: true }
    const { kind, id } = change
    const outcome = !isKnownKind(kind)
      ? refuseAll("unknown_kind")
      : change.delete
        ? this.#delete(change, kind)
        : this.#set(change, kind)
    if (outcome.status !== "refused") {
      const ids = [id, ...(change.replaces ?? [])]
      const unknown = ids.filter((one) => !accepted.some((r) => r.id === one))
      accepted.push(...unknown.map((one) => ({ id: one, ...outcome })))
    }
    const isShown = ["older", "gone", "merged"].includes(outcome.status)
    return { result: { id, ...outcome }, isShown }
  }

  #show(record: StoredRecord): AnyRecord {
    if (!isLive(record)) return record
    const { kind, record: id, version, calendar } = record
    const known = this.#state.calendars.find(
      (one) => one.calendar.id === calendar,
    )
    return {
      kind,
      record: id,
      version,
      fields: valuesOf(record),
      ...(kind === "calendar" && { calendar: known?.calendar ?? null }),
    }
  }

  #restart(): SyncAnswer | null {
    const { account, nextEpoch } = this.#state
    const { epoch, position } = this.#request
    const isSameEpoch = epoch === null || epoch === account.epoch
    if (isSameEpoch && position <= account.version) return null
    if (isSameEpoch) {
      if (!nextEpoch) throw new Error("The example has no next epoch")
      account.restores.push({ epoch: account.epoch, position: account.version })
      account.epoch = nextEpoch
    }
    return {
      epoch: account.epoch,
      restart: true,
      restores: account.restores,
      results: [],
      records: [],
      position: 0,
      more: false,
      count: null,
    }
  }

  answer(): SyncAnswer {
    const restart = this.#restart()
    if (restart) return restart
    const { changes, position } = this.#request
    const applied = changes.map((change) => ({
      change,
      ...this.#apply(change),
    }))
    const shown = new Set(
      applied
        .filter(({ isShown }) => isShown)
        .flatMap(({ change: { kind, record }, result }) => [
          this.#find(kind, record),
          result.status === "merged" && this.#find(kind, result.into),
        ]),
    )
    const { account, records } = this.#state
    return {
      epoch: account.epoch,
      restart: false,
      restores: position === 0 ? account.restores : null,
      results: applied.map(({ result }) => result),
      records: records
        .filter((record) => record.version > position || shown.has(record))
        .toSorted((a, b) => a.version - b.version)
        .map((record) => this.#show(record)),
      position: account.version,
      more: false,
      count: records.filter(isLive).length,
    }
  }
}

export const answerOf = (
  before: ServerState,
  request: SyncRequest<AnyChange>,
): SyncAnswer => new Server(before, request).answer()
