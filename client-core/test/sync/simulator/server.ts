import { readClassId } from "../../../src/classes/identity"
import { ACCOUNT_LIMITS } from "../../../src/limits"
import type {
  AccountAnswer,
  AnyChange,
  AnyRecord,
  CalendarMatchesAnswer,
  CalendarMatchesRequest,
  CalendarOnServer,
  ChangeResult,
  ErrorCode,
  Fields,
  Json,
  KindName,
  Refusal,
  RefusalReason,
  Restore,
  StartAccountRequest,
  SyncAnswer,
  SyncRequest,
} from "../../../src/sync/contract"
import { isKnownKind, KINDS } from "../../../src/sync/contract"
import { isDateOf, isRepeat } from "../dateParts"
import type { Course } from "./commonPoint"

// The rules of the server, in memory: design.md, D02 and D11. It keeps its state
// from one request to the next, cuts its answers into pages, and can be restored
// from a backup. T54 puts the real server in its place: see `SimulatedServer`.

/** What the simulator asks of a server. The time is the one of the world. */
export type SimulatedServer = {
  sync: (person: string, request: SyncRequest<AnyChange>) => Answer<SyncAnswer>
  readAccount: (person: string) => Answer<AccountAnswer>
  startAccount: (
    person: string,
    request: StartAccountRequest,
  ) => Answer<AccountAnswer>
  matchCalendars: (
    person: string,
    request: CalendarMatchesRequest,
  ) => Answer<CalendarMatchesAnswer>
  deleteAccount: (person: string) => void
  /** A school link the server knows, for the creation of a calendar. */
  addCalendar: (address: string, calendar: CalendarOnServer) => void
  /** Deletes the calendars of a school link. Returns their tokens. */
  loseCalendars: (address: string) => ReadonlySet<string>
  /** The school refuses this link for days: a new one can take its place. */
  stopCalendars: (address: string) => void
  hasCalendar: (id: string) => boolean
  /** The accounts take no new item, until they have room again. */
  fill: (isFull: boolean) => void
  backUp: () => void
  /**
   * Puts a backup back, 0 for the last one, then gives every account a new epoch.
   * An account that is younger than the backup is erased. False without a backup.
   */
  restore: (back: number) => boolean
  /** The epochs of an account, and where it is in the present one. */
  getCourse: (person: string) => Course | null
  /** The change ids are kept 180 days. */
  forgetChanges: () => void
  /** The live records of a person, for the judge. */
  read: (person: string) => readonly AnyRecord[]
  /** `kind/record` of the items whose deletion the account remembers. */
  readDeleted: (person: string) => readonly string[]
  /** The real server does not tell it. */
  readEdits?: (person: string) => EditsOfAccount | null
}

/** For `EditRules`. */
export type EditsOfAccount = {
  readonly epoch: string
  /** By `kind/record.field`. `typed` is a time on the clock of the server. */
  readonly fields: ReadonlyMap<string, Omit<Field, "value">>
  /** What the account remembers of the changes that it received, by id. */
  readonly known: ReadonlyMap<string, Known>
}

type Answer<T> = { answer: T } | { error: ErrorCode }

type Field = { value: Fields[string]; version: number; typed: number }
type Live = {
  kind: string
  record: string
  version: number
  fields: Record<string, Field>
  calendar?: string | null
}
type Deleted = {
  kind: string
  record: string
  version: number
  deletedAt: number
  discarded?: Fields
  discardedVersions?: Record<string, number>
  mergedInto?: string
}
export type Stored = Live | Deleted

/** The first result of a change, and what it really wrote. */
export type Known = {
  result: ChangeResult
  wrote: {
    kind: string
    record: string
    versions: Record<string, number>
  } | null
}

export type StoredAccount = {
  id: string
  epoch: string
  version: number
  restores: Restore[]
  records: Map<string, Stored>
  known: Map<string, Known>
}

/** Without the id of its change. */
type Outcome<R = ChangeResult> = R extends ChangeResult ? Omit<R, "id"> : never
type Applied = { outcome: Outcome; wrote?: Known["wrote"] }

const DAY = 24 * 60 * 60 * 1000
const keyOf = (kind: string, record: string) => `${kind}/${record}`
export const isLive = (stored: Stored | undefined): stored is Live =>
  stored !== undefined && "fields" in stored

const CAN_BE_NULL: Record<string, readonly string[]> = {
  // `later` is a name of `invented.ts`: `KINDS` nearly never has it.
  calendar: ["color", "later"],
  subject: ["title", "color", "emoji", "note", "exam", "hidden"],
  classMark: ["hidden", "exam"],
  personalEvent: [
    "location",
    "description",
    "exam",
    "repeat",
    "partOf",
    "later",
  ],
  task: [],
  dateMark: [],
}

/** Once cleaned: the id of a class that is gone may not be empty. */
const isOwner = (value: Fields[string]) =>
  typeof value === "object" &&
  value !== null &&
  (!("classId" in value) || value.classId !== "")

function whyRefused(
  kind: KindName,
  field: string,
  value: Fields[string],
): RefusalReason | null {
  const known: readonly string[] = KINDS[kind].fields
  if (!known.includes(field)) return "unknown_field"
  if (value === null)
    return CAN_BE_NULL[kind]?.includes(field) ? null : "invalid"
  const isFlag = ["visible", "done", "hidden"].includes(field)
  if (isFlag !== (typeof value === "boolean")) return "invalid"
  const isWrong =
    (field === "color" && !/^#[\dA-F]{6}$/iu.test(value as string)) ||
    (field === "exam" && value !== "yes" && value !== "no") ||
    (field === "owner" && !isOwner(value)) ||
    (field === "repeat" && !isRepeat(value)) ||
    ((field === "partOf" || field === "date") && !isDateOf(value))
  if (isWrong) return "invalid"
  const texts: Record<string, Record<string, number>> = ACCOUNT_LIMITS.texts
  const limit = texts[kind]?.[field]
  return typeof value === "string" && limit && Array.from(value).length > limit
    ? "too_long"
    : null
}

/** The value that is stored. */
function clean(value: Fields[string]): Fields[string] {
  if (typeof value === "string")
    return value
      .replaceAll("\0", "")
      .replace(/[\ud800-\udfff]/gu, "")
      .normalize("NFC")
  const hasClassId =
    typeof value === "object" && value !== null && "classId" in value
  return hasClassId ? { classId: readClassId(value.classId) } : toJsonb(value)
}

/** PostgreSQL gives the names of an object back in this order. A list keeps its own. */
function toJsonb(value: Json): Json {
  if (typeof value !== "object" || value === null) return value
  if (Array.isArray(value)) return value.map(toJsonb)
  return Object.fromEntries(
    Object.entries(value)
      .toSorted(([a], [b]) => a.length - b.length || (a < b ? -1 : 1))
      .map(([name, one]) => [name, toJsonb(one)]),
  )
}

const valuesOf = ({ fields }: Live): Fields =>
  Object.fromEntries(
    Object.entries(fields).map(([name, { value }]) => [name, value]),
  )

const versionsOf = ({ fields }: Live): Record<string, number> =>
  Object.fromEntries(
    Object.entries(fields).map(([name, { version }]) => [name, version]),
  )

const ownerEventOf = (fields: Fields) =>
  (fields as { owner?: { personalEvent?: string } }).owner?.personalEvent

const refuse = (refused: readonly Refusal[]): Applied => ({
  outcome: { status: "refused", refused },
})
const refuseAll = (reason: RefusalReason) => refuse([{ field: null, reason }])

/** What a change can write, to undo it. */
type Kept = {
  readonly account: Pick<StoredAccount, "version" | "records" | "known">
  readonly written: Map<string, number>
}

/** One request, applied to one account. */
class Exchange {
  readonly #account: StoredAccount
  readonly #calendars: ServerCalendars
  readonly #request: SyncRequest<AnyChange>
  readonly #now: number
  readonly #isFull: boolean
  /** What the changes of this request wrote, new or repeated. */
  #written = new Map<string, number>()

  constructor(
    account: StoredAccount,
    calendars: ServerCalendars,
    request: SyncRequest<AnyChange>,
    now: number,
    isFull: boolean,
  ) {
    this.#account = account
    this.#calendars = calendars
    this.#request = request
    this.#now = now
    this.#isFull = isFull
  }

  #find(kind: string, record: string) {
    return this.#account.records.get(keyOf(kind, record))
  }

  #store(stored: Stored) {
    this.#account.records.set(keyOf(stored.kind, stored.record), stored)
  }

  /** Only what the replaced edits wrote themselves, on this same field. */
  #seenOf(change: AnyChange, kind: string, record: string, field: string) {
    const name = `${keyOf(kind, record)}.${field}`
    let seen = Math.max(change.seen, this.#written.get(name) ?? 0)
    for (const id of getReplaced(change)) {
      const wrote = this.#account.known.get(id)?.wrote
      if (wrote?.kind === kind && wrote.record === record)
        seen = Math.max(seen, wrote.versions[field] ?? 0)
    }
    return seen
  }

  #isOlder(change: AnyChange, record: Live, field: string, typed: number) {
    const present = record.fields[field]
    if (!present) return false
    if (field === "class" || field === "date") return true
    const seen = this.#seenOf(change, record.kind, record.record, field)
    return (
      present.version > seen && (change.at === null || present.typed > typed)
    )
  }

  /** When the student typed it, on the clock of the server. */
  #typedAt({ at }: AnyChange): number {
    if (at === null) return 0
    const age = Date.parse(this.#request.sentAt) - Date.parse(at)
    return Math.min(this.#now, this.#now - age)
  }

  /** The fields that a write takes. */
  #win(change: AnyChange, record: Live, fields: Fields): Fields {
    const typed = this.#typedAt(change)
    return Object.fromEntries(
      Object.entries(fields).filter(
        ([name]) => !this.#isOlder(change, record, name, typed),
      ),
    )
  }

  /** Writes the fields that win, and says which ones do not. */
  #write(change: AnyChange, record: Live, fields: Fields) {
    const typed = this.#typedAt(change)
    const names = Object.keys(fields)
    const winning = Object.keys(this.#win(change, record, fields))
    const older = names.filter((name) => !winning.includes(name))
    if (winning.length === 0 && names.length > 0) return { older, wrote: null }
    const version = ++this.#account.version
    const written = winning.map((name) => {
      const least = (record.fields[name]?.typed ?? -1) + 1
      const value = fields[name] ?? null
      return [name, { value, version, typed: Math.max(typed, least) }] as const
    })
    this.#store({
      ...record,
      version,
      fields: { ...record.fields, ...Object.fromEntries(written) },
    })
    return {
      older,
      wrote: {
        kind: record.kind,
        record: record.record,
        version,
        versions: Object.fromEntries(winning.map((name) => [name, version])),
      },
    }
  }

  /** The fields that win are written by the change that deletes the item. */
  #markGone(item: Live, winning: Fields): number {
    const { kind, record } = item
    const version = ++this.#account.version
    const discarded = { ...valuesOf(item), ...winning }
    const discardedVersions = versionsOf(item)
    for (const name of Object.keys(winning)) discardedVersions[name] = version
    const gone = { kind, record, version, discardedVersions }
    this.#store({ ...gone, deletedAt: this.#now, discarded })
    return version
  }

  #remove(change: AnyChange, kind: KindName, record: string): number {
    const items = [this.#find(kind, record)]
    if (kind === "personalEvent")
      items.push(
        ...[...this.#account.records.values()]
          .filter(
            (task) =>
              isLive(task) &&
              task.kind === "task" &&
              ownerEventOf(valuesOf(task)) === record,
          )
          .toSorted((a, b) => (a.record < b.record ? -1 : 1)),
      )
    const live = items.filter(isLive)
    // The server reads the first 500 ids. Without a list, or with something else in its
    // place, only `seen` decides.
    const shown = Array.isArray(change.tasks)
      ? change.tasks.slice(0, 500)
      : undefined
    const isNotShown = (item: Live) =>
      item !== items[0] && shown?.includes(item.record) === false
    const hasUnseen = live.some(
      (item) =>
        isNotShown(item) ||
        [
          ...KINDS[item.kind as KindName].offeredBack,
          // A task moved to the event is unseen, like a text.
          ...(item === items[0] ? [] : ["owner"]),
        ].some(
          (name) =>
            (item.fields[name]?.version ?? 0) >
            this.#seenOf(change, item.kind, item.record, name),
        ),
    )
    const mark = (kindOf: string, id: string, item?: Live) => {
      const discarded = item && valuesOf(item)
      this.#store({
        kind: kindOf,
        record: id,
        version: ++this.#account.version,
        deletedAt: this.#now,
        ...(discarded && hasUnseen && { discarded }),
        ...(item && { discardedVersions: versionsOf(item) }),
      })
    }
    // A marker, also for an item that the server never knew.
    if (live.length === 0 || !isLive(items[0])) mark(kind, record)
    const version = this.#account.version + (isLive(items[0]) ? 1 : 0)
    for (const item of live) mark(item.kind, item.record, item)
    return version
  }

  #delete(change: AnyChange, kind: KindName): Applied {
    if (!KINDS[kind].deletable) return refuseAll("not_deletable")
    const present = this.#find(kind, change.record)
    const owner = isLive(present) ? present.fields["owner"] : undefined
    if (change.withEvent && kind === "task" && isLive(present) && owner) {
      const typed = this.#typedAt(change)
      if (this.#isOlder(change, present, "owner", typed))
        return { outcome: { status: "older", version: owner.version } }
    }
    const version =
      present && !isLive(present)
        ? present.version
        : this.#remove(change, kind, change.record)
    return { outcome: { status: "ok", version } }
  }

  /** The living calendar of this account that shows the same one. */
  #findSame(own: Live, source: string): Live | undefined {
    return [...this.#account.records.values()].find(
      (other): other is Live =>
        isLive(other) &&
        other.kind === "calendar" &&
        other.record !== own.record &&
        this.#calendars.sourceOf(other.calendar) === source,
    )
  }

  /**
   * The one that stays receives what it never had, `own` with the change. When it
   * stopped, it takes the calendar of `own`.
   */
  #merge(
    change: AnyChange,
    kept: Live,
    own: Live,
    fields: Fields,
    refused: readonly Refusal[],
  ): Applied {
    const typed = this.#typedAt(change)
    const isTaken = (name: string) =>
      !(name in kept.fields) && !this.#isOlder(change, own, name, typed)
    const taken = Object.keys(fields).filter(isTaken)
    const older = Object.keys(fields).filter((name) => !isTaken(name))
    const version = this.#account.version + 1
    const left = Object.entries(own.fields).filter(
      ([name]) => !(name in kept.fields) && !taken.includes(name),
    )
    const isRelinked =
      own.calendar != null &&
      this.#calendars.isReplacedBy(kept.calendar, own.calendar)
    const filled = {
      ...kept,
      ...(isRelinked && { calendar: own.calendar }),
      fields: {
        ...kept.fields,
        ...Object.fromEntries(
          left.map(([name, field]) => [name, { ...field, version }]),
        ),
      },
    }
    const { wrote } =
      taken.length > 0
        ? this.#write(
            change,
            filled,
            Object.fromEntries(
              taken.map((name) => [name, fields[name] ?? null]),
            ),
          )
        : { wrote: null }
    if (taken.length === 0 && (left.length > 0 || isRelinked)) {
      this.#account.version = version
      this.#store({ ...filled, version })
    }
    this.#store({
      kind: "calendar",
      record: change.record,
      version: ++this.#account.version,
      deletedAt: this.#now,
      mergedInto: kept.record,
    })
    return {
      outcome: {
        status: "merged",
        into: kept.record,
        ...(older.length > 0 && { older }),
        ...(refused.length > 0 && { refused }),
      },
      wrote,
    }
  }

  /**
   * A calendar that the server no longer has, or that stopped, takes the one of the
   * link. Null when the link is ignored: a calendar that works, or a link that finds
   * none.
   */
  #addAgain(
    change: AnyChange,
    present: Live,
    fields: Fields,
    refused: readonly Refusal[],
  ): Applied | null {
    const known = this.#calendars.byToken.get(change.link ?? "")
    if (present.kind !== "calendar" || !known) return null
    const { id } = known.calendar
    if (!this.#calendars.isReplacedBy(present.calendar, id)) return null
    const linked = { ...present, calendar: id }
    const same = this.#findSame(linked, known.source)
    if (same) return this.#merge(change, same, linked, fields, refused)
    const { older, wrote } = this.#write(change, linked, fields)
    if (!wrote) this.#store({ ...linked, version: ++this.#account.version })
    return {
      outcome: {
        status: "ok",
        version: this.#account.version,
        ...(older.length > 0 && { older }),
        ...(refused.length > 0 && { refused }),
      },
      wrote,
    }
  }

  #set(change: AnyChange, kind: KindName): Applied {
    const { record, link } = change
    // The form of a change: the real server reads no further.
    if (Object.keys(change.set ?? {}).length === 0) return refuseAll("invalid")
    const present = this.#find(kind, record)
    if (present && !isLive(present))
      return {
        outcome: present.mergedInto
          ? { status: "merged", into: present.mergedInto }
          : { status: "gone", version: present.version },
      }

    const fields: Fields = Object.fromEntries(
      Object.entries(change.set ?? {}).map(([name, one]) => [name, clean(one)]),
    )
    const required: readonly string[] = KINDS[kind].required
    const isWhole =
      required.every((name) => name in fields) &&
      (kind !== "calendar" || link !== undefined)
    if (!present && !isWhole) return refuseAll("incomplete")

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
    const isCreatedCalendar = !present && kind === "calendar"
    const known = this.#calendars.byToken.get(link ?? "")
    if (isCreatedCalendar && !known)
      return refuse([{ field: null, reason: "calendar_not_found" }, ...refused])
    const isNothingLeft = refused.length > 0 && Object.keys(valid).length === 0
    const isBlocked = isNothingLeft || (!present && required.some(isRefused))
    const refuseAsFull = () =>
      refuse([{ field: null, reason: "account_full" }, ...refused])
    if (isBlocked)
      return !present && this.#isFull ? refuseAsFull() : refuse(refused)

    const added = present && this.#addAgain(change, present, valid, refused)
    if (added) return added

    const target: Live = present ?? { kind, record, version: 0, fields: {} }
    if (isCreatedCalendar && known) {
      target.calendar = known.calendar.id
      const same = this.#findSame(target, known.source)
      if (same) return this.#merge(change, same, target, valid, refused)
    }
    const event = this.#find("personalEvent", ownerEventOf(valid) ?? "")
    if (!present && event && !isLive(event))
      return {
        outcome: {
          status: "gone",
          version: this.#remove(change, kind, record),
        },
      }

    // Only what adds a living item: a marker still has its place in a full account.
    if (!present && this.#isFull) return refuseAsFull()

    // The deletion of the event had not seen this task: all of it is offered back.
    const winning = this.#win(change, target, valid)
    if (present && event && !isLive(event) && "owner" in winning)
      return {
        outcome: {
          status: "gone",
          version: this.#markGone(present, winning),
        },
      }

    const { older, wrote } = this.#write(change, target, valid)
    const rest = refused.length > 0 && { refused }
    if (!wrote) {
      const versions = older.map((name) => target.fields[name]?.version ?? 0)
      const version = Math.max(0, ...versions)
      return { outcome: { status: "older", version, ...rest } }
    }
    const isSeveral = Object.keys(fields).length > 1 && older.length > 0
    return {
      outcome: {
        status: "ok",
        version: wrote.version,
        ...(isSeveral && { older }),
        ...rest,
      },
      wrote,
    }
  }

  #decide(change: AnyChange): Applied {
    const { kind } = change
    if (!isKnownKind(kind)) return refuseAll("unknown_kind")
    return change.delete ? this.#delete(change, kind) : this.#set(change, kind)
  }

  /** The result, and whether the present state of the item goes with it. */
  #apply(change: AnyChange): { result: ChangeResult; isShown: boolean } {
    const { known } = this.#account
    const first = known.get(change.id)
    const { outcome, wrote = null } = first
      ? { outcome: first.result, wrote: first.wrote }
      : this.#decide(change)
    if (wrote)
      for (const [name, version] of Object.entries(wrote.versions))
        this.#written.set(`${keyOf(wrote.kind, wrote.record)}.${name}`, version)
    const result = { id: change.id, ...outcome } as ChangeResult
    if (!first && result.status !== "refused") {
      known.set(change.id, { result, wrote })
      // An edit of a merged calendar has no version: the one of the marker.
      const version =
        "version" in result
          ? result.version
          : (this.#find(change.kind, change.record)?.version ?? 0)
      const isGone = change.delete || result.status === "gone"
      const status = isGone ? "gone" : "older"
      for (const id of getReplaced(change))
        if (!known.has(id))
          known.set(id, { result: { id, status, version }, wrote: null })
    }
    const isShown =
      first !== undefined ||
      ["older", "gone", "merged"].includes(result.status) ||
      "older" in result
    return { result, isShown }
  }

  #show(stored: Stored): AnyRecord {
    const { kind, record, version } = stored
    if (isLive(stored))
      return {
        kind,
        record,
        version,
        fields: valuesOf(stored),
        ...(kind === "calendar" && {
          calendar: this.#calendars.byId.get(stored.calendar ?? "") ?? null,
        }),
      }
    const { deletedAt, discarded, discardedVersions, mergedInto } = stored
    return {
      kind,
      record,
      version,
      deleted: true,
      ...(discarded &&
        this.#now - deletedAt <= 30 * DAY && {
          discarded,
          ...(discardedVersions && { discardedVersions }),
        }),
      ...(mergedInto !== undefined && { mergedInto }),
    }
  }

  /** The values inside are never changed, only replaced. */
  #keep(): Kept {
    const { version, records, known } = this.#account
    return {
      account: { version, records: new Map(records), known: new Map(known) },
      written: new Map(this.#written),
    }
  }

  #undo({ account, written }: Kept) {
    Object.assign(this.#account, account)
    this.#written = written
  }

  answer(
    newEpoch: () => string,
    pageSize: number,
    isSpread: boolean,
  ): SyncAnswer {
    const account = this.#account
    const { epoch, position, changes } = this.#request
    const isSameEpoch = epoch === null || epoch === account.epoch
    if (!isSameEpoch || position > account.version) {
      // A restore that nobody declared.
      if (isSameEpoch) startEpoch(account, newEpoch())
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
    const getAbove = () =>
      byVersion(
        [...account.records.values()].filter(
          ({ version }) => version > position,
        ),
      )
    const head = {
      epoch: account.epoch,
      restart: false,
      restores: position === 0 ? [...account.restores] : null,
    } as const
    const page = getAbove()
    const last = page[pageSize - 1]
    if (last && page.length > pageSize)
      return {
        ...head,
        results: [],
        records: page.slice(0, pageSize).map((stored) => this.#show(stored)),
        position: last.version,
        more: true,
        count: null,
      }

    const results: ChangeResult[] = []
    let shown: ReadonlySet<Stored> = new Set(page)
    const accompanying = new Set<string>()
    for (const change of changes) {
      // As the real server (`sync.service.ts`): a change is answered with all the
      // records that come with it, or left for the next request.
      const isEmpty = shown.size === 0 && results.length === 0
      const canFill = !isEmpty && account.records.size + 2 > pageSize
      const before = canFill ? this.#keep() : null
      const { result, isShown } = this.#apply(change)
      const needed = isShown ? [keyOf(change.kind, change.record)] : []
      if (isShown && result.status === "merged")
        needed.push(keyOf(change.kind, result.into))
      const others = [...accompanying, ...needed].flatMap(
        (key) => account.records.get(key) ?? [],
      )
      const next = byVersion([...getAbove(), ...others])
      const isTooMuch =
        next.length > pageSize &&
        (!isSpread || (results.length > 0 && shown.size >= pageSize))
      if (before && isTooMuch) {
        this.#undo(before)
        break
      }
      for (const key of needed) accompanying.add(key)
      results.push(result)
      shown = new Set(next)
    }
    const records = [...shown]
    // One deletion can fill more than a page: the rest follows.
    const least = isSpread ? 0 : getEnd(records, [...accompanying])
    const fitting = records.slice(0, Math.max(pageSize, least))
    const isCut = fitting.length < records.length
    const answer = {
      ...head,
      results,
      records: fitting.map((stored) => this.#show(stored)),
      position: isCut
        ? Math.max(position, fitting.at(-1)?.version ?? 0)
        : account.version,
    }
    return isCut || results.length < changes.length
      ? { ...answer, more: true, count: null }
      : {
          ...answer,
          more: false,
          count: [...account.records.values()].filter(isLive).length,
        }
  }
}

const byVersion = (records: readonly Stored[]) =>
  [...new Set(records)].toSorted((a, b) => a.version - b.version)

/** How many records a page holds when the last one is the last of `needed`. */
const getEnd = (records: readonly Stored[], needed: readonly string[]) =>
  records.findLastIndex(({ kind, record }) =>
    needed.includes(keyOf(kind, record)),
  ) + 1

/** The server reads the last 500 ids. */
const getReplaced = ({ replaces = [] }: AnyChange) => replaces.slice(-500)

function startEpoch(account: StoredAccount, epoch: string) {
  const { epoch: ended, version: position } = account
  account.restores = [...account.restores, { epoch: ended, position }]
  account.epoch = epoch
}

export class ServerCalendars {
  readonly byToken = new Map<
    string,
    { address: string; source: string; calendar: CalendarOnServer }
  >()
  readonly byId = new Map<string, CalendarOnServer>()
  readonly #sources = new Map<string, string>()
  readonly #stopped = new Set<string>()

  /** The address, the school and the import settings: all three count. */
  add(address: string, calendar: CalendarOnServer, settings?: Fields | null) {
    const source = JSON.stringify([address, calendar.schoolId, settings])
    this.byToken.set(calendar.token, { address, source, calendar })
    this.byId.set(calendar.id, calendar)
    this.#sources.set(calendar.id, source)
  }

  lose(address: string): ReadonlySet<string> {
    const lost = [...this.byToken].filter(([, one]) => one.address === address)
    for (const [token, { calendar }] of lost) {
      this.byToken.delete(token)
      this.byId.delete(calendar.id)
      this.#sources.delete(calendar.id)
    }
    return new Set(lost.map(([token]) => token))
  }

  stop(address: string) {
    for (const one of this.byToken.values())
      if (one.address === address) this.#stopped.add(one.calendar.id)
  }

  /** A calendar that is lost, or that stopped when the new one still works. */
  isReplacedBy = (id: string | null | undefined, newId: string) =>
    !this.byId.has(id ?? "") ||
    (this.#stopped.has(id ?? "") && !this.#stopped.has(newId))

  copy(): ServerCalendars {
    const copy = new ServerCalendars()
    for (const [token, one] of this.byToken) copy.byToken.set(token, one)
    for (const [id, one] of this.byId) copy.byId.set(id, one)
    for (const [id, one] of this.#sources) copy.#sources.set(id, one)
    for (const id of this.#stopped) copy.#stopped.add(id)
    return copy
  }

  sourceOf = (id: string | null | undefined) => this.#sources.get(id ?? "")
}

/** One request on one account, for the examples of the contract. */
export const exchange = (
  account: StoredAccount,
  calendars: ServerCalendars,
  request: SyncRequest<AnyChange>,
  {
    now,
    newEpoch,
    pageSize = Number.POSITIVE_INFINITY,
    isSpread = false,
    isFull = false,
  }: {
    now: number
    newEpoch: () => string
    pageSize?: number
    isSpread?: boolean
    isFull?: boolean
  },
): SyncAnswer =>
  new Exchange(account, calendars, request, now, isFull).answer(
    newEpoch,
    pageSize,
    isSpread,
  )

const copy = (account: StoredAccount): StoredAccount => ({
  ...account,
  // The values inside are never changed, only replaced.
  records: new Map(account.records),
  known: new Map(account.known),
})

export function createModel({
  now,
  newId,
  pageSize,
  isSpread,
}: {
  now: () => number
  newId: () => string
  pageSize: number
  /** See `Script`. */
  isSpread?: boolean | undefined
}): SimulatedServer {
  let calendars = new ServerCalendars()
  let accounts = new Map<string, StoredAccount>()
  const closed = new Set<string>()
  /** The accounts that were deleted, by id, each with its person. */
  const closedIds = new Map<string, string>()
  const backups: {
    accounts: ReadonlyMap<string, StoredAccount>
    calendars: ServerCalendars
  }[] = []
  let isFull = false
  const copyAll = (all: ReadonlyMap<string, StoredAccount>) =>
    new Map([...all].map(([person, account]) => [person, copy(account)]))

  const open = (
    person: string,
    asked: string,
  ): { account: StoredAccount } | { error: ErrorCode } => {
    const account = accounts.get(person)
    // A deletion wins over an account that a restore brings back.
    if (account?.id === asked && !closed.has(person)) return { account }
    // The answer is about the account named, as in the real server.
    if (closed.has(person) && closedIds.get(asked) === person)
      return { error: "ACCOUNT_DELETED" }
    // An id that nobody has is the one of an account that a restore erased.
    const isKnown =
      closedIds.has(asked) || [...accounts.values()].some((a) => a.id === asked)
    return { error: isKnown ? "OTHER_ACCOUNT" : "ACCOUNT_NOT_STARTED" }
  }
  const describe = (
    person: string,
    { id }: StoredAccount,
  ): { answer: AccountAnswer } => ({
    answer: {
      person,
      status: "open",
      account: { id, createdAt: "2026-09-01T08:00:00Z" },
    },
  })

  return {
    sync(person, request) {
      const found = open(person, request.account)
      if ("error" in found) return found
      return {
        answer: exchange(found.account, calendars, request, {
          now: now(),
          newEpoch: newId,
          pageSize,
          ...(isSpread && { isSpread }),
          isFull,
        }),
      }
    },
    readAccount(person) {
      const account = accounts.get(person)
      // A deletion wins over an account that a restore brings back.
      if (closed.has(person))
        return { answer: { person, status: "closed", account: null } }
      if (account) return describe(person, account)
      return { answer: { person, status: "none", account: null } }
    },
    startAccount(person, request) {
      if (request.person !== person) return { error: "OTHER_ACCOUNT" }
      // Until the login itself is erased: the person then has another one.
      if (closed.has(person)) return { error: "ACCOUNT_DELETED" }
      const account = accounts.get(person) ?? {
        id: newId(),
        epoch: newId(),
        version: 0,
        restores: [],
        records: new Map(),
        known: new Map(),
      }
      accounts.set(person, account)
      return describe(person, account)
    },
    matchCalendars(person, { account: asked, tokens }) {
      const found = open(person, asked)
      if ("error" in found) return found
      const live = [...found.account.records.values()]
        .filter(isLive)
        .filter(({ kind }) => kind === "calendar")
      const matches = tokens.flatMap((token) => {
        const source = calendars.byToken.get(token)?.source
        // Nobody knows any more what a lost calendar showed.
        if (source === undefined) return []
        const same = live.find(
          ({ calendar }) => calendars.sourceOf(calendar) === source,
        )
        return same ? [{ token, subscription: same.record }] : []
      })
      return { answer: { matches } }
    },
    deleteAccount(person) {
      const account = accounts.get(person)
      if (!account) return
      accounts.delete(person)
      closed.add(person)
      closedIds.set(account.id, person)
    },
    addCalendar: (address, calendar) => calendars.add(address, calendar),
    loseCalendars: (address) => calendars.lose(address),
    fill(full) {
      isFull = full
    },
    stopCalendars: (address) => calendars.stop(address),
    hasCalendar: (id) => calendars.byId.has(id),
    backUp() {
      backups.push({
        accounts: copyAll(accounts),
        calendars: calendars.copy(),
      })
    },
    restore(back) {
      const backup = backups.at(-1 - (back % (backups.length || 1)))
      if (!backup) return false
      accounts = copyAll(backup.accounts)
      calendars = backup.calendars.copy()
      for (const account of accounts.values()) startEpoch(account, newId())
      return true
    },
    getCourse(person) {
      const account = accounts.get(person)
      if (!account) return null
      const { epoch, version: position, restores } = account
      return { epoch, position, restores }
    },
    forgetChanges() {
      for (const account of accounts.values()) account.known.clear()
    },
    readDeleted: (person) =>
      [...(accounts.get(person)?.records ?? [])].flatMap(([key, stored]) =>
        isLive(stored) ? [] : [key],
      ),
    readEdits(person) {
      const account = accounts.get(person)
      if (!account) return null
      const { epoch, records, known } = account
      const fields = [...records].flatMap(([key, stored]) =>
        isLive(stored)
          ? Object.entries(stored.fields).map(
              ([name, field]) => [`${key}.${name}`, field] as const,
            )
          : [],
      )
      return { epoch, fields: new Map(fields), known: new Map(known) }
    },
    read: (person) =>
      [...(accounts.get(person)?.records.values() ?? [])]
        .filter(isLive)
        .map(({ kind, record, version, fields, calendar }) => ({
          kind,
          record,
          version,
          fields: valuesOf({ kind, record, version, fields }),
          ...(kind === "calendar" && {
            calendar: calendars.byId.get(calendar ?? "") ?? null,
          }),
        })),
  }
}
