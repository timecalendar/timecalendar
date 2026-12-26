import type {
  AnyRecord,
  Fields,
  Instant,
  LocalRecord,
  OfferedText,
  QueueRow,
  RecordRef,
} from "../contract"
import { isKnownKind, KINDS } from "../contract"
import {
  getReplacing,
  getTexts,
  hasTextBeside,
  isOtherText,
  offerOver,
} from "../engine/earlierOffers"
import { groupTasks, type InAccount, type Plan } from "./plan"
import { getEventOf, has, isOfferedField, keyOf, textsOf } from "./values"

const eventKey = (record: string) => keyOf({ kind: "personalEvent", record })

/** An item that goes away here, or that this device had deleted. */
type Lost = RecordRef & {
  /** The values to offer back. */
  readonly fields: Fields
  readonly deletedHere: boolean
  /** The deletion threw away a text that its author may not have seen. */
  readonly isUnseen: boolean
  /** As this device shows it, when a restore may have taken that from the account. */
  readonly held?: LocalRecord
}

type Context = {
  readonly plan: Plan
  readonly account: InAccount
  readonly now: Instant
  /**
   * What this device held may never have reached the account that deleted it:
   * when joining, and after a restore when the deletion is newer than it.
   */
  readonly isUnseenAt: (version: number) => boolean
  /**
   * Then two texts may be of the same student, and nothing says which was last:
   * both are offered. A device that joins says the difference instead.
   */
  readonly areBothOffered: boolean
  /**
   * This device has not heard of the deletions above it. It offers their texts
   * without holding the item, as it does when they come in a page: its tables
   * may have been emptied.
   */
  readonly heardUpTo: number
}

/**
 * False for what is emptied and never deleted, and for a newer kind with a change that
 * a student typed. What is only given back wins over nothing.
 */
const canBeRemoved = (kind: string, rows: readonly QueueRow[]) =>
  isKnownKind(kind)
    ? KINDS[kind].deletable
    : rows.every(({ at }) => at === null)

/** A value that is only sent back hides nothing: nobody typed it now. */
const getTypedFields = (rows: readonly QueueRow[]) =>
  rows.filter(({ at }) => at !== null).flatMap(({ fields }) => fields)

const getTyped = (item: LocalRecord, rows: readonly QueueRow[]): Fields => {
  const names = getTypedFields(rows)
  return Object.fromEntries(
    Object.entries(item.fields).filter(([name]) => names.includes(name)),
  )
}

/**
 * It only says that a text is empty now, or gives back that something was cleared: nobody
 * misses that, as in a page.
 */
const isClearedOnly = ({ action, at, fields }: QueueRow, item: LocalRecord) => {
  const values = Object.fromEntries(
    fields.map((name) => [name, item.fields[name] ?? null]),
  )
  return (
    action === "set" &&
    !hasTextBeside(item.kind, values, {}) &&
    fields.every(
      (name) =>
        isOfferedField(item.kind, name) ||
        (at === null && values[name] === null),
    )
  )
}

/** This device gives back a text that a restore took. */
const isSentBack = (rows: readonly QueueRow[]) =>
  rows.some(
    ({ kind, at, fields }) =>
      at === null && fields.some((name) => isOfferedField(kind, name)),
  )

/**
 * The last text of the account, with what was typed here in its place. The deletion
 * carries the whole item. So when this device's own text has a line of its own, nothing
 * that it only shows goes into this one.
 */
function getLastText(
  { fields }: LocalRecord,
  replacing: Fields,
  { marker, isHeld }: { marker: AnyRecord | undefined; isHeld: boolean },
): Fields {
  return {
    ...(!(isHeld && marker?.discarded) && fields),
    ...marker?.discarded,
    ...replacing,
  }
}

/** Two texts for one item that is gone: the one of the account is offered. */
function sayOtherText(
  plan: Plan,
  item: LocalRecord,
  rows: readonly QueueRow[],
  discarded: Fields,
) {
  const names = getTypedFields(rows)
  for (const [name, value] of Object.entries(item.fields)) {
    const inAccount = discarded[name]
    if (inAccount === undefined) continue
    if (names.includes(name)) continue
    plan.addDifference(item, name, value, inAccount, discarded)
  }
}

const isDeletion = ({ action }: QueueRow) => action === "delete"

/**
 * A deletion wins over what this device holds (D02), and a task goes with its
 * event. The text it throws away is offered back when somebody typed it without
 * the deletion knowing.
 */
export function applyDeletions(context: Context) {
  const lost: Lost[] = []
  const { plan, account } = context
  if (account.deleted.size === 0) return
  const isGoneWithEvent = (item: LocalRecord) => {
    const event = getEventOf(item.kind, item.fields)
    return (
      event !== null &&
      account.deleted.has(eventKey(event)) &&
      !account.live.has(keyOf(item))
    )
  }
  for (const item of plan.listRecords()) {
    const key = keyOf(item)
    const all = plan.rowsOf(key)
    const rows = all.filter((row) => !isClearedOnly(row, item))
    const marker = account.deleted.get(key)
    if (!marker && !isGoneWithEvent(item)) continue
    if (!canBeRemoved(item.kind, all)) continue
    const hasOtherText =
      marker?.discarded !== undefined && context.isUnseenAt(marker.version)
    if (hasOtherText) sayOtherText(plan, item, all, marker.discarded)
    // What was cleared counts here: it replaces a text that this device had received.
    const typed = getTyped(item, all)
    const replacing = getReplacing(
      { typed, rows: all },
      item.kind,
      marker ?? {},
    )
    const isHeld =
      hasTextBeside(item.kind, typed, replacing) ||
      (context.areBothOffered && (hasOtherText || isSentBack(rows)))
    lost.push({
      ...(isHeld && { held: item }),
      kind: item.kind,
      record: item.record,
      fields: getLastText(item, replacing, { marker, isHeld }),
      deletedHere: rows.some(isDeletion),
      isUnseen:
        rows.length > 0 ||
        !marker ||
        marker.discarded !== undefined ||
        context.isUnseenAt(marker.version),
    })
    plan.remove(key)
  }
  const isLost = new Set(lost.map(keyOf))
  for (const [key, marker] of account.deleted) {
    const { kind, record, version, discarded } = marker
    if (!discarded || version <= context.heardUpTo || isLost.has(key)) continue
    lost.push({
      kind,
      record,
      fields: discarded,
      deletedHere: plan.rowsOf(key).some(isDeletion),
      isUnseen: true,
    })
    isLost.add(key)
  }
  // Deleted here and in the account: the rows have nothing left to say.
  for (const [key, rows] of plan.rows) {
    const marker = account.deleted.get(key)
    if (!marker || plan.records.has(key)) continue
    const { kind, record, discarded } = marker
    if (discarded && rows.some(isDeletion) && !isLost.has(key))
      lost.push({
        kind,
        record,
        fields: discarded,
        deletedHere: true,
        isUnseen: true,
      })
    plan.rows.delete(key)
  }
  offerBack(context, lost)
}

/** One line for an event with all its tasks, one for a task deleted alone. */
function offerBack({ plan, account, now }: Context, lost: Lost[]) {
  const events = new Map(
    lost.flatMap((item) =>
      item.kind === "personalEvent" ? [[item.record, item]] : [],
    ),
  )
  const tasksHere = groupTasks(lost, ({ fields }) => fields)
  const tasksThrownAway = groupTasks(
    account.deleted.values(),
    ({ discarded }) => discarded,
  )
  const offers = new Map(plan.offers.map((offer) => [keyOf(offer), offer]))
  // Offered alone, then moved after a restore of the server: it goes with that event.
  const isMoved = (offer: OfferedText) => {
    const last = account.deleted.get(keyOf(offer))?.discarded ?? {}
    const event = getEventOf(offer.kind, last)
    return (
      event !== null &&
      event !== getEventOf(offer.kind, offer.fields) &&
      !isOtherText(offer, last)
    )
  }
  const openTaskOffers = groupTasks(
    plan.offers.filter((offer) => !offer.closed && !isMoved(offer)),
    ({ fields }) => fields,
  )

  const offerItem = (
    item: Pick<Lost, "kind" | "record" | "fields" | "deletedHere">,
    tasks: readonly LocalRecord[],
    lines: Pick<Parameters<typeof offerOver>[1], "joined" | "held">,
  ) => {
    const { kind, record, fields } = item
    const old = offers.get(keyOf(item))
    const next = {
      kind,
      record,
      fields,
      tasks,
      deletedHere: item.deletedHere || old?.deletedHere === true,
      offeredAt: old?.offeredAt ?? now,
      closed: old?.closed ?? false,
      restored: false,
    }
    offerOver(plan, { ...lines, offers: plan.offers, next, now })
  }

  const offered = new Set<string>()
  const offerEvent = (event: string) => {
    if (offered.has(event)) return true
    const old: OfferedText | undefined = offers.get(eventKey(event))
    const own = events.get(event)
    const marker = account.deleted.get(eventKey(event))
    // Nobody misses a text that was seen: what was offered before it stays.
    const fields = own?.isUnseen
      ? own.fields
      : (old?.fields ?? own?.fields ?? marker?.discarded)
    if (!fields || !marker) return false
    offered.add(event)
    const tasks = new Map<string, LocalRecord>()
    const add = ({ kind, record }: RecordRef, content: Fields) =>
      tasks.set(keyOf({ kind, record }), { kind, record, fields: content })
    for (const task of old?.tasks ?? []) add(task, task.fields)
    const joined = openTaskOffers.get(event) ?? []
    for (const offer of joined) add(offer, offer.fields)
    // A task deleted for itself before its event was not part of it any more.
    const isPartOfIt = (task: RecordRef) => {
      const own = account.deleted.get(keyOf(task))
      return !own || own.version > marker.version
    }
    for (const task of tasksThrownAway.get(event) ?? [])
      if (isPartOfIt(task)) add(task, task.discarded ?? {})
    for (const task of tasksHere.get(event) ?? [])
      if (task.isUnseen || (isPartOfIt(task) && !tasks.has(keyOf(task))))
        add(task, task.fields)
    const deletedHere = own?.deletedHere === true
    const item = { kind: "personalEvent", record: event, fields, deletedHere }
    const held = [own, ...(tasksHere.get(event) ?? [])].flatMap(
      (one) => one?.held ?? [],
    )
    offerItem(item, [...tasks.values()], { joined, held })
    return true
  }

  for (const item of lost) {
    if (!item.isUnseen) continue
    // Only a kind with a text to lose has something to offer.
    if (!textsOf(item.kind).some((name) => has(item.fields, name))) continue
    // Nobody misses a text that is empty, unless the deletion brought the item.
    const { discarded } = account.deleted.get(keyOf(item)) ?? {}
    if (!discarded && getTexts(item).length === 0) continue
    const event =
      item.kind === "personalEvent"
        ? item.record
        : getEventOf(item.kind, item.fields)
    if (event !== null && offerEvent(event)) continue
    offerItem(item, [], { held: item.held ? [item.held] : [] })
  }
  // A task that is offered has nowhere to go back to without its event.
  for (const event of openTaskOffers.keys()) offerEvent(event)
}
