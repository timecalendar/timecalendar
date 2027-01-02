import type { SyncChange } from "modules/sync/engine/read-request"
import type { RefusalReason } from "modules/sync/engine/refusal-reason"
import {
  type ItemName,
  type Outcome,
  sizeOf,
  type SyncItem,
} from "modules/sync/engine/sync-item"
import type { AcceptedChange } from "modules/sync/repositories/sync.repository"
import type { SyncWork } from "modules/sync/engine/sync-work"
import type {
  EditTools,
  KindActions,
  KindRules,
  WrittenFields,
} from "modules/sync/kinds/kind-rules"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"
import type {
  SyncRefusal,
  SyncResult,
} from "modules/sync/models/sync-message.model"

// The rules of docs/projects/cloud-sync/design.md ("One sync") and of its
// decision D02. client-core/test/sync/model.ts holds the same ones, and the
// tests compare the two.

type Fields = Record<string, unknown>

/** The rules of a kind, and what it loaded for this request. */
export interface OpenKind {
  rules: KindRules
  actions: KindActions
}

export interface AppliedChange {
  result: SyncResult
  /** Items whose present state goes with the result, whatever their version. */
  shown: ItemName[]
}

type Written = Pick<AcceptedChange, "kind" | "recordId" | "written">

const NOTHING: Written = { kind: null, recordId: null, written: {} }

const NEW_ITEM: Omit<SyncItem, "kind" | "recordId" | "version"> = {
  fields: {},
  fieldVersions: {},
  deletedAt: null,
  mergedInto: null,
  discarded: null,
}

const refuse = (...refused: SyncRefusal[]): Outcome => ({
  status: "refused",
  refused,
})

const wholeItem = (reason: RefusalReason): SyncRefusal => ({
  field: null,
  reason,
})

const isNamed = (object: object, name: string): boolean =>
  Object.getOwnPropertyDescriptor(object, name) !== undefined

/** A value of a field, and when it was typed. */
interface TypedValue {
  value: unknown
  typed: number
}

const valuesOf = (fields: ReadonlyMap<string, TypedValue>): Fields =>
  Object.fromEntries([...fields].map(([name, { value }]) => [name, value]))

/** Applies the changes of one request, in their order. */
export class ChangeApplier {
  /** What the change being applied wrote. */
  private written = NOTHING

  constructor(
    private readonly work: SyncWork,
    /** By name. A kind that is not there is unknown. */
    private readonly kinds: ReadonlyMap<string, OpenKind>,
    /** On the clock of the device, when the request left. */
    private readonly sentAt: number,
  ) {}

  apply(change: SyncChange): AppliedChange {
    const { id } = change
    const first = this.work.findAccepted(id)
    if (first) {
      this.work.noteWritten(first)
      return this.show(change, first.result as unknown as SyncResult, true)
    }

    this.written = NOTHING
    const kind = this.kinds.get(change.kind)
    const outcome = kind
      ? change.isDeletion
        ? this.delete(change, kind)
        : this.set(change, kind)
      : refuse(wholeItem("unknown_kind"))
    const result: SyncResult = { id, ...outcome }
    // A refused change is not remembered: sent again, it is decided again.
    if (outcome.status !== "refused") {
      this.work.accept({
        changeId: id,
        result: Object.assign<Record<string, unknown>, SyncResult>({}, result),
        ...this.written,
      })
      this.rememberReplaced(change, outcome)
    }
    return this.show(change, result, false)
  }

  private show(
    { kind, record }: SyncChange,
    result: SyncResult,
    isRepeated: boolean,
  ): AppliedChange {
    const isShown =
      isRepeated || ["older", "gone", "merged"].includes(result.status)
    const ids = result.into === undefined ? [record] : [record, result.into]
    return {
      result,
      shown: isShown ? ids.map((recordId) => ({ kind, recordId })) : [],
    }
  }

  /** They wrote nothing, and are never `ok` when a copied phone sends them. */
  private rememberReplaced(change: SyncChange, outcome: Outcome) {
    // An edit of a merged calendar has no version: the one of its marker.
    const version =
      outcome.version ??
      this.work.find(change.kind, change.record)?.version ??
      0
    const isGone = change.isDeletion || outcome.status === "gone"
    const status = isGone ? "gone" : "older"
    for (const id of change.replaces)
      if (!this.work.findAccepted(id))
        this.work.accept({
          changeId: id,
          result: { id, status, version },
          ...NOTHING,
        })
  }

  /**
   * The version of a field that this change had seen: its own `seen`, or what
   * the changes it replaces and those before it in this request wrote there.
   */
  private seenOf(change: SyncChange, item: ItemName, field: string): number {
    const replaced = change.replaces.map((id) => {
      const before = this.work.findAccepted(id)
      return before?.kind === item.kind && before.recordId === item.recordId
        ? (before.written[field] ?? 0)
        : 0
    })
    return Math.max(
      change.seen,
      this.work.lastWrittenHere(item, field),
      ...replaced,
    )
  }

  // Edits and creations

  private set(change: SyncChange, kind: OpenKind): Outcome {
    const present = this.work.find(change.kind, change.record)
    if (present?.deletedAt)
      return present.mergedInto === null
        ? { status: "gone", version: present.version }
        : { status: "merged", into: present.mergedInto }

    const sent = change.set ?? {}
    const creationReason = present
      ? null
      : (kind.actions.refuseCreation?.(change) ?? null)
    const isMissing = (field: string) => !isNamed(sent, field)
    const isIncomplete =
      !present && kind.rules.kind.requiredAtCreation.some(isMissing)
    if (isIncomplete || creationReason === "incomplete")
      return refuse(wholeItem("incomplete"))

    const { fields, refused } = this.check(sent, kind.rules)
    const outcome = present
      ? this.edit(change, kind, fields, present)
      : this.create(change, kind, fields, creationReason)
    return refused.length === 0 || outcome.status === "gone"
      ? outcome
      : { ...outcome, refused: [...(outcome.refused ?? []), ...refused] }
  }

  /** The fields that may be stored, cleaned, and why the others may not. */
  private check(sent: Fields, { fields: checks }: KindRules) {
    const refused: SyncRefusal[] = []
    const fields: Fields = {}
    for (const [field, value] of Object.entries(sent)) {
      const checked = isNamed(checks, field)
        ? checks[field](value)
        : ({ reason: "unknown_field" } as const)
      if (checked.reason === undefined) fields[field] = checked.value
      else refused.push({ field, reason: checked.reason })
    }
    return { fields, refused }
  }

  private edit(
    change: SyncChange,
    { rules, actions }: OpenKind,
    fields: Fields,
    present: SyncItem,
  ): Outcome {
    const names = Object.keys(fields)
    if (names.length === 0) return refuse()
    const tools = this.toolsFor(change, rules)
    const other = actions.insteadOfEdit?.(change, fields, present, tools)
    if (other) return other
    const { reason, version, older } = this.write(
      change,
      rules,
      present,
      fields,
    )
    if (reason) return refuse(wholeItem(reason))
    if (version !== null)
      return { status: "ok", version, ...(older.length > 0 && { older }) }
    const versions = names.map((name) => present.fieldVersions[name].version)
    return { status: "older", version: Math.max(...versions) }
  }

  private create(
    change: SyncChange,
    { rules, actions }: OpenKind,
    fields: Fields,
    creationReason: RefusalReason | null,
  ): Outcome {
    const { kind, record: recordId } = change
    const isBlocked =
      Object.keys(fields).length === 0 ||
      rules.kind.requiredAtCreation.some((name) => !isNamed(fields, name))
    if (!isBlocked && !creationReason) {
      const tools = this.toolsFor(change, rules)
      const other = actions.insteadOfCreation?.(change, fields, tools)
      if (other) return other
    }
    const reason =
      creationReason ?? (this.work.isFullFor(fields) ? "account_full" : null)
    if (reason) return refuse(wholeItem(reason))
    if (isBlocked) return refuse()

    const item = { kind, recordId, ...NEW_ITEM }
    const { reason: tooLarge, version } = this.write(
      change,
      rules,
      item,
      fields,
    )
    return tooLarge || version === null
      ? refuse(wholeItem(tooLarge ?? "invalid"))
      : { status: "ok", version }
  }

  /** What a kind may do with the fields of this change. */
  private toolsFor(change: SyncChange, rules: KindRules): EditTools {
    return {
      write: (item, fields) => this.write(change, rules, item, fields),
      win: (item, fields) =>
        valuesOf(this.decide(change, rules, item, fields).winning),
      fill: (into, own, fields) => this.fill(change, rules, into, own, fields),
    }
  }

  /** Each field is decided alone: the ones that win, and the others. */
  private decide(
    change: SyncChange,
    { writtenOnce = [] }: KindRules,
    item: Pick<SyncItem, "kind" | "recordId" | "fieldVersions">,
    fields: Fields,
  ) {
    const { fieldVersions } = item
    const now = this.work.now.getTime()
    // Only the time since the edit counts: the clock of the device may be wrong.
    const typed =
      change.at === null ? 0 : Math.min(now, now - (this.sentAt - change.at))
    const isWinning = (name: string) => {
      const present = fieldVersions[name]
      if (!present) return true
      if (writtenOnce.includes(name)) return false
      const isNewerHere = present.version > this.seenOf(change, item, name)
      // A repair, which nobody typed, only fills what is empty or already seen.
      return !(isNewerHere && (change.at === null || present.typed > typed))
    }
    const names = Object.keys(fields)
    const winning = new Map<string, TypedValue>()
    for (const name of names.filter(isWinning)) {
      const least = (fieldVersions[name]?.typed ?? -Infinity) + 1
      winning.set(name, { value: fields[name], typed: Math.max(typed, least) })
    }
    return { winning, older: names.filter((name) => !winning.has(name)) }
  }

  /** Those that win share one new version. */
  private write(
    change: SyncChange,
    rules: KindRules,
    item: Omit<SyncItem, "version">,
    fields: Fields,
  ): WrittenFields {
    const { winning, older } = this.decide(change, rules, item, fields)
    if (winning.size === 0) return { version: null, older }
    const values = { ...item.fields, ...valuesOf(winning) }
    const size = sizeOf(values)
    if (size > SYNC_LIMITS.recordBytes)
      return { reason: "record_too_large", version: null, older }
    if (!this.work.hasRoomToGrow(size - sizeOf(item.fields)))
      return { reason: "account_full", version: null, older }
    return { version: this.put(item, winning, [...winning.keys()]), older }
  }

  private fill(
    change: SyncChange,
    rules: KindRules,
    into: SyncItem,
    own: SyncItem | null,
    fields: Fields,
  ): string[] {
    const { kind, record: recordId } = change
    const item = own ?? { kind, recordId, ...NEW_ITEM }
    const { winning } = this.decide(change, rules, item, fields)
    const stored = Object.entries(item.fields).map(
      ([name, value]) =>
        [name, { value, typed: item.fieldVersions[name].typed }] as const,
    )
    const missing = new Map(
      [...new Map([...stored, ...winning])].filter(
        ([name]) => !isNamed(into.fields, name),
      ),
    )
    const taken = [...missing.keys()].filter((name) => winning.has(name))
    if (missing.size > 0) this.put(into, missing, taken)
    return Object.keys(fields).filter((name) => !taken.includes(name))
  }

  /** `ofChange` names the fields whose value comes from the change. */
  private put(
    item: Omit<SyncItem, "version">,
    values: ReadonlyMap<string, TypedValue>,
    ofChange: readonly string[],
  ): number {
    const version = this.work.version + 1
    const fieldVersions = { ...item.fieldVersions }
    for (const [name, { typed }] of values)
      fieldVersions[name] = { version, typed }
    this.work.put({
      ...item,
      fields: { ...item.fields, ...valuesOf(values) },
      fieldVersions,
    })
    if (ofChange.length > 0) {
      this.written = {
        kind: item.kind,
        recordId: item.recordId,
        written: Object.fromEntries(ofChange.map((name) => [name, version])),
      }
      this.work.noteWritten(this.written)
    }
    return version
  }

  // Deletions

  private delete(change: SyncChange, kind: OpenKind): Outcome {
    if (!kind.rules.kind.deletable) return refuse(wholeItem("not_deletable"))
    const { kind: name, record } = change
    const present = this.work.find(name, record)
    if (present?.deletedAt) return { status: "ok", version: present.version }
    const tools = this.toolsFor(change, kind.rules)
    const other =
      present && kind.actions.insteadOfDeletion?.(change, present, tools)
    if (other) return other
    // Its tasks may be here without it: an event can be refused, and they not.
    const along = kind.actions.deletedWith?.(record) ?? []
    const items = present ? [present, ...along] : along
    // The marker stops a late edit from bringing the item back. An account
    // that holds as many as it can refuses any new item: no marker is needed.
    const marker =
      !present && this.work.hasRoomForAnItem()
        ? this.work.mark(name, record)
        : null
    // One unseen text or task among them all, and each one carries its content.
    // A task moved here since is unseen too: the student saw the event without it.
    // So is one that the device did not name, whatever `seen` says.
    const hasUnseen = items.some((item) => {
      if (item !== present && change.shownTasks?.has(item.recordId) === false)
        return true
      const offeredBack = this.kinds.get(item.kind)?.rules.offeredBack ?? []
      const missed = item === present ? offeredBack : [...offeredBack, "owner"]
      return missed.some(
        (field) =>
          (item.fieldVersions[field]?.version ?? 0) >
          this.seenOf(change, item, field),
      )
    })
    const [first] = items.map((item) =>
      this.work.mark(item.kind, item.recordId, {
        discarded: hasUnseen ? item.fields : null,
      }),
    )
    return {
      status: "ok",
      version: (marker ?? first)?.version ?? this.work.version,
    }
  }
}
