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
} from "../contract"
import type { Draft } from "./draft"
import { getRestoredId } from "./derivedIds"
import { getItems, offerOver } from "./earlierOffers"
import { getOwnerEvent } from "./items"
import { isOnlyHere, isSame, keyOf } from "./rows"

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

/** The items that say whether an offer was restored, here or elsewhere. */
export const getRestoredRefs = (
  offers: readonly OfferedText[],
): readonly RecordRef[] => offers.flatMap(getItems).map(restoredRef)

const byKey = (tasks: readonly LocalRecord[]): readonly LocalRecord[] => [
  ...new Map(tasks.map((task) => [keyOf(task), task])).values(),
]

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
  const present = records.filter((one) => one.kind === "task")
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
        tasks: byKey([...present, ...tasks]),
        deletedHere: true,
        offeredAt: now,
        closed: false,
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
  const isHeld = offeredBack.some(
    (name) =>
      name in own && !(name in typed) && discarded?.[name] !== undefined,
  )
  if (!isLeft) {
    draft.unqueue(rows)
    draft.remove(ref)
  }
  return {
    ref,
    fields: local || discarded ? { ...local, ...discarded, ...typed } : null,
    isMissed:
      discarded !== undefined ||
      Object.keys(own).some((name) => offeredBack.includes(name)),
    isDeletedHere: rows.some(({ action }) => action === "delete"),
    held: local && isHeld ? { ...ref, fields: local } : null,
  }
}

const toTasks = (lost: readonly Lost[]): readonly LocalRecord[] =>
  lost.flatMap(({ ref, fields }) => (fields ? [{ ...ref, fields }] : []))

export type Deletions = {
  readonly draft: Draft
  readonly deleted: readonly (RecordRef & Pick<AnyRecord, "discarded">)[]
  /** An item of this device, or one that comes with these deletions. */
  readonly has: (ref: RecordRef) => boolean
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
  const isOffered = isMissed || alone.length > 0 || present !== undefined
  if (!fields || !isOffered) return
  const offeredTasks = [
    ...(present?.tasks ?? []),
    ...alone.flatMap((offer) => getItems(offer)),
  ]
  const isOfferedTask = new Set(offeredTasks.map(keyOf))
  const next = {
    deletedHere: isDeletedHere,
    offeredAt: now,
    closed: false,
    ...present,
    ...ref,
    // Nobody misses a text that was seen: what was offered before it stays.
    fields: event.isMissed ? fields : (present?.fields ?? fields),
    tasks: byKey([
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
  const { draft, has, now } = deletions
  const { ref, fields, isMissed, isDeletedHere } = task
  if (!fields) return
  const held = task.held ? [task.held] : []
  const event = getOwnerEvent(fields)
  if (event !== null && !has(eventRef(event))) {
    const present = draft.offers.find(
      (offer) => keyOf(offer) === keyOf(eventRef(event)),
    )
    if (present) {
      const isOffered = present.tasks.some((one) => keyOf(one) === keyOf(ref))
      if (isOffered && !isMissed) return
      const tasks = byKey([...present.tasks, { ...ref, fields }])
      const next = { ...present, tasks }
      offerOver(draft, { offers: draft.offers, next, held, now })
      return
    }
    // The student already brought the event back: the task joins it.
    const restoredEvent = restoredRef(eventRef(event))
    if (has(restoredEvent)) {
      const owner = { personalEvent: restoredEvent.record }
      if (!has(restoredRef(ref)))
        restoreItem(deletions, restoredRef(ref), { ...fields, owner })
      return
    }
  }
  if (!isMissed) return
  const next = {
    ...ref,
    fields,
    tasks: [],
    deletedHere: isDeletedHere,
    offeredAt: now,
    closed: false,
  }
  offerOver(draft, { offers: draft.offers, next, held, now })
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

/** Whether the item brought back shows every text of this one. */
function isWhole({ kind, fields }: LocalRecord, restored: Fields): boolean {
  const offeredBack: readonly string[] = isKnownKind(kind)
    ? KINDS[kind].offeredBack
    : []
  return offeredBack.every(
    (name) =>
      (fields[name] ?? null) === null || isSame(fields[name], restored[name]),
  )
}

/** Nothing is left to bring back. A text that is not shown stays readable. */
function endOffer(
  draft: Pick<Draft, "offer" | "dropOffer">,
  offer: OfferedText,
  find: (ref: RecordRef) => Fields | undefined,
): void {
  const isShown = getItems(offer).every((item) =>
    isWhole(item, find(restoredRef(item)) ?? {}),
  )
  if (isShown) draft.dropOffer(offer)
  else if (!offer.closed) draft.offer({ ...offer, closed: true })
}

/**
 * The line closes by itself once every task of the offer is in the event that
 * was brought back, by this device or by another one. A text typed here after
 * that, or replaced there, stays on the account screen.
 */
export function closeRestored(
  draft: Pick<Draft, "offers" | "offer" | "dropOffer">,
  find: (ref: RecordRef) => Fields | undefined,
): void {
  for (const offer of draft.offers)
    if (getRestoredRefs([offer]).every((ref) => find(ref) !== undefined))
      endOffer(draft, offer, find)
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
    const offered = draft.offers.find(
      (one) => keyOf(one) === keyOf(eventRef(event)),
    )
    if (offered) {
      draft.dropOffer(offer)
      const tasks = byKey([...offered.tasks, ...getItems(offer)])
      restoreOffer(target, { ...offered, tasks })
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
  // The student asks for this one: it comes back beside the other.
  for (const item of items)
    if (!isWhole(item, find(item) ?? {})) restore(item, target.newId())
  draft.dropOffer(offer)
}
