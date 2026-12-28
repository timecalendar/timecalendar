import {
  type AnyRecord,
  type Fields,
  type Instant,
  type Json,
  type LocalRecord,
  type OfferedText,
  type QueueRow,
  type RecordRef,
} from "../contract"
import { keepFamily } from "../comparison/families"
import {
  getUnknownNames,
  isSame,
  textsOf,
  toNormal,
  toOrdered,
} from "../comparison/values"
import { getDerivedId } from "./derivedIds"
import { isSeenBy, keyOf } from "./rows"

// After a restore of the server, one item may have two texts that a deletion
// throws away: the one that this device offers already, or still shows, and the
// one of the account. Nothing says which was typed last, and each may be the only
// copy. So both stay (D02): the newer one in the line of the item, the earlier
// one in a line of its own, with an id made from its text. The same is true of a text
// of the account that this device never received, while another one typed here waits.

/**
 * The texts of an item, by name. A cleared one is like one never written. A value
 * that this version does not know counts too, because it cannot say that nobody would
 * miss it. Those go last and in a fixed order: an id is made from this list.
 */
export function getTexts(item: LocalRecord): readonly [string, Json][] {
  const { kind, fields } = item
  const texts = textsOf(kind)
  if (texts.length === 0) return []
  const unknown = [...getUnknownNames(item)].sort()
  return [...texts, ...unknown].flatMap((name) => {
    const value = fields[name]
    const isEmpty =
      value === undefined ||
      value === null ||
      (value === "" && texts.includes(name))
    return isEmpty ? [] : [[name, value] as [string, Json]]
  })
}

/** It has a text that the other one does not show. */
export const isOtherText = (item: LocalRecord, other: Fields): boolean =>
  getTexts(item).some(
    ([name, value]) => !isSame(name, value, other[name] ?? null),
  )

/**
 * What was typed here, but for each text that waits while the deletion brings another
 * one that this device had not received. That one is not replaced: both are offered. To
 * clear a text is to type too, and only replaces a text that was received.
 */
export function getReplacing(
  { typed, rows }: { typed: Fields; rows: readonly QueueRow[] },
  kind: string,
  {
    discarded = {},
    discardedVersions,
  }: Pick<AnyRecord, "discarded" | "discardedVersions">,
): Fields {
  const unseen = getTexts({ kind, record: "", fields: discarded }).filter(
    ([name, value]) =>
      name in typed &&
      !isSame(name, value, typed[name] ?? null) &&
      !isSeenBy(rows, name, discardedVersions?.[name]),
  )
  const names = new Set(unseen.map(([name]) => name))
  return Object.fromEntries(
    Object.entries(typed).filter(([name]) => !names.has(name)),
  )
}

/**
 * One of these texts of this device has no place in the line of the item, and needs a
 * line of its own. Never one that was cleared: nobody misses what is empty.
 */
export const hasTextBeside = (
  kind: string,
  own: Fields,
  replacing: Fields,
): boolean =>
  getTexts({ kind, record: "", fields: own }).some(
    ([name]) => !(name in replacing),
  )

/** The same on every device that offers this text, like a restored id. */
export const getEarlierId = (item: LocalRecord): string =>
  getDerivedId(
    "earlier",
    item.kind,
    item.record,
    JSON.stringify(
      getTexts(item).map(([name, value]) => {
        const normal = toNormal(name, value)
        // The two parts of a time have an order of their own already.
        return [name, name === "time" ? normal : toOrdered(normal)]
      }),
    ),
  )

/** An earlier text of this item, that the newer one shows again. */
const isShownAgain = (newer: LocalRecord) => (one: LocalRecord) =>
  one.kind === newer.kind &&
  !isOtherText(one, newer.fields) &&
  one.record === getEarlierId({ ...one, record: newer.record })

/**
 * The tasks of one line. When one task is there with two texts, the last text
 * keeps its id. The earlier one is one more task, so no text is lost.
 */
export function joinTasks(
  tasks: readonly LocalRecord[],
): readonly LocalRecord[] {
  const newest = new Map(tasks.map((task) => [keyOf(task), task]))
  const joined = new Map(newest)
  for (const task of newest.values())
    for (const one of tasks.filter(isShownAgain(task)))
      joined.delete(keyOf(one))
  for (const { kind, record, fields } of tasks) {
    const newer = newest.get(keyOf({ kind, record }))
    if (!newer || !isOtherText({ kind, record, fields }, newer.fields)) continue
    const id = getEarlierId({ kind, record, fields })
    joined.set(keyOf({ kind, record: id }), { kind, record: id, fields })
  }
  return [...joined.values()]
}

/** The event of an offer, or of a single task, then its tasks. */
export const getItems = (offer: OfferedText): readonly LocalRecord[] => [
  { kind: offer.kind, record: offer.record, fields: offer.fields },
  ...offer.tasks,
]

const getLater = (one: Instant, other: Instant): Instant =>
  Date.parse(one) < Date.parse(other) ? other : one

/**
 * The student closed it. A line that waits for the account is stored as closed too, but
 * they asked for its text.
 */
const isShut = ({ closed, restored }: OfferedText): boolean =>
  closed && !restored

/**
 * The line of an earlier text. A line that waits for the account is touched only for its
 * own item: when the line of this text waits already, it goes on, and the text gets one
 * more. So it does when the line would close at once (`isTaken`).
 */
export function getFreeId(
  item: LocalRecord,
  offers: readonly OfferedText[],
  isTaken: (line: LocalRecord) => boolean = () => false,
): string {
  const line = { ...item, record: getEarlierId(item) }
  const isWaiting = offers.some(
    (one) => one.restored && keyOf(one) === keyOf(line),
  )
  return isWaiting || isTaken(line)
    ? getFreeId(line, offers, isTaken)
    : line.record
}

type Lines = {
  offer: (offer: OfferedText) => void
  dropOffer: (offer: RecordRef) => void
}

type NewLine = {
  /** Every line of this device. */
  readonly offers: readonly OfferedText[]
  readonly next: OfferedText
  /** The lines of single tasks that become a part of this one. */
  readonly joined?: readonly OfferedText[]
  /** The texts on this device that the account lost, of the item and its tasks. */
  readonly held?: readonly LocalRecord[]
  /** The text left the screen just now: its 30 days start, also in a line that is there. */
  readonly isLost?: boolean
  readonly now: Instant
}

/**
 * Offers the new line, and never loses an earlier text for it. The earlier text
 * of a task stays in the line of its event, as one more task. No text is in two
 * lines of a list. A line that was brought back is an ordinary one again, open and with 30
 * new days: a text that joins it, or the id that it moves to, is on no screen, and
 * the student did not close it. Only when it joins a line that the student closed, it
 * stays closed too.
 */
export function offerOver(
  lines: Lines,
  { offers, next: newer, joined = [], held = [], isLost, now }: NewLine,
): void {
  const isOf = (item: RecordRef) => (one: RecordRef) =>
    keyOf(one) === keyOf(item)
  const present = offers.find(isOf(newer))
  // One that shows all of the newer text, and more: one line says both.
  const fuller = [
    ...(present ? [present] : []),
    ...held.filter(isOf(newer)),
  ].find((one) => !isOtherText(newer, one.fields))
  const texts = Object.fromEntries(fuller ? getTexts(fuller) : [])
  // An app from before gives an event back without its family, which no text says, nor the null
  // of a changed date, which has no rule. A family that is null in the newer one was left.
  const {
    partOf = fuller?.fields["partOf"],
    repeat = fuller?.fields["repeat"],
  } = newer.fields
  const next = {
    ...newer,
    fields: {
      ...newer.fields,
      ...(repeat !== undefined && { repeat }),
      ...texts,
      ...(partOf !== undefined && { partOf }),
    },
  }

  const olds = [...(present ? [present] : []), ...joined]
  const offered = olds.flatMap(getItems)
  const isTask = new Set(next.tasks.map(keyOf))
  const before = [...offered, ...held].filter((one) => isTask.has(keyOf(one)))

  // Not one that waits for the account: it is about its own item.
  const again = offers
    .filter(({ restored }) => !restored)
    .filter(isShownAgain(next))
  // Nobody names here the tasks of a line under the id of an earlier text, nor those of
  // the line of this item when it was waiting. What the student closed stays so.
  const waiting = [
    ...(present?.restored ? [present] : []),
    ...again.filter(({ closed }) => !closed),
  ].flatMap(({ tasks }) => tasks)
  for (const offer of [...joined, ...again]) lines.dropOffer(offer)
  let others = offers
  if (present && isOtherText(present, next.fields)) {
    const record = isShut(present)
      ? getEarlierId(present)
      : getFreeId(present, offers)
    const there = offers.find(isOf({ kind: present.kind, record }))
    // It is one line with the one that is there. A task that nobody has read keeps it
    // open. One that waits for the account says the same, and stays as it is.
    const { offeredAt, tasks, closed } = there ?? {
      ...present,
      tasks: [],
      closed: isShut(present),
    }
    const isClosed = present.closed && closed
    const moved = {
      ...present,
      record,
      fields: keepFamily(present),
      tasks,
      offeredAt:
        present.restored && !isClosed
          ? now
          : getLater(present.offeredAt, offeredAt),
      closed: isClosed,
      restored: false,
    }
    if (!there?.restored) {
      lines.offer(moved)
      others = [moved, ...offers.filter((one) => !isOf(moved)(one))]
    }
  }
  for (const item of held.filter(isOf(next))) {
    const record = getFreeId(item, others)
    const isThere = others.some(isOf({ kind: item.kind, record }))
    if (isThere || !isOtherText(item, next.fields)) continue
    const { deletedHere } = next
    const { kind } = item
    const fields = keepFamily(item)
    const line = { kind, record, fields, tasks: [], deletedHere }
    lines.offer({ ...line, offeredAt: now, closed: false, restored: false })
  }
  const line = {
    ...next,
    tasks: joinTasks([...waiting, ...before, ...next.tasks]),
  }
  // A text that the student could not read yet is never in a closed line, and
  // has its 30 days.
  const isNew = getItems(line).some(
    (item) =>
      isOtherText(item, {}) &&
      !offered.some(
        ({ kind, fields }) => kind === item.kind && !isOtherText(item, fields),
      ),
  )
  const isAsked = olds.some(({ restored }) => restored)
  lines.offer({
    ...line,
    ...(olds.length > 0 && {
      offeredAt:
        isNew || isAsked || isLost
          ? now
          : olds.map(({ offeredAt }) => offeredAt).reduce(getLater),
      closed: !isNew && olds.every(isShut),
    }),
    restored: false,
  })
}
