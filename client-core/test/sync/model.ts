import { readClassId } from "../../src/classes/identity"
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
import { isDateOf, isRepeat } from "./dateParts"
import type {
  ServerState,
  StoredField,
  StoredRecord,
  Written,
} from "./examples"

// The rules of design.md and D02, in memory and without a page limit. It proves
// that the answers of the examples are the ones the rules give. The server has
// its own code: this is not a copy to import.

const time = (instant: string) => Date.parse(instant)
/** An instant as the examples write it: no milliseconds when there are none. */
const instant = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z")

const isObject = (value: Json) => typeof value === "object" && value !== null

/** The value that is stored. The id of a class is cleaned as in its key. */
function clean(value: Json): Json {
  if (typeof value === "string")
    return value
      .replaceAll("\0", "")
      .replace(/[\ud800-\udfff]/gu, "")
      .normalize("NFC")
  if (isObject(value) && "classId" in (value as object))
    return { classId: readClassId((value as { classId: unknown }).classId) }
  return value
}

const CAN_BE_NULL: Record<string, readonly string[]> = {
  calendar: ["color"],
  subject: ["title", "color", "emoji", "note", "exam", "hidden"],
  classMark: ["hidden", "exam"],
  personalEvent: ["location", "description", "exam", "repeat", "partOf"],
  task: [],
  dateMark: [],
}

/** Once cleaned: an id that is blank or too long has become empty. */
const isOwner = (value: Json) =>
  isObject(value) && (value as { classId?: string }).classId !== ""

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
    case "owner":
      return isOwner(value)
    case "class":
    case "time":
      return isObject(value)
    case "repeat":
      return isRepeat(value)
    case "partOf":
    case "date":
      return isDateOf(value)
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
  /** What the changes of this request wrote, new or repeated, in order. */
  readonly #written: Written[] = []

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

  /** The address, the school and the import settings: all three count. */
  #sourceOf(calendarId: string | null | undefined) {
    const known = this.#state.calendars.find(
      ({ calendar }) => calendar.id === calendarId,
    )
    return JSON.stringify(
      known && [known.address, known.calendar.schoolId, known.customData],
    )
  }

  /**
   * The version this change had seen of one field: its own `seen`, or what the
   * edits it replaces and the changes before it in this request wrote there.
   */
  #seenBy(change: AnyChange, record: StoredRecord, field: string): number {
    const ids = (change.replaces ?? []).slice(-ACCOUNT_LIMITS.replaces)
    const replaced = this.#state.accepted.flatMap(({ result, written }) =>
      written && ids.includes(result.id) ? [written] : [],
    )
    const versions = [...replaced, ...this.#written]
      .filter((one) => one.kind === record.kind && one.record === record.record)
      .map((one) => one.versions[field] ?? 0)
    return Math.max(change.seen, ...versions)
  }

  /** The fields of the change that win, as they are stored, and the others. */
  #decide(change: AnyChange, fields: Fields, record: LiveRecord) {
    const now = time(this.#state.now)
    const typed =
      change.at === null
        ? 0
        : Math.min(now, now - (time(this.#request.sentAt) - time(change.at)))
    const isWinning = (name: string) => {
      const present = record.fields[name]
      if (!present) return true
      if (name === "class" || name === "date") return false
      const isNewerHere = present.version > this.#seenBy(change, record, name)
      return !(
        isNewerHere &&
        (change.at === null || time(present.typed) > typed)
      )
    }
    const older = Object.keys(fields).filter((name) => !isWinning(name))
    const winning = Object.entries(fields)
      .filter(([name]) => isWinning(name))
      .map(([name, value]) => {
        const present = record.fields[name]
        const least = present ? time(present.typed) + 1 : 0
        return [
          name,
          { value, typed: instant(Math.max(typed, least)) },
        ] as const
      })
    return { winning: Object.fromEntries(winning), older }
  }

  /** `ofChange` names the fields whose value comes from the change. */
  #writeFields(
    record: LiveRecord,
    fields: Record<string, Omit<StoredField, "version">>,
    ofChange: readonly string[],
  ): number {
    const version = ++this.#state.account.version
    const written = Object.entries(fields).map(
      ([name, { value, typed }]) => [name, { value, version, typed }] as const,
    )
    this.#store({
      ...record,
      version,
      fields: { ...record.fields, ...Object.fromEntries(written) },
    })
    if (ofChange.length > 0)
      this.#written.push({
        kind: record.kind,
        record: record.record,
        versions: Object.fromEntries(ofChange.map((name) => [name, version])),
      })
    return version
  }

  /** Writes the fields that win. The version is null when none does. */
  #write(change: AnyChange, fields: Fields, record: LiveRecord) {
    const { winning, older } = this.#decide(change, fields, record)
    const names = Object.keys(winning)
    const version =
      names.length > 0 ? this.#writeFields(record, winning, names) : null
    return { version, older }
  }

  /** A field of `content` without a version is written by this very change. */
  #mark(
    kind: string,
    record: string,
    content?: Record<string, { value: Fields[string]; version?: number }>,
  ): number {
    const version = ++this.#state.account.version
    const discarded: Record<string, Fields[string]> = {}
    const discardedVersions: Record<string, number> = {}
    for (const [name, field] of Object.entries(content ?? {})) {
      discarded[name] = field.value
      discardedVersions[name] = field.version ?? version
    }
    this.#store({
      kind,
      record,
      version,
      deleted: true,
      ...(content && { discarded, discardedVersions }),
    })
    return version
  }

  /**
   * Leaves a marker, also for an item the server never knew. An event goes with
   * its tasks, which may be here without it: one unseen text among them all, or
   * one task moved there unseen, and each carries its content.
   */
  #remove(change: AnyChange, kind: KindName): number {
    const { record: id } = change
    const present = this.#find(kind, id)
    const marker = isLive(present) ? null : this.#mark(kind, id)
    const tasks = this.#state.records.filter(
      (task): task is LiveRecord =>
        kind === "personalEvent" &&
        isLive(task) &&
        ownerEventOf(valuesOf(task)) === id,
    )
    const items = [
      ...(isLive(present) ? [present] : []),
      ...tasks.toSorted((a, b) => (a.record < b.record ? -1 : 1)),
    ]
    // Without a list, or with something else in its place, only `seen` decides.
    const shown = Array.isArray(change.tasks)
      ? change.tasks.slice(0, ACCOUNT_LIMITS.shownTasks)
      : undefined
    const isNotShown = (item: LiveRecord) =>
      item !== present && shown?.includes(item.record) === false
    const hasUnseen = items.some(
      (item) =>
        isNotShown(item) ||
        [
          ...KINDS[item.kind as KindName].offeredBack,
          ...(item === present ? [] : ["owner"]),
        ].some(
          (name) =>
            (item.fields[name]?.version ?? 0) >
            this.#seenBy(change, item, name),
        ),
    )
    const [version = 0] = items.map((item) =>
      this.#mark(item.kind, item.record, hasUnseen ? item.fields : undefined),
    )
    return marker ?? version
  }

  #delete(change: AnyChange, kind: KindName): Outcome {
    if (!KINDS[kind].deletable) return refuseAll("not_deletable")
    const present = this.#find(kind, change.record)
    const owner =
      change.withEvent && kind === "task" && isLive(present)
        ? present.fields["owner"]
        : undefined
    // It goes with its event, and another device moved it later: it stays there.
    if (owner && isLive(present)) {
      const { older } = this.#decide(change, { owner: owner.value }, present)
      if (older.length > 0) return { status: "older", version: owner.version }
    }
    const isDeleted = present !== undefined && !isLive(present)
    const version = isDeleted ? present.version : this.#remove(change, kind)
    return { status: "ok", version }
  }

  /**
   * Null when the calendar is a new one for this account. The one that stays
   * receives what it never had from `own`, once the change is applied to it.
   */
  #merge(
    change: AnyChange,
    fields: Fields,
    own: LiveRecord,
    calendar: string,
  ): Outcome | null {
    const kept = this.#state.records.find(
      (record): record is LiveRecord =>
        isLive(record) &&
        record.kind === "calendar" &&
        this.#sourceOf(record.calendar) === this.#sourceOf(calendar),
    )
    if (!kept) return null
    const { winning } = this.#decide(change, fields, own)
    const missing = Object.fromEntries(
      Object.entries({ ...own.fields, ...winning }).filter(
        ([name]) => !(name in kept.fields),
      ),
    )
    const taken = Object.keys(missing).filter((name) => name in winning)
    if (Object.keys(missing).length > 0) this.#writeFields(kept, missing, taken)
    this.#store({
      kind: "calendar",
      record: change.record,
      version: ++this.#state.account.version,
      deleted: true,
      mergedInto: kept.record,
    })
    const older = Object.keys(fields).filter((name) => !taken.includes(name))
    return {
      status: "merged",
      into: kept.record,
      ...(older.length > 0 && { older }),
    }
  }

  #calendarOf({ link }: AnyChange) {
    return this.#state.calendars.find(({ calendar }) => calendar.token === link)
  }

  #create(change: AnyChange, kind: KindName, fields: Fields): Outcome {
    const { record } = change
    const created: LiveRecord = { kind, record, version: 0, fields: {} }
    if (kind === "calendar") {
      const known = this.#calendarOf(change)
      if (!known) throw new Error("The link was checked before")
      created.calendar = known.calendar.id
      const merged = this.#merge(change, fields, created, known.calendar.id)
      if (merged) return merged
    }
    const event = this.#find("personalEvent", ownerEventOf(fields) ?? "")
    if (event && !isLive(event))
      return { status: "gone", version: this.#mark(kind, record) }
    const { version } = this.#write(change, fields, created)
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
    const hasNoCalendar =
      !present && kind === "calendar" && !this.#calendarOf(change)
    if (hasNoCalendar)
      refused.unshift({ field: null, reason: "calendar_not_found" })
    const isNothingLeft = Object.keys(valid).length === 0
    const isIncomplete = !present && required.some(isRefused)
    if (hasNoCalendar || isNothingLeft || isIncomplete)
      return { status: "refused", refused }

    const outcome = present
      ? this.#change(change, valid, present)
      : this.#create(change, kind, valid)
    return outcome.status !== "gone" && refused.length > 0
      ? { ...outcome, refused }
      : outcome
  }

  /** Null when the link is ignored: a living calendar, or a dead link. */
  #addAgain(
    change: AnyChange,
    fields: Fields,
    present: LiveRecord,
  ): Outcome | null {
    if (present.kind !== "calendar") return null
    const { calendars, account } = this.#state
    const isAlive = calendars.some(
      ({ calendar }) => calendar.id === present.calendar,
    )
    const calendar = this.#calendarOf(change)?.calendar.id
    if (isAlive || calendar === undefined) return null
    const merged = this.#merge(change, fields, present, calendar)
    if (merged) return merged
    const linked = { ...present, calendar }
    const { version, older } = this.#write(change, fields, linked)
    if (version === null) this.#store({ ...linked, version: ++account.version })
    return {
      status: "ok",
      version: account.version,
      ...(older.length > 0 && { older }),
    }
  }

  #change(change: AnyChange, fields: Fields, present: LiveRecord): Outcome {
    const added = this.#addAgain(change, fields, present)
    if (added) return added
    // The deletion of the event had not seen this task: all of it is offered back.
    const winning = this.#decide(change, fields, present).winning
    const moved =
      "owner" in winning &&
      this.#find("personalEvent", ownerEventOf(fields) ?? "")
    if (moved && !isLive(moved))
      return {
        status: "gone",
        version: this.#mark(present.kind, present.record, {
          ...present.fields,
          ...winning,
        }),
      }
    const { version, older } = this.#write(change, fields, present)
    if (version !== null)
      return { status: "ok", version, ...(older.length > 0 && { older }) }
    const versions = Object.keys(fields).map(
      (name) => present.fields[name]?.version ?? 0,
    )
    return { status: "older", version: Math.max(...versions) }
  }

  /** The result, and whether the present state of the record goes with it. */
  #apply(change: AnyChange): { result: ChangeResult; isShown: boolean } {
    const { accepted } = this.#state
    const first = accepted.find(({ result }) => result.id === change.id)
    if (first) {
      if (first.written) this.#written.push(first.written)
      return { result: first.result, isShown: true }
    }
    const { kind, id } = change
    const writtenBefore = this.#written.length
    const outcome = !isKnownKind(kind)
      ? refuseAll("unknown_kind")
      : change.delete
        ? this.#delete(change, kind)
        : this.#set(change, kind)
    if (outcome.status !== "refused") {
      const written = this.#written[writtenBefore] ?? null
      accepted.push({ result: { id, ...outcome }, written })
      this.#rememberReplaced(change, outcome)
    }
    const isShown = ["older", "gone", "merged"].includes(outcome.status)
    return { result: { id, ...outcome }, isShown }
  }

  /** They wrote nothing, and are never `ok` when a copied phone sends them. */
  #rememberReplaced(change: AnyChange, outcome: Outcome) {
    const { accepted } = this.#state
    // An edit of a merged calendar has no version: the one of the marker.
    const version =
      "version" in outcome
        ? outcome.version
        : (this.#find(change.kind, change.record)?.version ?? 0)
    const isGone = change.delete || outcome.status === "gone"
    const status = isGone ? "gone" : "older"
    for (const id of (change.replaces ?? []).slice(-ACCOUNT_LIMITS.replaces))
      if (!accepted.some(({ result }) => result.id === id))
        accepted.push({ result: { id, status, version }, written: null })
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
