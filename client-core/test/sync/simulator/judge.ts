import type {
  AnyChange,
  Fields,
  LocalRecord,
  OfferedText,
} from "../../../src/sync/contract"
import { isKnownKind, KINDS } from "../../../src/sync/contract"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"

// The judge knows what each student did and saw, and nothing of the messages. It
// accepts the losses that D02 lists, each one by name, and no other.

/** Each exception, with the case of D02 or D04 that allows it. */
export const EXCEPTIONS = {
  clock:
    "D02, 2: the earlier change stays when a clock was changed between typing and sending",
  delay:
    "D02, 2: the earlier change stays when the two are closer than the delay of the network",
  restore:
    "D02, 3: after a restore of the server, devices that hold different values: the first one to sync decides",
  wrongOrder:
    "D02, 3: restored a second time from a newer backup, after the devices synced: the value of that backup stays",
  unheard:
    "D02, 9: a phone removed its data before it heard of a restore, and nobody else held the change",
  restoredItem:
    "D02, items that come back: deleted after the backup that the server was restored from",
  lostDevice:
    "D02, 4: not sent yet when the device was lost, or when its data was erased or damaged",
  joined:
    "D02, 5, 11 and D04: not sent, or still offered, when the device joined another account or took the data of the account",
  lateDevice:
    "D02, 6: a text of the account thrown away by a deletion more than 30 days ago",
  signedOut:
    "D02, items that come back, and D04: deleted while signed out, so the item comes back as the account has it",
  notSentYet:
    "D04: the device is still signed out with its data, and will send the change when it returns",
  removed: "D04: the student was told, then removed the data of the device",
  refused:
    "Edge case 72: what the account refuses stays on its device, where it replaces an earlier text that was not sent, and the rest continues, tasks of a refused event included",
  duplicate:
    "D05: the student removed one of the two copies of a calendar, and the other one stays",
  forgotten:
    "D02, 2 (a): a change whose answer was lost goes again after the server forgot its id (180 days), and replaces one that had seen it",
  damaged:
    "D02, 8: a device whose tables were emptied deletes an event before its repair, and its tasks were not on that screen",
  secondLink:
    "D02, 7: a calendar that the server lost was added again on two devices with two links, and the first to arrive stays",
} as const
export type Exception = keyof typeof EXCEPTIONS

export class Violation extends Error {
  readonly rule: string
  constructor(rule: string, message: string) {
    super(`${rule}: ${message}`)
    this.name = "Violation"
    this.rule = rule
  }
}

export type Dump = ReadonlyMap<string, LocalRecord>

/** One value written by a student in one field. */
type Write = {
  what: string
  /** Its item: a calendar deleted and added again is another one. */
  key: string
  at: number
  value: string
  previous: string | null
  device: number
  account: number | null
  /** Put back, not typed: it fills what is empty and wins over nothing. */
  isFill: boolean
  /** An earlier one of the same device, that it never sent. */
  replaced: Write | null
  /** A clock was changed before it was sent. */
  isUncertain: boolean
  /** Sent with the right time. After a restore it is sent again, with another. */
  isClockChanged: boolean
  /** The account had it. */
  isSent: boolean
  /** A device waited for its answer when the server forgot its id. */
  isIdForgotten: boolean
  /** The server compared it with the value it had. */
  isCompared: boolean
  /** A restore of the server took it: given back, it wins over nothing. */
  isTakenAway: boolean
  /** When the account took it, each time that a device sent it as an edit. */
  acceptedAt: readonly number[]
  /** Why another value had won over it already, before a restore of the server. */
  hadLost: Exception | null
  /**
   * The older values that only a device held, never sent, when a restore took this
   * one from the account, or the later one that had replaced it.
   */
  metNeverSent: readonly Write[]
  excuse: Exception | null
}
/** One item that a student deleted. */
type Deletion = {
  item: string
  key: string
  at: number
  device: number
  account: number
  /** What the screen of that device showed. */
  shown: Fields
  /** Tasks of this event that a damaged device had lost. */
  missing: ReadonlySet<string>
  /** What the same student typed in it, and the account does not have. */
  own: readonly Write[]
  excuse: Exception | null
}
/** What a device did that the account may not have. */
type Pending = {
  writes: Map<string, Write>
  deletions: Set<Deletion>
  /** The fields that joining sends for this device: nobody typed them there. */
  fills: Set<string>
}

/** The values of the fields that were sent, and the items that were deleted. */
type Sent = ReadonlyMap<string, string>

/** A device after a restore, and the fields that it sends again. */
export type Giver = {
  readonly dump: Dump
  /** All of them when it had gone further than the backup. */
  readonly fields: ReadonlySet<string> | "all"
}

type Holding = {
  readonly dump: Dump
  readonly offers: readonly OfferedText[]
}
/** A device that is signed in at the end. */
export type Witness = Holding & {
  readonly id: number
  /** It learns nothing about what was deleted before. */
  readonly joinedAt: number
  /** What is typed in them waits behind a creation that was refused. */
  readonly refusedItems: ReadonlySet<string>
}

const emptyPending = (): Pending => ({
  writes: new Map(),
  deletions: new Set(),
  fills: new Set(),
})
/** What goes with a copy of a device, or with its backup. */
type Remembered = Pending & {
  readonly isDamaged: boolean
  /** The last restore that it had compared its data with. */
  readonly heard: Restored | undefined
}

const copyOf = ({ writes, deletions, fills }: Pending): Pending => ({
  fills: new Set(fills),
  writes: new Map(writes),
  deletions: new Set(deletions),
})

const DAY = 24 * 60 * 60 * 1000
const NOTHING = "null"
/** The calendar behind a subscription, judged like a field that was typed. */
const LINK = "link"
/** A field never set and a field cleared look the same to a student. */
const encode = (value: Fields[string] | undefined) =>
  JSON.stringify(value ?? null).normalize("NFC")
const fieldOf = ({ what }: { what: string }) =>
  what.slice(what.lastIndexOf(".") + 1)
const kindOf = (name: string) => name.slice(0, name.indexOf("/"))
const eventOf = (fields: Fields) => {
  const { personalEvent } = (fields.owner ?? {}) as { personalEvent?: string }
  return personalEvent === undefined ? null : `personalEvent/${personalEvent}`
}
const isLink = (write: { what: string }) => fieldOf(write) === LINK
const linkOf = ({ calendar }: LocalRecord) => calendar?.token ?? null
/** A text that no account accepts, for the action `tooLong`. */
const REFUSED = "too long "
export const makeRefused = (id: number) => `${REFUSED}${id} `.padEnd(1001, "x")
const isRefused = (value: string) => value.startsWith(`"${REFUSED}`)

/** The account when the server was backed up. */
type BackUp = {
  readonly at: number
  readonly live: Dump
  readonly dead: ReadonlySet<string>
  readonly reached: ReadonlySet<string>
}
/** A device with the data of an account, signed in or not. */
export type Holder = {
  readonly id: number
  readonly dump: Dump
  /** It compared its data with the account since the restore before. */
  readonly hasSynced: boolean
}
type Restored = {
  readonly at: number
  readonly backUp: BackUp
  /** What the account held until then. */
  readonly before: Dump
  readonly holders: readonly Holder[]
}

type Copy = {
  readonly id: number
  readonly at: number
  readonly dump: Dump
  readonly heard: Restored | undefined
}

type Side = {
  /** Every item that the account ever had. */
  known: Set<string>
  /** A person agreed that these items may be in this account. */
  allowed: Set<string>
  /** Lost with a reason, before they reached the account. */
  givenUp: Set<string>
  dead: Set<string>
  backUps: BackUp[]
  restores: Restored[]
  /** The devices that began as a copy of another one. */
  copies: Copy[]
  live: Dump
  /** The last fields of each deleted item. */
  last: Map<string, Fields>
  /** Every item that was live once, by its key, but for what a restore took. */
  reached: Set<string>
  /** The texts of the offers that a student took: every device has the item. */
  givenBack: string
  /** The offers of the devices at the end, in whatever account they are now. */
  offeredOut: string
}

/** The deleted task that this one was made from, null when there is none. */
function findOriginalTask(
  known: ReadonlySet<string>,
  key: string,
): string | null {
  const head = "task/"
  const found = [...known].find((name) => {
    const record = name.slice(head.length)
    return (
      name.startsWith(head) &&
      key === `${head}${getRestoredId({ kind: "task", record })}`
    )
  })
  return found ?? null
}

export class Judge {
  /** How often each exception saved a script. */
  readonly used = new Map<Exception, number>()
  /** The longest time that a request needed in this script. */
  slowest = 200
  readonly #now: () => number
  readonly #addressOf: (token: string) => string
  readonly #writes = new Map<string, Write[]>()
  readonly #deletions: Deletion[] = []
  readonly #pending = new Map<number, Pending>()
  /** The events of a task: that of a restored one is restored too. */
  readonly #owners = new Map<string, ReadonlySet<string>>()
  readonly #names = new Map<string, string>()
  readonly #restored = new Set<number>()
  /** The calendar that stayed, for one that was already in the account. */
  readonly #merged = new Map<string, string>()
  /** The offers that the student took on each device. */
  readonly #taken = new Map<number, readonly OfferedText[]>()
  /** The devices whose items were erased, until they have them all again. */
  readonly #damaged = new Set<number>()
  /** The device that a copy was made from. */
  readonly #copies = new Map<number, number>()
  /** The devices at the end, signed in to the account that is judged. */
  #witnesses: readonly Witness[] = []
  readonly #sides = [0, 1].map((): Side => ({
    known: new Set(),
    allowed: new Set(),
    givenUp: new Set(),
    dead: new Set(),
    backUps: [],
    restores: [],
    copies: [],
    live: new Map(),
    last: new Map(),
    reached: new Set(),
    givenBack: "",
    offeredOut: "",
  }))

  constructor(now: () => number, addressOf: (token: string) => string) {
    this.#now = now
    this.#addressOf = addressOf
  }

  // --- Names -----------------------------------------------------------------

  /**
   * Two imports of one school link are the same calendar for a student. One that
   * the server lost keeps its name.
   */
  #nameOf(key: string, { kind, calendar }: LocalRecord): string {
    if (kind !== "calendar") return key
    return calendar
      ? `calendar/${this.#addressOf(calendar.token)}`
      : (this.#names.get(key) ?? key)
  }

  #namesOf(dump: Dump): Set<string> {
    return new Set([...dump].map(([key, record]) => this.#nameOf(key, record)))
  }

  #fieldsOf(dump: Dump, name: string): Fields | undefined {
    if (kindOf(name) !== "calendar") return dump.get(name)?.fields
    for (const [key, record] of dump)
      if (this.#nameOf(key, record) === name)
        return { ...record.fields, [LINK]: linkOf(record) }
    return undefined
  }

  #valueIn(dump: Dump, what: string): string {
    const dot = what.lastIndexOf(".")
    const fields = this.#fieldsOf(dump, what.slice(0, dot))
    return encode(fields?.[what.slice(dot + 1)])
  }

  /** Cleared is a value. An item that was erased has none. */
  #holds(dump: Dump, { what, value }: Write): boolean {
    const dot = what.lastIndexOf(".")
    const fields = this.#fieldsOf(dump, what.slice(0, dot)) ?? {}
    return what.slice(dot + 1) in fields && this.#valueIn(dump, what) === value
  }

  #side(account: number): Side {
    const side = this.#sides[account]
    if (!side) throw new Error(`No account ${account}`)
    return side
  }

  #pendingOf(device: number): Pending {
    const pending = this.#pending.get(device) ?? emptyPending()
    this.#pending.set(device, pending)
    return pending
  }

  #excuse(writes: Iterable<Write>, reason: Exception): void {
    const isWaiting = (write: Write) =>
      [...this.#pending.values()].some(
        (pending) => pending.writes.get(write.what) === write,
      )
    for (const write of writes) {
      write.excuse ??= reason
      let { replaced } = write
      while (replaced && !isWaiting(replaced)) {
        replaced.excuse ??= reason
        ;({ replaced } = replaced)
      }
    }
  }

  #excuseDeletion(deletion: Deletion, reason: Exception): void {
    deletion.excuse ??= reason
    this.#excuse(deletion.own, reason)
  }

  #ownersOf = (key: string): ReadonlySet<string> =>
    this.#owners.get(key) ?? new Set()

  #see(dump: Dump): void {
    for (const [key, record] of dump) {
      this.#names.set(key, this.#nameOf(key, record))
      const event = eventOf(record.fields)
      if (event && !this.#ownersOf(key).has(event))
        this.#owners.set(key, new Set([...this.#ownersOf(key), event]))
    }
  }

  // --- What the students do --------------------------------------------------

  /** Whatever changed on the screen of a device by the hand of the student. */
  typed(
    device: number,
    account: number | null,
    before: Dump,
    after: Dump,
    { isSignedIn = true, isFill = false } = {},
  ): void {
    this.#see(after)
    const pending = this.#pendingOf(device)
    for (const [key, record] of after) {
      const old = before.get(key)
      const name = this.#nameOf(key, record)
      if (!old && account !== null) {
        this.#side(account).allowed.add(name)
        this.#side(account).known.add(name)
      }
      // The link of a new calendar says nothing: only one added again does.
      const isLinked = old !== undefined && linkOf(old) !== linkOf(record)
      const [now, then] = [record, old].map((one) => ({
        ...one?.fields,
        ...(isLinked && one && { [LINK]: linkOf(one) }),
      })) as [Fields, Fields]
      const names = new Set([...Object.keys(now), ...Object.keys(then)])
      for (const field of names) {
        const value = encode(now[field])
        const previous = old ? encode(then[field]) : null
        // Adding a calendar again shows it, also when it was shown here.
        const isSaid = isLinked && field === "visible"
        if (previous === value && !isSaid) continue
        if (!old && value === NOTHING) continue
        const what = `${name}.${field}`
        const replaced = pending.writes.get(what) ?? null
        const under = replaced ?? this.#findTakenAway(what, previous)
        const write: Write = {
          what,
          key,
          at: this.#now(),
          value,
          previous,
          device,
          account,
          // The school names a calendar. One that the account has keeps its name.
          isFill: isFill || (!old && record.kind === "calendar"),
          replaced,
          // The creation goes first, with its own time, and this edit saw it.
          isUncertain:
            under !== null && under.previous === null && under.isUncertain,
          isClockChanged: false,
          isSent: false,
          isIdForgotten: false,
          isCompared: false,
          isTakenAway: false,
          acceptedAt: [],
          hadLost: null,
          metNeverSent: [],
          excuse: isRefused(value) ? "refused" : null,
        }
        if (isRefused(value)) {
          if (replaced) this.#excuse([replaced], "refused")
          this.#excuse(this.#onlyShownBefore(write), "refused")
        }
        this.#writes.set(what, [...(this.#writes.get(what) ?? []), write])
        pending.fills.delete(what)
        if (account !== null) pending.writes.set(what, write)
      }
    }
    if (account === null) return
    for (const [key, record] of before)
      if (!after.has(key)) {
        const item = this.#nameOf(key, record)
        const own = [...pending.writes.values()].filter(({ what }) =>
          what.startsWith(`${item}.`),
        )
        for (const { what } of own) pending.writes.delete(what)
        const deletion: Deletion = {
          item,
          key,
          at: this.#now(),
          device,
          account,
          shown: record.fields,
          missing: this.#damaged.has(device)
            ? this.#tasksMissing(account, key, before)
            : new Set(),
          own,
          excuse: isSignedIn ? null : "signedOut",
        }
        this.#deletions.push(deletion)
        if (isSignedIn) pending.deletions.add(deletion)
        else {
          // It could have given back what a restore took.
          const taken = this.#onlyShownUntil(deletion)
          this.#excuse([...own, ...taken], "signedOut")
        }
      }
  }

  /** The items were erased, and what the device remembers was not. */
  damaged(device: number): void {
    this.#damaged.add(device)
  }

  #tasksMissing(account: number, event: string, shown: Dump): Set<string> {
    const { live } = this.#side(account)
    return new Set(
      [...live]
        .filter(
          ([key, { fields }]) => eventOf(fields) === event && !shown.has(key),
        )
        .map(([key]) => key),
    )
  }

  gaveBack(device: number, account: number | null, offer: OfferedText): void {
    if (account !== null) this.#side(account).givenBack += JSON.stringify(offer)
    this.stillOffers([offer])
    this.#taken.set(device, [...(this.#taken.get(device) ?? []), offer])
  }

  /** They may be about another account: the offers follow the data (D02). */
  stillOffers(offers: readonly OfferedText[]): void {
    for (const side of this.#sides) side.offeredOut += JSON.stringify(offers)
  }

  /**
   * A text that is offered back may be only there: typed on this device, and in
   * no account. It stays, word for word, until the student ends the line, its
   * item comes back with it, or 30 days pass. A newer text of the same item does
   * not take its place.
   */
  keepsOffering(
    device: number,
    before: readonly OfferedText[],
    { dump, offers }: Holding,
  ): void {
    const itemsOf = (one: readonly OfferedText[]) =>
      one.flatMap((offer) => [offer, ...offer.tasks])
    const here: readonly Omit<LocalRecord, "record">[] = [
      ...itemsOf(offers),
      ...dump.values(),
    ]
    const open = before.filter(
      ({ closed, offeredAt }) =>
        !closed && this.#now() - Date.parse(offeredAt) <= 30 * DAY,
    )
    for (const { kind, record, fields } of itemsOf(open)) {
      const names: readonly string[] = isKnownKind(kind)
        ? KINDS[kind].offeredBack
        : []
      for (const name of names) {
        const value = encode(fields[name])
        const isKept = here.some(
          (one) => one.kind === kind && encode(one.fields[name]) === value,
        )
        if (value !== NOTHING && !isKept)
          throw new Violation(
            "OFFER",
            `device ${device} offered ${value} for ${kind}/${record}, and does not any more`,
          )
      }
    }
  }

  /** `waiting`: the fields that this device has not finished sending. */
  clockChanged(device: number, dump: Dump, waiting: ReadonlySet<string>): void {
    for (const waiting of this.#pendingOf(device).writes.values()) {
      waiting.isUncertain = true
      // Those that it replaced before it was sent never travel alone.
      let { replaced } = waiting
      while (replaced && !replaced.isSent) {
        replaced.isUncertain = true
        ;({ replaced } = replaced)
      }
    }
    const origins = this.#originsOf(device)
    for (const write of [...this.#writes.values()].flat()) {
      if (!origins.has(write.device)) continue
      write.isClockChanged = true
      // The account may have the value by an earlier request, which read it from
      // the screen. The edit itself still goes, with the new clock.
      if (
        waiting.has(`${write.key}.${fieldOf(write)}`) &&
        this.#valueIn(dump, write.what) === write.value
      )
        write.isUncertain = true
      // Given back by one device, and a copy of it may still send it.
      if (this.#isForgotten(write) || write.isTakenAway)
        write.isUncertain = true
    }
  }

  /** The device, and those whose copy it is: it sends their edits too. */
  #originsOf(device: number): ReadonlySet<number> {
    const origins = new Set<number>()
    for (let one: number | undefined = device; one !== undefined;) {
      origins.add(one)
      one = this.#copies.get(one)
    }
    return origins
  }

  /** The account had it, and a restore of the server took it away. */
  #isForgotten = ({ account, what, value, isSent }: Write) =>
    isSent &&
    account !== null &&
    this.#restored.has(account) &&
    // A value typed twice does not say which one the account has.
    (this.#valueIn(this.#side(account).live, what) !== value ||
      this.#isTypedAgain({ what, value }))

  #isTypedAgain = ({ what, value }: Pick<Write, "what" | "value">) =>
    (this.#writes.get(what) ?? []).filter((one) => one.value === value).length >
    1

  /** The creation that a device still shows and sends again after a restore. */
  #findTakenAway(what: string, shown: string | null): Write | null {
    const found = (this.#writes.get(what) ?? []).findLast(
      (one) => one.value === shown,
    )
    return found && this.#isForgotten(found) ? found : null
  }

  /** What a restore took from the account, and this edit from its screen. */
  #onlyShownBefore({ what, previous }: Write): readonly Write[] {
    const found: Write[] = []
    let shown = previous
    for (const one of (this.#writes.get(what) ?? []).toReversed()) {
      if (one.value !== shown) continue
      const isForgotten = this.#isForgotten(one)
      if (one.isSent && !isForgotten) break
      if (isForgotten) found.push(one)
      shown = one.previous
    }
    return found
  }

  /** What a restore took, and this deletion from the only screen that had it. */
  #onlyShownUntil({ key, shown, own }: Deletion): readonly Write[] {
    return [
      ...own.flatMap((write) => this.#onlyShownBefore(write)),
      ...[...this.#writes.values()]
        .flat()
        .filter(
          (write) =>
            write.key === key &&
            write.isTakenAway &&
            this.#isForgotten(write) &&
            encode(shown[fieldOf(write)]) === write.value,
        ),
    ]
  }

  /**
   * The server no longer knows the ids of the changes: 180 days went by. These
   * fields wait on a device, for an answer or for a request.
   */
  forgot(waiting: ReadonlySet<string>): void {
    for (const write of [...this.#writes.values()].flat())
      if (
        waiting.has(
          `${write.key}${write.what.slice(write.what.lastIndexOf("."))}`,
        )
      )
        write.isIdForgotten = true
  }

  /** What was typed in a merged calendar went to the one that stayed. */
  #itemOf(key: string): string {
    const into = this.#merged.get(key)
    return into === undefined ? key : this.#itemOf(into)
  }

  #seeMerges({ dead }: Side, before: Dump, after: Dump): void {
    for (const [key, record] of before) {
      if (after.has(key) || record.kind !== "calendar" || dead.has(key))
        continue
      const name = this.#nameOf(key, record)
      for (const [other, one] of after)
        if (this.#nameOf(other, one) === name && this.#itemOf(other) !== key)
          this.#merged.set(key, other)
    }
  }

  // --- What the engine does --------------------------------------------------

  /**
   * A device held a download of before a restore, where the item was deleted
   * already, so it takes its own deletion for done. The restore brings the item
   * back, for this deletion as for the one that the account had.
   */
  droppedBefore(device: number, items: ReadonlySet<string>): void {
    for (const deletion of this.#pendingOf(device).deletions)
      if (
        items.has(deletion.key) &&
        !this.#side(deletion.account).dead.has(deletion.key)
      )
        this.#excuseDeletion(deletion, "restoredItem")
  }

  #isCleared = (what: string) =>
    (this.#writes.get(what) ?? []).some(({ value }) => value === NOTHING)

  /** Until the account has it, no download takes an own change off the screen. */
  received(
    device: number,
    account: number | null,
    before: Dump,
    after: Dump,
  ): void {
    this.#see(after)
    if (account === null) return
    const { writes, deletions, fills } = this.#pendingOf(device)
    const side = this.#side(account)
    this.#seeMerges(side, before, after)
    if ([...side.live.keys()].every((key) => after.has(key)))
      this.#damaged.delete(device)
    for (const [what, write] of writes) {
      const [was, is] = [before, after].map((dump) => this.#valueIn(dump, what))
      const isItemHere =
        this.#fieldsOf(after, what.slice(0, what.lastIndexOf("."))) !==
        undefined
      // Deleted elsewhere, and a restore took that deletion since.
      const isForgottenDeletion = this.#deletions.some(
        ({ key, excuse }) => key === write.key && excuse === "restoredItem",
      )
      if (
        isForgottenDeletion &&
        before.has(write.key) &&
        !after.has(write.key)
      ) {
        write.excuse ??= "restoredItem"
        writes.delete(what)
        continue
      }
      // Its item was deleted: `#checkOffers` looks at the text.
      if (side.dead.has(write.key) && !after.has(write.key)) {
        writes.delete(what)
        continue
      }
      if (is === was || !isItemHere || was !== write.value || is === undefined)
        continue
      // The account has a calendar already, and the server ignored this link.
      if (isLink(write) && write.isCompared) {
        writes.delete(what)
        continue
      }
      const isReplaced = (this.#writes.get(what) ?? []).some(
        (other) =>
          other.value === is &&
          (other.isUncertain ||
            (other.isIdForgotten && other.isClockChanged) ||
            write.at - other.at <= this.slowest),
      )
      const isFill = write.isFill || fills.has(what)
      if (isFill && is === NOTHING && !this.#isCleared(what) && !write.excuse)
        throw new Violation(
          "VALUE",
          `device ${device} gave ${write.value} for ${what}, and it comes back empty: nobody cleared it`,
        )
      if (isReplaced || write.isUncertain || isFill || write.excuse) {
        writes.delete(what)
        continue
      }
      throw new Violation(
        "OWN EDIT",
        `device ${device} typed ${write.value} in ${what}, not in the account yet, and now shows ${is}`,
      )
    }
    for (const deletion of deletions)
      if (
        !before.has(deletion.key) &&
        after.has(deletion.key) &&
        deletion.excuse === null
      )
        throw new Violation(
          "OWN DELETION",
          `device ${device} deleted ${deletion.key}, and a download brought it back`,
        )
  }

  /** The task of an event that a student restored comes back by itself. */
  #isFollowing(
    { known, allowed }: Side,
    key: string,
    { kind, fields }: LocalRecord,
  ): boolean {
    const event = eventOf(fields)
    if (kind !== "task" || !event || !allowed.has(event)) return false
    if (findOriginalTask(known, key) === null) return false
    allowed.add(key)
    return true
  }

  /** The account after a request, and the changes that it settled. */
  served(
    account: number,
    dump: Dump,
    {
      device,
      sent,
    }: {
      device: number | null
      sent: Sent
    },
  ): void {
    this.#see(dump)
    const side = this.#side(account)
    for (const [key, record] of dump) {
      const name = this.#nameOf(key, record)
      side.known.add(name)
      side.reached.add(key)
      if (side.dead.has(key))
        throw new Violation("DELETED", `${key} was deleted and is live again`)
      if (!side.allowed.has(name) && !this.#isFollowing(side, key, record))
        throw new Violation(
          "OTHER ACCOUNT",
          `${key} is in account ${account} without permission`,
        )
    }
    for (const [key, { fields }] of side.live)
      if (!dump.has(key)) {
        side.dead.add(key)
        side.last.set(key, fields)
      }
    const own = device === null ? emptyPending() : this.#pendingOf(device)
    const settled = [...own.writes.values()].filter(
      (write) =>
        write.account === account && sent.get(write.what) === write.value,
    )
    for (const write of settled)
      write.isCompared ||= dump.has(write.key) || isLink(write)
    const accepted = new Set(
      settled.filter(
        (write) => this.#valueIn(dump, write.what) === write.value,
      ),
    )
    for (const write of accepted) {
      write.isSent = true
      write.acceptedAt = [...write.acceptedAt, this.#now()]
    }
    for (const { writes, deletions } of this.#pending.values()) {
      // Also on a copy of the device.
      for (const [what, write] of writes)
        if (accepted.has(write)) writes.delete(what)
      for (const deletion of deletions) {
        // After a restore the account may not know the item: a marker is left.
        if (
          deletion.account === account &&
          sent.has(deletion.key) &&
          !dump.has(deletion.key)
        )
          side.dead.add(deletion.key)
        if (
          deletion.account === account &&
          (side.dead.has(deletion.key) ||
            // A task goes with its event, without a deletion of its own.
            (!dump.has(deletion.key) &&
              [deletion.key, ...this.#ownersOf(deletion.key)].some((key) =>
                sent.has(key),
              )))
        )
          deletions.delete(deletion)
      }
    }
    side.live = dump
  }

  // --- What happens to the devices -------------------------------------------

  /** The items of a device may join this account. */
  allows(account: number, dump: Dump): void {
    for (const name of this.#namesOf(dump))
      this.#side(account).allowed.add(name)
  }

  /** Emptied subjects and marks go up without a question: nobody typed them. */
  allowsEmptied(account: number, dump: Dump): void {
    const isEmptied = ({ kind, fields }: LocalRecord) =>
      (kind === "subject" || kind === "classMark") &&
      Object.entries(fields).every(
        ([name, value]) =>
          ["rawTitle", "class"].includes(name) || value === null || !value,
      )
    this.allows(
      account,
      new Map([...dump].filter(([, record]) => isEmptied(record))),
    )
  }

  /**
   * The data of a device went into an account that it joins. From now on that
   * account may not lose it. Nobody typed it there: it only fills.
   */
  added(device: number, account: number, live: Dump, after: Dump): void {
    this.#see(after)
    const pending = this.#pendingOf(device)
    const side = this.#side(account)
    for (const [key, record] of after) {
      const name = this.#nameOf(key, record)
      side.known.add(name)
      for (const [field, one] of Object.entries(record.fields)) {
        const what = `${name}.${field}`
        const value = encode(one)
        const isTheirs = this.#fieldsOf(live, name)?.[field] !== undefined
        if (isTheirs || value === NOTHING) continue
        const writes = this.#writes.get(what) ?? []
        // The first device to sync decides after a restore (D02, 3): this one
        // joins before another gives back what the restore took.
        for (const other of writes)
          if (
            other.account === account &&
            other.isTakenAway &&
            other.value !== value
          )
            other.excuse ??= "restore"
        if (pending.writes.get(what)?.value === value) continue
        const known = writes.findLast(
          (write) =>
            write.value === value &&
            (write.account === null || write.account === account),
        )
        const write: Write = known ?? {
          what,
          key,
          at: this.#now(),
          value,
          previous: null,
          device,
          account,
          isFill: true,
          replaced: null,
          isUncertain: false,
          isClockChanged: false,
          isSent: false,
          isIdForgotten: false,
          isCompared: false,
          isTakenAway: false,
          acceptedAt: [],
          hadLost: null,
          metNeverSent: [],
          excuse: null,
        }
        if (!known) this.#writes.set(what, [...writes, write])
        if (write.account === null) {
          write.account = account
          write.isFill = true
        }
        pending.writes.set(what, write)
        pending.fills.add(what)
      }
    }
  }

  /**
   * The same student starts an account again that a restore erased, or joins the
   * one that another device started. The account keeps the values it has.
   */
  startedAgain(
    device: number,
    account: number,
    before: Dump,
    after: Dump,
  ): void {
    const { writes, deletions } = this.#pendingOf(device)
    const { dead, live, givenUp } = this.#side(account)
    for (const [what, write] of writes) {
      if (this.#valueIn(after, what) === write.value) {
        this.#onlyFills(write)
        // The account has it already: nothing waits.
        if (this.#holds(live, write)) writes.delete(what)
        continue
      }
      writes.delete(what)
      if (!dead.has(write.key)) this.#excuse([write], "joined")
    }
    for (const deletion of deletions)
      this.#excuseDeletion(deletion, "restoredItem")
    deletions.clear()
    // Typed twice, it met the event of the account: `joining.ts` checks that.
    const kept = this.#namesOf(after)
    for (const name of this.#namesOf(before))
      if (!kept.has(name)) givenUp.add(name)
  }

  /** Its student had replaced the ones before, and they never travel alone. */
  #onlyFills(write: Write): void {
    write.isFill = true
    const waiting = new Set(
      [...this.#pending.values()].flatMap((one) => [...one.writes.values()]),
    )
    let { replaced } = write
    while (replaced && !replaced.isSent && !waiting.has(replaced)) {
      replaced.isFill = true
      ;({ replaced } = replaced)
    }
  }

  /** `hasSynced`: it knows the present course of its account. */
  remember(
    device: number,
    account: number | null,
    hasSynced: boolean,
  ): Remembered {
    return {
      ...copyOf(this.#pendingOf(device)),
      isDamaged: this.#damaged.has(device),
      heard:
        account === null
          ? undefined
          : hasSynced
            ? this.#side(account).restores.at(-1)
            : this.#lastHeard(account, device),
    }
  }

  copied(
    { id: to, account }: { id: number; account: number | null },
    from: number,
    pending: Remembered,
    dump: Dump,
  ): void {
    if (account !== null)
      this.#side(account).copies.push({
        id: to,
        at: this.#now(),
        dump,
        heard: pending.heard,
      })
    this.#copies.set(to, from)
    this.#pending.set(to, copyOf(pending))
    if (pending.isDamaged) this.#damaged.add(to)
    this.returned(dump)
  }

  /** One more device that holds another value than what a restore took. */
  returned(dump: Dump): void {
    for (const write of [...this.#writes.values()].flat())
      if (write.isTakenAway && this.#valueIn(dump, write.what) !== write.value)
        write.excuse ??= "restore"
  }

  /** Texts that a deletion threw away while the account did not have them. */
  #onlyOffered(offers: readonly OfferedText[]): Write[] {
    const text = JSON.stringify(offers)
    return [...this.#writes.values()].flat().filter(
      ({ value, isSent, isTakenAway }) =>
        // A text, or a time. Yes, no and nothing say too little.
        (!isSent || isTakenAway) &&
        /^["{]/u.test(value) &&
        text.includes(value),
    )
  }

  /**
   * This device stops holding the data of the account. What no other device has
   * and what the account never had is lost, for a reason. `told` is what the
   * student read before removing the data. `hasHeard`: the device could ask the
   * server first, or had compared its data with the account since the last
   * restore. Then nothing goes without a word (D02, 9).
   */
  leaves(
    device: number,
    account: number,
    { dump, offers }: Holding,
    others: readonly { id: number; dump: Dump }[],
    reason: Exception,
    said: { told: ReadonlySet<string>; hasHeard: boolean } | null = null,
  ): void {
    const { writes, deletions } = this.#pendingOf(device)
    // Two phones may hold one school link under two ids.
    const told = new Set(
      [...(said?.told ?? [])].map((key) => this.#names.get(key) ?? key),
    )
    const isSaid = ({ what }: Write) =>
      !said || told.has(what.slice(0, what.lastIndexOf(".")))
    /** What a restore took, and only this device could give back. */
    const excuseTaken = (taken: readonly Write[]) => {
      this.#excuse(taken.filter(isSaid), reason)
      const unsaid = taken.filter((one) => !isSaid(one) && !one.excuse)
      if (!said?.hasHeard) return this.#excuse(unsaid, "unheard")
      // Whatever the account lacks was listed, unless it has a later value, or
      // somebody deleted the item since.
      const { live, dead } = this.#side(account)
      const isDead = ({ key, what }: Write) =>
        [key, ...this.#ownersOf(what.slice(0, what.lastIndexOf(".")))].some(
          (one) => dead.has(one),
        )
      const missing = unsaid.find(
        (one) =>
          !this.#holds(live, one) &&
          !isDead(one) &&
          !(this.#writes.get(one.what) ?? []).some(
            (later) => later.at > one.at && this.#holds(live, later),
          ),
      )
      if (missing)
        throw new Violation(
          "SIGN OUT",
          `device ${device} knows of the restore, and says nothing of ${missing.what}, which only it holds`,
        )
    }
    const isListed = (offer: OfferedText) =>
      !said || said.told.has(`${offer.kind}/${offer.record}`)
    const [unsaid] = this.#onlyOffered(offers.filter((one) => !isListed(one)))
    if (unsaid)
      throw new Violation(
        "SIGN OUT",
        `device ${device} says nothing of ${unsaid.what}, which it offers back`,
      )
    this.#excuse(this.#onlyOffered(offers), reason)
    /** It waits on another device, which will send it. */
    const isElsewhere = (write: Write) =>
      others.some(
        (other) => this.#pendingOf(other.id).writes.get(write.what) === write,
      )
    // Yes and no come again: the other device may hold an earlier one.
    const isStillIn = (one: Dump, write: Write) =>
      this.#holds(one, write) && !this.#isTypedAgain(write)
    // The only device that could give back what the server forgot.
    if (this.#restored.has(account))
      excuseTaken(
        [...this.#writes.values()].flat().filter(
          (write) =>
            write.account === account &&
            // What waits is in the list of this device, restore or not.
            writes.get(write.what) !== write &&
            this.#holds(dump, write) &&
            !isElsewhere(write) &&
            !isStillIn(this.#side(account).live, write) &&
            !others.some((other) => isStillIn(other.dump, write)),
        ),
      )
    // What a restore took, and an edit of this device that leaves with it hid.
    if (this.#restored.has(account))
      excuseTaken(
        [...writes.values()]
          .flatMap((write) => this.#onlyShownBefore(write))
          .filter(
            (write) =>
              !isElsewhere(write) &&
              !others.some((other) => isStillIn(other.dump, write)),
          ),
      )
    // The account deleted it, or its event, and it left the screen: nothing waits
    // any more. Its text is in an offer, which `#onlyOffered` looks at.
    const { dead } = this.#side(account)
    const isOver = ({ what, key }: Write) =>
      !dump.has(key) &&
      [key, ...this.#ownersOf(what.slice(0, what.lastIndexOf(".")))].some(
        (one) => dead.has(one),
      )
    const waiting = [...writes.values()].filter(
      (write) => !isElsewhere(write) && !isOver(write),
    )
    const silent = waiting.find((one) => said && !isSaid(one) && !one.excuse)
    if (silent)
      throw new Violation(
        "SIGN OUT",
        `device ${device} says nothing of ${silent.what}, which waits`,
      )
    this.#excuse(waiting, reason)
    for (const deletion of deletions) {
      if (others.some(({ id }) => this.#pendingOf(id).deletions.has(deletion)))
        continue
      this.#excuseDeletion(deletion, reason)
      this.#excuse(this.#onlyShownUntil(deletion), reason)
    }
    const side = this.#side(account)
    const kept = new Set(
      [side.live, ...others.map((other) => other.dump)].flatMap((one) => [
        ...this.#namesOf(one),
      ]),
    )
    for (const name of this.#namesOf(dump))
      if (!kept.has(name)) side.givenUp.add(name)
    this.#pending.delete(device)
  }

  /** Whether the account has all that this device shows, after a last sync. */
  isEverythingSent(device: number, account: number, dump: Dump): boolean {
    const { writes, deletions } = this.#pendingOf(device)
    const { live, dead } = this.#side(account)
    // It had lost already when another device deleted the item.
    const isOver = ({ what, value, key }: Write) =>
      dead.has(this.#itemOf(key)) && this.#valueIn(dump, what) !== value
    return (
      deletions.size === 0 &&
      [...writes].every(
        ([what, write]) =>
          this.#valueIn(dump, what) === this.#valueIn(live, what) ||
          isOver(write),
      )
    )
  }

  toSent = (changes: readonly AnyChange[]): Sent =>
    new Map(
      changes.flatMap((change): [string, string][] => {
        const { kind, record, set = {} } = change
        const key = `${kind}/${record}`
        const name = this.#names.get(key) ?? key
        if (change.delete) return [[key, ""]]
        const sent = change.link ? { ...set, [LINK]: change.link } : set
        return Object.entries(sent).map(([field, value]) => [
          `${name}.${field}`,
          encode(value),
        ])
      }),
    )

  // --- The server ------------------------------------------------------------

  /** A link of a lost calendar gives nothing any more, and wins over nothing. */
  calendarsLost(tokens: ReadonlySet<string>): void {
    const values = new Set([...tokens].map(encode))
    const isLost = (write: Write) => isLink(write) && values.has(write.value)
    for (const write of [...this.#writes.values()].flat())
      if (isLost(write)) write.isFill = true
    for (const { writes } of this.#pending.values())
      for (const [what, write] of writes) if (isLost(write)) writes.delete(what)
  }

  backedUp(): void {
    for (const { live, dead, reached, backUps } of this.#sides)
      backUps.push({
        at: this.#now(),
        live,
        dead: new Set(dead),
        reached: new Set(reached),
      })
  }

  /**
   * `ahead`: the devices that can give back what the server forgot. `back`: 0 for
   * the last backup. `holders`: every device with data of this account.
   * `everybody`: what each device shows, in this account or not.
   */
  serverRestored(
    account: number,
    dump: Dump,
    devices: readonly Dump[],
    ahead: readonly Giver[],
    back: number,
    holders: readonly Holder[],
    everybody: readonly Dump[],
  ): void {
    this.#restored.add(account)
    const side = this.#side(account)
    const backUp = side.backUps.at(-1 - (back % (side.backUps.length || 1)))
    if (!backUp) throw new Error("A restore needs a backup")
    side.restores.push({ at: this.#now(), backUp, before: side.live, holders })
    for (const write of [...this.#writes.values()].flat())
      if (write.account === account && side.live.has(write.key))
        write.hadLost ??= this.#whyLost(
          write,
          this.#valueIn(side.live, write.what),
        )
    const waiting = new Set(
      [...this.#pending.values()].flatMap((one) => [...one.writes.values()]),
    )
    // What is given back only fills: an older edit that still waits, on a device
    // signed out for example, takes its place.
    const isPassed = ({ what, at }: Write) =>
      [...waiting].some((other) => other.what === what && other.at < at)
    // What was lost before this restore, it did not take. A deletion that threw a
    // text away may be taken itself: the item then comes back without that text.
    const wasThere = (write: Write) =>
      side.dead.has(this.#itemOf(write.key)) ||
      [side.live, ...holders.map((one) => one.dump)].some((one) =>
        this.#holds(one, write),
      )
    // Beaten before the restore, and no device holds it: it was lost by then.
    for (const write of [...this.#writes.values()].flat())
      if (
        write.account === account &&
        write.hadLost &&
        !waiting.has(write) &&
        !everybody.some((held) => this.#holds(held, write))
      )
        write.excuse ??= write.hadLost
    // It had lost to a later value, which the restore meets now.
    const lostToLater = (write: Write, writes: readonly Write[]) =>
      write.isCompared &&
      writes.some(
        (one) =>
          one.at > write.at &&
          one.acceptedAt.some((at) => at > (write.acceptedAt.at(-1) ?? 0)) &&
          wasThere(one),
      )
    for (const [what, writes] of this.#writes) {
      let isTaken = false
      let neverSent: readonly Write[] = []
      // The last one first: what it had replaced goes with it.
      for (const write of writes.toReversed()) {
        // Yes, no and nothing come again: the backup may hold an earlier one.
        const isInBackup =
          write.value !== NOTHING &&
          this.#valueIn(dump, what) === write.value &&
          writes.filter(({ value }) => value === write.value).length === 1
        const givers = ahead.filter(
          ({ fields }) =>
            fields === "all" || fields.has(`${write.key}.${fieldOf(write)}`),
        )
        const isKept =
          write.account !== account ||
          waiting.has(write) ||
          isInBackup ||
          // No device gives a link back by itself.
          (!isLink(write) &&
            givers.length > 0 &&
            givers.every(({ dump: one }) => this.#holds(one, write)) &&
            !isPassed(write))
        isTaken ||= !isKept && wasThere(write)
        // With what it had replaced before it was sent, which nobody compared.
        if (!isKept && (isTaken || lostToLater(write, writes)))
          this.#excuse([write], "restore")
        if (write.account === account && write.isSent && !isInBackup)
          write.isTakenAway = true
        // The account had it until now, and the backup does not.
        if (
          write.account === account &&
          this.#holds(side.live, write) &&
          !this.#holds(dump, write)
        )
          neverSent = writes.filter(
            (one) =>
              one.value !== write.value &&
              !one.isSent &&
              everybody.some((held) => this.#holds(held, one)),
          )
        if (write.account === account && !waiting.has(write))
          write.metNeverSent = [
            ...write.metNeverSent,
            ...neverSent.filter(({ at }) => at < write.at),
          ]
      }
    }
    // The account forgets a deletion of after the backup, sent already.
    const isWaiting = (deletion: Deletion) =>
      [...this.#pending.values()].some((one) => one.deletions.has(deletion))
    for (const deletion of this.#deletions)
      if (
        deletion.account === account &&
        !backUp.dead.has(deletion.key) &&
        !isWaiting(deletion)
      ) {
        // The account had it: what happened to its device no longer matters.
        if (side.dead.has(deletion.key)) deletion.excuse = null
        this.#excuseDeletion(deletion, "restoredItem")
      }
    side.dead = new Set(backUp.dead)
    side.reached = new Set(backUp.reached)
    side.live = dump
    for (const write of [...this.#writes.values()].flat())
      if (write.isClockChanged && this.#isForgotten(write))
        write.isUncertain = true
    const held = new Set(
      [dump, ...devices].flatMap((one) => [...this.#namesOf(one)]),
    )
    for (const name of side.known) if (!held.has(name)) side.givenUp.add(name)
  }

  // --- The end ---------------------------------------------------------------

  #use(reason: Exception): void {
    this.used.set(reason, (this.used.get(reason) ?? 0) + 1)
  }

  /** A device that is signed out at the end still holds its own changes. */
  stillOut(device: number, account: number | null, { dump }: Holding): void {
    if (account === null) return
    for (const name of this.#namesOf(dump))
      this.#side(account).givenUp.add(name)
    const { writes, deletions } = this.#pendingOf(device)
    this.#excuse(
      [...writes.values()].flatMap((write) => [
        write,
        ...this.#onlyShownBefore(write),
      ]),
      "notSentYet",
    )
    // A restore took it from the account, and this device still shows it.
    for (const write of [...this.#writes.values()].flat())
      if (
        write.account === account &&
        this.#valueIn(dump, write.what) === write.value &&
        this.#isForgotten(write)
      )
        this.#excuse([write], "notSentYet")
    for (const deletion of deletions) {
      this.#excuseDeletion(deletion, "notSentYet")
      this.#excuse(this.#onlyShownUntil(deletion), "notSentYet")
    }
  }

  finish(account: number, devices: readonly Witness[]): void {
    const side = this.#side(account)
    const { live } = side
    this.#witnesses = devices
    const names = this.#namesOf(live)
    const deleted = this.#deletions.filter((one) => one.account === account)
    for (const { id, refusedItems } of devices)
      this.#excuse(
        [...this.#pendingOf(id).writes.values()].filter(({ key }) =>
          refusedItems.has(key),
        ),
        "refused",
      )

    for (const [key, { fields }] of live) {
      const event = eventOf(fields)
      if (event && !live.has(event)) {
        // One refused item stays on its device, and the rest continues.
        const isRefusedEvent = [...this.#writes.values()]
          .flat()
          .some((write) => write.key === event && write.excuse === "refused")
        if (side.reached.has(event) || !isRefusedEvent)
          throw new Violation(
            "NO EVENT",
            `${key} is live, and its event is not`,
          )
        this.#use("refused")
      }
      const kind = kindOf(key)
      const required: readonly string[] = isKnownKind(kind)
        ? KINDS[kind].required
        : []
      for (const field of required)
        if (!(field in fields))
          throw new Violation("PART", `${key} is live without its ${field}`)
    }

    for (const deletion of deleted) {
      if (!live.has(deletion.key)) {
        // Its address may also have been added again since.
        const isCopy = [...this.#writes.values()]
          .flat()
          .some(
            ({ key, at }) =>
              at < deletion.at &&
              key !== deletion.key &&
              live.has(key) &&
              this.#names.get(key) === deletion.item,
          )
        if (isCopy) this.#use("duplicate")
        continue
      }
      if (deletion.excuse === null)
        throw new Violation(
          "DELETED",
          `${deletion.key} was deleted on device ${deletion.device} and is live`,
        )
      this.#use(deletion.excuse)
    }

    const isDeleted = new Set(deleted.map(({ item }) => item))
    for (const name of side.known) {
      const events = [...this.#ownersOf(name)]
      if (names.has(name) || isDeleted.has(name) || side.givenUp.has(name))
        continue
      if (events.some((event) => isDeleted.has(event))) continue
      if (devices.some(({ dump }) => this.#namesOf(dump).has(name))) continue
      throw new Violation(
        "GONE",
        `${name} is gone from account ${account}, and nobody deleted it`,
      )
    }

    for (const [key, record] of live) {
      const name = this.#nameOf(key, record)
      for (const what of this.#writes.keys())
        if (what.startsWith(`${name}.`))
          this.#checkField(account, what, this.#valueIn(live, what))
    }
    this.#checkOffers(account, deleted, devices)
  }

  /** A task that came back by itself has the values of the deleted one. */
  #isOfOriginal({ known }: Side, what: string, value: string): boolean {
    const end = what.lastIndexOf(".")
    const original = findOriginalTask(known, what.slice(0, end))
    return (this.#writes.get(`${original}${what.slice(end)}`) ?? []).some(
      (write) => write.value === value,
    )
  }

  /** The value typed last is there, and a value that was replaced never is. */
  #checkField(account: number, what: string, final: string): void {
    const { live } = this.#side(account)
    // Two subscriptions merged: the one that stays keeps its own calendar.
    const writes = (this.#writes.get(what) ?? []).filter(
      (write) => !isLink(write) || live.has(write.key),
    )
    if (isLink({ what }) && writes.length === 0) return
    // Until a restore, an edit that replaces what it saw needs no clock.
    const counts = (write: Write) =>
      write.account === account &&
      write.excuse === null &&
      !write.isFill &&
      !(write.isUncertain && this.#restored.has(account))
    const sources = writes.filter(({ value }) => value === final)
    if (sources.length === 0) {
      // An address added again after its calendar was deleted starts afresh.
      const { dead } = this.#side(account)
      const isOfDeleted = (write: Write) => {
        const key = this.#itemOf(write.key)
        const isGone =
          dead.has(key) || this.#deletions.some((one) => one.key === key)
        return isGone && !live.has(key)
      }
      if (
        final === NOTHING &&
        !writes.some((write) => counts(write) && !isOfDeleted(write))
      ) {
        const last = writes.findLast(
          (write) =>
            write.account === account && !write.isFill && !isOfDeleted(write),
        )
        // D05: the student adds a calendar again, no device does it alone.
        if (last?.excuse && !isLink(last)) this.#use(last.excuse)
        return
      }
      if (
        writes.every(({ isFill }) => isFill) &&
        this.#isOfOriginal(this.#side(account), what, final)
      )
        return
      throw new Violation(
        "VALUE",
        `${what} ends as ${final}, which nobody typed. ${this.#tell(writes)}`,
      )
    }
    // Yes and no come again: it is enough that one of them explains the end.
    const found = sources
      .toReversed()
      .map((source) => this.#explain(account, what, writes, source, counts))
    const explained = found.find((one) => !(one instanceof Violation))
    if (!explained) throw found[0] as Violation
    for (const reason of explained as Exception[]) this.#use(reason)
  }

  /** The exceptions that let this write be the last one, or what is wrong. */
  #explain(
    account: number,
    what: string,
    writes: readonly Write[],
    source: Write,
    counts: (write: Write) => boolean,
  ): Exception[] | Violation {
    const final = source.value
    const used: Exception[] = []
    // After a restore only the clocks are left to say which one came first.
    const isByClock = source.isUncertain && this.#restored.has(account)
    const cameBack = (write: Write) =>
      this.#deletions.some(
        ({ key, excuse }) => key === write.key && excuse === "restoredItem",
      )
    const isBack = cameBack(source)
    // This one, or a later one that had taken its place.
    const isWrongOrder = ({ at }: Write) =>
      writes.some(
        (one) =>
          one.account === account &&
          !one.isFill &&
          one.at >= at &&
          this.#isWrongOrder(account, what, source, one),
      )
    const isForgotten = (later: Write) =>
      source.isIdForgotten &&
      (source.isClockChanged ||
        later.isClockChanged ||
        later.at - source.at <= this.slowest)
    const isOfRemovedCopy = (later: Write) =>
      this.#isOfRemovedCopy(account, later)
    const replacing = isByClock
      ? null
      : this.#findReplacing(
          writes,
          source,
          (write) => counts(write) && !isOfRemovedCopy(write),
        )
    if (
      replacing &&
      !isForgotten(replacing) &&
      !isWrongOrder(replacing) &&
      !isBack
    )
      return new Violation(
        "REPLACED",
        `${what} ends as ${final}, although device ${replacing.device} had replaced it with ${replacing.value}`,
      )
    for (const later of writes) {
      if (later.at <= source.at || later.value === final) continue
      if (later.account !== account || later.isFill) continue
      if (this.#side(account).dead.has(this.#itemOf(later.key))) continue
      if (later.excuse) used.push(later.excuse)
      else if (isLink(later) && later.device !== source.device)
        used.push("secondLink")
      // The item came back with its values, a calendar in place of another.
      else if (isBack || cameBack(later)) used.push("restoredItem")
      else if (isForgotten(later)) used.push("forgotten")
      else if (later.isUncertain || source.isUncertain) used.push("clock")
      else if (later.at - source.at <= this.slowest) used.push("delay")
      else if (isWrongOrder(later)) used.push("wrongOrder")
      else if (isOfRemovedCopy(later)) used.push("duplicate")
      // The first device to sync decides (D02, 3).
      else if (later.metNeverSent.includes(source)) used.push("restore")
      else
        return new Violation(
          "LAST",
          `${what} ends as ${final}, and device ${later.device} typed ${later.value} later. ${this.#tell(writes)}`,
        )
    }
    return used
  }

  #tell = (writes: readonly Write[]) =>
    `Typed: ${writes
      .map(
        ({ value, device, excuse, isFill }) =>
          `${value} on ${device}${excuse ? ` (${excuse})` : ""}${isFill ? " (put back)" : ""}`,
      )
      .join(", ")}`

  /** The change of a student who saw this value and replaced it. */
  #findReplacing(
    writes: readonly Write[],
    { value, at }: Write,
    counts: (write: Write) => boolean,
  ): Write | null {
    // Never set looks like cleared: it does not say what the student saw.
    if (value === NOTHING) return null
    // Yes and no come again: only a value typed once names its change.
    if (writes.filter((one) => one.value === value).length > 1) return null
    for (const write of writes) {
      if (write.previous !== value || write.at <= at) continue
      if (counts(write)) return write
      const later = this.#findReplacing(writes, write, counts)
      if (later) return later
    }
    return null
  }

  /**
   * The student typed this in one of two copies of a calendar, then removed that
   * same copy with the value on its screen. The deletion of a merged calendar goes
   * no further (`design.md`), so the other copy stays as it is. A value typed in
   * the copy that stays is never excused.
   */
  #isOfRemovedCopy(account: number, { key, what, value, at }: Write): boolean {
    const kept = this.#itemOf(key)
    return (
      kept !== key &&
      this.#side(account).live.has(kept) &&
      this.#deletions.some(
        (one) =>
          one.account === account &&
          one.key === key &&
          one.at > at &&
          encode(one.shown[fieldOf({ what })]) === value,
      )
    )
  }

  /** The last restore that this device compared its data with, if any. */
  #lastHeard(
    account: number,
    device: number,
    before = Number.POSITIVE_INFINITY,
  ): Restored | undefined {
    const { restores, copies } = this.#side(account)
    for (let at = restores.length - 1; at > 0; at -= 1) {
      const { at: time, holders } = restores[at] as Restored
      if (time > before) continue
      if (holders.some((one) => one.id === device && one.hasSynced))
        return restores[at - 1]
    }
    return copies.find(({ id }) => id === device)?.heard
  }

  /**
   * D02, 3. The server was restored from a newer backup than the time before. Each
   * device that held the lost value had compared its data with that older one, so
   * it gave back only what did not change between the two backups. One that had
   * not, or a copy of a phone made before, still gives the lost value back.
   */
  #isWrongOrder(
    account: number,
    what: string,
    source: Write,
    lost: Write,
  ): boolean {
    const { restores, copies } = this.#side(account)
    if (source.value === lost.value) return false
    const holds = ({ dump }: { dump: Dump }) => this.#holds(dump, lost)
    // Yes and no come again: a device that has not heard of the restore before
    // this value was typed holds an earlier one.
    const canKnow = (id: number, first: Restored | undefined) => {
      const next = restores[first ? restores.indexOf(first) + 1 : 0]
      return id === lost.device || !next || lost.at < next.at
    }
    return restores.some((second, index) => {
      const newer = second.backUp
      const heard = [
        ...second.holders
          .filter(holds)
          .map(({ id }) => ({
            id,
            first: this.#lastHeard(account, id, second.at),
          }))
          .filter(({ id, first }) => canKnow(id, first))
          .map(({ first }) => first),
        ...copies
          .filter((one) => one.at > second.at && holds(one))
          .map((one) => one.heard),
      ]
      return (
        heard.length > 0 &&
        // The value that stays is the one of this backup, and of all those after.
        restores
          .slice(index)
          .every(
            ({ backUp }) => this.#valueIn(backUp.live, what) === source.value,
          ) &&
        lost.acceptedAt.some((at) => at > newer.at) &&
        heard.every(
          (first) =>
            first !== undefined &&
            first.backUp.at < newer.at &&
            newer.at < first.at &&
            source.acceptedAt.some(
              (at) => at > first.backUp.at && at <= newer.at,
            ),
        ) &&
        this.#witnesses.every(
          ({ dump }) => this.#valueIn(dump, what) === source.value,
        )
      )
    })
  }

  /** An earlier value had already won when the item was deleted. */
  #whyBeaten(account: number, last: Write): Exception | null {
    const fields = this.#side(account).last.get(last.key)
    return fields ? this.#whyLost(last, encode(fields[fieldOf(last)])) : null
  }

  /** The case of D02, 2 that let an earlier value win over this one. */
  #whyLost(last: Write, value: string): Exception | null {
    if (!last.isCompared || value === last.value) return null
    // The account had a calendar there already, so the server ignored this link.
    if (isLink(last)) return value === NOTHING ? null : "secondLink"
    const winners = (this.#writes.get(last.what) ?? []).filter(
      (one) => one.value === value && one.at < last.at,
    )
    if (winners.some(({ isUncertain }) => isUncertain)) return "clock"
    return winners.some(({ at }) => last.at - at <= this.slowest)
      ? "delay"
      : null
  }

  /** A text that nobody saw before deleting its item is offered back. */
  #checkOffers(
    account: number,
    deleted: readonly Deletion[],
    devices: readonly Witness[],
  ): void {
    const { live, givenBack, offeredOut } = this.#side(account)
    const texts = [...this.#writes].flatMap(([what, writes]) => {
      const dot = what.lastIndexOf(".")
      const [item, field] = [what.slice(0, dot), what.slice(dot + 1)]
      const kind = kindOf(item)
      const offered: readonly string[] = isKnownKind(kind)
        ? KINDS[kind].offeredBack
        : []
      const last = writes.findLast(
        (one) => one.account === account && !one.isFill,
      )
      return offered.includes(field) && last ? [{ item, field, last }] : []
    })
    for (const { item, field, last } of texts) {
      const { value } = last
      if (live.has(item) || value === NOTHING || last.isUncertain) continue
      const events = this.#ownersOf(item)
      const itsDeletions = deleted.filter(
        (one) =>
          (one.item === item || events.has(one.item)) &&
          // A restore took this one, and the text was typed in what came back.
          !(one.excuse === "restoredItem" && one.at < last.at),
      )
      const isSeen = itsDeletions.some(
        (one) => one.item === item && encode(one.shown[field]) === value,
      )
      if (isSeen || itsDeletions.length === 0) continue
      if (givenBack.includes(value)) continue
      if (last.excuse) {
        this.#use(last.excuse)
        continue
      }
      const beaten = this.#whyBeaten(account, last) ?? last.hadLost
      if (beaten) {
        this.#use(beaten)
        continue
      }
      // Typed a second time, and a restore took that one: the account has the
      // first, which the deletion saw.
      if (last.isTakenAway && this.#isTypedAgain(last)) {
        this.#use("restore")
        continue
      }
      if (itsDeletions.some(({ missing }) => missing.has(last.key))) {
        this.#use("damaged")
        continue
      }
      const first = Math.min(...itsDeletions.map(({ at }) => at))
      if (this.#now() - first > 30 * DAY) {
        this.#use("lateDevice")
        continue
      }
      // Its own text, that no other device knows, stays in its own offer.
      const own = new Set(
        this.#writes
          .get(`${item}.${field}`)
          ?.map((one) => `${one.device}: ${one.value}`),
      )
      const isOwn = ({ id, fields }: { id: number; fields: Fields }) =>
        [...this.#originsOf(id)].some((one) =>
          own.has(`${one}: ${encode(fields[field])}`),
        )
      const [kind = "", record = ""] = last.key.split("/")
      const restored = `${kind}/${getRestoredId({ kind, record })}`
      const holds = ({ id, dump, offers }: Witness) =>
        JSON.stringify(offers).includes(value) ||
        // It stood in the offer that another device restored with that text.
        isOwn({ id, fields: dump.get(restored)?.fields ?? {} }) ||
        [
          ...offers,
          ...[...this.#originsOf(id)].flatMap(
            (one) => this.#taken.get(one) ?? [],
          ),
        ]
          .flatMap((offer) => [offer, ...offer.tasks])
          .some(
            (offer) =>
              `${offer.kind}/${offer.record}` === item &&
              isOwn({ id, fields: offer.fields }),
          ) ||
        [...dump.values()].some((one) => encode(one.fields[field]) === value)
      // The server forgot who deleted it with a restore, and can tell nobody
      // new. A device that heard it before still holds the text. A restore may
      // also have taken the text, and the deletion came first after it.
      const isThrownAway =
        !last.isTakenAway ||
        encode(this.#side(account).last.get(last.key)?.[field]) === value
      const isTold =
        last.isSent &&
        isThrownAway &&
        !itsDeletions.some(({ excuse }) => excuse === "restoredItem")
      const silent = isTold
        ? devices.find((one) => one.joinedAt < first && !holds(one))
        : offeredOut.includes(value) || devices.some(holds)
          ? undefined
          : devices[0]
      if (silent)
        throw new Violation(
          "TEXT",
          `${value}, typed in ${item} on device ${last.device}, was thrown away by a deletion, and device ${silent.id} says nothing`,
        )
    }
  }
}
