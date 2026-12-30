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
  getEventOf,
  getUnknownNames,
  isSame,
  textsOf,
  toNormal,
  toOrdered,
} from "../comparison/values"
import { getDerivedId, isDerivedIdFormat } from "./derivedIds"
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

/** Canonical JSON of an item's texts, as hashed by `getEarlierId`. */
export const serializeEarlierTexts = (item: LocalRecord): string =>
  JSON.stringify(
    getTexts(item).map(([name, value]) => {
      const normal = toNormal(name, value)
      // The two parts of a time have an order of their own already.
      return [name, name === "time" ? normal : toOrdered(normal)]
    }),
  )

/** The same on every device that offers this text, like a restored id. */
export const getEarlierId = (item: LocalRecord): string =>
  getDerivedId("earlier", item.kind, item.record, serializeEarlierTexts(item))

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

/** Indexed lookup over a collection of offers. */
export type OfferLookup = {
  readonly get: (ref: RecordRef) => OfferedText | undefined
}

/**
 * Maintains indexed views of offers by key, by owner `personalEvent` id (for
 * open task offers), and by derived-id candidates per kind (for `isShownAgain`).
 */
export class OfferIndex implements OfferLookup {
  readonly #byKey = new Map<string, OfferedText>()
  readonly #order = new Map<string, number>()
  readonly #openTasksByEvent = new Map<string, Set<string>>()
  readonly #derivedByKind = new Map<string, Map<string, OfferedText>>()
  #seq = 0
  #valuesCache: readonly OfferedText[] | null = null

  constructor(initial: Iterable<OfferedText> = []) {
    for (const offer of initial) this.set(offer)
  }

  get size(): number {
    return this.#byKey.size
  }

  get(ref: RecordRef): OfferedText | undefined {
    return this.#byKey.get(keyOf(ref))
  }

  has(ref: RecordRef): boolean {
    return this.#byKey.has(keyOf(ref))
  }

  values(): readonly OfferedText[] {
    this.#valuesCache ??= [...this.#byKey.values()]
    return this.#valuesCache
  }

  entries(): IterableIterator<[string, OfferedText]> {
    return this.#byKey.entries()
  }

  set(offer: OfferedText): void {
    const key = keyOf(offer)
    const prev = this.#byKey.get(key)
    if (prev === offer) return
    if (prev) this.#unindex(key, prev)
    else this.#order.set(key, (this.#seq += 1))
    this.#byKey.set(key, offer)
    this.#index(key, offer)
    this.#valuesCache = null
  }

  delete(ref: RecordRef): boolean {
    const key = keyOf(ref)
    const prev = this.#byKey.get(key)
    if (!prev) return false
    this.#unindex(key, prev)
    this.#byKey.delete(key)
    this.#order.delete(key)
    this.#valuesCache = null
    return true
  }

  openTaskOffersOfEvent(eventId: string): readonly OfferedText[] {
    const keys = this.#openTasksByEvent.get(eventId)
    if (!keys || keys.size === 0) return []
    const result: OfferedText[] = []
    for (const key of keys) {
      const offer = this.#byKey.get(key)
      if (offer) result.push(offer)
    }
    if (result.length > 1) {
      result.sort(
        (a, b) =>
          (this.#order.get(keyOf(a)) ?? 0) - (this.#order.get(keyOf(b)) ?? 0),
      )
    }
    return result
  }

  openTaskEvents(): readonly string[] {
    return [...this.#openTasksByEvent.keys()]
  }

  /** Offers of `next.kind` whose `record` matches `getEarlierId` for `next`. */
  findShownAgain(next: LocalRecord): readonly OfferedText[] {
    const derived = this.#derivedByKind.get(next.kind)
    if (!derived || derived.size === 0) return []
    const check = isShownAgain(next)
    const normalized = getTexts(next).map(([name, value]) => {
      const normal = toNormal(name, value)
      return [name, name === "time" ? normal : toOrdered(normal)] as const
    })
    const candidates: OfferedText[] = []
    if (normalized.length <= 5 && derived.size > 1 << normalized.length) {
      const total = 1 << normalized.length
      for (let mask = 0; mask < total; mask += 1) {
        const subset: (readonly [string, Json])[] = []
        for (let bit = 0; bit < normalized.length; bit += 1) {
          if ((mask & (1 << bit)) !== 0) subset.push(normalized[bit]!)
        }
        const id = getDerivedId(
          "earlier",
          next.kind,
          next.record,
          JSON.stringify(subset),
        )
        const one = derived.get(id)
        if (one && check(one)) candidates.push(one)
      }
    } else {
      for (const one of derived.values()) {
        if (check(one)) candidates.push(one)
      }
    }
    if (candidates.length > 1) {
      candidates.sort(
        (a, b) =>
          (this.#order.get(keyOf(a)) ?? 0) - (this.#order.get(keyOf(b)) ?? 0),
      )
    }
    // Not one that waits for the account: it is about its own item.
    return candidates.filter(({ restored }) => !restored)
  }

  #index(key: string, offer: OfferedText): void {
    if (!offer.closed) {
      const event = getEventOf(offer.kind, offer.fields)
      if (event !== null) {
        let keys = this.#openTasksByEvent.get(event)
        if (!keys) {
          keys = new Set()
          this.#openTasksByEvent.set(event, keys)
        }
        keys.add(key)
      }
    }
    if (isDerivedIdFormat(offer.record)) {
      let ofKind = this.#derivedByKind.get(offer.kind)
      if (!ofKind) {
        ofKind = new Map()
        this.#derivedByKind.set(offer.kind, ofKind)
      }
      ofKind.set(offer.record, offer)
    }
  }

  #unindex(key: string, offer: OfferedText): void {
    if (!offer.closed) {
      const event = getEventOf(offer.kind, offer.fields)
      if (event !== null) {
        const keys = this.#openTasksByEvent.get(event)
        if (keys) {
          keys.delete(key)
          if (keys.size === 0) this.#openTasksByEvent.delete(event)
        }
      }
    }
    if (isDerivedIdFormat(offer.record)) {
      const ofKind = this.#derivedByKind.get(offer.kind)
      if (ofKind) {
        ofKind.delete(offer.record)
        if (ofKind.size === 0) this.#derivedByKind.delete(offer.kind)
      }
    }
  }
}

/**
 * The line of an earlier text. A line that waits for the account is touched only for its
 * own item: when the line of this text waits already, it goes on, and the text gets one
 * more. So it does when the line would close at once (`isTaken`).
 */
export function getFreeId(
  item: LocalRecord,
  offers: readonly OfferedText[] | OfferLookup,
  isTaken: (line: LocalRecord) => boolean = () => false,
): string {
  const line = { ...item, record: getEarlierId(item) }
  const isWaiting =
    "get" in offers
      ? offers.get(line)?.restored === true
      : offers.some((one) => one.restored && keyOf(one) === keyOf(line))
  return isWaiting || isTaken(line)
    ? getFreeId(line, offers, isTaken)
    : line.record
}

type Lines = {
  readonly offerIndex?: OfferIndex
  offer: (offer: OfferedText) => void
  dropOffer: (offer: RecordRef) => void
}

type NewLine = {
  /** Every line of this device (optional when `lines.offerIndex` is provided). */
  readonly offers?: readonly OfferedText[]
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
  {
    offers: rawOffers,
    next: newer,
    joined = [],
    held = [],
    isLost,
    now,
  }: NewLine,
): void {
  const offers = lines.offerIndex ?? new OfferIndex(rawOffers ?? [])
  const isOf = (item: RecordRef) => (one: RecordRef) =>
    keyOf(one) === keyOf(item)
  const present = offers.get(newer)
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
  const again = offers.findShownAgain(next)
  // Nobody names here the tasks of a line under the id of an earlier text, nor those of
  // the line of this item when it was waiting. What the student closed stays so.
  const waiting = [
    ...(present?.restored ? [present] : []),
    ...again.filter(({ closed }) => !closed),
  ].flatMap(({ tasks }) => tasks)

  let movedToOffer: OfferedText | null = null
  let others: OfferLookup = offers
  if (present && isOtherText(present, next.fields)) {
    const record = isShut(present)
      ? getEarlierId(present)
      : getFreeId(present, offers)
    const there = offers.get({ kind: present.kind, record })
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
      movedToOffer = moved
      const movedKey = keyOf(moved)
      others = {
        get: (ref) => (keyOf(ref) === movedKey ? moved : offers.get(ref)),
      }
    }
  }

  const heldToOffer: OfferedText[] = []
  for (const item of held.filter(isOf(next))) {
    const record = getFreeId(item, others)
    const isThere = others.get({ kind: item.kind, record }) !== undefined
    if (isThere || !isOtherText(item, next.fields)) continue
    const { deletedHere } = next
    const { kind } = item
    const fields = keepFamily(item)
    const line = { kind, record, fields, tasks: [], deletedHere }
    heldToOffer.push({
      ...line,
      offeredAt: now,
      closed: false,
      restored: false,
    })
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

  for (const offer of [...joined, ...again]) lines.dropOffer(offer)
  if (movedToOffer) lines.offer(movedToOffer)
  for (const one of heldToOffer) lines.offer(one)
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
