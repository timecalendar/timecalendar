import {
  type AnyRecord,
  type Fields,
  type Instant,
  isKnownKind,
  KINDS,
  type LocalRecord,
  type OfferedText,
  type QueueEdit,
  type QueueRow,
  type RecordRef,
  type Snapshot,
} from "../contract"
import { isUnknownValue } from "../comparison/values"
import type { Draft } from "./draft"
import { getRestoredId } from "./derivedIds"
import {
  getEarlierId,
  getItems,
  isOtherText,
  joinTasks,
  offerOver,
} from "./earlierOffers"
import { getOwnerEvent } from "./items"
import { isOnlyHere, isWaiting, keyOf } from "./rows"

// A deletion wins, and the text it throws away is offered back (D02).

const DAYS_OFFERED = 30
const DAY = 24 * 60 * 60 * 1000

/** Also the end of the data set aside. */
export const isExpired = (since: Instant, now: number): boolean =>
  now - Date.parse(since) > DAYS_OFFERED * DAY

export const eventRef = (record: string): RecordRef => ({
  kind: "personalEvent",
  record,
})

const restoredRef = ({ kind, record }: RecordRef): RecordRef => ({
  kind,
  record: getRestoredId({ kind, record }),
})

/** Where another text goes, beside an item that was brought back already. */
export const besideRef = (item: LocalRecord): RecordRef =>
  restoredRef({ kind: item.kind, record: getEarlierId(item) })

/** The offer of the event of a single task, with this task. Null without one. */
function joinEventOffer(
  offers: readonly OfferedText[],
  offer: OfferedText,
): OfferedText | null {
  const event = getOwnerEvent(offer.fields)
  const offered =
    event !== null &&
    offers.find((one) => keyOf(one) === keyOf(eventRef(event)))
  if (!offered) return null
  const tasks = joinTasks([...offered.tasks, ...getItems(offer)])
  return { ...offered, tasks }
}

const getItemRefs = (offers: readonly OfferedText[]): readonly RecordRef[] =>
  offers.flatMap(getItems).map(restoredRef)

/**
 * The items that say whether an offer was restored, here or elsewhere. A task
 * that comes back with its event may give another text of it an id of its own.
 */
export const getRestoredRefs = (
  offers: readonly OfferedText[],
): readonly RecordRef[] => {
  const joined = offers.flatMap((one) => joinEventOffer(offers, one) ?? [])
  const all = [...offers, ...joined]
  return [...getItemRefs(all), ...all.flatMap(getItems).map(besideRef)]
}

/**
 * The student deletes an event here. A task of it that is offered has nowhere to
 * go back to, so its offer becomes the one of the event, with all its tasks.
 */
export function getOffersDeletedHere(
  { kind, record }: RecordRef,
  { records, offers, now }: Parameters<QueueEdit>[1],
): ReturnType<QueueEdit> {
  const event = records.find((one) => keyOf(one) === keyOf({ kind, record }))
  const tasks = offers.flatMap((offer) =>
    offer.kind === "task" ? getItems(offer) : offer.tasks,
  )
  if (kind !== "personalEvent" || !event || tasks.length === 0) return []
  // The texts on the screen were seen. Those of the offers may be only there.
  const own = offers.find((offer) => keyOf(offer) === keyOf(event))
  const isOffered = new Set(tasks.map(keyOf))
  const present = records.filter(
    (one) => one.kind === "task" && !isOffered.has(keyOf(one)),
  )
  return [
    ...offers.map(
      (offer) =>
        ({
          do: "dropOffer",
          offer: { kind: offer.kind, record: offer.record },
        }) as const,
    ),
    {
      do: "offer",
      offer: {
        kind,
        record,
        fields: own?.fields ?? event.fields,
        tasks: joinTasks([...present, ...tasks]),
        deletedHere: true,
        offeredAt: now,
        closed: false,
        restored: false,
      },
    },
  ]
}

/** What the deletion of one item takes away. */
type Lost = {
  readonly ref: RecordRef
  /** The item as it was, with what was typed here. Null when unknown. */
  readonly fields: Fields | null
  /** A text that the student may miss. */
  readonly isMissed: boolean
  readonly isDeletedHere: boolean
  /** As this device shows it, with a text that it was sending back. */
  readonly held: LocalRecord | null
}

/** The fields typed on this device that the account does not have. */
function getOwnTexts(rows: readonly QueueRow[], fields: Fields): Fields {
  const names = rows.filter(isOnlyHere).flatMap((row) => row.fields)
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([name, value]) => names.includes(name) && value !== null,
    ),
  )
}

function lose(
  draft: Draft,
  { kind, record, discarded }: RecordRef & Pick<AnyRecord, "discarded">,
  isLeft = false,
): Lost {
  const ref = { kind, record }
  const local = draft.record(ref)?.fields
  const rows = draft.rowsOf(ref)
  const own = getOwnTexts(rows, local ?? {})
  // A repair wins over nothing, here as on the server.
  const typed = getOwnTexts(
    rows.filter(({ at }) => at !== null),
    local ?? {},
  )
  const offeredBack: readonly string[] = isKnownKind(kind)
    ? KINDS[kind].offeredBack
    : []
  // Nor can this version say that nobody would miss a value it does not know.
  const isMissed = (name: string) =>
    offeredBack.includes(name) ||
    (isKnownKind(kind) && isUnknownValue(kind, name, own[name] ?? null))
  // The deletion carries the whole item, so it lacks nothing by mistake.
  const isHeld =
    discarded !== undefined &&
    offeredBack.some((name) => name in own && !(name in typed))
  if (!isLeft) {
    draft.unqueue(rows)
    draft.remove(ref)
  }
  return {
    ref,
    fields:
      local || discarded
        ? { ...(!isHeld && local), ...discarded, ...typed }
        : null,
    isMissed: discarded !== undefined || Object.keys(own).some(isMissed),
    isDeletedHere: rows.some(({ action }) => action === "delete"),
    held: local && isHeld ? { ...ref, fields: local } : null,
  }
}

const toTasks = (lost: readonly Lost[]): readonly LocalRecord[] =>
  lost.flatMap(({ ref, fields }) => (fields ? [{ ...ref, fields }] : []))

export type Deletions = {
  readonly draft: Draft
  readonly deleted: readonly (RecordRef & Pick<AnyRecord, "discarded">)[]
  /** What this device shows of an item, with what comes with these deletions. */
  readonly find: (ref: RecordRef) => Fields | undefined
  /** Other pages follow, with the rest of these deletions. */
  readonly isCut?: boolean
  readonly now: Instant
  readonly newId: () => string
}

/** The offer of an event, with every task it is known to have had. */
function offerEvent(
  { draft, now }: Deletions,
  event: Lost,
  tasks: readonly Lost[],
): void {
  const { ref, fields, isDeletedHere } = event
  const alone = draft.offers.filter(
    (offer) =>
      !offer.closed &&
      offer.kind === "task" &&
      getOwnerEvent(offer.fields) === ref.record,
  )
  const present = draft.offers.find((offer) => keyOf(offer) === keyOf(ref))
  const isMissed = [event, ...tasks].some((lost) => lost.isMissed)
  if (!fields || !(isMissed || alone.length > 0)) return
  const offeredTasks = [
    ...(present?.tasks ?? []),
    ...alone.flatMap((offer) => getItems(offer)),
  ]
  const isOfferedTask = new Set(offeredTasks.map(keyOf))
  const next = {
    deletedHere: isDeletedHere,
    offeredAt: now,
    closed: false,
    restored: false,
    ...present,
    ...ref,
    // Nobody misses a text that was seen: what was offered before it stays.
    fields: event.isMissed ? fields : (present?.fields ?? fields),
    tasks: joinTasks([
      ...offeredTasks,
      ...toTasks(
        tasks.filter(
          (one) => one.isMissed || !isOfferedTask.has(keyOf(one.ref)),
        ),
      ),
    ]),
  }
  offerOver(draft, {
    offers: draft.offers,
    next,
    joined: alone,
    held: [event, ...tasks].flatMap(({ held }) => held ?? []),
    now,
  })
}

/** Creates an item again. It only fills: nobody typed it now. */
function restoreItem(
  { draft, newId }: Pick<Deletions, "draft" | "newId">,
  ref: RecordRef,
  fields: Fields,
): void {
  draft.put({ ...ref, fields })
  draft.enqueue({
    ...ref,
    id: newId(),
    action: "create",
    fields: Object.keys(fields),
    at: null,
    seen: 0,
    replaces: [],
    accepted: null,
    refused: [],
  })
}

/** A task whose event was deleted by an earlier page, or that goes alone. */
function offerTask(deletions: Deletions, task: Lost): void {
  const { draft, find, now } = deletions
  const { ref, fields, isMissed, isDeletedHere } = task
  if (!fields) return
  const held = task.held ? [task.held] : []
  const offerAlone = (item: LocalRecord, earlier: readonly LocalRecord[]) => {
    const line = { ...item, tasks: [], deletedHere: isDeletedHere }
    const next = { ...line, offeredAt: now, closed: false, restored: false }
    offerOver(draft, { offers: draft.offers, next, held: earlier, now })
  }
  const event = getOwnerEvent(fields)
  if (event !== null && !find(eventRef(event))) {
    const present = draft.offers.find(
      (offer) => keyOf(offer) === keyOf(eventRef(event)),
    )
    if (present) {
      const isOffered = present.tasks.some((one) => keyOf(one) === keyOf(ref))
      if (isOffered && !isMissed) return
      const tasks = joinTasks([...present.tasks, { ...ref, fields }])
      const next = { ...present, tasks }
      offerOver(draft, { offers: draft.offers, next, held, now })
      return
    }
    // The student already brought the event back: the task joins it.
    const restoredEvent = restoredRef(eventRef(event))
    if (find(restoredEvent)) {
      const restored = restoredRef(ref)
      const owner = { personalEvent: restoredEvent.record }
      if (!find(restored))
        restoreItem(deletions, restored, { ...fields, owner })
      const heldThere = held.map((item) => ({
        ...item,
        fields: { ...item.fields, owner },
      }))
      // `closeRestored` ends this line, or keeps a text that is not shown there.
      if (isMissed) offerAlone({ ...ref, fields }, heldThere)
      return
    }
  }
  if (isMissed) offerAlone({ ...ref, fields }, held)
}

/** Removes the items deleted in the account, and offers back their texts. */
export function applyDeletions(deletions: Deletions): void {
  const { draft, deleted, isCut = false } = deletions
  const lost = deleted.map((marker) => lose(draft, marker))
  const events = lost.filter(({ ref }) => ref.kind === "personalEvent")
  const isEvent = new Set(events.map(({ ref }) => ref.record))
  // Deleted here before its task came back with a text: that one goes alone.
  const isKnown = new Set(
    events.filter(({ fields }) => fields).map(({ ref }) => ref.record),
  )
  const ownerOf = ({ ref, fields }: Lost) =>
    ref.kind === "task" && fields ? getOwnerEvent(fields) : null

  // The deletion of this task is on a later page, maybe with an older text. The
  // rows stay until then: they say which text was typed here.
  const isLeft = (task: RecordRef) => {
    const rows = draft.rowsOf(task).filter(isOnlyHere)
    return (
      isCut && rows.length > 0 && rows.every(({ action }) => action === "set")
    )
  }
  // The tasks that the server never knew have no deletion of their own.
  const orphans = draft.records
    .filter(
      ({ kind, fields }) =>
        kind === "task" && isEvent.has(getOwnerEvent(fields) ?? ""),
    )
    .map(({ kind, record }) =>
      lose(draft, { kind, record }, isLeft({ kind, record })),
    )

  const all = [...lost, ...orphans]
  for (const event of events)
    offerEvent(
      deletions,
      event,
      all.filter((task) => ownerOf(task) === event.ref.record),
    )
  for (const item of all)
    if (item.ref.kind !== "personalEvent" && !isKnown.has(ownerOf(item) ?? ""))
      offerTask(deletions, item)
}

type Find = (ref: RecordRef) => Fields | undefined

const isShown = (item: LocalRecord, find: Find): boolean =>
  [restoredRef, besideRef].some(
    (getRef) => !isOtherText(item, find(getRef(item)) ?? {}),
  )

/** Nothing is left to bring back. A text that is not shown stays readable. */
function endOffer(
  draft: Pick<Draft, "offer" | "dropOffer">,
  offer: OfferedText,
  find: Find,
): void {
  if (getItems(offer).every((item) => isShown(item, find)))
    draft.dropOffer(offer)
  else if (!offer.closed) draft.offer({ ...offer, closed: true })
}

/** What this device held before this page or download. */
type Before = Pick<Snapshot, "offers" | "records" | "queue"> & {
  readonly now: Instant
}

/**
 * The items that this device makes again, until the account answers. It may have
 * another text there already, and the first to come stays. A refusal is an answer.
 */
const getSending = (
  queue: readonly QueueRow[],
): ReadonlyMap<string, RecordRef> =>
  new Map(
    queue
      .filter(
        (row) => row.action === "create" && row.at === null && isWaiting(row),
      )
      .map((row) => [keyOf(row), row]),
  )

/** The items of `getSending`, with what this device shows of them. */
type Sending = ReadonlyMap<string, Fields | undefined>

const isSending = (item: LocalRecord, sending: Sending): boolean => {
  if (sending.size === 0) return false
  const fields = sending.get(keyOf(restoredRef(item)))
  return fields !== undefined && !isOtherText(item, fields)
}

/** The lines whose 30 days are over. Those of a text that is sent wait. */
export function getExpiredOffers(
  { offers, queue }: Pick<Snapshot, "offers" | "queue">,
  now: number,
): readonly OfferedText[] {
  const sending = getSending(queue)
  return offers.filter(
    (offer) =>
      isExpired(offer.offeredAt, now) &&
      !(
        sending.size > 0 &&
        getItemRefs([offer]).some((ref) => sending.has(keyOf(ref)))
      ),
  )
}

/**
 * Whether the student could read this text in a line before. Not in an open one
 * that only waited for the answer about its item: the text was on the screen. A
 * line that the student closed was read.
 */
function getIsRead({
  offers,
  records,
  queue,
}: Before): (item: LocalRecord) => boolean {
  const keys = getSending(queue)
  const sending: Sending = new Map(
    keys.size === 0
      ? []
      : records.flatMap((one) => {
          const key = keyOf(one)
          return keys.has(key) ? [[key, one.fields] as const] : []
        }),
  )
  const lines = new Map<string, { item: LocalRecord; closed: boolean }[]>()
  for (const offer of offers)
    for (const item of getItems(offer)) {
      const key = keyOf(item)
      const line = { item, closed: offer.closed }
      const same = lines.get(key)
      if (same) same.push(line)
      else lines.set(key, [line])
    }
  return (item) =>
    (lines.get(keyOf(item)) ?? []).some(
      (one) =>
        !isOtherText(item, one.item.fields) &&
        (one.closed || !isSending(one.item, sending)),
    )
}

/**
 * The item was brought back before another text of it was thrown away. Its
 * line closes now, and nobody has read this text: it has a line of its own. A
 * task goes with its event, or with the one that is back when that one is gone.
 * Returns what is left of the line.
 */
function moveUnread(
  draft: Pick<Draft, "offers" | "offer" | "dropOffer">,
  offer: OfferedText,
  unread: readonly LocalRecord[],
  find: Find,
  now: Instant,
): OfferedText {
  if (unread.length === 0) return offer
  const moves = new Set(unread.map(keyOf))
  const left: OfferedText = {
    ...offer,
    fields: moves.has(keyOf(offer))
      ? (find(restoredRef(offer)) ?? offer.fields)
      : offer.fields,
    tasks: offer.tasks.filter((task) => !moves.has(keyOf(task))),
    closed: false,
    restored: false,
  }
  draft.dropOffer(offer)
  for (const item of unread) {
    const event = getOwnerEvent(item.fields)
    const restored =
      event === null || find(eventRef(event))
        ? null
        : restoredRef(eventRef(event))
    const owner = restored &&
      find(restored) && { personalEvent: restored.record }
    const next: OfferedText = {
      kind: item.kind,
      record: getEarlierId(item),
      fields: { ...item.fields, ...(owner && { owner }) },
      tasks: [],
      deletedHere: offer.deletedHere,
      offeredAt: now,
      closed: false,
      restored: false,
    }
    offerOver(draft, { offers: draft.offers, next, now })
  }
  return left
}

/**
 * The line closes by itself once every task of the offer is in the event that
 * was brought back, by this device or by another one. A text typed here after
 * that, or replaced there, stays on the account screen. A text that is sent waits
 * for the answer about its item: it may lose to another text.
 */
export function closeRestored(
  draft: Pick<Draft, "offers" | "offer" | "dropOffer" | "queue">,
  find: Find,
  before: Before,
): void {
  const { offers, queue } = draft
  if (offers.length === 0) return
  const sending: Sending = new Map(
    [...getSending(queue)].map(([key, ref]) => [key, find(ref)]),
  )
  const isRead = getIsRead(before)
  for (const offer of offers) {
    if (!getItemRefs([offer]).every((ref) => find(ref) !== undefined)) continue
    const items = getItems(offer)
    if (items.some((item) => isSending(item, sending))) continue
    const unread = items.filter((item) => !isRead(item) && !isShown(item, find))
    endOffer(draft, moveUnread(draft, offer, unread, find, before.now), find)
  }
}

/**
 * The student wants it back: under new ids, the same on every device. A task
 * needs its event. When that one is gone too, both come back. When nothing is
 * left of it, the task comes back alone, like one whose class is gone: the
 * student sees it and may attach it again.
 */
export function restoreOffer(
  target: Pick<Deletions, "draft" | "newId">,
  offer: OfferedText,
): void {
  const { draft } = target
  const event = getOwnerEvent(offer.fields)
  const live = [event, event && getRestoredId(eventRef(event))].find(
    (record) => record && draft.record(eventRef(record)),
  )
  if (event && !live) {
    const joined = joinEventOffer(draft.offers, offer)
    if (joined) {
      draft.dropOffer(offer)
      restoreOffer(target, joined)
      return
    }
  }
  const getOwner = ({ kind }: LocalRecord): Fields => {
    if (kind !== "task") return {}
    if (offer.kind === "personalEvent")
      return { owner: { personalEvent: getRestoredId(offer) } }
    if (live) return { owner: { personalEvent: live } }
    return event ? { owner: { classId: event } } : {}
  }
  const restore = (item: LocalRecord, record: string) =>
    restoreItem(
      target,
      { kind: item.kind, record },
      { ...item.fields, ...getOwner(item) },
    )
  const find = (item: RecordRef) => draft.record(restoredRef(item))?.fields

  const items = getItems(offer)
  const missing = items.filter((item) => !find(item))
  if (missing.length > 0) {
    for (const item of missing) restore(item, getRestoredId(item))
    endOffer(draft, offer, (ref) => draft.record(ref)?.fields)
    return
  }
  // Everything was brought back already, and some of it holds another text now.
  // The student asks for this one: it comes back beside the other, under one id
  // on every device.
  for (const item of items) {
    if (!isOtherText(item, find(item) ?? {})) continue
    const { record } = besideRef(item)
    const beside = draft.record({ kind: item.kind, record })?.fields
    if (!beside) restore(item, record)
    else if (isOtherText(item, beside)) restore(item, target.newId())
  }
  draft.dropOffer(offer)
}
