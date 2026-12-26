import {
  type AnyRecord,
  type Fields,
  type Instant,
  type Json,
  type LocalRecord,
  type OfferedText,
  type QueueEdit,
  type QueueRow,
  type RecordRef,
  type Snapshot,
} from "../contract"
import { keepFamily } from "../comparison/families"
import {
  isOfferedField,
  isSame,
  toNormal,
  toOrdered,
} from "../comparison/values"
import type { Draft } from "./draft"
import { getRestoredId } from "./derivedIds"
import {
  getEarlierId,
  getFreeId,
  getItems,
  getReplacing,
  getTexts,
  hasTextBeside,
  isOtherText,
  joinTasks,
  offerOver,
} from "./earlierOffers"
import { getOwnerEvent } from "./items"
import { hasAccount, isMove, isOnlyHere, keyOf } from "./rows"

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
  if (event === null) return null
  const key = keyOf(eventRef(event))
  const offered = offers.find((one) => keyOf(one) === key)
  if (!offered) return null
  const tasks = joinTasks([...offered.tasks, ...getItems(offer)])
  return { ...offered, tasks }
}

const getItemRefs = (offers: readonly OfferedText[]): readonly RecordRef[] =>
  offers.flatMap(getItems).map(restoredRef)

/**
 * The items that say whether an offer was restored, here or elsewhere. A task
 * that comes back with its event may give another text of it, in the line of the
 * event, an id of its own: see `joinTasks`. Each item is taken once, whatever the
 * number of lines, because an id costs much on a phone.
 */
export const getRestoredRefs = (
  offers: readonly OfferedText[],
): readonly RecordRef[] => {
  const lines = new Map(offers.map((offer) => [keyOf(offer), offer]))
  const renamed = offers.flatMap((offer): readonly LocalRecord[] => {
    const event = getOwnerEvent(offer.fields)
    const line = event === null ? null : lines.get(keyOf(eventRef(event)))
    const other = line?.tasks.find((task) => keyOf(task) === keyOf(offer))
    return other && isOtherText(other, offer.fields)
      ? [{ ...other, record: getEarlierId(other) }]
      : []
  })
  const items = [...offers.flatMap(getItems), ...renamed]
  return [...items.map(restoredRef), ...items.map(besideRef)]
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
  /** As this device shows it, with a text that has a line of its own. */
  readonly held: LocalRecord | null
}

/** The fields typed on this device that the account does not have, and what it cleared. */
function getOwnTexts(
  kind: string,
  rows: readonly QueueRow[],
  fields: Fields,
): Fields {
  const names = rows.filter(isOnlyHere).flatMap((row) => row.fields)
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([name, value]) =>
        names.includes(name) && (value !== null || isOfferedField(kind, name)),
    ),
  )
}

/** What the account says of an item that it deleted. */
type Marker = RecordRef & Pick<AnyRecord, "discarded" | "discardedVersions">

function lose(draft: Draft, marker: Marker, isLeft = false): Lost {
  const { kind, record, discarded } = marker
  const ref = { kind, record }
  const local = draft.record(ref)?.fields
  const rows = draft.rowsOf(ref)
  const own = getOwnTexts(kind, rows, local ?? {})
  // A repair wins over nothing, here as on the server.
  const typed = getOwnTexts(
    kind,
    rows.filter(({ at }) => at !== null),
    local ?? {},
  )
  const replacing = getReplacing({ typed, rows }, kind, marker)
  // The deletion carries the whole item, so it lacks nothing by mistake.
  const isHeld = discarded !== undefined && hasTextBeside(kind, own, replacing)
  if (!isLeft) {
    draft.unqueue(rows)
    draft.remove(ref)
  }
  return {
    ref,
    fields:
      local || discarded
        ? { ...(!isHeld && local), ...discarded, ...replacing }
        : null,
    isMissed: discarded !== undefined || hasTextBeside(kind, own, {}),
    isDeletedHere: rows.some(({ action }) => action === "delete"),
    held: local && isHeld ? { ...ref, fields: local } : null,
  }
}

const toTasks = (lost: readonly Lost[]): readonly LocalRecord[] =>
  lost.flatMap(({ ref, fields }) => (fields ? [{ ...ref, fields }] : []))

export type Deletions = {
  readonly draft: Draft
  readonly deleted: readonly Marker[]
  /** What this device shows of an item, with what comes with these deletions. */
  readonly find: (ref: RecordRef) => Fields | undefined
  /** The item as the account has it, when it comes with these deletions. */
  readonly findComing: (ref: RecordRef) => Fields | undefined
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

type Target = Pick<Deletions, "draft" | "newId"> & {
  /** False without an account: the next one is compared with every item. */
  readonly isQueued?: boolean
}

/** Creates an item again. It only fills: nobody typed it now. */
function restoreItem(
  { draft, newId, isQueued = true }: Target,
  ref: RecordRef,
  fields: Fields,
): void {
  draft.put({ ...ref, fields })
  if (!isQueued) return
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
    const restored = restoredRef(ref)
    // One that the student deleted there does not come back by itself: that deletion
    // still waits, and would take it again.
    const isDeleting = draft
      .rowsOf(restored)
      .some(({ action }) => action === "delete")
    if (find(restoredEvent) && !isDeleting) {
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
  const { draft, deleted, findComing, isCut = false } = deletions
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
  // The account has this task on another event, or may have it there: a creation can have
  // arrived with its answer lost. The answer to its move says later what becomes of it,
  // also when that move goes to this event.
  const isElsewhere = (task: RecordRef) => {
    const coming = findComing(task)
    const rows = draft.rowsOf(task).filter(isOnlyHere)
    const isRefused = rows.some(
      ({ action, refused }) => action === "create" && refused.length > 0,
    )
    return (
      (coming !== undefined && !isEvent.has(getOwnerEvent(coming) ?? "")) ||
      (rows.some(isMove) && !isRefused)
    )
  }
  // The tasks that the server never knew have no deletion of their own.
  const orphans = draft.records
    .filter(
      (one) =>
        one.kind === "task" &&
        isEvent.has(getOwnerEvent(one.fields) ?? "") &&
        !isElsewhere(one),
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

/** What a page tells about the texts that were brought back, before it takes it away. */
type Closing = Before & {
  /** What the account has of the items that are deleted here with their event. */
  readonly keptBack?: ReadonlyMap<string, Fields | undefined>
  /** The changes left once the account has answered. One that it did not take is gone. */
  readonly answered?: ReadonlySet<string>
}

const isText = ({ kind, action, fields }: QueueRow): boolean =>
  action === "create" ||
  (action === "set" && fields.some((field) => isOfferedField(kind, field)))

/**
 * The items whose text this device gives the account without a date: made again,
 * or that text alone. The account may have another one there already, and the
 * first to come stays. An accepted text still counts: its row waits in the queue
 * for the page that says which one stayed. So does a refused one, because it may
 * be sent again.
 */
const getSending = (
  queue: readonly QueueRow[],
): ReadonlyMap<string, RecordRef> =>
  new Map(
    queue
      .filter((row) => row.at === null && isText(row))
      .map((row) => [keyOf(row), row]),
  )

/** The items of `getSending`, with what this device shows of them. */
type Sending = ReadonlyMap<string, Fields | undefined>

/** Under its restored id, or beside another text that is there already. */
const isSending = (item: LocalRecord, sending: Sending): boolean =>
  sending.size > 0 &&
  [restoredRef, besideRef].some((getRef) => {
    const fields = sending.get(keyOf(getRef(item)))
    return fields !== undefined && !isOtherText(item, fields)
  })

/** The account has not answered yet about an item that was brought back. */
const isAwaited = (
  items: readonly LocalRecord[],
  sending: { readonly size: number; has: (key: string) => boolean },
): boolean =>
  sending.size > 0 &&
  items.some((item) =>
    [restoredRef, besideRef].some((getRef) => sending.has(keyOf(getRef(item)))),
  )

const getSendingFields = (
  sending: ReadonlyMap<string, RecordRef>,
  find: Find,
): Sending => new Map([...sending].map(([key, ref]) => [key, find(ref)]))

type OneText = readonly [name: string, value: Json]

const getTextKey = (kind: string, [name, value]: OneText) =>
  JSON.stringify([kind, name, toOrdered(toNormal(name, value))])

/**
 * The student may bring the text of one line back twice. The line is then about the
 * second item, and no line is about the first one, which may still lose the text. So
 * these are the texts of the items that wait and have no line, whatever their ids. A
 * line never looks at all that waits: many items may have the same title.
 */
function getAlone(
  waiting: readonly LocalRecord[],
  offers: readonly OfferedText[],
) {
  const withLine = new Set(
    offers
      .filter(({ restored }) => restored)
      .flatMap(getItems)
      .flatMap((item) => [restoredRef(item), besideRef(item)])
      .map(keyOf),
  )
  return waiting.filter((one) => !withLine.has(keyOf(one)))
}

const getTextKeys = (items: readonly LocalRecord[]): ReadonlySet<string> =>
  new Set(
    items.flatMap((item) =>
      getTexts(item).map((text) => getTextKey(item.kind, text)),
    ),
  )

const toItems = (
  waiting: ReadonlyMap<string, RecordRef>,
  find: Find,
): readonly LocalRecord[] =>
  [...waiting.values()].map(({ kind, record }) => ({
    kind,
    record,
    fields: find({ kind, record }) ?? {},
  }))

/** The account has not answered yet about these items, or about one of `getAlone`. */
const isAwaitedAnywhere = (
  items: readonly LocalRecord[],
  sending: Parameters<typeof isAwaited>[1],
  alone: ReadonlySet<string>,
): boolean =>
  isAwaited(items, sending) ||
  [...getTextKeys(items)].some((text) => alone.has(text))

const getFieldsOf = (
  records: readonly LocalRecord[],
  keys: { readonly size: number; has: (key: string) => boolean },
): Sending =>
  new Map(
    keys.size === 0
      ? []
      : records.flatMap((one) => {
          const key = keyOf(one)
          return keys.has(key) ? [[key, one.fields] as const] : []
        }),
  )

type Expiring = Pick<Snapshot, "offers" | "queue" | "memory">

const getOver = ({ offers }: Pick<Snapshot, "offers">, now: number) =>
  offers.filter(({ offeredAt }) => isExpired(offeredAt, now))

/**
 * The items that may keep a line for more than its 30 days, because the account
 * has not answered about them yet. A student who signed out and kept the data may
 * come back: their queue is still there. A line that they closed waits for
 * nothing, unless they brought its text back.
 */
export function getRefsToExpire(
  snapshot: Expiring,
  now: number,
): readonly RecordRef[] {
  const open = getOver(snapshot, now).filter(
    ({ closed, restored }) => !closed || restored,
  )
  if (open.length === 0 || !hasAccount(snapshot.memory)) return []
  // The 30 days go on for a text that the account refused.
  const sending = getSending(
    snapshot.queue.filter(({ refused }) => refused.length === 0),
  )
  if (sending.size === 0) return []
  // Which ones show a text that was brought back twice, only their fields say.
  if (open.some(({ restored }) => restored)) return [...sending.values()]
  return [
    ...getItemRefs(open),
    ...open.flatMap(getItems).map(besideRef),
  ].filter((ref) => sending.has(keyOf(ref)))
}

/**
 * The lines whose 30 days are over. One of a text that is sent waits, when it is
 * open or was brought back.
 */
export function getExpiredOffers(
  snapshot: Expiring & Pick<Snapshot, "records">,
  now: number,
): readonly OfferedText[] {
  const refs = new Set(getRefsToExpire(snapshot, now).map(keyOf))
  const sending = getFieldsOf(snapshot.records, refs)
  const alone = getTextKeys(
    getAlone(
      snapshot.records.filter((one) => refs.has(keyOf(one))),
      snapshot.offers,
    ),
  )
  return getOver(snapshot, now).filter((offer) => {
    // One text of it may be rewritten, and another one still on its way.
    if (offer.restored) return !isAwaitedAnywhere(getItems(offer), refs, alone)
    if (offer.closed) return true
    return !getItems(offer).some((item) => isSending(item, sending))
  })
}

/**
 * Whether the student could read this text in a line before. Not in an open one that only
 * waited for the answer about its item: the text was on the screen. One that was brought
 * back is in no list, so it says nothing. A line that the student closed was read. A line
 * moves to `getEarlierId` when a newer text takes its place, so each text is found
 * under both ids.
 */
function getIsRead({
  offers,
  records,
  queue,
}: Before): (item: LocalRecord) => boolean {
  const sending = getFieldsOf(records, getSending(queue))
  const lines = new Map<string, { item: LocalRecord; closed: boolean }[]>()
  for (const offer of offers.filter(({ restored }) => !restored))
    for (const item of getItems(offer))
      for (const record of [item.record, getEarlierId(item)]) {
        const key = keyOf({ kind: item.kind, record })
        const same = lines.get(key)
        const line = { item, closed: offer.closed }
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
  { offers, now }: Pick<Before, "offers" | "now">,
): OfferedText {
  if (unread.length === 0) return offer
  // Its item is back with another text: a line there would close.
  const isTaken = (line: LocalRecord) => {
    const shown = find(restoredRef(line))
    return shown !== undefined && isOtherText(line, shown)
  }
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
      record: getFreeId(item, offers, isTaken),
      fields: { ...keepFamily(item), ...(owner && { owner }) },
      tasks: [],
      deletedHere: offer.deletedHere,
      offeredAt: now,
      closed: false,
      restored: false,
    }
    offerOver(draft, { offers: draft.offers, next, isLost: true, now })
  }
  return left
}

function groupByItem<T extends RecordRef>(all: readonly T[]) {
  const groups = new Map<string, T[]>()
  for (const one of all) {
    const same = groups.get(keyOf(one))
    if (same) same.push(one)
    else groups.set(keyOf(one), [one])
  }
  return (ref: RecordRef): readonly T[] => groups.get(keyOf(ref)) ?? []
}

/**
 * A text that was brought back, and that this page or download replaced: the
 * account had another one first. One text is enough, because the student may have
 * rewritten the others. An item that is gone has a line already, as any other
 * that is deleted. But that line may have the text that the account kept, and there is
 * none when this same answer says that it kept another one. And the account may have
 * accepted the item without this text: then its row no longer names it, and the deletion
 * says nothing of it. A row for one field, as of a repair or of a value that an older app
 * held, says nothing of the others while it names its own.
 */
function getIsLost(
  { records, queue, answered, now: today }: Closing,
  find: Find,
  offers: readonly OfferedText[],
): (item: LocalRecord) => boolean {
  const sent = getFieldsOf(records, getSending(queue))
  if (sent.size === 0) return () => false
  const rowsOf = groupByItem(queue.filter(({ at }) => at === null))
  const isLeftOut = (ref: RecordRef, name: string) =>
    rowsOf(ref).some(
      (row) =>
        row.accepted !== null &&
        // A repair is about one field. While it names that one, it was taken.
        (row.action === "create" || row.fields.length === 0) &&
        !row.fields.includes(name),
    )
  /** The answer of this page says so, and its row is gone. */
  const isNotTaken = (ref: RecordRef, name: string) =>
    answered !== undefined &&
    rowsOf(ref).some(
      ({ id, fields }) => fields.includes(name) && !answered.has(id),
    )
  const linesOf = groupByItem(offers.flatMap(getItems))
  // After a restore of the server, the line of the item has it.
  const isOffered = (item: LocalRecord, ref: RecordRef) =>
    linesOf(ref).some(({ fields }) => !isOtherText(item, fields))
  // A deletion offers a text that still waited by itself, beside the one of the account.
  const isJustOffered = new Set(
    offers
      .filter(({ closed, offeredAt }) => !closed && offeredAt === today)
      .flatMap(getItems)
      .flatMap((one) =>
        getTexts(one).map((text) => getTextKey(one.kind, text)),
      ),
  )
  /** The account kept another text of a deleted item, and no line has this one. */
  const isReplaced = (ref: RecordRef, name: string, value: Json) =>
    (linesOf(ref).length > 0 || isNotTaken(ref, name)) &&
    !linesOf(ref).some(({ fields }) =>
      isSame(name, value, fields[name] ?? null),
    ) &&
    !isJustOffered.has(getTextKey(ref.kind, [name, value]))
  const isIn = (fields: Fields | undefined, [name, value]: OneText) =>
    fields !== undefined && isSame(name, value, fields[name] ?? null)
  const hasLost = (item: LocalRecord, ref: RecordRef, text: OneText) => {
    const [name, value] = text
    const now = find(ref)
    if (!isIn(sent.get(keyOf(ref)), text) || isIn(now, text)) return false
    return (
      now !== undefined ||
      (isLeftOut(ref, name) && !isOffered(item, ref)) ||
      isReplaced(ref, name, value)
    )
  }
  const lostAlone = new Set(
    getAlone(
      records.filter((one) => sent.has(keyOf(one))),
      offers,
    ).flatMap((one) =>
      getTexts(one)
        .filter((text) => hasLost(one, one, text))
        .map((text) => getTextKey(one.kind, text)),
    ),
  )
  return (item) => {
    // Only its own items: another one with this text may lose it later, or may go.
    const refs = [restoredRef(item), besideRef(item)]
    return getTexts(item).some(
      (text) =>
        !refs.some((ref) => isIn(find(ref), text)) &&
        (lostAlone.has(getTextKey(item.kind, text)) ||
          refs.some((ref) => hasLost(item, ref, text))),
    )
  }
}

/**
 * The line closes by itself once every task of the offer is in the event that
 * was brought back, by this device or by another one. A text typed here after
 * that, or replaced there, stays on the account screen. A text that is sent, or
 * that the account refused, keeps its line: it may still lose to another text.
 *
 * The line of a text that was brought back goes once the account has answered
 * about each of its items, and about each item of `getAlone` that shows one of its
 * texts. A text that lost meanwhile has a line of its own.
 */
export function closeRestored(
  draft: Pick<Draft, "offers" | "offer" | "dropOffer" | "queue">,
  findHere: Find,
  before: Closing,
): void {
  const { offers, queue } = draft
  if (offers.length === 0) return
  const find: Find = (ref) => {
    const here = findHere(ref)
    return here && (before.keptBack?.get(keyOf(ref)) ?? here)
  }
  const waiting = getSending(queue)
  const sending = getSendingFields(waiting, find)
  // Few pages ask it.
  let alone: ReadonlySet<string> | null = null
  let isRead: ReturnType<typeof getIsRead> | null = null
  let isLost: ReturnType<typeof getIsLost> | null = null
  let hasMoved = false
  // As they were before the first one closed: their order changes nothing.
  const page = { offers, now: before.now }
  for (const offer of offers) {
    // A text of a line before this one is in it now, or took it along.
    if (hasMoved && !draft.offers.includes(offer)) continue
    const items = getItems(offer)
    if (offer.restored) {
      isLost ??= getIsLost(before, find, offers)
      const lost = items.filter(isLost)
      const left = moveUnread(draft, offer, lost, find, page)
      hasMoved ||= lost.length > 0
      alone ??= getTextKeys(getAlone(toItems(waiting, find), offers))
      if (!isAwaitedAnywhere(items, waiting, alone)) draft.dropOffer(offer)
      else if (left !== offer)
        draft.offer({ ...left, closed: true, restored: true })
      continue
    }
    if (!getItemRefs([offer]).every((ref) => find(ref) !== undefined)) continue
    if (items.some((item) => isSending(item, sending))) continue
    // The student closed it: whatever became of the text, it was read.
    const unread = offer.closed
      ? []
      : items.filter((item) => {
          isRead ??= getIsRead(before)
          return !isRead(item) && !isShown(item, find)
        })
    endOffer(draft, moveUnread(draft, offer, unread, find, page), find)
    hasMoved ||= unread.length > 0
  }
}

/**
 * The line of texts that came back beside others takes the ids that they came back
 * from. `getEarlierId` counts the texts that this version knows, so the next version of
 * the app may make another id of the same item, and would no longer find it.
 */
function moveLine(
  { offers }: Pick<Draft, "offers">,
  offer: OfferedText,
  moved: ReadonlyMap<string, string>,
): OfferedText {
  const move = <T extends LocalRecord>(item: T): T => {
    const record = moved.get(keyOf(item))
    return record === undefined
      ? item
      : { ...item, record, fields: keepFamily(item) }
  }
  const line = { ...move(offer), tasks: offer.tasks.map(move) }
  if (line.record === offer.record) return line
  // The same text may be there already, with other tasks: they wait too, or they are
  // in a list and nobody brought them back.
  const there = offers.find((one) => keyOf(one) === keyOf(line))
  if (there && !there.restored && there.tasks.length > 0)
    return { ...line, record: offer.record }
  return { ...line, tasks: joinTasks([...(there?.tasks ?? []), ...line.tasks]) }
}

/**
 * The student wants it back: under new ids, the same on every device. A task
 * needs its event. When that one is gone too, both come back. When nothing is
 * left of it, the task comes back alone, like one whose class is gone: the
 * student sees it and may attach it again.
 *
 * Another device may have given the account another text of it first, and that one
 * stays. So the line is kept, marked `restored`, until the account answers: see
 * `closeRestored`. No list shows it, because its texts are on the screen. When one
 * is not, the line is closed and stays in the lists. Without an account nobody
 * answers, and the line goes at once.
 */
export function restoreOffer(target: Target, offer: OfferedText): void {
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
      { ...keepFamily(item), ...getOwner(item) },
    )
  const find: Find = (ref) => draft.record(ref)?.fields
  const findRestored = (item: RecordRef) => find(restoredRef(item))

  const items = getItems(offer)
  const missing = items.filter((item) => !findRestored(item))
  for (const item of missing) restore(item, getRestoredId(item))
  // Everything was brought back already, and some of it holds another text now.
  // The student asks for this one: it comes back beside the other, under one id
  // on every device.
  const moved = new Map<string, string>()
  for (const item of items) {
    if (!isOtherText(item, findRestored(item) ?? {})) continue
    const earlier = getEarlierId(item)
    const { record } = restoredRef({ kind: item.kind, record: earlier })
    const beside = find({ kind: item.kind, record })
    const isThere = beside !== undefined && !isOtherText(item, beside)
    if (missing.length > 0 && !isThere) continue
    if (beside && !isThere) restore(item, target.newId())
    else {
      if (!beside) restore(item, record)
      moved.set(keyOf(item), earlier)
    }
  }
  const isBack =
    missing.length === 0 || items.every((item) => isShown(item, find))
  const line = isBack ? moveLine(draft, offer, moved) : offer
  const waiting = getSending(draft.queue)
  const others = draft.offers.filter((one) => one !== offer)
  const alone = getTextKeys(
    getAlone(toItems(waiting, find), [...others, { ...line, restored: true }]),
  )
  const isEnded = isBack && !isAwaitedAnywhere(getItems(line), waiting, alone)
  if (isEnded || line.record !== offer.record) draft.dropOffer(offer)
  if (!isEnded) draft.offer({ ...line, closed: true, restored: isBack })
}
