import {
  type Fields,
  type Instant,
  isKnownKind,
  type Json,
  KINDS,
  type LocalRecord,
  type OfferedText,
  type RecordRef,
} from "../contract"
import { getDerivedId } from "./derivedIds"
import { isSame, keyOf } from "./rows"

// After a restore of the server, one item may have two texts that a deletion
// throws away: the one that this device offers already, or still shows, and the
// one of the account. Nothing says which was typed last, and each may be the only
// copy. So both stay (D02): the newer one in the line of the item, the earlier
// one in a line of its own, with an id made from its text.

const getTextNames = (kind: string): readonly string[] =>
  isKnownKind(kind) ? KINDS[kind].offeredBack : []

const isEmpty = (value: Json | undefined) =>
  value === undefined || value === null || value === ""

/** It has a text that the newer one does not show. */
const isOtherText = ({ kind, fields }: LocalRecord, newer: Fields): boolean =>
  getTextNames(kind).some(
    (name) => !isEmpty(fields[name]) && !isSame(fields[name], newer[name]),
  )

/** The order of the names in an object is not the same on every device. */
const sortNames = (value: Json | undefined) =>
  typeof value === "object" && value !== null
    ? Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))
    : (value ?? null)

/** The same on every device that offers this text, like a restored id. */
const getEarlierId = ({ kind, record, fields }: LocalRecord): string =>
  getDerivedId(
    "earlier",
    kind,
    record,
    JSON.stringify(getTextNames(kind).map((name) => sortNames(fields[name]))),
  )

/** The event of an offer, or of a single task, then its tasks. */
export const getItems = (offer: OfferedText): readonly LocalRecord[] => [
  { kind: offer.kind, record: offer.record, fields: offer.fields },
  ...offer.tasks,
]

const getLater = (one: Instant, other: Instant): Instant =>
  Date.parse(one) < Date.parse(other) ? other : one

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
  readonly now: Instant
}

/**
 * Offers the new line, and never loses an earlier text for it. The earlier text
 * of a task stays in the line of its event, as one more task. No text is in two
 * lines.
 */
export function offerOver(
  lines: Lines,
  { offers, next, joined = [], held = [], now }: NewLine,
): void {
  const isOf = (item: RecordRef) => (one: RecordRef) =>
    keyOf(one) === keyOf(item)
  const present = offers.find(isOf(next))
  /** An earlier text of this item, that the newer one shows again. */
  const isShownAgain = (newer: LocalRecord) => (one: LocalRecord) =>
    !isOtherText(one, newer.fields) &&
    one.kind === newer.kind &&
    one.record === getEarlierId({ ...one, record: newer.record })

  const olds = [...(present ? [present] : []), ...joined]
  const offered = olds.flatMap(getItems)
  const before = [...offered, ...held]
  const tasks = new Map(next.tasks.map((task) => [keyOf(task), task]))
  for (const task of next.tasks) {
    for (const one of next.tasks.filter(isShownAgain(task)))
      tasks.delete(keyOf(one))
    for (const { kind, record, fields } of before.filter(isOf(task))) {
      if (!isOtherText({ kind, record, fields }, task.fields)) continue
      const id = getEarlierId({ kind, record, fields })
      tasks.set(keyOf({ kind, record: id }), { kind, record: id, fields })
    }
  }

  for (const offer of [...joined, ...offers.filter(isShownAgain(next))])
    lines.dropOffer(offer)
  if (present && isOtherText(present, next.fields))
    lines.offer({ ...present, record: getEarlierId(present), tasks: [] })
  for (const item of held.filter(isOf(next))) {
    const record = getEarlierId(item)
    const isThere = [
      ...offers,
      ...(present ? [{ ...present, record: getEarlierId(present) }] : []),
    ].some(isOf({ kind: item.kind, record }))
    if (isThere || !isOtherText(item, next.fields)) continue
    const { deletedHere } = next
    const { kind, fields } = item
    const line = { kind, record, fields, tasks: [], deletedHere }
    lines.offer({ ...line, offeredAt: now, closed: false })
  }
  const line = { ...next, tasks: [...tasks.values()] }
  // A text that the student could not read yet is never in a closed line, and
  // has its 30 days.
  const isNew = getItems(line).some(
    (item) =>
      isOtherText(item, {}) &&
      !offered.some(
        ({ kind, fields }) => kind === item.kind && !isOtherText(item, fields),
      ),
  )
  lines.offer({
    ...line,
    ...(olds.length > 0 && {
      offeredAt: isNew
        ? now
        : olds.map(({ offeredAt }) => offeredAt).reduce(getLater),
      closed: !isNew && olds.every(({ closed }) => closed),
    }),
  })
}
