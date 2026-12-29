import type {
  AnyChange,
  ChangeResult,
  Fields,
  Json,
  LocalRecord,
  JoinResult,
  OfferedText,
  QueueRow,
  RecordRef,
} from "../../../src/sync/contract"
import { isKnownKind, KINDS } from "../../../src/sync/contract"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"
import { getEarlierId } from "../../../src/sync/engine/earlierOffers"
import type { App } from "./apps"
import { hasFamily } from "./series"
import { toText } from "./toText"

// The judge knows what each student did and saw, and nothing of the messages. It
// accepts the losses that D02 lists, each one by name, and no other.

/** Each exception, with the case of D02 or D04 that allows it. */
export const EXCEPTIONS = {
  clock:
    "D02, 2: the earlier change stays when a clock was changed between typing and sending, from its creation for a new item or a calendar added again, or when a copy of the phone with another clock sends it, also after a creation that had its value (b), or one sent again by an adding again (c)",
  delay:
    "D02, 2: the earlier change stays when the two are closer than the delay of the network, also after a creation that had its value (b)",
  restore:
    "D02, 3: after a restore of the server, devices that hold different values: a change that still waits wins, else the first one to sync decides",
  oldApp:
    "D02, 3: after a restore of the server, the later value was only on a version that does not know the field",
  wrongOrder:
    "D02, 3: restored a second time from a newer backup, after the devices synced: the value of that backup stays",
  unheard:
    "D02, 9: a phone removed its data before it heard of a restore, and nobody else held the change",
  restoredItem:
    "D02, items that come back: deleted after the backup that the server was restored from",
  lostDevice:
    "D02, 4: not sent yet when the device was lost, or when its data was erased or damaged, also when the account had the value only inside the creation of the item",
  joined:
    "D02, 5, 11 and D04: not sent, or still offered, when the device joined another account or took the data of the account",
  overtaken:
    "D02, 5: brought by a joining, and another device wrote the field without having read it",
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
    "D02, 2 (a): a device without the answer sends a change again after the server forgot its id (180 days), and it replaces one that had seen it",
  taskAlone:
    "Edge case 46: a device whose tables were emptied joined another account, and brought a task without its event",
  movedAlone:
    "Edge case 124: a task waited on an event whose deletion had arrived, then a restore or another account knew nothing of that event",
  secondLink:
    "D02, 7: a calendar that the server lost was added again with a second link, and the one that the account already had stays",
  restoredCalendar:
    "D02, 12: a calendar was removed and added again since the backup, so the old one came back in its place, or a removal of the old one took both away",
  removedCalendar:
    "D02, 13: a removal took away a copy of that calendar that another device added, and that the account had merged before",
  lineEnded:
    "D02, 15: the 30 days of an open line ended while its text waited, and then the text lost: the account had refused it, or the line did not know the copy that waited",
  broughtBackTwice:
    "D02, 16: a text that the student brought back twice, because the account had not taken the first copy yet, then changed or deleted in the second copy",
} as const
export type Exception = keyof typeof EXCEPTIONS

/**
 * What the device had received when nothing of this field waited there yet. A page that
 * comes later is not on the screen, which keeps what waits.
 */
const getRead = ({ heard, over }: Write): Heard | null =>
  over ? getRead(over) : heard

/** The change of a student that an alarm or an exception speaks of. */
export type Loss = {
  readonly lost: Typed
  /** The one that stays in its place, when there is one. */
  readonly kept: Typed | null
  /** Null for an alarm. */
  readonly reason: Exception | null
}
export type Typed = {
  /** What the script did then. Null before its first action. */
  readonly step: object | null
  readonly what: string
  readonly value: string
}

export class Violation extends Error {
  readonly rule: string
  /** What is lost, when the judge names it. */
  readonly loss: Loss | null
  constructor(rule: string, message: string, lost?: Typed, kept?: Typed) {
    super(`${rule}: ${message}`)
    this.name = "Violation"
    this.rule = rule
    this.loss = lost ? { lost, kept: kept ?? null, reason: null } : null
  }
}

export type Dump = ReadonlyMap<string, LocalRecord>

/** One value written by a student in one field. */
type Write = {
  /** The action of the script that wrote it. */
  step: object | null
  what: string
  /** Its item: a calendar deleted and added again is another one. */
  key: string
  at: number
  value: string
  previous: string | null
  device: number
  /** That device, and each copy made of it while it showed this value. */
  holders: ReadonlySet<number>
  /** What the device had received of the account when this was typed. */
  heard: Heard | null
  account: number | null
  /** It goes with a new item, or with the new link of a calendar. */
  isCreation: boolean
  /** Put back, not typed: it fills what is empty and wins over nothing. */
  isFill: boolean
  /** A fill that an app wrote by itself: no text of a student goes with it. */
  isRepair: boolean
  /** When a joining brought it, into a field that the account did not have. */
  broughtAt: number | null
  /** An earlier one of the same device, that it never sent. */
  replaced: Write | null
  /** That one, or the creation that still waited for its answer. */
  under: Write | null
  /** What this device had typed there, and waited for its answer, also when the account had it. */
  over: Write | null
  /** A clock was changed before it was sent. */
  isUncertain: boolean
  /**
   * The creation with the wrong time that the account had when this was typed. It
   * takes this value along only if the server forgets that it had it.
   */
  goesWith: Write | null
  /** Sent with the right time. After a restore it is sent again, with another. */
  isClockChanged: boolean
  /** The changes that brought it to the account, the first ones first. */
  carriers: readonly Carrier[]
  /** The account had it. */
  isSent: boolean
  /** A device waited for its answer when the server forgot its id. */
  idForgottenAt: number | null
  /** The server compared it with the value it had. */
  isCompared: boolean
  /** When its id arrived, even if the student had typed something else since. */
  arrivedAt: readonly number[]
  /** The longest that a request which carried it was on its way. */
  delay: number
  /** A restore of the server took it: given back, it wins over nothing. */
  isTakenAway: boolean
  /** When the account took it, each time that a device sent it as an edit. */
  acceptedAt: readonly number[]
  /** When the account did not have it and received it, given back for example. */
  enteredAt: readonly number[]
  /** Why another value had won over it already, before a restore of the server. */
  hadLost: Exception | null
  /** That value. A device that has it gives it back after the restore, without a time. */
  beatenBy: string | null
  /**
   * Its task was in an event that is gone, and is back elsewhere, from the line of
   * another device. The one that typed it has it in a line.
   */
  isOfGoneEvent: boolean
  /**
   * This move went to an event that the account had deleted by then, and the task with
   * it (D02). A request of the device that typed it said so. A restore may bring the
   * event back since, or a copy of the phone the task.
   */
  isToGoneEvent: boolean
  /**
   * The values of other devices, after a restore took this one from the account, or
   * the later one that had replaced it. What is given back wins over nothing, so
   * one of these takes its place when it arrives first.
   */
  met: readonly {
    readonly write: Write
    readonly at: number
    /** What the backup had, when that is later than this value that waits. */
    readonly saved: Write | null
  }[]
  excuse: Exception | null
  /** The link came when the account had a living calendar there, which stayed (D05). */
  isIgnored?: boolean
  /** The link came with a creation that the account refused for another value. */
  isTurnedAway?: boolean
  /**
   * The server had lost the calendar of this link. `refused`: the account refused it
   * then. `over`: the device heard that the account has no calendar there, or another
   * one, or the student added the calendar again.
   */
  notFound?: "refused" | "over" | null
}
/** A change that arrived with a value, each time that it did. */
type Carrier = {
  readonly id: string
  readonly at: number
  readonly device: number
  /** How long its request was on its way. */
  readonly delay: number
  /** The account from then on: a device that is as far has received it. */
  readonly course: Heard | null
  /** A new item, or a calendar added again: it has what the screen showed. */
  readonly isCreation: boolean
  /** Sent again by the device itself: it has no time, and only fills. */
  readonly isRepair: boolean
  /** The account had the value after it, or the one that replaced it at once. */
  readonly isWritten: boolean
  /** The account took nothing of it, when it is full for example. */
  readonly isRefused: boolean
  /** The deletion of its item had taken it along: a copy of the device sends it later. */
  readonly isGone: boolean
  /** The account took this text, and the same request deleted the item after it. */
  readonly isBeforeDeath: boolean
}
type Explained = {
  readonly reason: Exception
  readonly lost: Write
  readonly kept: Write
}
type Arrival = { readonly write: Write; readonly carrier: Carrier }
/** A text that a line offers. */
type Text = {
  readonly kind: string
  readonly name: string
  readonly value: string
}
/** The changes that one answer settled, once the device has written it. */
type Told = { readonly at: number; readonly ids: readonly string[] }
/** When a clock was changed, and by how much: more than 0 is forward. */
type ClockChange = { readonly at: number; readonly by: number }
/** How far a device, or the account itself, was at some moment. */
export type Heard = { readonly epoch: string; readonly position: number }
/** A change that a page answers, and its result. None: the page holds the deletion. */
export type Answered = {
  readonly change: AnyChange
  readonly result: ChangeResult | null
}
/**
 * The account took this field. "An edit answered `older`, a field that lost in a
 * creation, and an id known only because another change replaced it wrote nothing:
 * they do not count" (D02, 2).
 */
const isFieldTaken = ({ change, result }: Answered, field: string): boolean => {
  if (result === null) return true
  // An edit of a calendar that was merged is sent again for the other one.
  if (result.status === "merged") return change.link !== undefined
  return (
    result.status === "ok" &&
    !result.older?.includes(field) &&
    !result.refused?.some((one) => one.field === field)
  )
}
/** A calendar that went into another one of the same timetable. */
type Merge = {
  readonly into: string
  readonly at: number
  /** Where the account was then. Null when only a device saw it. */
  readonly course: Heard | null
  /** The account that put the two together. */
  readonly side: Side
  /** The device that brought it. */
  readonly device: number
  /** The server refused it, so it went into none yet. */
  readonly isRefused?: boolean
}
/** One request, and where the account was after it. */
type Served = {
  readonly device: number | null
  readonly sent: Sent
  /** All that the request asked for, also what its page does not answer yet. */
  readonly asked: readonly AnyChange[]
  /** Those that its page answers. */
  readonly settled: readonly Answered[]
  /** How long the request was on its way. */
  readonly delay: number
  /** The calendars that the request added, new ones or again. */
  readonly added: readonly string[]
  /** The items that the server refused. */
  readonly refused: ReadonlySet<string>
  readonly course: Heard | null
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
  /** Neither the account nor another device had the item by then. */
  isLast: boolean
  /** Every item on that screen, and what the device had heard of the account. */
  screen: ReadonlySet<string>
  /** The items whose creation waited on that device. */
  waiting: ReadonlySet<string>
  /** Its owner waited there, also one that the device gave back after a restore. */
  isMoveWaiting: boolean
  heard: Heard | null
  /** When the account had it from a device that did not know yet that it was gone. */
  reachedAt: readonly number[]
  /** What the same student typed in it, and the account does not have. */
  own: readonly Write[]
  /** When a restore of the server brought the item back. */
  undoneAt: readonly number[]
  /** The event that was deleted with this task. */
  goneWith: string | null
  /** This device has seen the task on another event since. It may go anywhere from there. */
  isBack: boolean
  excuse: Exception | null
}
/**
 * This student deleted an event with that task in it. Another device had moved the
 * task to another event, or brought it back from a line, which gives a task the
 * same id on every device: in the event that they restored or alone. That one stays.
 */
const isBackElsewhere = (
  { key, goneWith, isBack }: Deletion,
  dump: Dump,
): boolean => {
  const record = dump.get(key)
  return (
    goneWith !== null &&
    record !== undefined &&
    (isBack || eventOf(record.fields) !== goneWith)
  )
}
/** What a device did that the account may not have. */
type Pending = {
  writes: Map<string, Write>
  deletions: Set<Deletion>
  /**
   * Its deletions that no download has confirmed: it still sends them, also when
   * the account has them from another device or a restore made it forget them.
   */
  unheard: Set<Deletion>
  /** The fields that joining sends for this device: nobody typed them there. */
  fills: Set<string>
}

/** The values of the fields that were sent, and the items that were deleted. */
type Sent = ReadonlyMap<string, ReadonlySet<string>>

/** A device after a restore, and the fields that it sends again. */
export type Giver = {
  readonly device: number
  readonly dump: Dump
  /** All of them when it had gone further than the backup. */
  readonly fields: ReadonlySet<string> | "all"
  /** What it sends as edits, because it never had the answer of the server. */
  readonly waiting: ReadonlySet<string>
  /** Those of the creations among them. */
  readonly creations: ReadonlySet<string>
  /** Whether its version can say this field at all. */
  readonly knows: (kind: string, field: string) => boolean
}

const canGive = ({ fields }: Giver, write: Pick<Write, "key" | "what">) =>
  fields === "all" || fields.has(`${write.key}.${fieldOf(write)}`)
/** Otherwise only an update of this device may give it. */
const canSay = (
  { knows }: Pick<Giver, "knows">,
  write: Pick<Write, "key" | "what">,
) => knows(kindOf(write.key), fieldOf(write))

/** The device before a write: what it showed, and what waits for an answer. */
export type Before = {
  readonly dump: Dump
  readonly waiting: ReadonlySet<string>
  /** The items that the account refused, or a value of them. */
  readonly refused: ReadonlySet<string>
  readonly isStudent: boolean
}
const NOWHERE: Before = {
  dump: new Map(),
  waiting: new Set(),
  refused: new Set(),
  isStudent: true,
}
type Holding = {
  readonly dump: Dump
  readonly offers: readonly OfferedText[]
}
/** What a student can read. A `restored` line is in no list. */
const getListed = (offers: readonly OfferedText[]) =>
  offers.filter(({ restored }) => !restored)
const knowsAll: App["knows"] = () => true
/**
 * The texts of an item that a line offers back. A version cannot say that nobody would
 * miss a value that it does not know, so for that version it is one of them.
 */
const getTextsOf = (
  { kind, fields }: Omit<LocalRecord, "record">,
  knows = knowsAll,
) => {
  const texts: readonly string[] = isKnownKind(kind)
    ? KINDS[kind].offeredBack
    : []
  if (texts.length === 0) return []
  return Object.entries(fields)
    .filter(([name]) => texts.includes(name) || !knows(kind, name))
    .map(([name, value]) => ({ name, value: encode(value) }))
    .filter(({ value }) => value !== NOTHING)
}
/** Where an item comes back: under its new id, or beside another text of it. */
const getRestored = (item: LocalRecord): readonly LocalRecord[] =>
  [item.record, getEarlierId(item)].map((record) => ({
    ...item,
    record: getRestoredId({ kind: item.kind, record }),
  }))
const getRestoredKeys = (item: LocalRecord): readonly string[] =>
  getRestored(item).map(({ kind, record }) => `${kind}/${record}`)
/** Under its new id. The one beside may be of another line with the same text. */
const isInItsPlace = (dump: Dump, item: LocalRecord): boolean =>
  dump.has(getRestoredKeys(item)[0] ?? "")
/** A device that is signed in at the end. */
export type Witness = Holding & {
  readonly id: number
  /** It learns nothing about what was deleted before. */
  readonly joinedAt: number
  /**
   * What is typed in them waits behind a creation that was refused, unless the
   * account has the item: only the refused value waits then.
   */
  readonly refusedItems: ReadonlySet<string>
}

const emptyPending = (): Pending => ({
  writes: new Map(),
  deletions: new Set(),
  unheard: new Set(),
  fills: new Set(),
})
/** A field that a device has not finished sending. */
export type Waiting = {
  readonly field: string
  readonly value: Fields[string] | undefined
  /** No earlier value of the same field waits with it. */
  readonly isAlone: boolean
  readonly isCreation: boolean
}
/** What a device offers after joining, and what its last screen says. */
type LastScreen = {
  readonly offers: readonly OfferedText[]
  /** The fields whose two values are on it. Null: the app was killed before it. */
  readonly told: JoinResult["differences"] | null
}
/** A text that the student asked back, with an account. */
type Asked = {
  readonly device: number
  readonly account: number
  readonly kind: string
  readonly name: string
  readonly value: string
  readonly offeredAt: string
  /**
   * The line waits for the account: it is `restored`, "once all its texts are on the
   * screen". When only a part came back, it stays closed, and "a closed line does not
   * wait" (`design.md`).
   */
  readonly waits: boolean
}
/** Each time that the student brought one text of one item back on a device. */
type Pressed = Text & {
  readonly keys: ReadonlySet<string>
  /** Where the first copy came back. */
  readonly first: string
  /** Where the next one came back, while the first one was still there. */
  readonly second: string | null
  /** The student typed over the text of the second copy, or deleted that copy. */
  readonly isRemoved: boolean
}
const isSameText = (one: Text, other: Text): boolean =>
  one.kind === other.kind &&
  one.name === other.name &&
  one.value === other.value
const hasText = (dump: Dump, key: string, { name, value }: Text): boolean =>
  encode(dump.get(key)?.fields[name]) === value

/** The student deletes the item with this text, or types over it: it is asked for no more. */
const isRemovedHere = (
  { kind, name, value }: Asked,
  before: Dump,
  after: Dump,
): boolean =>
  [...before].some(
    ([key, { kind: its, fields }]) =>
      its === kind &&
      encode(fields[name]) === value &&
      encode(after.get(key)?.fields[name]) !== value,
  )
/** What goes with a copy of a device, or with its backup. */
type Remembered = Pending & {
  readonly isDamaged: boolean
  readonly lastTyped: ReadonlyMap<string, string>
  readonly shown: ReadonlyMap<string, number>
  readonly clocks: readonly ClockChange[]
  readonly told: readonly Told[]
  readonly taken: readonly LocalRecord[]
  readonly asked: readonly Asked[]
  /** The last restore that it had compared its data with. */
  readonly heard: Restored | undefined
}

const copyOf = ({ writes, deletions, unheard, fills }: Pending): Pending => ({
  fills: new Set(fills),
  writes: new Map(writes),
  deletions: new Set(deletions),
  unheard: new Set(unheard),
})

/** The same field of the item, once it was brought back. */
const getRestoredWhat = (what: string): string => {
  const [key = "", field = ""] = what.split(".")
  const [kind = "", record = ""] = key.split("/")
  return `${kind}/${getRestoredId({ kind, record })}.${field}`
}

const DAY = 24 * 60 * 60 * 1000
const NOTHING = "null"
/** To a student, a text that was emptied is one that was cleared. */
const isEmptyText = (value: string) => value === NOTHING || value === '""'
/** The calendar behind a subscription, judged like a field that was typed. */
const LINK = "link"
/** A field never set and a field cleared look the same to a student. */
const encode = (value: Fields[string] | undefined) =>
  toText(value ?? null).normalize("NFC")
const fieldOf = ({ what }: { what: string }) =>
  what.slice(what.lastIndexOf(".") + 1)
const kindOf = (name: string) => name.slice(0, name.indexOf("/"))
const eventOf = (fields: Fields) => {
  const { personalEvent } = (fields.owner ?? {}) as { personalEvent?: string }
  return personalEvent === undefined ? null : `personalEvent/${personalEvent}`
}
/** The same owner, once its event was brought back under another id. */
const restoredOwner = (value: string) => {
  const owner = JSON.parse(value) as { personalEvent?: string } | null
  if (!owner?.personalEvent) return value
  const record = owner.personalEvent
  return encode({
    personalEvent: getRestoredId({ kind: "personalEvent", record }),
  })
}
const isLink = (write: { what: string }) => fieldOf(write) === LINK
const linkOf = ({ calendar }: LocalRecord) => calendar?.token ?? null
/** A text that no account accepts, for the action `tooLong`. */
const REFUSED = "too long "
export const makeRefused = (id: number) => `${REFUSED}${id} `.padEnd(1001, "x")
export const isRefused = (value: string) => value.startsWith(`"${REFUSED}`)

/** The account when the server was backed up. */
type BackUp = {
  readonly at: number
  readonly live: Dump
  readonly dead: ReadonlySet<string>
  readonly reached: ReadonlySet<string>
}
/** When a deletion was applied, and the device that sent it. */
type Death = {
  readonly at: number
  readonly device: number | null
  /** How long the request that deleted it was on its way. */
  readonly delay: number
  readonly course: Heard | null
  /** What came with the request that deleted it. */
  readonly carried: Sent
  /** What the screen of each device showed by then. */
  readonly screens: ReadonlyMap<number, Dump>
  /** The devices that received it. */
  readonly heardBy: Set<number>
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

/** A time in which the account went on, without a restore. */
type Span = { readonly from: number; readonly to: number }
const isIn = (spans: readonly Span[], at: number) =>
  spans.some(({ from, to }) => at > from && at <= to)

/**
 * What the account had gone through at that time. The clock does not say which of
 * two backups is the newer one: one made just after a restore holds old values.
 */
function getSpans(restores: readonly Restored[], to: number): readonly Span[] {
  const last = restores.findLast(({ at }) => at < to)
  return last
    ? [...getSpans(restores, last.backUp.at), { from: last.at, to }]
    : [{ from: Number.NEGATIVE_INFINITY, to }]
}

/** What the second one went through after the two had parted. */
function getSpansAfter(
  first: readonly Span[],
  second: readonly Span[],
): readonly Span[] {
  const parting = second.findIndex(
    ({ from, to }, index) =>
      first[index]?.from !== from || first[index]?.to !== to,
  )
  if (parting < 0) return []
  const [own, ...later] = second.slice(parting) as [Span, ...Span[]]
  const shared = first[parting]
  if (shared?.from !== own.from) return [own, ...later]
  return [{ from: Math.min(shared.to, own.to), to: own.to }, ...later]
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
  deaths: Map<string, Death>
  /** The name of each calendar that the account ever had, by its own key. */
  calendars: Map<string, string>
  /** When the account last received each item. */
  liveSince: Map<string, number>
  backUps: BackUp[]
  restores: Restored[]
  /** The devices that began as a copy of another one. */
  copies: Copy[]
  live: Dump
  /** The last fields of each deleted item. */
  last: Map<string, Fields>
  /** Every item that was live once, by its key, but for what a restore took. */
  reached: Set<string>
  /**
   * The texts of the offers that a student took, so every device has the item, and
   * of those that stood in the sheet for their 30 days.
   */
  givenBack: string
  /** The offers of the devices at the end, in whatever account they are now. */
  offeredOut: string
  /** The tasks that came without their event. */
  tasksAlone: Set<string>
  /** The tasks that waited on an event that the account no longer knows, with it. */
  movedAlone: Map<string, string>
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
  /** The same, with what was lost, where the judge knows it. */
  readonly losses: Loss[] = []
  /** The action that is played now. */
  step: object | null = null
  readonly #now: () => number
  readonly #addressOf: (token: string) => string
  readonly #writes = new Map<string, Write[]>()
  readonly #deletions: Deletion[] = []
  readonly #pending = new Map<number, Pending>()
  /** When each device finished a sync, and with which account. */
  readonly #syncs: {
    readonly device: number
    readonly account: number | null
    readonly from: number
    readonly to: number
    /** The items that the account refused. What was typed in them stays there. */
    readonly refused: ReadonlySet<string>
  }[] = []
  /** The last value typed on each device, in each field. */
  readonly #lastTyped = new Map<number, ReadonlyMap<string, string>>()
  /** What each device shows now. */
  readonly #screens = new Map<number, Dump>()
  /** When each device showed a text for the first time, by its field and value. */
  readonly #shown = new Map<number, Map<string, number>>()
  /** The events of a task: that of a restored one is restored too. */
  readonly #owners = new Map<string, ReadonlySet<string>>()
  readonly #names = new Map<string, string>()
  readonly #restored = new Set<number>()
  /** The calendar that stayed, for one that was already in the account. */
  readonly #merged = new Map<string, Merge>()
  /** What the student brought back from the lines of each device. */
  readonly #taken = new Map<number, readonly LocalRecord[]>()
  /** The lines that the student closed on each device, and when. */
  readonly #closed = new Map<
    number,
    readonly { readonly line: string; readonly at: number }[]
  >()
  /** Those texts, until the account has each of them. */
  #asked: readonly Asked[] = []
  /** The devices whose items were erased, until they have them all again. */
  readonly #damaged = new Set<number>()
  /** When the items of each device were erased. */
  readonly #erased: { readonly device: number; readonly at: number }[] = []
  /** The device that a copy was made from. */
  readonly #copies = new Map<number, number>()
  readonly #copiedAt = new Map<number, number>()
  /** Of the calendars that the server does not have now. */
  readonly #lostLinks = new Set<string>()
  /** The links that a device still had when it joined an account without them. */
  readonly #heldLinks: { what: string; value: string; at: number }[] = []
  /** When the clock of each device was changed. A copy has the one it came with. */
  readonly #clocks = new Map<number, readonly ClockChange[]>()
  /** Each time that 180 days went by. */
  readonly #forgottenAt: number[] = []
  readonly #told = new Map<number, readonly Told[]>()
  /** The texts of a line that are also in an item which waits for its answer. */
  readonly #onScreen = new Map<number, readonly Text[]>()
  /** The texts whose open line had its 30 days while they waited (D02, 15). */
  readonly #ended = new Map<number, readonly Text[]>()
  /** What the student brought back on each device (D02, 16). */
  readonly #pressed = new Map<number, readonly Pressed[]>()
  /** What `#findWaitingAlone` said when its data left the account. */
  readonly #leftAlone = new Map<number, readonly [string, string][]>()
  /** The devices that stopped holding their data, with what they had by then. */
  readonly #left = new Map<
    number,
    { holding: Holding; reason: Exception; at: number }
  >()
  /** What waited with such a link: a restore may bring the calendar back. */
  #noLongerWaiting: readonly {
    readonly writes: Map<string, Write>
    readonly what: string
    readonly write: Write
  }[] = []
  /** The links that `calendarsLost` made worth nothing. */
  readonly #madeFill = new Set<Write>()
  /** The devices at the end, signed in to the account that is judged. */
  #witnesses: readonly Witness[] = []
  readonly #sides = [0, 1].map((): Side => ({
    known: new Set(),
    allowed: new Set(),
    givenUp: new Set(),
    dead: new Set(),
    deaths: new Map(),
    calendars: new Map(),
    liveSince: new Map(),
    backUps: [],
    restores: [],
    copies: [],
    live: new Map(),
    last: new Map(),
    reached: new Set(),
    givenBack: "",
    offeredOut: "",
    tasksAlone: new Set(),
    movedAlone: new Map(),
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

  /** With the own key of each calendar, for what is given up. */
  #itemsOf(dump: Dump): Set<string> {
    const calendars = [...dump].filter(([, { kind }]) => kind === "calendar")
    return new Set([...this.#namesOf(dump), ...calendars.map(([key]) => key)])
  }

  /** What this device shows from now on. */
  #show(device: number, dump: Dump): void {
    this.#screens.set(device, dump)
    const shown = this.#shown.get(device) ?? new Map<string, number>()
    this.#shown.set(device, shown)
    for (const [key, record] of dump)
      for (const { name, value } of getTextsOf(record)) {
        const text = `${this.#nameOf(key, record)}.${name} ${value}`
        if (!shown.has(text)) shown.set(text, this.#now())
      }
  }

  /**
   * This text was on that screen before. Whoever types over it there or deletes its item
   * saw it, wherever it came from and whatever was typed since: no line owes it to them.
   */
  #wasShown(device: number, { what, value }: Write, before: number): boolean {
    const at = this.#shown.get(device)?.get(`${what} ${value}`)
    return at !== undefined && at < before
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

  /**
   * The link of a calendar that a restore of the server brought back, in the
   * account or on a device that starts or joins the account, and why no later one took
   * its place: it came when the calendar was there (D02, 7), its own calendar went
   * with the restore, or it never left its device. The restores of the other account
   * count too: a device takes its calendars from one to the other. An address with no
   * living calendar has no link either, and one that is absent reads the same: the
   * rule then covers it after any restore, so each later link needs its reason.
   */
  #whyFirstLink(
    account: number,
    what: string,
    link: string,
    writes: readonly Write[],
  ): readonly Exception[] | null {
    const isHeldAfter = (restoredAt: number) =>
      this.#heldLinks.some(
        (one) =>
          one.what === what && one.value === link && one.at >= restoredAt,
      )
    const had = this.#sides
      .flatMap(({ restores }) => restores)
      .some(
        ({ at, before, backUp, holders }) =>
          isHeldAfter(at) ||
          [before, backUp.live, ...holders.map(({ dump }) => dump)].some(
            (one) => this.#valueIn(one, what) === link,
          ),
      )
    if (!isLink({ what }) || !had) return null
    const used: Exception[] = []
    for (const later of writes) {
      // Two phones can hold one calendar under one id, each in an account of its own.
      if (later.account !== account) continue
      if (later.isIgnored) used.push("secondLink")
      else if (later.excuse) used.push(later.excuse)
      else if (!this.#lostLinks.has(JSON.parse(later.value) as string))
        return null
    }
    return used
  }

  /** Cleared is a value too, and "never set" is not (D02). */
  #hasField(dump: Dump, what: string): boolean {
    const dot = what.lastIndexOf(".")
    return (
      this.#fieldsOf(dump, what.slice(0, dot))?.[what.slice(dot + 1)] !==
      undefined
    )
  }

  /** Cleared is a value. An item that was erased has none. */
  #holds(dump: Dump, { what, value }: Write): boolean {
    const dot = what.lastIndexOf(".")
    const fields = this.#fieldsOf(dump, what.slice(0, dot)) ?? {}
    return what.slice(dot + 1) in fields && this.#valueIn(dump, what) === value
  }

  /**
   * The device sends nothing for this field: it never had one, or it has the value
   * of the account. What waits to be sent already goes, and a device that comes
   * after it changes nothing.
   */
  #isSilent({ dump, waiting }: Giver, account: Dump, write: Write): boolean {
    const { what } = write
    const dot = what.lastIndexOf(".")
    const [name, field] = [what.slice(0, dot), what.slice(dot + 1)]
    if (waiting.has(`${write.key}.${field}`)) return false
    const [here, there] = [dump, account].map(
      (one) => field in (this.#fieldsOf(one, name) ?? {}),
    )
    if (!here) return true
    return (
      there === true &&
      this.#valueIn(dump, what) === this.#valueIn(account, what)
    )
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

  /** The account forgot this deletion with its last restore. */
  #undo(deletion: Deletion): void {
    const last = this.#side(deletion.account).restores.at(-1)
    if (last && last.at > deletion.at && !deletion.undoneAt.includes(last.at))
      deletion.undoneAt = [...deletion.undoneAt, last.at]
    this.#excuseDeletion(deletion, "restoredItem")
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
    {
      isSignedIn = true,
      isRepair = false,
      isFill = isRepair,
      heard = null,
      creations = new Set(),
      waits = new Set(),
      others = [],
      changed = new Set(),
    }: {
      isSignedIn?: boolean
      isRepair?: boolean
      isFill?: boolean
      heard?: Heard | null
      /** The fields of the creations that this device has no answer for. */
      creations?: ReadonlySet<string>
      /** All the fields that this device has no answer for. */
      waits?: ReadonlySet<string>
      /** What the other devices of the account show. */
      others?: readonly Dump[]
      /** The fields that the student changed. One can have its value of before again. */
      changed?: ReadonlySet<string>
    } = {},
  ): void {
    this.#see(after)
    this.#show(device, after)
    this.#asked = this.#asked.filter(
      (one) => one.device !== device || !isRemovedHere(one, before, after),
    )
    this.#pressed.set(
      device,
      (this.#pressed.get(device) ?? []).map((one) =>
        one.second !== null &&
        hasText(before, one.second, one) &&
        !hasText(after, one.second, one)
          ? { ...one, isRemoved: true }
          : one,
      ),
    )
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
        const isSaid =
          (isLinked && field === "visible") || changed.has(`${key}.${field}`)
        if (previous === value && !isSaid) continue
        if (!old && value === NOTHING) continue
        const what = `${name}.${field}`
        const replaced = pending.writes.get(what) ?? null
        // The creation goes again. Answered already, it never does.
        const isUnanswered = creations.has(`${key}.${field}`)
        const under =
          replaced ??
          (isUnanswered
            ? (this.#findTakenAway(what, previous) ??
              this.#findOwn(device, what, previous))
            : null)
        const creation = this.#findWrongTime(under)
        // The server ignores it then, and this edit goes with its own time.
        const isKnown =
          creation?.isSent === true &&
          creation.idForgottenAt === null &&
          !this.#isForgotten(creation)
        const over = waits.has(`${key}.${field}`)
          ? (replaced ??
            this.#findOwn(device, what, previous) ??
            this.#findTakenAway(what, previous))
          : null
        const write: Write = {
          step: this.step,
          what,
          key,
          at: this.#now(),
          value,
          previous,
          device,
          holders: new Set([device]),
          heard,
          account,
          isCreation: !old || isLinked,
          // The school names a calendar. One that the account has keeps its name.
          isFill: isFill || (!old && record.kind === "calendar"),
          isRepair,
          broughtAt: null,
          replaced,
          under,
          over,
          // It keeps the time of the edit that it takes the place of, also when the
          // account has that one and this device never heard it.
          isUncertain:
            (creation !== null && !isKnown) ||
            (isRepair && over?.isUncertain === true),
          goesWith: isKnown ? creation : null,
          isClockChanged: false,
          carriers: [],
          isSent: false,
          idForgottenAt: null,
          isCompared: false,
          arrivedAt: [],
          delay: 0,
          isTakenAway: false,
          acceptedAt: [],
          enteredAt: [],
          hadLost: null,
          beatenBy: null,
          isOfGoneEvent: false,
          isToGoneEvent: false,
          met: [],
          excuse: isRefused(value) ? "refused" : null,
        }
        if (isRefused(value)) {
          if (replaced) this.#excuse([replaced], "refused")
          this.#excuse(this.#onlyShownBefore(write), "refused")
        }
        this.#writes.set(what, [...(this.#writes.get(what) ?? []), write])
        this.#lastTyped.set(
          device,
          new Map([...(this.#lastTyped.get(device) ?? []), [what, value]]),
        )
        pending.fills.delete(what)
        if (account !== null) pending.writes.set(what, write)
        for (const link of this.#writes.get(`${name}.${LINK}`) ?? [])
          if (link !== write && link.key === key && link.device === device) {
            if (link.notFound === "refused") link.notFound = null
            if (isLink(write) && this.#isLost(link)) link.notFound = "over"
          }
      }
    }
    this.#waitAgain()
    if (account === null) return
    for (const [key, record] of before)
      if (!after.has(key)) {
        const item = this.#nameOf(key, record)
        const own = [...pending.writes.values()].filter(({ what }) =>
          what.startsWith(`${item}.`),
        )
        for (const { what } of own) pending.writes.delete(what)
        const event = eventOf(record.fields)
        const isWithEvent =
          event !== null && before.has(event) && !after.has(event)
        const deletion: Deletion = {
          item,
          key,
          at: this.#now(),
          device,
          account,
          shown: record.fields,
          isLast: ![this.#side(account).live, ...others].some((one) =>
            one.has(key),
          ),
          screen: new Set(before.keys()),
          waiting: new Set(
            [...creations].map((one) => one.slice(0, one.lastIndexOf("."))),
          ),
          isMoveWaiting: waits.has(`${key}.owner`),
          heard,
          reachedAt: [],
          own,
          undoneAt: [],
          goneWith: isWithEvent ? event : null,
          isBack: false,
          excuse: isSignedIn ? null : "signedOut",
        }
        this.#deletions.push(deletion)
        if (isSignedIn) {
          pending.deletions.add(deletion)
          pending.unheard.add(deletion)
        } else {
          // It could have given back what a restore took.
          const taken = this.#onlyShownUntil(deletion)
          this.#excuse([...own, ...taken], "signedOut")
        }
      }
  }

  /**
   * This device goes back to a version that does not know some fields. After a
   * restore, that one keeps the value of the backup, if it has one. A field that the
   * account lacks waits for its update.
   */
  takenBack(
    giver: Pick<Giver, "dump" | "waiting" | "knows">,
    others: readonly { dump: Dump }[],
  ): void {
    const lost = [...this.#writes.values()]
      .flat()
      .filter(
        (write) =>
          write.isTakenAway &&
          this.#holds(giver.dump, write) &&
          !canSay(giver, write) &&
          this.#isInBackUp(write) &&
          !giver.waiting.has(`${write.key}.${fieldOf(write)}`) &&
          !others.some((one) => this.#holds(one.dump, write)),
      )
    this.#excuse(lost, "oldApp")
  }

  /** The last backup that the server took back has a value for this field. */
  #isInBackUp({ account, what }: Write): boolean {
    const last = account === null ? null : this.#side(account).restores.at(-1)
    return !!last && this.#hasField(last.backUp.live, what)
  }

  /** The items were erased. What the device remembers and has to send was not. */
  damaged(
    device: number,
    { unheard, deletions }: Pick<Pending, "unheard" | "deletions">,
  ): void {
    this.#damaged.add(device)
    this.#erased.push({ device, at: this.#now() })
    const pending = this.#pendingOf(device)
    for (const deletion of unheard) pending.unheard.add(deletion)
    for (const deletion of deletions) pending.deletions.add(deletion)
  }

  /** `before`: what the device showed when the student asked. `after`: what it holds now. */
  gaveBack(
    device: number,
    account: number | null,
    offer: OfferedText,
    before: Dump,
    after: Holding,
  ): void {
    if (account !== null) this.#side(account).givenBack += toText(offer)
    this.stillOffers([offer])
    const isSameItem = (one: LocalRecord) => (other: LocalRecord) =>
      one.kind === other.kind && toText(one.fields) === toText(other.fields)
    const items = [offer, ...offer.tasks]
    // The version of the device says which ids its line has now. Believed only for
    // what the student asked for, and sees on the screen under such an id.
    const moved = after.offers
      .filter((one) => one.restored && isSameItem(offer)(one))
      .flatMap((line) => [line, ...line.tasks])
      .filter(
        (one) =>
          items.some(isSameItem(one)) &&
          after.dump.has(`${one.kind}/${getRestoredId(one)}`),
      )
    this.#taken.set(device, [...(this.#taken.get(device) ?? []), ...moved])
    const { writes } = this.#pendingOf(device)
    // Another device brought it back, and this one read it in the account: from
    // then on it is a text like any other. Also when that was the second time,
    // because what came back first was deleted.
    const isFromAccount = (
      item: LocalRecord,
      { name, value }: Pick<Asked, "name" | "value">,
    ) =>
      [item, ...getRestored(item), ...moved.filter(isSameItem(item))]
        .flatMap(getRestoredKeys)
        .some(
          (key) =>
            encode(before.get(key)?.fields[name]) === value &&
            !writes.has(`${key}.${name}`),
        )
    this.#ask(
      { device, account, line: offer, after: after.dump },
      [offer, ...offer.tasks],
      (item, text) => !isFromAccount(item, text),
    )
  }

  /**
   * Right after [Restaurer]. An item that this made shows every value of its line. The
   * texts of each item asked for are on the screen. Or another text stands in its place,
   * and they stay in a line that the student can open. `asked`: some of `offered`.
   */
  showsLines(
    device: number,
    offered: readonly OfferedText[],
    asked: readonly OfferedText[],
    before: Dump,
    { dump, offers }: Holding,
  ): void {
    const itemsOf = (lines: readonly OfferedText[]) =>
      lines.flatMap((line) => [line, ...line.tasks])
    // The first series of a family comes back under another id, and says whose it was.
    const isItsFamily = (item: LocalRecord, shown: LocalRecord) =>
      item.kind === "personalEvent" &&
      Boolean(item.fields.repeat) &&
      !item.fields.partOf &&
      (shown.fields.partOf as { event?: string } | null)?.event === item.record
    const isWhole = (item: LocalRecord, shown: LocalRecord) =>
      Object.entries(item.fields).every(
        ([name, value]) =>
          // Its event has another id now.
          name === "owner" ||
          (name === "partOf" && isItsFamily(item, shown)) ||
          encode(shown.fields[name]) === encode(value),
      )
    const items = itemsOf(offered)
    for (const [key, shown] of dump) {
      const lines = items.filter((item) => getRestoredKeys(item).includes(key))
      if (before.has(key) || lines.length === 0) continue
      if (!lines.some((item) => isWhole(item, shown)))
        throw new Violation(
          "OFFER",
          `device ${device} brings ${key} back as ${toText(shown.fields)}, and its line had ${toText(lines[0]?.fields)}`,
        )
    }
    const left = itemsOf(offers.filter(({ restored }) => !restored))
    for (const item of itemsOf(asked)) {
      const hasTexts = (one: Omit<LocalRecord, "record">) =>
        one.kind === item.kind &&
        getTextsOf(item).every(
          ({ name, value }) => encode(one.fields[name]) === value,
        )
      const others = isInItsPlace(dump, item) ? left : []
      if (![...dump.values(), ...others].some(hasTexts))
        throw new Violation(
          "OFFER",
          `the student of device ${device} asks for ${item.kind}/${item.record}, which does not come back`,
        )
    }
  }

  /**
   * With the line of a task, the event that it needs comes back too, from its own
   * line and with its other tasks. Only a text that is on the screen now: another
   * one is not back.
   */
  gaveAlong(
    device: number,
    account: number | null,
    offers: readonly OfferedText[],
    before: Dump,
    after: Dump,
  ): void {
    for (const offer of offers) {
      const back = [offer, ...offer.tasks].filter((item) =>
        getRestoredKeys(item).some((key) => {
          const shown = before.has(key) ? undefined : after.get(key)
          return (
            shown !== undefined &&
            getTextsOf(item).every(
              ({ name, value }) => encode(shown.fields[name]) === value,
            )
          )
        }),
      )
      this.#ask({ device, account, line: offer, after }, back)
    }
  }

  /** The student has these texts on the screen again, and nobody loses one. */
  #ask(
    from: {
      device: number
      account: number | null
      line: OfferedText
      /** The screen after the press. */
      after: Dump
    },
    items: readonly LocalRecord[],
    isOnlyHere: (
      item: LocalRecord,
      text: Pick<Asked, "name" | "value">,
    ) => boolean = () => true,
  ): void {
    const { device, account, line, after } = from
    this.#taken.set(device, [...(this.#taken.get(device) ?? []), ...items])
    if (account === null) return
    this.#side(account).givenBack += toText(items)
    for (const item of items) this.#press(device, item, after)
    const { offeredAt } = line
    const waits = [line, ...line.tasks].every((item) =>
      getTextsOf(item).every(({ name, value }) =>
        [...after.values()].some(
          ({ kind, fields }) =>
            kind === item.kind && encode(fields[name]) === value,
        ),
      ),
    )
    const texts = items.flatMap((item) =>
      getTextsOf(item)
        .filter((text) => isOnlyHere(item, text))
        .map((text) => ({
          device,
          account,
          kind: item.kind,
          ...text,
          offeredAt,
          waits,
        })),
    )
    this.#asked = [...this.#asked, ...texts]
  }

  /** One more copy of these texts, when it came back in a place of its own. */
  #press(device: number, item: LocalRecord, after: Dump): void {
    const keys = getRestoredKeys(item)
    for (const { name, value } of getTextsOf(item)) {
      const text = { kind: item.kind, name, value }
      const all = this.#pressed.get(device) ?? []
      const places = keys.filter((key) => hasText(after, key, text))
      const before = all.findLast(
        (one) => isSameText(one, text) && keys.some((key) => one.keys.has(key)),
      )
      const second = places.find((key) => key !== before?.first)
      if (before && second !== undefined && hasText(after, before.first, text))
        this.#pressed.set(
          device,
          all.map((one) =>
            one === before ? { ...one, second, isRemoved: false } : one,
          ),
        )
      else if (!before && places[0] !== undefined)
        this.#pressed.set(device, [
          ...all,
          {
            ...text,
            keys: new Set(keys),
            first: places[0],
            second: null,
            isRemoved: false,
          },
        ])
    }
  }

  /**
   * An open line ends after its 30 days when the account refused its text, or when the
   * copy that waits is not in the place of this line: "a line that a deletion made an
   * ordinary one again after [Restaurer] does not know the copy that waits"
   * (`design.md`). Nothing is owed then (D02, 15). A `restored` line is not open.
   */
  #endLines(
    device: number,
    ended: readonly OfferedText[],
    { dump, waiting, refused }: Before,
  ): void {
    const texts = ended
      .filter(({ closed }) => !closed)
      .flatMap((line) => [line, ...line.tasks])
      .flatMap((item) =>
        getTextsOf(item).flatMap(({ name, value }) => {
          const text = { kind: item.kind, name, value }
          const copies = [...dump.keys()].filter(
            (key) =>
              hasText(dump, key, text) &&
              dump.get(key)?.kind === item.kind &&
              waiting.has(`${key}.${name}`),
          )
          const isOwed = copies.some(
            (key) => !refused.has(key) && getRestoredKeys(item).includes(key),
          )
          return copies.length > 0 && !isOwed ? [text] : []
        }),
      )
    if (texts.length > 0)
      this.#ended.set(device, [...(this.#ended.get(device) ?? []), ...texts])
  }

  /** A text that is in the list again has 30 new days. */
  #startLines(device: number, lines: readonly OfferedText[]): void {
    const ended = this.#ended.get(device)
    if (!ended) return
    const listed = lines
      .filter(({ closed }) => !closed)
      .flatMap((line) => [line, ...line.tasks])
    const isListed = ({ kind, name, value }: Text) =>
      listed.some(
        (item) => item.kind === kind && encode(item.fields[name]) === value,
      )
    this.#ended.set(
      device,
      ended.filter((text) => !isListed(text)),
    )
  }

  /**
   * Why nothing is owed for a text that left the screen without a line (D02). It does not
   * compare the item: that is safe while each text that the simulator types is unique.
   */
  #whyNothingIsOwed(device: number, text: Text): Exception | null {
    const isIt = (one: Text) => isSameText(one, text)
    if (this.#ended.get(device)?.some(isIt)) return "lineEnded"
    const isTwice = this.#pressed
      .get(device)
      ?.some((one) => one.isRemoved && isIt(one))
    return isTwice ? "broughtBackTwice" : null
  }

  /**
   * Another text of the same item may be in the account already, and that one
   * stays. Then this device still has the text that the student asked for, on the
   * screen or in a line: for the 30 days of that line, or until the account had it.
   * A `restored` line does not count, because no student can read it.
   * Once it leaves the screen, a line has it, however old the first one was: "when this
   * text loses, the line starts its 30 days then" (`design.md`). Not when only a part of
   * the line came back: that line waits for nothing after its 30 days.
   * And that line is open, because the student did not close it. One that was open
   * before already announced the text, and keeps its date. It closes by itself only when
   * another device brought all of it back (`design.md`). The limit there is a line with
   * that text that was plainly closed before: they closed it, or a part of it could not
   * come back.
   * The 30 days count from the moment when the app decided to write the line, `decidedAt`.
   */
  keepsAsked(
    device: number,
    before: Holding,
    after: Holding,
    decidedAt: number,
  ): void {
    const has =
      ({ kind, name, value }: Asked) =>
      (one: LocalRecord) =>
        one.kind === kind && encode(one.fields[name]) === value
    const isShown = ({ dump }: Holding, one: Asked) =>
      [...dump.values()].some(has(one))
    const linesOf = ({ offers }: Holding, one: Asked) =>
      getListed(offers).filter((offer) =>
        [offer, ...offer.tasks].some(has(one)),
      )
    const isIn = (holding: Holding, one: Asked) =>
      isShown(holding, one) || linesOf(holding, one).length > 0
    const mine = this.#asked.filter(
      (one) => one.device === device && !isEmptyText(one.value),
    )
    const gone = mine.filter(
      (one) =>
        (this.#now() - Date.parse(one.offeredAt) <= 30 * DAY ||
          (one.waits && isShown(before, one))) &&
        isIn(before, one) &&
        !isIn(after, one),
    )
    const lost = gone.find((one) => {
      const isOver = this.#whyNothingIsOwed(device, one) === "lineEnded"
      if (isOver) this.#use("lineEnded")
      return !isOver
    })
    if (lost)
      throw new Violation(
        "ASKED",
        `device ${device} was asked for ${lost.value}, which no account had, and holds it nowhere any more`,
      )
    const since = this.#leastShown(device, decidedAt)
    const isBack = (offer: OfferedText) =>
      [offer, ...offer.tasks].every((item) => isInItsPlace(after.dump, item))
    const silent = mine.find((one) => {
      const lines = linesOf(after, one)
      const hasLeft = isShown(before, one) && !isShown(after, one)
      // Without any line, the check above has decided.
      if (!hasLeft || lines.length === 0) return false
      const open = lines.filter(({ closed }) => !closed)
      const earlier = linesOf(before, one)
      const wereOpen = earlier.filter(({ closed }) => !closed)
      if (open.length === 0)
        return wereOpen.length === 0
          ? earlier.length === 0
          : !wereOpen.some(isBack)
      return (
        wereOpen.length === 0 &&
        open.every(({ offeredAt }) => Date.parse(offeredAt) < since)
      )
    })
    if (silent)
      throw new Violation(
        "ASKED",
        `device ${device} was asked for ${silent.value}, which left the screen before the account had it, and has no open line with 30 new days`,
      )
  }

  /** They may be about another account: the offers follow the data (D02). */
  stillOffers(offers: readonly OfferedText[]): void {
    for (const side of this.#sides) side.offeredOut += toText(offers)
  }

  /**
   * A text that is offered back may be only there: typed on this device, and in
   * no account. It stays, word for word, until the student ends the line, its
   * item comes back with it, or 30 days pass. A newer text of the same item does
   * not take its place.
   * A text comes in an open line: a closed one gives no notice.
   * The 30 days run from the day that the text leaves the screen. Until then it may
   * be in an item that waits for its answer: "a task that joins an event that is
   * back keeps its line until the account answers" (`design.md`).
   */
  keepsOffering(
    device: number,
    before: readonly OfferedText[],
    { dump, offers }: Holding,
    knows: App["knows"],
    was: Before = NOWHERE,
  ): void {
    const itemsOf = (one: readonly OfferedText[]) =>
      one.flatMap((offer) => [offer, ...offer.tasks])
    const here: readonly Omit<LocalRecord, "record">[] = [
      ...itemsOf(getListed(offers)),
      ...dump.values(),
    ]
    // By the clock of the device, which ends them.
    const isOver = ({ offeredAt }: OfferedText) =>
      this.#leastShown(device, this.#now()) - Date.parse(offeredAt) > 30 * DAY
    const textsOf = (line: OfferedText) =>
      itemsOf([line]).flatMap(({ kind, fields }) =>
        (isKnownKind(kind) ? KINDS[kind].offeredBack : []).map((name) => ({
          kind,
          name: String(name),
          value: encode(fields[name]),
        })),
      )
    const isWaiting = ({ kind, name, value }: Text) =>
      !isEmptyText(value) &&
      [...was.dump].some(
        ([key, one]) =>
          one.kind === kind &&
          encode(one.fields[name]) === value &&
          was.waiting.has(`${key}.${name}`),
      )
    const waiting = [
      ...(this.#onScreen.get(device) ?? []),
      ...before.filter(({ closed }) => !closed).flatMap(textsOf),
    ].filter(isWaiting)
    if (was !== NOWHERE) this.#onScreen.set(device, waiting)
    const isIn = (all: readonly Omit<LocalRecord, "record">[], text: Text) =>
      all.some(
        ({ kind, fields }) =>
          kind === text.kind && encode(fields[text.name]) === text.value,
      )
    this.#endLines(device, before.filter(isOver), was)
    this.#startLines(
      device,
      offers.filter((one) => !isOver(one)),
    )
    const gone = waiting.filter(
      (text) =>
        !isIn([...dump.values()], text) &&
        !isIn(itemsOf(offers.filter((one) => !isOver(one))), text),
    )
    const left = gone.find((text) => {
      const reason = was.isStudent ? null : this.#whyNothingIsOwed(device, text)
      if (reason) this.#use(reason)
      return !reason
    })
    if (left && !was.isStudent)
      throw new Violation(
        "OFFER",
        `device ${device} showed ${left.value}, which waited for its answer, and has no line of 30 days for it now`,
      )
    // A line that never offered this text "starts its 30 days again" (`design.md`). One
    // that is closed says what the screen has, and keeps its date.
    const offered = before.flatMap(textsOf)
    const isNew = ({ kind, name, value }: Text) =>
      value !== NOTHING &&
      !isEmptyText(value) &&
      !offered.some(
        (one) => one.kind === kind && one.name === name && one.value === value,
      )
    const aged = offers
      .filter(
        ({ offeredAt, closed }) =>
          !closed &&
          this.#leastShown(device, this.#now()) - Date.parse(offeredAt) > DAY,
      )
      .flatMap(textsOf)
      .find(isNew)
    if (aged)
      throw new Violation(
        "OFFER",
        `device ${device} offers ${aged.value} for the first time, in a line that began more than a day ago`,
      )
    // Closed or not, a line has its 30 days.
    // A text that waits keeps its line, and what else is there has had them too.
    const over = before
      .filter(isOver)
      .flatMap(textsOf)
      .filter((text) => !isWaiting(text))
    const open = before.filter((one) => !one.closed && !isOver(one))
    // Like `stillOffers`, they may be about another account.
    if (over.length > 0)
      for (const side of this.#sides)
        side.givenBack += over.map(({ value }) => value).join()
    for (const { kind, record, fields } of itemsOf(open))
      for (const { name, value } of getTextsOf({ kind, fields }, knows)) {
        // Nobody misses a text that is empty.
        const isKept =
          isEmptyText(value) ||
          here.some(
            (one) => one.kind === kind && encode(one.fields[name]) === value,
          )
        if (!isKept)
          throw new Violation(
            "OFFER",
            `device ${device} offered ${value} for ${kind}/${record}, and does not any more`,
          )
      }
    // A calendar, for example: what comes back has no link (D02, 13).
    const empty = itemsOf(offers).find((one) => getTextsOf(one).length === 0)
    if (empty)
      throw new Violation(
        "OFFER",
        `device ${device} offers ${empty.kind}/${empty.record}, which has no text to bring back`,
      )
    const known: readonly Omit<LocalRecord, "record">[] = [
      ...itemsOf(before),
      ...dump.values(),
    ]
    for (const line of offers.filter(({ closed }) => closed))
      for (const { kind, record, fields } of itemsOf([line]))
        for (const { name, value } of getTextsOf({ kind, fields }, knows)) {
          const isKnown =
            isEmptyText(value) ||
            known.some(
              (one) => one.kind === kind && encode(one.fields[name]) === value,
            )
          if (!isKnown)
            throw new Violation(
              "OFFER",
              `device ${device} has ${value} of ${kind}/${record} in a closed line, and never offered it`,
            )
        }
  }

  /** `waiting`: the fields that this device has not finished sending. */
  clockChanged(
    device: number,
    dump: Dump,
    waiting: ReadonlySet<string>,
    by: number,
  ): void {
    const earlier = this.#clocks.get(device) ?? []
    this.#clocks.set(device, [...earlier, { at: this.#now(), by }])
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
      // Once a device has the answer, it only gives the value back after a
      // restore, without a time (D02, 3). A copy may still wait for its own.
      const isWaiting =
        write.holders.has(device) &&
        waiting.has(`${write.key}.${fieldOf(write)}`) &&
        this.#valueIn(dump, write.what) === write.value
      if (!origins.has(write.device) || !isWaiting) continue
      // The account may have the value by an earlier request, which read it from
      // the screen. The edit itself still goes, with the new clock.
      write.isClockChanged = true
      write.isUncertain = true
    }
  }

  /** Typed on this device, or on the one it is a copy of, before the copy was made. */
  #isTypedHere(device: number, write: Write): boolean {
    let until = Infinity
    for (const one of this.#originsOf(device)) {
      if (one === write.device) return write.at <= until
      until = Math.min(until, this.#copiedAt.get(one) ?? Infinity)
    }
    return false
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

  /** The server takes the time on the way for a later time of typing (D02, 2). */
  #isByDelay = (winner: Write, last: Write) =>
    last.at - winner.at <= winner.delay

  /**
   * A creation goes first, with its own time and what the screen shows by then, so
   * also with an edit made since. So does a calendar added again, with the name that
   * it got. The edits between the two were not sent either.
   */
  #findWrongTime(under: Write | null): Write | null {
    for (let one = under; one; one = one.isSent ? null : one.under) {
      if (one.isCreation && one.isUncertain) return one
    }
    return null
  }

  /** These creations go once more, and the server no longer knows them. */
  #goAgain(isGoing: (write: Write) => boolean): void {
    for (const write of [...this.#writes.values()].flat())
      if (write.goesWith && isGoing(write)) write.isUncertain = true
  }

  /** The creation that a device still shows and sends again after a restore. */
  #findTakenAway(what: string, shown: string | null): Write | null {
    const found = (this.#writes.get(what) ?? []).findLast(
      (one) => one.value === shown,
    )
    return found && this.#isForgotten(found) ? found : null
  }

  #findOwn(device: number, what: string, shown: string | null): Write | null {
    const origins = this.#originsOf(device)
    const isOwn = (one: Write) => one.value === shown && origins.has(one.device)
    return (this.#writes.get(what) ?? []).findLast(isOwn) ?? null
  }

  /** What a restore took from the account, and this edit from its screen. */
  #onlyShownBefore({
    what,
    previous,
    account,
    device,
  }: Write): readonly Write[] {
    const found: Write[] = []
    let shown = previous
    // Another device may have brought the same value to another account.
    const isElsewhere = (one: Write) =>
      account !== null && one.account !== null && one.account !== account
    // Typed on another device, which never sent it: this one did not show that.
    const isUnseen = (one: Write) => !one.isSent && !one.holders.has(device)
    for (const one of (this.#writes.get(what) ?? []).toReversed()) {
      if (one.value !== shown || isElsewhere(one) || isUnseen(one)) continue
      const isForgotten = this.#isForgotten(one)
      if (one.isSent && !isForgotten) break
      if (isForgotten) found.push(one)
      shown = one.previous
    }
    return found
  }

  /** What a restore took, and this deletion from the only screen that had it. */
  #onlyShownUntil({ account, key, shown, own }: Deletion): readonly Write[] {
    return [
      ...own.flatMap((write) => this.#onlyShownBefore(write)),
      ...[...this.#writes.values()]
        .flat()
        .filter(
          (write) =>
            write.key === key &&
            write.isTakenAway &&
            this.#isForgotten(write) &&
            !this.#isBack(account, write) &&
            encode(shown[fieldOf(write)]) === write.value,
        ),
    ]
  }

  /** The server no longer knows the ids of the changes: 180 days went by. */
  idsForgotten(): void {
    this.#forgottenAt.push(this.#now())
  }

  /**
   * These fields wait on a device, for an answer or for a request. A backup that
   * comes back later tells it once more: the server forgets nothing then.
   */
  forgot(waiting: readonly Waiting[]): void {
    const forgottenAt = this.#forgottenAt.at(-1) ?? this.#now()
    // One that it never had is no id that it forgets. The later change named the
    // ones that it had replaced before they were sent.
    const known = new Set<Write>()
    for (const write of [...this.#writes.values()].flat())
      if (write.arrivedAt.some((at) => at <= forgottenAt))
        for (let one: Write | null = write; one; one = one.replaced)
          known.add(one)
    for (const write of known)
      if (
        waiting.some(
          ({ field, value, isAlone }) =>
            field === `${write.key}.${fieldOf(write)}` &&
            (!isAlone || encode(value) === write.value),
        )
      )
        write.idForgottenAt = forgottenAt
    this.#goAgain((write) =>
      waiting.some(
        ({ field, value, isCreation }) =>
          isCreation &&
          field === `${write.key}.${fieldOf(write)}` &&
          encode(value) === write.value,
      ),
    )
  }

  /** What was typed in a merged calendar went to the one that stayed. */
  #itemOf(key: string): string {
    const merge = this.#merged.get(key)
    return merge ? this.#itemOf(merge.into) : key
  }

  #seeMerges(side: Side, device: number, before: Dump, after: Dump): void {
    const { dead } = side
    for (const [key, record] of before) {
      if (after.has(key) || record.kind !== "calendar" || dead.has(key))
        continue
      // It went into one calendar, whatever took the place of that one since.
      if (this.#merged.has(key)) continue
      const name = this.#nameOf(key, record)
      for (const [other, one] of after)
        if (this.#nameOf(other, one) === name && this.#itemOf(other) !== key)
          this.#merged.set(key, {
            into: other,
            at: this.#now(),
            course: null,
            side,
            device,
          })
    }
  }

  // --- What the engine does --------------------------------------------------

  /**
   * A device held a download of before a restore, where the item was deleted
   * already, so it takes its own deletion for done. The restore brings the item
   * back, for this deletion as for the one that the account had.
   */
  droppedBefore(device: number, items: ReadonlySet<string>): void {
    const { deletions, unheard } = this.#pendingOf(device)
    for (const deletion of deletions)
      if (
        items.has(deletion.key) &&
        !this.#side(deletion.account).dead.has(deletion.key)
      )
        this.#undo(deletion)
    for (const deletion of unheard)
      if (items.has(deletion.key)) unheard.delete(deletion)
  }

  /**
   * The device heard that the calendar it had removed went into another one after
   * a restore: "the deletion of a merged calendar goes no further" (`design.md`).
   * The student has the other one on the screen. Nothing waits any more.
   *
   * Or the one that this device showed went into the calendar that it had
   * removed: it "becomes the old one again" (D02, 12), and the student keeps it.
   */
  closedDeletions(
    device: number,
    items: ReadonlySet<string>,
    { before, after }: { before: Dump; after: Dump },
  ): void {
    const { deletions, unheard } = this.#pendingOf(device)
    for (const deletion of deletions) {
      const { account, key } = deletion
      const into = this.#itemOf(key)
      const hasTakenIn = [...before.keys()].some(
        (other) => other !== key && this.#itemOf(other) === key,
      )
      const isMerged = (into !== key || hasTakenIn) && after.has(into)
      if (!items.has(key) || !isMerged || !this.#restored.has(account)) continue
      this.#undo(deletion)
      deletions.delete(deletion)
      unheard.delete(deletion)
    }
  }

  /** Also when it came back under another id, from a line where the field was empty. */
  #isCleared = (what: string, value: string): boolean =>
    (this.#writes.get(what) ?? []).some((one) => one.value === NOTHING) ||
    this.#isClearedBefore(what, value)

  /** Before it came back, the text was cleared by a student who had received it. */
  #isClearedBefore = (what: string, value: string): boolean =>
    [...this.#writes].some(([one, writes]) => {
      if (getRestoredWhat(one) !== what) return false
      const text = writes.findLast((write) => write.value === value)
      const later = text ? writes.slice(writes.indexOf(text) + 1) : []
      return (
        (text !== undefined &&
          later.some(
            (clear) =>
              clear.value === NOTHING && this.#hasReplaced(clear, text),
          )) ||
        this.#isClearedBefore(one, value)
      )
    })

  /** Until the account has it, no download takes an own change off the screen. */
  received(
    device: number,
    account: number | null,
    before: Dump,
    { dump: after, offers }: Holding,
    heard: Heard | null,
    ids: readonly string[],
  ): void {
    this.#see(after)
    this.#show(device, after)
    if (account === null) return
    for (const [key, record] of after)
      for (const link of this.#writes.get(
        `${this.#nameOf(key, record)}.${LINK}`,
      ) ?? [])
        if (
          link.key === key &&
          link.device === device &&
          encode(linkOf(record)) !== link.value &&
          this.#isLost(link)
        )
          link.notFound = "over"
    const told = this.#told.get(device) ?? []
    if (ids.length > 0)
      this.#told.set(device, [...told, { at: this.#now(), ids }])
    const { writes, deletions, unheard, fills } = this.#pendingOf(device)
    const side = this.#side(account)
    for (const { course, heardBy } of side.deaths.values())
      if (
        course?.epoch === heard?.epoch &&
        (heard?.position ?? 0) >= (course?.position ?? Infinity)
      )
        heardBy.add(device)
    // A restore brought the item back since that one, and the student deleted it again.
    const isOfBefore = (death: Death, deletion: Deletion) =>
      side.restores.some(({ at }) => at > death.at && at <= deletion.at)
    for (const deletion of unheard) {
      const death = side.deaths.get(deletion.key)
      if (death?.heardBy.has(device) && !isOfBefore(death, deletion))
        unheard.delete(deletion)
    }
    this.#seeMerges(side, device, before, after)
    if ([...side.live.keys()].every((key) => after.has(key)))
      this.#damaged.delete(device)
    const isNew = new Set(
      [...writes.values()].flatMap((one) => (one.isCreation ? [one.key] : [])),
    )
    for (const [what, write] of writes) {
      const [was, is] = [before, after].map((dump) => this.#valueIn(dump, what))
      if (write.device === device && was === write.value)
        write.isToGoneEvent ||= this.#isMetByDeletion(side, write, after)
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
      // Its item was deleted: `#checkOffers` looks at the text. So was the calendar
      // that it went into, and `#checkField` looks at the values.
      const isGone = (key: string) => side.dead.has(key) && !after.has(key)
      const item = what.slice(0, what.lastIndexOf("."))
      const wasIn = [...before].find(
        ([key, record]) => this.#nameOf(key, record) === item,
      )
      if (isGone(write.key) || (wasIn && isGone(wasIn[0]))) {
        writes.delete(what)
        continue
      }
      const event = eventOf(before.get(write.key)?.fields ?? {})
      if (
        isNew.has(write.key) &&
        !write.isCompared &&
        event !== null &&
        isGone(event) &&
        eventOf(after.get(write.key)?.fields ?? {}) !== event
      ) {
        const shown = before.get(write.key)
        const isText =
          !write.isFill &&
          !isEmptyText(write.value) &&
          shown !== undefined &&
          getTextsOf(shown).some(({ name }) => name === fieldOf(write))
        // The account has the task on another event: the text is still there, and waits.
        if (isText && is === write.value) continue
        const isOffered = offers
          .filter(({ closed }) => !closed)
          .flatMap((offer) => [offer, ...offer.tasks])
          .some(
            (one) =>
              one.kind === kindOf(write.key) &&
              encode(one.fields[fieldOf(write)]) === write.value,
          )
        if (isText && !isOffered)
          throw new Violation(
            "TEXT",
            `${write.value} went with the event of ${write.key}, and device ${device} says nothing`,
          )
        // Those that it replaced here before it was sent never travel alone.
        let { replaced } = write
        while (replaced && !replaced.isSent) {
          replaced.isOfGoneEvent = true
          ;({ replaced } = replaced)
        }
        write.isOfGoneEvent = true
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
      // Its calendar went into the one that another device had added again, and that
      // one stays with its link.
      if (
        isLink(write) &&
        this.#merged.get(write.key)?.side === side &&
        is === this.#valueIn(side.live, what)
      ) {
        write.isIgnored = true
        writes.delete(what)
        continue
      }
      // The account deleted the item, and says so on a later page. The device has
      // the typed value in a line already.
      const isOffered = offers
        .filter(({ closed }) => !closed)
        .flatMap((offer) => [offer, ...offer.tasks])
        .some(
          (one) =>
            `${one.kind}/${one.record}` === write.key &&
            encode(one.fields[fieldOf(write)]) === write.value,
        )
      if (side.dead.has(write.key) && isOffered) {
        writes.delete(what)
        continue
      }
      const isReplaced = (this.#writes.get(what) ?? []).some(
        (other) =>
          other.value === is &&
          (other.isUncertain ||
            this.#isByDelay(other, write) ||
            this.#whyTimedLater(other, write) !== null ||
            this.#isAfterForgotten(other, write)),
      )
      const isFill = write.isFill || fills.has(what)
      // A changed date is a copy of its series, where each text of the copy still is.
      const isLost = isFill && !write.isRepair && is === NOTHING
      // Another device brought the same deleted event back first, and never had its rule. This
      // one offers its own again, in a line beside that event. A text gets no such excuse.
      const kind = kindOf(write.key)
      const isBeside =
        fieldOf(write) === "repeat" &&
        [...side.dead].some((dead) => {
          const [, record = ""] = dead.split("/")
          return (
            kindOf(dead) === kind &&
            write.key === `${kind}/${getRestoredId({ kind, record })}` &&
            offers.some(
              (one) =>
                !one.closed &&
                one.kind === kind &&
                one.record === getEarlierId({ ...one, record }) &&
                encode(one.fields[fieldOf(write)]) === write.value,
            )
          )
        })
      if (
        isLost &&
        !isBeside &&
        !this.#isCleared(what, write.value) &&
        !write.excuse
      )
        throw new Violation(
          "VALUE",
          `device ${device} gave ${write.value} for ${what}, and it comes back empty: nobody cleared it`,
        )
      // Typed before this device was copied, and deleted there with its event. This one
      // offers the texts.
      const shown = before.get(write.key)
      const isText =
        shown !== undefined &&
        getTextsOf(shown).some(({ name }) => name === fieldOf(write))
      const isDeletedThere =
        (isOffered || !isText) && this.#isDeletedUnsent(write)
      if (
        isReplaced ||
        write.isUncertain ||
        isFill ||
        write.excuse ||
        isDeletedThere
      ) {
        writes.delete(what)
        continue
      }
      throw new Violation(
        "OWN EDIT",
        `device ${device} typed ${write.value} in ${what}, not in the account yet, and now shows ${is}`,
      )
    }
    for (const deletion of deletions) {
      if (before.has(deletion.key) || !after.has(deletion.key)) continue
      deletion.isBack = isBackElsewhere(deletion, after)
      // It is over, as its event was the one to delete.
      if (deletion.isBack) deletions.delete(deletion)
      else if (deletion.excuse === null)
        throw new Violation(
          "OWN DELETION",
          `device ${device} deleted ${deletion.key}, and a download brought it back`,
        )
    }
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

  /** The calendars that a request added, and that went into another one. */
  #mergedInto(
    side: Side,
    dump: Dump,
    {
      device,
      added,
      refused,
      course,
    }: Pick<Served, "device" | "added" | "refused" | "course">,
  ): void {
    const { live, dead, restores } = side
    if (device === null) return
    for (const key of added) {
      if (dump.has(key) || dead.has(key)) continue
      // The account answers the same until a restore makes it forget the merge.
      const merge = this.#merged.get(key)
      if (
        merge &&
        merge.side === side &&
        // One that was refused went into no other: it may still do so.
        !merge.isRefused &&
        !restores.some(({ at }) => at >= merge.at)
      )
        continue
      const name = this.#names.get(key)
      const into = [...dump, ...live].find(
        ([other, one]) => other !== key && this.#nameOf(other, one) === name,
      )
      if (into) {
        const at = this.#now()
        const isRefused = refused.has(key)
        this.#merged.set(key, {
          into: into[0],
          at,
          course,
          side,
          device,
          isRefused,
        })
        if (name) side.calendars.set(key, name)
      }
    }
  }

  /** Also one that the student had replaced while it was on its way. */
  #arrived(
    account: number,
    device: number,
    dump: Dump,
    {
      sent,
      settled,
      course,
      delay,
    }: Pick<Served, "sent" | "settled" | "course" | "delay">,
  ): void {
    const origins = this.#originsOf(device)
    const findOne = ([what, value]: readonly [string, string]) =>
      (this.#writes.get(what) ?? []).findLast(
        (one) =>
          one.account === account &&
          one.value === value &&
          origins.has(one.device),
      )
    const findAll = (some: Sent) =>
      [...some].flatMap(([what, values]) =>
        [...values].flatMap((value) => findOne([what, value]) ?? []),
      )
    for (const write of findAll(sent)) {
      write.arrivedAt = [...write.arrivedAt, this.#now()]
    }
    const { live } = this.#side(account)
    const isIn = (one: Write) => this.#holds(dump, one)
    const { deaths } = this.#side(account)
    const isLastText = ({ key, what, value }: Write) =>
      deaths.get(key)?.at === this.#now() &&
      encode(this.#textsBeforeDeath(key, settled)[fieldOf({ what })]) === value
    for (const [index, answered] of settled.entries()) {
      const { change, result } = answered
      const { id, kind, record, link, at } = change
      const isRepair = at === null
      // An edit that comes behind its creation in the same request is no creation.
      const isFirstOfItem = !settled
        .slice(0, index)
        .some((one) => one.change.kind === kind && one.change.record === record)
      const isCreation =
        link !== undefined || (!live.has(`${kind}/${record}`) && isFirstOfItem)
      for (const write of findAll(this.toSent([change]))) {
        const isApplied = isFieldTaken(answered, fieldOf(write))
        // The server estimates no time for what a device gives back, and none for
        // a change that it knows already.
        const isNew = this.#isNew(write, { id, at: this.#now() })
        if (!isRepair && isApplied && isNew)
          write.delay = Math.max(write.delay, delay)
        // Its device may not wait for it any more: the item was deleted meanwhile.
        // Taken before, it came back only because another change carried it.
        const isFirst =
          write.acceptedAt.length === 0 &&
          !this.#isReplacedBefore(write, device, this.#now() - delay)
        if (!isRepair && isFirst && isIn(write) && !this.#holds(live, write))
          write.acceptedAt = [...write.acceptedAt, this.#now()]
        const next = settled
          .slice(index + 1)
          .flatMap((later) => findAll(this.toSent([later.change])))
          .filter(({ what }) => what === write.what)
        write.carriers = [
          ...write.carriers,
          {
            id,
            at: this.#now(),
            device,
            delay,
            course: course && {
              ...course,
              position:
                result && "version" in result
                  ? result.version
                  : course.position,
            },
            isCreation,
            isRepair,
            isWritten: isApplied && (isIn(write) || next.some(isIn)),
            isRefused: result?.status === "refused",
            isGone: result?.status === "gone",
            isBeforeDeath: isApplied && isLastText(write),
          },
        ]
        if (result?.status === "gone" && write.device === device)
          write.isToGoneEvent ||= this.#isMetByDeletion(
            this.#side(account),
            write,
            dump,
          )
      }
    }
  }

  /** The student had typed something else there: this one never left the device. */
  #isReplacedBefore(write: Write, device: number, sentAt: number): boolean {
    return (this.#writes.get(write.what) ?? []).some(
      (one) =>
        one.replaced === write && one.device === device && one.at < sentAt,
    )
  }

  /**
   * The texts that the account took from a request before the same request deleted
   * their item: no state of the account shows them.
   */
  #textsBeforeDeath(key: string, settled: readonly Answered[]): Fields {
    const kind = kindOf(key)
    const texts: readonly string[] = isKnownKind(kind)
      ? KINDS[kind].offeredBack
      : []
    return Object.fromEntries(
      settled
        .filter(
          ({ change: { id, kind: of, record }, result }) =>
            `${of}/${record}` === key &&
            result?.status === "ok" &&
            this.#isNew({ key }, { id, at: this.#now() }),
        )
        .flatMap((answered) =>
          Object.entries(answered.change.set ?? {}).filter(
            ([field]) => texts.includes(field) && isFieldTaken(answered, field),
          ),
        ),
    )
  }

  /** The account after a request, and the changes that it settled. */
  served(
    account: number,
    dump: Dump,
    {
      device,
      sent,
      asked,
      settled: answered,
      added,
      refused,
      course,
      delay,
    }: Served,
  ): void {
    this.#see(dump)
    const side = this.#side(account)
    for (const key of dump.keys())
      if (this.#merged.get(key)?.side === side) this.#merged.delete(key)
    this.#mergedInto(side, dump, { device, added, refused, course })
    for (const [key, record] of dump) {
      const name = this.#nameOf(key, record)
      side.known.add(name)
      side.reached.add(key)
      if (record.kind === "calendar") side.calendars.set(key, name)
      if (!side.live.has(key)) side.liveSince.set(key, this.#now())
      if (side.dead.has(key))
        throw new Violation("DELETED", `${key} was deleted and is live again`)
      if (!side.allowed.has(name) && !this.#isFollowing(side, key, record))
        throw new Violation(
          "OTHER ACCOUNT",
          `${key} is in account ${account} without permission`,
        )
    }
    const textsBefore = new Map<string, Fields>()
    const carried = this.toSent(asked)
    for (const [key, { fields }] of side.live)
      if (!dump.has(key)) {
        side.dead.add(key)
        const screens = new Map(this.#screens)
        side.deaths.set(key, {
          at: this.#now(),
          device,
          delay,
          course,
          carried,
          screens,
          heardBy: new Set(),
        })
        const texts = this.#textsBeforeDeath(key, answered)
        textsBefore.set(key, texts)
        side.last.set(key, { ...fields, ...texts })
      }
    // One that no device sent came from nowhere.
    for (const write of [...this.#writes.values()].flat())
      if (
        write.account === account &&
        carried.get(write.what)?.has(write.value) === true &&
        this.#holds(dump, write) &&
        !this.#holds(side.live, write)
      )
        write.enteredAt = [...write.enteredAt, this.#now()]
    if (device !== null)
      this.#arrived(account, device, dump, {
        sent,
        settled: answered,
        course,
        delay,
      })
    const own = device === null ? emptyPending() : this.#pendingOf(device)
    const settled = [...own.writes.values()].filter(
      (write) =>
        write.account === account &&
        // Yes and no come again: an old request, played twice, held the same value.
        write.at <= this.#now() - delay &&
        sent.get(write.what)?.has(write.value) === true,
    )
    // Read from the server after the request: a dead calendar has no link.
    const linkIn = (one: Dump, { key }: Write) => {
      const record = one.get(key)
      return record ? linkOf(record) : null
    }
    const isWithRefused = ({ key }: Write) =>
      asked.some(
        ({ kind, record, set }) =>
          `${kind}/${record}` === key &&
          Object.values(set ?? {}).some((value) => isRefused(encode(value))),
      )
    const isStillRefused = ({ device: from, what }: Write) => {
      const item = what.slice(0, what.lastIndexOf(".") + 1)
      return [...(this.#lastTyped.get(from) ?? [])].some(
        ([field, value]) => field.startsWith(item) && isRefused(value),
      )
    }
    for (const write of settled) {
      write.isCompared ||= dump.has(write.key) || isLink(write)
      const [had, has] = [side.live, dump].map((one) => linkIn(one, write))
      if (isLink(write) && has && has === had && encode(has) !== write.value)
        write.isIgnored = true
      if (isLink(write) && !dump.has(write.key) && isWithRefused(write))
        write.isTurnedAway = true
    }
    for (const write of [...this.#writes.values()].flat())
      if (
        isLink(write) &&
        write.device === device &&
        refused.has(write.key) &&
        sent.get(write.what)?.has(write.value) &&
        this.#isLost(write)
      )
        write.notFound = "refused"
    // Another device gave the calendar since then, and the first to arrive stays.
    for (const write of [...this.#writes.values()].flat()) {
      if (!write.isTurnedAway || write.account !== account) continue
      // Once the student has corrected it, the creation goes again.
      if (!isStillRefused(write)) continue
      const has = side.live.has(write.key) ? null : linkIn(dump, write)
      if (has && encode(has) !== write.value) write.isIgnored = true
    }
    const accepted = new Set(
      settled.filter(
        (write) =>
          this.#valueIn(dump, write.what) === write.value ||
          encode(textsBefore.get(write.key)?.[fieldOf(write)]) === write.value,
      ),
    )
    for (const write of accepted) {
      write.isSent = true
      write.isTurnedAway = false
      if (write.acceptedAt.at(-1) !== this.#now())
        write.acceptedAt = [...write.acceptedAt, this.#now()]
    }
    for (const deletion of own.unheard)
      if (deletion.account === account && sent.has(deletion.key))
        deletion.reachedAt = [...deletion.reachedAt, this.#now()]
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
        ) {
          side.dead.add(deletion.key)
          // The account had refused it, and put it with no other: it is removed alone.
          if (this.#merged.get(deletion.key)?.isRefused)
            this.#merged.delete(deletion.key)
        }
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
    this.#asked = this.#asked.filter(
      (one) =>
        one.account !== account ||
        ![...dump.values()].some(
          ({ kind, fields }) =>
            kind === one.kind && encode(fields[one.name]) === one.value,
        ),
    )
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
      ["subject", "classMark", "dateMark"].includes(kind) &&
      Object.entries(fields).every(
        ([name, value]) =>
          ["rawTitle", "class", "date"].includes(name) ||
          value === null ||
          !value,
      )
    // A mark says nothing without its series, and the account has that one.
    const { live } = this.#side(account)
    const isOfSeriesThere = ({ kind, fields }: LocalRecord) =>
      kind === "dateMark" && hasFamily(live, fields)
    this.allows(
      account,
      new Map(
        [...dump].filter(
          ([, record]) => isEmptied(record) || isOfSeriesThere(record),
        ),
      ),
    )
  }

  /**
   * The data of a device went into an account that it joins. From now on that
   * account may not lose it. Nobody typed it there: it only fills. `from`: the
   * account that this data comes from. `before`: what the device showed.
   */
  added(
    device: number,
    from: number | null,
    account: number,
    { live, before, after }: Record<"live" | "before" | "after", Dump>,
  ): void {
    this.#see(after)
    this.#show(device, after)
    const pending = this.#pendingOf(device)
    const side = this.#side(account)
    if (this.#damaged.has(device) && from !== null && from !== account)
      for (const [key, { fields }] of after) {
        const event = eventOf(fields)
        if (event && !after.has(event)) side.tasksAlone.add(key)
      }
    // The first account may have had it so already.
    const earlier = from === null ? [] : this.#side(from).movedAlone
    for (const [key, event] of [
      ...earlier,
      ...(this.#leftAlone.get(device) ?? []),
    ]) {
      const fields = after.get(key)?.fields
      if (fields && eventOf(fields) === event && !after.has(event))
        side.movedAlone.set(key, event)
    }
    for (const [key, record] of after) {
      const name = this.#nameOf(key, record)
      side.known.add(name)
      const link = { what: `${name}.${LINK}`, value: encode(linkOf(record)) }
      if (
        link.value !== NOTHING &&
        this.#valueIn(before, link.what) === link.value &&
        this.#valueIn(live, link.what) === NOTHING
      )
        this.#heldLinks.push({ ...link, at: this.#now() })
      for (const [field, one] of Object.entries(record.fields)) {
        const what = `${name}.${field}`
        const value = encode(one)
        const isTheirs = this.#fieldsOf(live, name)?.[field] !== undefined
        const writes = this.#writes.get(what) ?? []
        // Cleared is a value like another (D02). Never set is not.
        const isCleared =
          this.#hasField(before, what) && this.#findOwn(device, what, NOTHING)
        const isEmpty = value === NOTHING && !isCleared
        if (isTheirs || isEmpty) continue
        // The first device to sync decides after a restore (D02, 3): this one
        // joins before another gives back what the restore took.
        for (const other of writes)
          if (
            other.account === account &&
            other.isTakenAway &&
            other.value !== value
          )
            other.excuse ??= "restore"
        const own = pending.writes.get(what)
        if (own?.value === value) {
          // Typed before the student started the account again: it only fills too.
          if (own.isFill && own.broughtAt === null)
            // The calendar of the account may be another one, for the same address.
            Object.assign(own, {
              key,
              broughtAt: this.#now(),
              isCreation: false,
            })
          continue
        }
        const same = writes.filter(
          (write) =>
            write.value === value &&
            (write.account === null || write.account === account),
        )
        // Yes and no come again: this device cannot have the one that another
        // device typed since and never sent.
        const known = same.findLast(
          (write) => !this.#isOnlyElsewhere(device, write),
        )
        const write: Write = known ?? {
          step: this.step,
          what,
          key,
          at: this.#now(),
          value,
          previous: null,
          device,
          holders: new Set([device]),
          heard: null,
          account,
          // It goes without a time, so a clock changes nothing (D02, 5).
          isCreation: false,
          isFill: true,
          isRepair: false,
          broughtAt: null,
          replaced: null,
          under: null,
          over: null,
          isUncertain: false,
          goesWith: null,
          isClockChanged: false,
          carriers: [],
          isSent: false,
          idForgottenAt: null,
          isCompared: false,
          arrivedAt: [],
          delay: 0,
          isTakenAway: false,
          acceptedAt: [],
          enteredAt: [],
          hadLost: null,
          beatenBy: null,
          isOfGoneEvent: false,
          isToGoneEvent: false,
          met: [],
          excuse: null,
        }
        if (!known) this.#writes.set(what, [...writes, write])
        if (write.account === null || !known) {
          // Typed in a calendar that the one of the account took the place of.
          const broughtAt = this.#now()
          Object.assign(write, {
            key,
            account,
            isCreation: false,
            isFill: true,
            broughtAt,
          })
        }
        pending.writes.set(what, write)
        pending.fills.add(what)
      }
    }
  }

  /**
   * Another device never sent it, and this one does not have it: it waits there,
   * or that device let it go before the account had it.
   */
  #isOnlyElsewhere(device: number, write: Write): boolean {
    const isWaitingOn = (id: number) =>
      this.#pending.get(id)?.writes.get(write.what) === write
    return (
      !write.isSent &&
      !isWaitingOn(device) &&
      ([...this.#pending.keys()].some(isWaitingOn) ||
        (!write.holders.has(device) && write.enteredAt.length === 0))
    )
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
    others: readonly { dump: Dump }[],
    { offers, told }: LastScreen,
  ): void {
    const { writes, deletions, unheard } = this.#pendingOf(device)
    const { dead, live, givenUp } = this.#side(account)
    const lines = getListed(offers).flatMap((offer) => [offer, ...offer.tasks])
    // Two phones may hold one school link under two ids.
    const toName = (key: string) => this.#names.get(key) ?? key
    const isTold = (what: string) =>
      told === null ||
      told.some(
        ({ kind, record, field }) =>
          `${toName(`${kind}/${record}`)}.${field}` === what,
      )
    // The account kept another text of a deleted item, and offers that one. The
    // last screen shows the two, and the copy set aside has this one (D02, 5).
    const isComparedWithOffer = ({ what, key, value }: Write) =>
      isTold(what) &&
      lines.some(({ kind, record, fields }) => {
        const offered = encode(fields[fieldOf({ what })])
        return (
          `${kind}/${record}` === key &&
          offered !== NOTHING &&
          offered !== value
        )
      })
    for (const [what, write] of writes) {
      if (this.#valueIn(after, what) === write.value) {
        this.#onlyFills(write)
        // The account has it already: nothing waits.
        if (this.#holds(live, write)) writes.delete(what)
        continue
      }
      writes.delete(what)
      if (!dead.has(write.key) || isComparedWithOffer(write))
        this.#excuse([write], "joined")
    }
    // Sent to the account that a restore erased. The one that is back has another
    // value, which stays, and the last screen shows the two (D02, 5).
    for (const write of [...this.#writes.values()].flat()) {
      if (
        write.account === account &&
        write.isFill &&
        write.isTakenAway &&
        this.#holds(before, write) &&
        this.#hasField(live, write.what) &&
        !this.#holds(live, write) &&
        isTold(write.what)
      )
        this.#excuse([write], "joined")
    }
    for (const deletion of deletions) {
      // Another device may still have the item, and not what only this one showed
      // (D02, 9).
      const lost = this.#onlyShownUntil(deletion).filter(
        (write) => !others.some((one) => this.#holds(one.dump, write)),
      )
      this.#excuse(lost, "unheard")
      this.#undo(deletion)
    }
    deletions.clear()
    unheard.clear()
    // Typed twice, it met the event of the account: `joining.ts` checks that.
    const kept = this.#itemsOf(after)
    for (const name of this.#itemsOf(before))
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
      lastTyped: this.#lastTyped.get(device) ?? new Map(),
      shown: new Map(this.#shown.get(device)),
      clocks: this.#clocks.get(device) ?? [],
      told: this.#told.get(device) ?? [],
      taken: this.#taken.get(device) ?? [],
      asked: this.#asked.filter((one) => one.device === device),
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
    this.#copiedAt.set(to, this.#now())
    this.#shown.set(to, new Map(pending.shown))
    this.#show(to, dump)
    this.#clocks.set(to, pending.clocks)
    this.#told.set(to, pending.told)
    this.#taken.set(to, pending.taken)
    this.#asked = [
      ...this.#asked,
      ...pending.asked.map((one) => ({ ...one, device: to })),
    ]
    for (const write of [...this.#writes.values()].flat()) {
      if (write.holders.has(from) && this.#holds(dump, write))
        write.holders = new Set([...write.holders, to])
    }
    this.#pending.set(to, copyOf(pending))
    this.#lastTyped.set(to, pending.lastTyped)
    if (pending.isDamaged) this.#damaged.add(to)
  }

  /**
   * One more device after a restore. The first one to sync decides (D02, 3), and
   * this one may send another value than what the restore took.
   */
  returned(account: number, giver: Giver | null): void {
    if (!giver) return
    const { live, restores } = this.#side(account)
    const restoredAt = restores.at(-1)?.at ?? 0
    // A repair wins over nothing. A value that the backup had too is no repair.
    // It may come from another device than the one that typed it.
    const isGivenBack = (write: Write) =>
      this.#holds(live, write) &&
      [...write.arrivedAt, ...write.enteredAt].some((at) => at > restoredAt)
    for (const write of [...this.#writes.values()].flat())
      if (
        write.account === account &&
        write.isTakenAway &&
        canGive(giver, write) &&
        !this.#holds(giver.dump, write) &&
        // It has no time, so an edit that still waits here wins over it (D02, 3, and
        // D11).
        (giver.waiting.has(`${write.key}.${fieldOf(write)}`) ||
          !isGivenBack(write)) &&
        !this.#isSilent(giver, live, write)
      ) {
        const shown = this.#valueIn(giver.dump, write.what)
        const others = (this.#writes.get(write.what) ?? []).filter(
          ({ value }) => value === shown,
        )
        // With what it had replaced before it was sent, which nobody compared.
        for (let one: Write | null = write; one; one = one.replaced)
          if (one === write || !one.isSent) this.#meet(one, others)
      }
  }

  /**
   * The account has taken it since its last restore, from any device. What that
   * restore took explains no loss any more.
   */
  #isBack(account: number, { enteredAt }: Write): boolean {
    const restoredAt = this.#side(account).restores.at(-1)?.at ?? 0
    return enteredAt.some((at) => at > restoredAt)
  }

  /** Values that may reach the account now, in place of this one. */
  #meet(write: Write, others: readonly Write[]): void {
    const at = this.#now()
    const met = others.map((other) => ({
      write: other,
      at,
      saved: this.#savedAfter(other),
    }))
    write.met = [...write.met, ...met]
  }

  /** The account never took it, and the last backup has this later value. */
  #savedAfter({ what, at, account, isSent }: Write): Write | null {
    const restores = account === null ? [] : this.#side(account).restores
    const last = restores.at(-1)
    if (!last || isSent) return null
    // The same value may have been typed again after the backup.
    const saved = (this.#writes.get(what) ?? []).findLast(
      (one) => one.at <= last.backUp.at && this.#isTimed(one, restores),
    )
    return saved && saved.at > at ? saved : null
  }

  /**
   * The backup of the last restore has this value with its time. One that a device had
   * only given back before that backup has no time there: it wins over nothing (D02, 3).
   */
  #isTimed(write: Write, restores: readonly Restored[]): boolean {
    const last = restores.at(-1)
    if (!last || !this.#holds(last.backUp.live, write)) return false
    const spans = getSpans(restores.slice(0, -1), last.backUp.at)
    return write.arrivedAt.some((time) => isIn(spans, time))
  }

  /** One of them did, and the account took it: the first one to sync decides. */
  #isPassed = ({ met }: Write, value: string) =>
    met.some(
      ({ write, at, saved }) =>
        write.value === value &&
        // Older than the value of the backup, it wins over nothing that takes the
        // place of that value, unless its time was wrong (D02, 2 and 3).
        (saved === null ||
          write.isUncertain ||
          this.#isByDelay(write, saved)) &&
        // Sent by the device that typed it, or given back by another one.
        [...write.arrivedAt, ...write.enteredAt].some((one) => one > at),
    )

  /** Texts that a deletion threw away while the account did not have them. */
  #onlyOffered(offers: readonly OfferedText[]): Write[] {
    const lines = offers.flatMap((offer) => [offer, ...offer.tasks])
    return [...this.#writes.values()].flat().filter(
      ({ what, value, isSent, isTakenAway }) =>
        // A text, or a time. Yes, no and nothing say too little.
        (!isSent || isTakenAway) &&
        /^["{]/u.test(value) &&
        lines.some(
          // The earlier text of an item is offered under an id of its own.
          ({ kind, fields }) =>
            kind === kindOf(what) &&
            encode(fields[fieldOf({ what })]) === value,
        ),
    )
  }

  /**
   * This device stops holding the data of the account. What no other device has
   * and what the account never had is lost, for a reason. `told` is what the
   * student read before removing the data. `hasHeard`: the device could ask the
   * server first, or had compared its data with the account since the last
   * restore. Then nothing goes without a word (D02, 9). `isGone`: it was told that
   * a restore erased the account, so no deletion waits for it any more.
   */
  leaves(
    device: number,
    account: number,
    { dump, offers }: Holding,
    others: readonly { id: number; dump: Dump }[],
    reason: Exception,
    said: {
      told: ReadonlySet<string>
      hasHeard: boolean
      isGone: boolean
    } | null = null,
  ): void {
    // It answered for the texts of this account only.
    this.#asked = this.#asked.filter((one) => one.device !== device)
    this.#leftAlone.set(
      device,
      this.#findWaitingAlone(device, dump, this.#side(account)),
    )
    const { writes, deletions } = this.#pendingOf(device)
    this.#left.set(device, {
      holding: { dump, offers },
      reason,
      at: this.#now(),
    })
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
          // The calendar may have gone into another one first (D05).
          (one) => dead.has(this.#itemOf(one)),
        )
      const missing = unsaid.find(
        (one) =>
          !this.#holds(live, one) &&
          !isDead(one) &&
          // Another calendar at this address, removed before anybody had it.
          !this.#isRemoved(account, one.key) &&
          // The server lost that calendar, so its link opens nothing any more.
          !(isLink(one) && this.#isLost(one)) &&
          !(this.#writes.get(one.what) ?? []).some(
            // What only follows a series loses to what a student typed before it too.
            (other) =>
              (other.at > one.at || (one.isFill && !other.isFill)) &&
              this.#holds(live, other),
          ),
      )
      if (missing)
        throw new Violation(
          "SIGN OUT",
          `device ${device} knows of the restore, and says nothing of ${missing.what}, which only it holds`,
          missing,
        )
    }
    // The student asked for this text back: its item is what the list names. What
    // the student wrote over it since is no loss, and `keepsAsked` sees any other.
    const taken = this.#taken.get(device) ?? []
    // What the next sign-in shows is in no list. A task without its event is on the
    // screen too (edge case 124), unless the account deleted that event.
    const { live: held, dead } = this.#side(account)
    const isShownNext = (key: string, name: string, value: string) => {
      const fields = held.get(key)?.fields
      const event = eventOf(fields ?? {})
      return (
        encode(fields?.[name]) === value &&
        !(event && dead.has(this.#itemOf(event)))
      )
    }
    const isItemTold = (item: LocalRecord) => {
      const texts = getTextsOf(item)
      const ids = [item.record, getEarlierId(item)]
      const isTaken = taken.some(
        (one) =>
          one.kind === item.kind &&
          [one.record, getEarlierId(one)].some((id) => ids.includes(id)) &&
          toText(getTextsOf(one)) === toText(texts),
      )
      const isShownUntold = getRestoredKeys(item).some(
        (key) =>
          !said?.told.has(key) &&
          texts.some(
            ({ name, value }) =>
              encode(dump.get(key)?.fields[name]) === value &&
              !isShownNext(key, name, value),
          ),
      )
      return isTaken && !isShownUntold
    }
    const isListed = (offer: OfferedText) =>
      !said ||
      said.told.has(`${offer.kind}/${offer.record}`) ||
      (offer.restored && [offer, ...offer.tasks].every(isItemTold))
    const unsaid = offers.find(
      (one) =>
        this.#now() - Date.parse(one.offeredAt) <= 30 * DAY && !isListed(one),
    )
    if (unsaid)
      throw new Violation(
        "SIGN OUT",
        `device ${device} says nothing of ${unsaid.kind}/${unsaid.record}, which it offers back`,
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
    // Typed elsewhere and never sent: what this device shows is an earlier equal value.
    const isOnlyElsewhere = ({ arrivedAt, enteredAt, holders }: Write) =>
      arrivedAt.length + enteredAt.length === 0 && !holders.has(device)
    // The only device that could give back what the server forgot.
    if (this.#restored.has(account))
      excuseTaken(
        [...this.#writes.values()].flat().filter(
          (write) =>
            write.account === account &&
            // What waits is in the list of this device, restore or not.
            writes.get(write.what) !== write &&
            this.#holds(dump, write) &&
            !isOnlyElsewhere(write) &&
            !isElsewhere(write) &&
            !isStillIn(this.#side(account).live, write) &&
            !others.some((other) => isStillIn(other.dump, write)),
        ),
      )
    // What a restore took, and an edit of this device that leaves with it hid. A copy
    // of the calendar, added again, may have taken the place of that edit since.
    const withReplaced = (write: Write | null): Write[] =>
      write ? [write, ...withReplaced(write.replaced)] : []
    if (this.#restored.has(account))
      excuseTaken(
        [...writes.values()]
          .flatMap(withReplaced)
          .flatMap((write) => this.#onlyShownBefore(write))
          .filter(
            (write) =>
              !isElsewhere(write) &&
              !others.some((other) => isStillIn(other.dump, write)),
          ),
      )
    // The account deleted it, or its event, and it left the screen: nothing waits
    // any more. Its text is in an offer, which `#onlyOffered` looks at.
    const isOver = ({ what, key }: Write) =>
      !dump.has(key) &&
      [key, ...this.#ownersOf(what.slice(0, what.lastIndexOf(".")))].some(
        (one) => dead.has(one),
      )
    // The calendar went into one of the account, which keeps its own values (D05).
    const isOfOther = ({ what, key, isFill }: Write) =>
      isFill &&
      this.#itemOf(key) !== key &&
      this.#valueIn(this.#side(account).live, what) !== NOTHING
    const waiting = [...writes.values()].filter(
      (write) => !isElsewhere(write) && !isOver(write) && !isOfOther(write),
    )
    const silent = waiting.find((one) => said && !isSaid(one) && !one.excuse)
    if (silent)
      throw new Violation(
        "SIGN OUT",
        `device ${device} says nothing of ${silent.what}, which waits`,
        silent,
      )
    this.#excuse(waiting, reason)
    for (const deletion of deletions) {
      if (others.some(({ id }) => this.#pendingOf(id).deletions.has(deletion)))
        continue
      // A restore took it, and another device will give it back.
      const isLive = [
        this.#side(account).live,
        ...others.map((one) => one.dump),
      ].some((one) => one.has(deletion.key))
      // The deletion of an event takes its tasks along: the event is enough.
      const isTold = [deletion.key, eventOf(deletion.shown)].some(
        (key) => key && said?.told.has(key),
      )
      if (said && !said.isGone && isLive && !isTold)
        throw new Violation(
          "SIGN OUT",
          `device ${device} says nothing of the deletion of ${deletion.key}, which waits`,
        )
      this.#excuseDeletion(deletion, reason)
      this.#excuse(this.#onlyShownUntil(deletion), reason)
    }
    const side = this.#side(account)
    const kept = new Set(
      [side.live, ...others.map((other) => other.dump)].flatMap((one) => [
        ...this.#itemsOf(one),
      ]),
    )
    for (const name of this.#itemsOf(dump))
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
    // Another device deleted the event, and a restore took the task from the account.
    const isDone = ({ key, goneWith }: Deletion) =>
      goneWith !== null && dead.has(goneWith) && !live.has(key)
    return (
      [...deletions].every(isDone) &&
      [...writes].every(
        ([what, write]) =>
          this.#valueIn(dump, what) === this.#valueIn(live, what) ||
          isOver(write),
      )
    )
  }

  /** One request may send two calendars of the same address, each with its link. */
  toSent = (changes: readonly AnyChange[]): Sent => {
    const sent = new Map<string, Set<string>>()
    const send = (what: string, value: string) =>
      sent.set(what, (sent.get(what) ?? new Set()).add(value))
    for (const change of changes) {
      const { kind, record, set = {}, link } = change
      const key = `${kind}/${record}`
      const name = this.#names.get(key) ?? key
      if (change.delete) {
        send(key, "")
        continue
      }
      const fields = link ? { ...set, [LINK]: link } : set
      for (const [field, value] of Object.entries(fields))
        send(`${name}.${field}`, encode(value))
    }
    return sent
  }

  // --- The server ------------------------------------------------------------

  /** A link of a lost calendar gives nothing any more, and wins over nothing. */
  calendarsLost(tokens: ReadonlySet<string>): void {
    const values = new Set([...tokens].map(encode))
    for (const token of tokens) this.#lostLinks.add(token)
    const isLost = (write: Write) => isLink(write) && values.has(write.value)
    for (const write of [...this.#writes.values()].flat())
      if (isLost(write) && !write.isFill) {
        write.isFill = true
        this.#madeFill.add(write)
      }
    for (const { writes } of this.#pending.values())
      for (const [what, write] of writes)
        if (isLost(write)) {
          writes.delete(what)
          this.#noLongerWaiting = [
            ...this.#noLongerWaiting,
            { writes, what, write },
          ]
        }
  }

  #isLost = ({ value }: Write) =>
    this.#lostLinks.has(JSON.parse(value) as string)

  /** A restore brought these calendars back: their links work again. */
  calendarsBack(tokens: ReadonlySet<string>): void {
    for (const token of tokens) this.#lostLinks.delete(token)
    this.#waitAgain()
  }

  /**
   * A calendar that was refused stays on its device, also when a restore brings it
   * back, until the student changes it (D05). A link that is over never comes back by
   * itself: "Otherwise the student adds it again" (D02, 3).
   */
  #waitAgain(): void {
    const isBack = (write: Write) => !write.notFound && !this.#isLost(write)
    for (const { writes, what, write } of this.#noLongerWaiting)
      if (isBack(write) && !writes.has(what)) {
        writes.set(what, write)
        // A restore had taken the calendar, and the link will be sent after all.
        if (isLink(write) && write.excuse === "restore") write.excuse = null
      }
    this.#noLongerWaiting = this.#noLongerWaiting.filter(
      ({ write }) => !isBack(write),
    )
    for (const write of this.#madeFill)
      if (isBack(write)) {
        write.isFill = false
        this.#madeFill.delete(write)
      }
  }

  /** This device sent and read all that it could, since this moment. */
  synced(
    { id: device, account }: { id: number; account: number | null },
    from: number,
    queue: readonly QueueRow[],
  ): void {
    // A refused value of an item that the account has holds nothing else back.
    const refused = queue.flatMap((row) =>
      row.action === "create" && row.refused.length > 0
        ? [`${row.kind}/${row.record}`]
        : [],
    )
    this.#syncs.push({
      device,
      account,
      from,
      to: this.#now(),
      refused: new Set(refused),
    })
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

  /** The restored server has what was backed up, a cleared field included. */
  #checkRestored(account: number, dump: Dump, { live }: BackUp): void {
    for (const key of new Set([...live.keys(), ...dump.keys()])) {
      const [before, after] = [live, dump].map((one) => {
        const found = one.get(key)
        const link = found ? linkOf(found) : null
        const isLost = link !== null && this.#lostLinks.has(link)
        return encode(found && [found.fields, isLost ? null : link])
      })
      if (before !== after)
        throw new Violation(
          "RESTORED",
          `account ${account} has ${after} for ${key}, and the backup has ${before}`,
        )
    }
  }

  /**
   * `ahead`: the devices that can give back what the server forgot. `out`: those
   * that can when they sign in again. `back`: 0 for the last backup. `holders`:
   * every device with data of this account. `everybody`: what each device shows, in
   * this account or not.
   */
  serverRestored(
    account: number,
    dump: Dump,
    devices: readonly Dump[],
    ahead: readonly Giver[],
    out: readonly Giver[],
    back: number,
    holders: readonly Holder[],
    everybody: readonly Dump[],
  ): void {
    this.#restored.add(account)
    const side = this.#side(account)
    const backUp = side.backUps.at(-1 - (back % (side.backUps.length || 1)))
    if (!backUp) throw new Error("A restore needs a backup")
    this.#checkRestored(account, dump, backUp)
    for (const one of holders)
      for (const [key, event] of this.#findWaitingAlone(one.id, one.dump, side))
        side.movedAlone.set(key, event)
    // Before this restore counts: it explains nothing that was lost by then.
    for (const write of [...this.#writes.values()].flat()) {
      if (write.account !== account || !side.live.has(write.key)) continue
      const value = this.#valueIn(side.live, write.what)
      const why = this.#whyLost(write, value)
      if (why) write.beatenBy = value
      write.hadLost ??= why
    }
    side.restores.push({ at: this.#now(), backUp, before: side.live, holders })
    const waiting = new Set(
      [...this.#pending.values()].flatMap((one) => [...one.writes.values()]),
    )
    // What was lost before this restore, it did not take. A deletion that threw a
    // text away may be taken itself: the item then comes back without that text.
    const wasThere = (write: Write) =>
      side.dead.has(this.#itemOf(write.key)) ||
      [side.live, ...holders.map((one) => one.dump)].some((one) =>
        this.#holds(one, write),
      )
    // Beaten before the restore, and no device holds it: it was lost by then. So were
    // those that it had taken the place of on its device before they were sent.
    for (const write of [...this.#writes.values()].flat())
      if (
        write.account === account &&
        write.hadLost &&
        !waiting.has(write) &&
        !everybody.some((held) => this.#holds(held, write))
      )
        this.#excuse([write], write.hadLost)
    // The account took it, and its device never had the answer.
    const isQueuedOn = (one: Giver, write: Write) =>
      one.waiting.has(`${write.key}.${fieldOf(write)}`) &&
      this.#holds(one.dump, write)
    const isSentAgain = (write: Write) =>
      [...ahead, ...out].some((one) => isQueuedOn(one, write))
    // It had lost to a later value, which the restore meets now.
    const lostToLater = (write: Write, writes: readonly Write[]) =>
      write.isCompared &&
      writes.some(
        (one) =>
          one.at > write.at &&
          one.acceptedAt.some((at) => at > (write.acceptedAt.at(-1) ?? 0)) &&
          wasThere(one),
      )
    // The device shows and sends these words because its student typed them again since.
    const isTypedAgain = (write: Write, writes: readonly Write[]) =>
      lostToLater(write, writes) &&
      writes.some(
        (one) =>
          one.at > write.at &&
          one.device === write.device &&
          one.value === write.value,
      )
    // It goes again with its time, so no value that comes back takes its place.
    const waits = (write: Write, writes: readonly Write[]) =>
      waiting.has(write) ||
      (!isTypedAgain(write, writes) &&
        [...ahead, ...out].some(
          (one) => one.device === write.device && isQueuedOn(one, write),
        ))
    const spans = getSpans(side.restores, backUp.at)
    for (const writes of this.#writes.values()) {
      let isTaken = false
      let olderWaiting: readonly Write[] = []
      // The last one first: what it had replaced goes with it.
      for (const write of writes.toReversed()) {
        const givers = ahead.filter((one) => canGive(one, write))
        const isLacked = !this.#hasField(dump, write.what)
        // A device that holds the value of the backup sends nothing (D02, 3).
        const isAgreed = givers.every(
          (one) =>
            this.#holds(one.dump, write) || this.#isSilent(one, dump, write),
        )
        // A device that typed the same value itself sends its own, which the judge asks
        // for by itself, and never this one. Signed out, it sends nothing until it is back.
        const isItsOwn = ({ device }: Giver) =>
          device !== write.device &&
          writes.some(
            (one) =>
              one.device === device &&
              one.value === write.value &&
              waiting.has(one),
          )
        // A value comes again: the backup may hold the earlier one, and the value
        // in between comes back from a device that has it.
        // The one that the account had by then is there, whoever typed it again.
        const isInBackup =
          this.#holds(dump, write) &&
          (writes.filter(({ value }) => value === write.value).length === 1 ||
            write.enteredAt.some((at) => isIn(spans, at)))
        const isSame =
          this.#holds(dump, write) && this.#holds(side.live, write) && isAgreed
        const isKept =
          write.account !== account ||
          waits(write, writes) ||
          isInBackup ||
          isSame ||
          // No device gives a link back by itself.
          (!isLink(write) &&
            !isTypedAgain(write, writes) &&
            [...givers, ...out.filter((one) => canGive(one, write))].some(
              // An older version sends what the account lacks, once it is updated.
              (one) =>
                (canSay(one, write) || isLacked) &&
                this.#holds(one.dump, write) &&
                !isItsOwn(one),
            ) &&
            isAgreed)
        // This restore gave back the link that an earlier one had taken, or the
        // calendar of a link that its device still sends.
        if (
          isLink(write) &&
          write.excuse === "restore" &&
          (isInBackup || waiting.has(write))
        )
          write.excuse = null
        isTaken ||= !isKept && wasThere(write)
        // With what it had replaced before it was sent, which nobody compared.
        if (!isKept && (isTaken || lostToLater(write, writes))) {
          const isOnOldApp =
            !isLacked &&
            [...ahead, ...out].some(
              (one) => !canSay(one, write) && this.#holds(one.dump, write),
            )
          this.#excuse([write], isOnOldApp ? "oldApp" : "restore")
        }
        if (write.account === account && write.isSent && !isInBackup)
          write.isTakenAway = true
        // The account had it until now, and the backup does not, or only without its time.
        if (
          write.account === account &&
          this.#holds(side.live, write) &&
          !this.#isTimed(write, side.restores)
        )
          olderWaiting = writes.filter(
            (one) =>
              one.value !== write.value &&
              (one.isSent
                ? isSentAgain(one)
                : everybody.some((held) => this.#holds(held, one))),
          )
        if (write.account === account && !waits(write, writes))
          this.#meet(
            write,
            olderWaiting.filter(({ at }) => at < write.at),
          )
      }
    }
    // The account forgets a deletion of after the backup, sent already.
    const isWaiting = (deletion: Deletion) =>
      [...this.#pending.values()].some((one) => one.deletions.has(deletion))
    for (const deletion of this.#deletions)
      if (
        deletion.account === account &&
        !backUp.dead.has(deletion.key) &&
        !isWaiting(deletion) &&
        // It was never sent (D04), so no restore takes it.
        deletion.excuse !== "signedOut"
      ) {
        // The account had it: what happened to its device no longer matters.
        if (side.dead.has(deletion.key) || deletion.undoneAt.length === 0) {
          deletion.excuse = null
          this.#undo(deletion)
        }
      }
    side.dead = new Set(backUp.dead)
    side.reached = new Set(backUp.reached)
    side.live = dump
    // The account forgot these merges, and a device still has the calendar.
    for (const [key, merge] of this.#merged)
      if (
        merge.side === side &&
        !isIn(spans, merge.at) &&
        everybody.some((held) => held.has(key))
      )
        this.#merged.delete(key)
    for (const write of [...this.#writes.values()].flat()) {
      // Given back without a time, it has no wrong one any more.
      if (
        write.account === account &&
        write.isTakenAway &&
        !waiting.has(write) &&
        !isSentAgain(write)
      )
        write.isUncertain = false
      if (
        write.isClockChanged &&
        this.#isForgotten(write) &&
        isSentAgain(write)
      )
        write.isUncertain = true
    }
    this.#goAgain(
      (write) =>
        write.goesWith !== null &&
        this.#isForgotten(write.goesWith) &&
        [...ahead, ...out].some(
          (one) =>
            one.creations.has(`${write.key}.${fieldOf(write)}`) &&
            this.#holds(one.dump, write),
        ),
    )
    const held = new Set(
      [dump, ...devices, ...[...ahead, ...out].map((one) => one.dump)].flatMap(
        (one) => [...this.#itemsOf(one)],
      ),
    )
    for (const name of [...side.known, ...side.calendars.keys()])
      if (!held.has(name)) side.givenUp.add(name)
  }

  /**
   * The tasks that a device shows on an event that this account deleted, that went from
   * the device too, while what puts the task there waits for its answer.
   */
  #findWaitingAlone(device: number, dump: Dump, { dead, live }: Side) {
    const { writes } = this.#pendingOf(device)
    return [...dump].flatMap(([key, record]): [string, string][] => {
      const event = eventOf(record.fields)
      if (!event || dump.has(event) || !dead.has(event)) return []
      const owner = writes.get(`${this.#nameOf(key, record)}.owner`)
      if (owner?.value !== encode(record.fields.owner)) return []
      // One created on that event and never moved goes with it, unless the account has it.
      return owner.isCreation && !live.has(key) ? [] : [[key, event]]
    })
  }

  /**
   * Why the account does not have this event: it never had it, or a restore took it away,
   * and it was on the phone that made it only. That one was lost or erased, its student
   * removed the data or joined another account, or it is still signed out.
   */
  #whyOnPhoneOnly(account: number, event: string): Exception | null {
    const writes = [...this.#writes.values()]
      .flat()
      .filter((write) => write.key === event && write.account === account)
    const reasons = ["lostDevice", "removed", "joined", "notSentYet"]
    const isOnPhoneOnly = (write: Write) =>
      write.excuse !== null &&
      (this.#isForgotten(write)
        ? [...reasons, "unheard", "restore"].includes(write.excuse)
        : reasons.includes(write.excuse) &&
          !write.isSent &&
          write.arrivedAt.length === 0)
    return writes.every(isOnPhoneOnly) ? (writes[0]?.excuse ?? null) : null
  }

  isMovedAlone(account: number, task: string, event: string): boolean {
    return this.#side(account).movedAlone.get(task) === event
  }

  // --- The end ---------------------------------------------------------------

  #use(reason: Exception, lost?: Write, kept?: Write): void {
    if (lost) this.losses.push({ lost, kept: kept ?? null, reason })
    this.used.set(reason, (this.used.get(reason) ?? 0) + 1)
  }

  /** A device that is signed out at the end still holds its own changes. */
  stillOut(device: number, account: number | null, holding: Holding): void {
    const { dump } = holding
    if (account === null) return
    this.#left.set(device, {
      holding,
      reason: "notSentYet",
      at: this.#now(),
    })
    for (const name of this.#itemsOf(dump))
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
    for (const { id, dump, refusedItems } of devices) {
      // Also what the account had taken before a restore: it is still there.
      const isStillThere = (write: Write) =>
        write.account === account &&
        this.#holds(dump, write) &&
        !this.#isBack(account, write)
      const waiting = [
        ...this.#pendingOf(id).writes.values(),
        ...[...this.#writes.values()].flat().filter(isStillThere),
      ]
      this.#excuse(
        waiting.filter(({ key }) => refusedItems.has(key) && !live.has(key)),
        "refused",
      )
    }

    for (const [key, { fields }] of live) {
      const event = eventOf(fields)
      if (event && !live.has(event)) {
        // One refused item stays on its device, and the rest continues.
        const isRefusedEvent = [...this.#writes.values()]
          .flat()
          .some((write) => write.key === event && write.excuse === "refused")
        const isAlone = side.tasksAlone.has(key)
        const isMovedAlone = side.movedAlone.get(key) === event
        const why = isRefusedEvent
          ? "refused"
          : isAlone
            ? "taskAlone"
            : isMovedAlone
              ? "movedAlone"
              : this.#whyOnPhoneOnly(account, event)
        if (side.reached.has(event) || why === null)
          throw new Violation(
            "NO EVENT",
            `${key} is live, and its event is not`,
          )
        this.#use(why)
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
        // The student saw both. One that another device added is not a copy.
        const isCopy = [...deletion.screen].some(
          (key) =>
            key !== deletion.key &&
            live.has(key) &&
            this.#names.get(key) === deletion.item,
        )
        if (isCopy) this.#use("duplicate")
        continue
      }
      if (isBackElsewhere(deletion, live)) continue
      if (deletion.excuse === null)
        throw new Violation(
          "DELETED",
          `${deletion.key} was deleted on device ${deletion.device} and is live`,
        )
      const isInPlaceOfNew =
        deletion.excuse === "restoredItem" &&
        [...this.#merged].some(
          ([key]) =>
            this.#itemOf(key) === deletion.key && this.#isOldBack(account, key),
        )
      this.#use(isInPlaceOfNew ? "restoredCalendar" : deletion.excuse)
    }

    const gone = deleted.filter(this.#isForGood)
    const isDeleted = new Set(gone.map(({ item }) => item))
    // A task that went with its event on a device can be on another one in the account. A
    // device whose move to that event still waited deletes the task by its own name.
    const isOnOthers = ({ key, goneWith }: Deletion) =>
      [...this.#ownersOf(key)].some((event) => event !== goneWith)
    const isDeletedAlone = new Set(
      gone
        .filter(
          (deletion) =>
            deletion.goneWith === null ||
            !isOnOthers(deletion) ||
            (deletion.isMoveWaiting && !this.#isMoveBeaten(account, deletion)),
        )
        .map(({ item }) => item),
    )
    for (const name of side.known) {
      if (names.has(name) || isDeletedAlone.has(name) || side.givenUp.has(name))
        continue
      if (this.#wentWithEvent(account, name, isDeleted)) continue
      if (devices.some(({ dump }) => this.#namesOf(dump).has(name))) continue
      throw new Violation(
        "GONE",
        `${name} is gone from account ${account}, and nobody deleted it`,
      )
    }

    this.#checkCalendars(account, devices)

    for (const [key, record] of live) {
      const name = this.#nameOf(key, record)
      for (const what of this.#writes.keys())
        if (what.startsWith(`${name}.`))
          this.#checkField(account, what, this.#valueIn(live, what))
    }
    this.#checkOffers(account, deleted, devices)
  }

  /**
   * The event of this task was deleted, or the task went to a deleted one. A move that
   * lost to a newer one takes no task away (D02).
   */
  #wentWithEvent(
    account: number,
    task: string,
    isDeleted: ReadonlySet<string>,
  ): boolean {
    const { dead, deaths, last } = this.#side(account)
    const [death, fields] = [deaths.get(task), last.get(task)]
    // The account never had it: it went before its device could send it.
    if (!dead.has(task) || !death || !fields)
      return [...this.#ownersOf(task)].some((event) => isDeleted.has(event))
    const isOnDeleted = (owner: Fields[string] | undefined) => {
      const event = eventOf({ owner: owner ?? null })
      return event !== null && isDeleted.has(event)
    }
    if (isOnDeleted(fields.owner)) return true
    const owners = this.#writes.get(`${task}.owner`) ?? []
    const kept = owners.filter(
      (write) =>
        write.account === account &&
        write.isSent &&
        write.value === encode(fields.owner),
    )
    const isWinner = (move: Write) =>
      kept.length === 0 || kept.some((write) => this.#couldWin(move, write))
    return owners.some(
      (move) =>
        // Also from another device, which gives it back after a restore.
        death.carried.get(move.what)?.has(move.value) === true &&
        isOnDeleted(JSON.parse(move.value) as Fields[string]) &&
        isWinner(move),
    )
  }

  /** The time of this move, as the server counts it, may be the later one. */
  #couldWin(move: Write, other: Write): boolean {
    return (
      move.at > other.at ||
      move.isUncertain ||
      other.isUncertain ||
      this.#isByDelay(move, other) ||
      this.#whyTimedLater(move, other) !== null ||
      this.#isAfterForgotten(move, other)
    )
  }

  /**
   * The account had a later move of this task than the one that waited on the device
   * that deleted its event, and that device had not received it: the task stays where
   * that one put it (D02). The server counts the time of the waiting one from the request
   * that deleted the event, and at equal times the deletion wins. A move that is given
   * back after a restore has no time: it loses to each one that was not received.
   */
  #isMoveBeaten(account: number, deletion: Deletion): boolean {
    const { item, key, device, at } = deletion
    const death = this.#side(account).deaths.get(key)
    const owners = this.#writes.get(`${item}.owner`) ?? []
    const move = owners.findLast(
      (one) => one.holders.has(device) && one.at <= at,
    )
    if (!death || !move) return false
    const isKnown = (one: Write) =>
      this.#isTypedHere(device, one) ||
      this.#hasReceived(move, one, { at, device })
    const isGivenBack = move.carriers.some(({ id }) =>
      this.#isTold(device, id, { by: at }),
    )
    const typed =
      move.at + death.delay - this.#movedBy(device, move.at, death.at)
    // A request that arrives once more changes nothing, whatever its time looks like.
    const isLater = (one: Write) =>
      one.carriers.some(
        (carrier) =>
          this.#isNew(one, carrier) &&
          this.#typedForServer(one, carrier) > typed,
      )
    return owners.some(
      (one) =>
        one.account === account &&
        one.arrivedAt.some((time) => time <= death.at) &&
        !one.isTakenAway &&
        !isKnown(one) &&
        (isGivenBack || isLater(one)),
    )
  }

  /**
   * Each calendar that the account had, by its own key: another one at the same
   * address does not say where this one went.
   */
  #checkCalendars(account: number, devices: readonly Witness[]): void {
    const { calendars, givenUp, live } = this.#side(account)
    for (const [key, name] of calendars) {
      if (live.has(this.#itemOf(key)) || this.#isRemoved(account, key)) continue
      if (givenUp.has(key)) continue
      if (devices.some(({ dump }) => dump.has(key))) continue
      const why = this.#whyTakenAlong(account, key)
      if (why === null)
        throw new Violation(
          "GONE",
          `${key} (${name}) is gone from account ${account}, and nobody deleted that one`,
        )
      if (why !== "seen") this.#use(why)
    }
  }

  /**
   * Not one that a restore undid, unless a device still had to send it, nor one
   * that only a signed-out device saw, unless it alone had the item. Whatever
   * happened to another deletion, an item that the account does not have since its
   * last restore cannot leave it.
   */
  #isForGood = (deletion: Deletion) => {
    const { account, key, excuse, isLast, reachedAt, undoneAt } = deletion
    const side = this.#side(account)
    const last = side.restores.at(-1)
    const wasThere =
      last?.backUp.live.has(key) ||
      this.#merged.get(key)?.side === side ||
      (side.liveSince.get(key) ?? 0) > (last?.at ?? 0)
    if (excuse === "signedOut") return isLast
    if (!wasThere || excuse !== "restoredItem") return true
    return (reachedAt.at(-1) ?? 0) > (undoneAt.at(-1) ?? Infinity)
  }

  #isRemoved = (account: number, key: string) =>
    this.#deletions.some(
      (one) =>
        one.account === account && one.key === key && this.#isForGood(one),
    )

  /**
   * The restores that brought the calendar back in which this one is now: that
   * one was in the backup and gone since, this one is younger (D02, 12).
   */
  #restoresOfOld(account: number, key: string): readonly Restored[] {
    const old = this.#itemOf(key)
    const merge = this.#merged.get(key)
    const side = this.#side(account)
    if (merge?.side !== side || this.#isRemoved(account, key)) return []
    return side.restores.filter(
      ({ at, backUp, before }) =>
        at < merge.at &&
        backUp.live.has(old) &&
        !before.has(old) &&
        !backUp.live.has(key),
    )
  }

  #isOldBack = (account: number, key: string) =>
    this.#restoresOfOld(account, key).length > 0

  /**
   * Why a calendar is gone with the one that it went into. "seen": the student
   * who removed that one had both on the screen, or their device had heard of the
   * merge (D05). Null when nothing explains it. After a restore that brought the
   * other one back it is D02, 12, and D02, 13 in all other cases.
   */
  #whyTakenAlong(
    account: number,
    key: string,
  ): "seen" | "restoredCalendar" | "removedCalendar" | null {
    const old = this.#itemOf(key)
    const merge = this.#merged.get(key)
    const { dead, deaths, live } = this.#side(account)
    const death = deaths.get(old)
    if (!merge || merge.side !== this.#side(account)) return null
    if (!death || !dead.has(old) || death.at < merge.at) return null
    if (this.#isRemoved(account, key)) return null
    const senders = death.device === null ? null : this.#originsOf(death.device)
    const removal = this.#deletions.findLast(
      (one) =>
        one.account === account &&
        one.key === old &&
        one.at <= death.at &&
        (!senders || senders.has(one.device)),
    )
    if (!removal) return null
    const { course } = merge
    const hasHeard =
      course !== null &&
      removal.heard?.epoch === course.epoch &&
      removal.heard.position >= course.position
    // Told by the answer to its own request, before the page that brings the merge.
    const hasOwnAnswer =
      merge.device === removal.device && removal.at >= merge.at
    // A device sends its removals first: its own new copy never goes with them.
    const isOwn = merge.device === (death.device ?? removal.device)
    const isOnScreen =
      removal.screen.has(key) && (merge.at <= removal.at || !isOwn)
    if (hasHeard || hasOwnAnswer || isOnScreen) return "seen"
    // The one that stays at that address, if any, reached the account after it.
    const name = this.#names.get(key)
    const { liveSince } = this.#side(account)
    const isThereBefore = [...live].some(
      ([other, one]) =>
        this.#nameOf(other, one) === name &&
        (liveSince.get(other) ?? 0) < death.at,
    )
    if (isThereBefore) return null
    const isNewer = this.#restoresOfOld(account, key).some(
      ({ at }) => (removal.reachedAt.at(-1) ?? Infinity) > at,
    )
    if (isNewer) return "restoredCalendar"
    // The account had that removal before the restore, and nobody made another.
    if (this.#isOldBack(account, key)) return null
    return isOwn ? null : "removedCalendar"
  }

  /** This value and those that replaced it in the same calendar. */
  #sinceThen = ({ key, what, at }: Write) =>
    (this.#writes.get(what) ?? []).filter(
      (one) => one.key === key && one.at >= at && !one.isFill,
    )

  /** The old calendar is back with the value that it had in the backup. */
  #isOldValue(account: number, write: Write, final: string) {
    const { key, what } = write
    const field = fieldOf({ what })
    const old = this.#itemOf(key)
    return (
      field !== LINK &&
      this.#side(account).live.has(old) &&
      this.#restoresOfOld(account, key).some(
        ({ at, backUp }) =>
          write.at <= at &&
          this.#sinceThen(write).some(({ acceptedAt }) =>
            acceptedAt.some((one) => one <= at),
          ) &&
          // Without a value there, it takes the one of the new calendar.
          field in (backUp.live.get(old)?.fields ?? {}) &&
          encode(backUp.live.get(old)?.fields[field]) === final,
      )
    )
  }

  /**
   * A task that came back by itself has the values of the deleted one. Its event may
   * be the one that came back in place of the event of the deleted task.
   */
  #isOfOriginal({ known }: Side, what: string, value: string): boolean {
    const end = what.lastIndexOf(".")
    const original = findOriginalTask(known, what.slice(0, end))
    return (this.#writes.get(`${original}${what.slice(end)}`) ?? []).some(
      (write) =>
        write.value === value ||
        (fieldOf(write) === "owner" && restoredOwner(write.value) === value),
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
    // It wins over nothing, and it does not leave the field empty (D02, 5).
    const isBrought = (write: Write) =>
      write.account === account &&
      write.excuse === null &&
      write.broughtAt !== null
    const sources = writes.filter(
      (write) =>
        write.value === final && (write.account === account || isLink(write)),
    )
    if (sources.length === 0) {
      // An address added again after its calendar was deleted starts afresh.
      const { dead } = this.#side(account)
      const isOfDeleted = (write: Write) => {
        const key = this.#itemOf(write.key)
        const isGone =
          dead.has(key) || this.#deletions.some((one) => one.key === key)
        return (
          (isGone && !live.has(key)) || this.#cameBackWithout(account, write)
        )
      }
      const isOfCopy = (write: Write) => this.#isOfRemovedCopy(account, write)
      const isUnderRefused = (write: Write) =>
        this.#isUnderRefused(account, write)
      if (
        final === NOTHING &&
        !writes.some(
          (write) =>
            (counts(write) || isBrought(write)) &&
            !isOfDeleted(write) &&
            !isOfCopy(write) &&
            !isUnderRefused(write),
        )
      ) {
        const last = writes.findLast(
          (write) =>
            write.account === account && !write.isFill && !isOfDeleted(write),
        )
        // D05: the student adds a calendar again, no device does it alone.
        if (last?.excuse && !isLink(last)) this.#use(last.excuse, last)
        else if (last && isOfCopy(last)) this.#use("duplicate", last)
        return
      }
      const why = this.#whyFirstLink(account, what, final, writes)
      if (why) {
        for (const reason of why) this.#use(reason)
        return
      }
      if (
        writes.every(({ isFill }) => isFill) &&
        this.#isOfOriginal(this.#side(account), what, final)
      )
        return
      // Two devices made this changed date, each with the values of its series. After a
      // restore, the account keeps the one that it receives first (D02, 3).
      const copies = this.#writes.get(
        `${what.slice(0, what.lastIndexOf("."))}.partOf`,
      )
      const makers = (copies ?? []).filter(({ isRepair }) => isRepair)
      if (
        final === NOTHING &&
        this.#restored.has(account) &&
        new Set(makers.map(({ device }) => device)).size > 1
      ) {
        this.#use("restore")
        return
      }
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
    for (const { reason, lost, kept } of explained as Explained[])
      this.#use(reason, lost, kept)
  }

  /**
   * The account refuses this item since a restore, so it stays on its device (edge case
   * 72), which shows what its student typed over this value.
   */
  #isUnderRefused(account: number, write: Write): boolean {
    const { key, device } = write
    return (
      this.#restored.has(account) &&
      !this.#side(account).live.has(key) &&
      this.#witnesses.some(
        ({ id, dump, refusedItems }) =>
          id === device &&
          refusedItems.has(key) &&
          this.#sinceThen(write).some(
            (one) =>
              one !== write && one.device === device && this.#holds(dump, one),
          ),
      )
    )
  }

  /**
   * The event of this move, when the account has deleted it and this device no longer
   * has the task.
   */
  #isMetByDeletion(side: Side, write: Write, dump: Dump): boolean {
    if (fieldOf(write) !== "owner" || dump.has(write.key)) return false
    const event = eventOf({ owner: JSON.parse(write.value) as Json })
    return event !== null && side.dead.has(event)
  }

  /** A restore took the deletion of this item, and what was typed there by then. */
  #cameBackWithout(account: number, { key, at }: Pick<Write, "key" | "at">) {
    return this.#deletions.some(
      (one) =>
        one.account === account &&
        one.key === key &&
        one.excuse === "restoredItem" &&
        one.undoneAt.some((undoneAt) => undoneAt > at),
    )
  }

  /** The exceptions that let this write be the last one, or what is wrong. */
  #explain(
    account: number,
    what: string,
    writes: readonly Write[],
    source: Write,
    counts: (write: Write) => boolean,
  ): Explained[] | Violation {
    const final = source.value
    const used: Explained[] = []
    // After a restore only the clocks are left to say which one came first.
    const isByClock = source.isUncertain && this.#restored.has(account)
    // A restore took the deletion of one of the two items, and what was typed in
    // it by then. Nothing excuses the loss of what was typed after that restore.
    const cameBack = ({ key }: Write, { at }: Write) =>
      this.#cameBackWithout(account, { key, at })
    const isSameItem = ({ key }: Write) =>
      kindOf(key) !== "calendar" || key === source.key
    // This one, or a later one that had taken its place.
    const isWrongOrder = ({ at }: Write) =>
      writes.some(
        (one) =>
          one.account === account &&
          !one.isFill &&
          one.at >= at &&
          this.#isWrongOrder(account, what, source, one),
      )
    const isForgotten = (later: Write) => this.#isAfterForgotten(source, later)
    const isOfRemovedCopy = (later: Write) =>
      this.#isOfRemovedCopy(account, later)
    const replacing = isByClock
      ? null
      : this.#findReplacing(
          writes,
          source,
          (write) =>
            counts(write) &&
            !isOfRemovedCopy(write) &&
            !this.#isDeletedUnsent(write) &&
            !write.isToGoneEvent &&
            !this.#isSentInTwo(source, write) &&
            !this.#isAddedAgain(source, write) &&
            !this.#whyOnlyInCreation(source, write),
        )
    if (
      replacing &&
      !isForgotten(replacing) &&
      !isWrongOrder(replacing) &&
      !this.#isPassed(replacing, final) &&
      !cameBack(source, replacing)
    )
      return new Violation(
        "REPLACED",
        `${what} ends as ${final}, although device ${replacing.device} had replaced it with ${replacing.value}`,
        replacing,
        source,
      )
    for (const later of writes) {
      const accept = (reason: Exception) =>
        used.push({ reason, lost: later, kept: source })
      if (later.at <= source.at || later.value === final) continue
      if (later.account !== account || later.isOfGoneEvent) continue
      if (later.isToGoneEvent) continue
      if (this.#isDeletedUnsent(later)) continue
      if (later.isFill) {
        const why = this.#whyOvertaken(source, later, cameBack)
        if (why instanceof Violation) return why
        why.forEach(accept)
        continue
      }
      if (this.#side(account).dead.has(this.#itemOf(later.key))) {
        if (!this.#merged.has(later.key) || isLink(later)) continue
        const why = this.#whyTakenAlong(account, later.key)
        if (why !== null && why !== "seen") accept(why)
        if (why !== null || this.#isRemoved(account, later.key)) continue
      }
      if (this.#isOldValue(account, later, final)) accept("restoredCalendar")
      else if (later.excuse) accept(later.excuse)
      else if (isLink(later) && later.isIgnored) accept("secondLink")
      // The item came back with its values.
      else if (
        (isSameItem(later) && cameBack(source, later)) ||
        cameBack(later, later)
      )
        accept("restoredItem")
      else if (isOfRemovedCopy(later)) accept("duplicate")
      else if (isForgotten(later)) accept("forgotten")
      else if (later.isUncertain || source.isUncertain) accept("clock")
      else if (this.#isByDelay(source, later)) accept("delay")
      else if (this.#whyOnlyInCreation(source, later))
        accept(this.#whyOnlyInCreation(source, later) as Exception)
      else if (this.#whyTimedLater(source, later))
        accept(this.#whyTimedLater(source, later) as Exception)
      else if (isWrongOrder(later)) accept("wrongOrder")
      // The first device to sync decides (D02, 3).
      else if (this.#isPassed(later, final)) accept("restore")
      else if (later.hadLost && later.beatenBy === final) accept(later.hadLost)
      else
        return new Violation(
          "LAST",
          `${what} ends as ${final}, and device ${later.device} typed ${later.value} later. ${this.#tell(writes)}`,
          later,
          source,
        )
    }
    return used
  }

  /**
   * The same student deleted this text with its event before it ever left the
   * device, and the task is on another event (`isBackElsewhere`). What is typed in
   * that task after the deletion counts as always. A sync that began with this text
   * and ended well had to send it. One that the account refused with its item did not
   * leave either: a full account takes no new task. Nor did one that the student typed
   * over before the deletion, nor one that a restore of the server took, until the next
   * sync. When that one had taken the place of an earlier text before it was sent, the
   * earlier one is gone with it (edge case 128).
   */
  #isDeletedUnsent(write: Write): boolean {
    const { account, at, what } = write
    const restored =
      account === null ? null : this.#side(account).restores.at(-1)
    const isUnder = (one: Write | null): boolean =>
      one !== null && (one === write || isUnder(one.replaced))
    // This one, or the one that the student typed over it.
    const taken = (this.#writes.get(what) ?? []).filter(
      (one) => one.isTakenAway && isUnder(one),
    )
    const since = taken.length > 0 ? (restored?.at ?? at) : at
    const hadToLeave = (deletion: Deletion) =>
      this.#syncs.some(
        ({ device, account: into, from, to, refused }) =>
          device === deletion.device &&
          into === deletion.account &&
          from >= since &&
          to <= deletion.at &&
          !refused.has(write.key) &&
          !refused.has(deletion.goneWith ?? ""),
      )
    // Its data was erased before it could sync with the server that was restored.
    const isErased = (device: number) =>
      this.#erased.some(
        (one) =>
          one.device === device &&
          one.at >= since &&
          !this.#syncs.some(
            ({ device: id, to }) =>
              id === device && to >= since && to <= one.at,
          ),
      )
    // No other device had it when the restore took it: that one gives it back.
    const isOnlyOn = (device: number, one: Write) =>
      !restored?.holders.some(
        ({ id, dump }) =>
          id !== device && this.#holds(dump, one) && !isErased(id),
      )
    const wasShown = ({ key, shown, isBack, device }: Deletion) =>
      isBack &&
      key === write.key &&
      taken.some(
        (one) =>
          encode(shown[fieldOf(write)]) === one.value && isOnlyOn(device, one),
      )
    // Its student typed another text over it after the restore.
    const wasTypedOver = ({ own, device }: Deletion) =>
      own
        .flatMap((one) => this.#onlyShownBefore(one))
        .some((one) => isUnder(one) && isOnlyOn(device, one))
    return (
      (write.isTakenAway ||
        write.carriers.every((one) => one.isRefused || one.isGone)) &&
      this.#deletions.some(
        (deletion) =>
          deletion.goneWith !== null &&
          (deletion.own.some(isUnder) ||
            wasShown(deletion) ||
            wasTypedOver(deletion)) &&
          !hadToLeave(deletion),
      )
    )
  }

  /**
   * A joining brought a value that nobody gave a time in this account, so it only
   * fills. Another device that had not read it may write the field after it. The
   * account did not have the field: a value that it had taken before is a mistake.
   */
  #whyOvertaken(
    source: Write,
    brought: Write,
    cameBack: (write: Write, later: Write) => boolean,
  ): readonly Exception[] | Violation {
    const { broughtAt, account, key, what, value } = brought
    if (broughtAt === null || account === null) return []
    const { dead, reached } = this.#side(account)
    const isGone = dead.has(this.#itemOf(key))
    if (isGone || brought.excuse || isLink(brought)) return []
    // A calendar that the server lost stays on its device, with what it says.
    const merge = this.#merged.get(key)
    if (!reached.has(key) && (!merge || merge.isRefused)) return []
    if (cameBack(source, brought) || cameBack(brought, brought)) return []
    // Two copies of one calendar came together: the one that stays keeps its values (D05).
    if (source.broughtAt === broughtAt) return []
    // The restore took the value that this device brings, which had taken the place of the
    // one that is back (D02, 3 and 5).
    const isBackUnder =
      brought.previous === source.value &&
      this.#isGivenBack(
        source,
        brought,
        ({ at, before }) => brought.at <= at && this.#holds(before, brought),
      )
    const why =
      this.#whyFillStays(source, brought) ?? (isBackUnder ? "restore" : null)
    return why
      ? [why]
      : new Violation(
          "BROUGHT",
          `${what} ends as ${source.value}, which the account had before device ${brought.device} joined with ${value}`,
          brought,
          source,
        )
  }

  /** A restore took one of the two, and this one came back since the other was brought. */
  #isGivenBack(
    source: Write,
    { broughtAt, account, key }: Write,
    isTakenBy: (restore: Restored) => boolean,
  ): boolean {
    if (broughtAt === null || account === null) return false
    return (
      source.account === account &&
      this.#itemOf(source.key) === this.#itemOf(key) &&
      source.enteredAt.some((at) => at >= broughtAt) &&
      this.#side(account).restores.some(
        (restore) =>
          restore.at <= broughtAt &&
          isTakenBy(restore) &&
          !this.#holds(restore.backUp.live, source),
      )
    )
  }

  /** Why the value that a device brought did not fill the field (D02, 3 and 5). */
  #whyFillStays(source: Write, brought: Write) {
    const { broughtAt, account, key } = brought
    if (broughtAt === null || account === null) return null
    // The same value in another account explains nothing here.
    if (source.account !== account) return null
    if (source.acceptedAt.some((at) => at >= broughtAt)) return "overtaken"
    // A restore had taken it, and its device gave it back after that (D02, 3).
    const isTakenBy = ({ before }: Restored) => this.#holds(before, source)
    if (this.#isGivenBack(source, brought, isTakenBy)) return "restore"
    // The device had compared with an older backup, which did not have this value.
    // A newer one has it, and "the value of the newer backup stays" (D02, 3). It
    // was made before that restore: one made later has what the account had since.
    const { restores } = this.#side(account)
    const known = restores.findLast(({ at }) => at <= broughtAt)
    const newest = restores.at(-1)
    const isOfNewer =
      known !== undefined &&
      newest !== undefined &&
      newest.at > broughtAt &&
      newest.backUp.at > known.backUp.at &&
      newest.backUp.at < known.at &&
      this.#itemOf(source.key) === this.#itemOf(key) &&
      this.#holds(newest.backUp.live, source) &&
      !this.#holds(known.backUp.live, source)
    return isOfNewer ? "wrongOrder" : null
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
  #isOfRemovedCopy(account: number, write: Write): boolean {
    const { key, what, at } = write
    const kept = this.#itemOf(key)
    return (
      kept !== key &&
      // The account took it: it is in the copy that stays.
      !write.isSent &&
      this.#side(account).live.has(kept) &&
      this.#deletions.some(
        (one) =>
          one.account === account &&
          one.key === key &&
          one.at > at &&
          this.#sinceThen(write).some(
            ({ at: typedAt, device, value }) =>
              typedAt < one.at &&
              (typedAt === at || device === write.device) &&
              encode(one.shown[fieldOf({ what })]) === value,
          ),
      )
    )
  }

  /** The student closed this line, and not the engine. */
  closes(device: number, line: RecordRef): void {
    const lines = this.#closed.get(device) ?? []
    const closed = { line: `${line.kind}/${line.record}`, at: this.#now() }
    this.#closed.set(device, [...lines, closed])
  }

  /** Since then: an earlier line may have had the same id. */
  #isClosedByStudent = (
    device: number,
    { kind, record }: RecordRef,
    since: number,
  ) =>
    [...this.#originsOf(device)].some((one) =>
      this.#closed
        .get(one)
        ?.some(({ line, at }) => line === `${kind}/${record}` && at >= since),
    )

  /** The earliest time that the clock of this device has shown since then. */
  #leastShown(device: number, since: number): number {
    const changes = this.#clocks.get(device) ?? []
    const isLater = (one: ClockChange) => one.at > since
    let by = changes
      .filter((one) => !isLater(one))
      .reduce((sum, one) => sum + one.by, 0)
    let least = by
    for (const one of changes.filter(isLater)) {
      by += one.by
      least = Math.min(least, by)
    }
    return since + least
  }

  /**
   * When the server thinks that a value was typed, from the request that brought
   * it. A slow request makes it look typed later, and so does a clock put back.
   */
  #typedForServer({ at }: Write, carrier: Carrier): number {
    if (carrier.isRepair) return -Infinity
    const moved = this.#movedBy(carrier.device, at, carrier.at)
    return Math.min(carrier.at, at + carrier.delay - moved)
  }

  /** How far the clock of this device was changed between the two. */
  #movedBy = (device: number, from: number, to: number) =>
    (this.#clocks.get(device) ?? [])
      .filter(({ at }) => at >= from && at <= to)
      .reduce((sum, { by }) => sum + by, 0)

  /**
   * D02, 2 (b). A new item, or a calendar added again, was edited before the
   * account had it. The creation arrived with this value, and the edit itself in a
   * later request. "Another device read the value from the creation, and changed it
   * before it had received the edit itself", and one of the three reasons explains
   * that the first value looks like the later one.
   */
  #isSentInTwo(first: Write, later: Write): boolean {
    // Typed in the new item itself: no edit of it waits for a later request.
    if (first.isCreation) return false
    const creation = first.carriers.find(({ isCreation }) => isCreation)
    // Its first arrival: with the creation, the account knew the edit at once.
    const itself = first.carriers.find(({ id }) => id !== creation?.id)
    if (!creation || !itself || itself.at <= creation.at) return false
    if (later.device === first.device) return false
    const heard = getRead(later)
    const hasReceived =
      heard === null ||
      heard.epoch !== itself.course?.epoch ||
      heard.position >= itself.course.position
    if (later.at <= creation.at || hasReceived) return false
    const sent = later.carriers.find(({ isRepair }) => !isRepair)
    return (
      sent !== undefined &&
      this.#latestTime(first, itself.at).time >=
        this.#typedForServer(later, sent)
    )
  }

  /**
   * D02, 2 (c). A device never got the answer to its creation of a calendar. The server
   * lost the calendar, and the student added it again there, which sends the creation
   * once more. "The clock of that device was set back meanwhile, by more than the time
   * between this creation and a later change on another device".
   */
  #isAddedAgain(first: Write, later: Write): boolean {
    const { device, key } = first
    // Its own value, or the one that it got before it was sent.
    const created = this.#creationOf(first)
    if (!created || later.device === device) return false
    // Only an adding again has a link here.
    const links = [...this.#writes.values()]
      .flat()
      .filter((one) => isLink(one) && one.key === key && one.device === device)
    const [creation, ...others] = first.carriers.filter(
      (one) => one.isCreation && one.device === device,
    )
    const heard = getRead(later)
    return others.some(
      (again) =>
        again.id !== creation?.id &&
        links.some(({ at }) => at > first.at && at <= again.at) &&
        this.#movedBy(device, created.at, again.at) < created.at - later.at &&
        // One that the device had read by then is only the value that it replaced.
        (heard?.epoch !== again.course?.epoch ||
          (heard?.position ?? 0) < (again.course?.position ?? 0)),
    )
  }

  /**
   * The latest time that the account may have for a value by then, and the value
   * whose own time it is. A creation brings what the screen shows with the time of
   * the item, and "a change never gets an earlier time than the value it replaces,
   * so it can also take over a wrong time from that value" (D02, 2).
   */
  #latestTime(
    write: Write,
    by = Infinity,
  ): { readonly time: number; readonly from: Write } {
    let latest = { time: -Infinity, from: write }
    const restores =
      write.account === null ? [] : this.#side(write.account).restores
    const spans = getSpans(restores, by)
    // The server refused the others, or a restore made it forget them: nothing
    // takes their time over.
    const written = write.carriers.filter(
      (one) =>
        isIn(spans, one.at) &&
        (one.isWritten || one.isBeforeDeath) &&
        this.#isNew(write, one, spans),
    )
    for (const carrier of written) {
      const { time, from } = this.#timeOf(write, carrier)
      if (time > latest.time) latest = { time, from }
    }
    const same = (this.#writes.get(write.what) ?? []).filter(
      ({ value, at, account }) =>
        value === write.previous && at < write.at && account === write.account,
    )
    // Yes and no come again: take the one of this device, or of the one it is a copy of.
    const under =
      same.findLast(({ holders }) => holders.has(write.device)) ?? same.at(-1)
    if (!under || written.every(({ isRepair }) => isRepair)) return latest
    // It takes the time over when it arrives, and not what comes later.
    const { time, from } = this.#latestTime(under, written.at(-1)?.at ?? by)
    return time + 1 > latest.time ? { time: time + 1, from } : latest
  }

  /**
   * An id that the server still knows does nothing when it arrives once more. With
   * `spans`, a restore made it forget those that arrived outside of them.
   */
  #isNew(
    { key }: Pick<Write, "key">,
    { id, at }: Pick<Carrier, "id" | "at">,
    spans?: readonly Span[],
  ): boolean {
    return ![...this.#writes.values()]
      .flat()
      .filter((one) => one.key === key)
      .flatMap(({ carriers }) => carriers)
      .some(
        (one) =>
          one.id === id &&
          one.at < at &&
          (!spans || isIn(spans, one.at)) &&
          !this.#forgottenAt.some((then) => then > one.at && then <= at),
      )
  }

  /** The time of a value that arrives, before the account looks at its own. */
  #timeOf(write: Write, carrier: Carrier) {
    const time = this.#typedForServer(write, carrier)
    const creation = carrier.isCreation ? this.#creationOf(write) : null
    if (!creation) return { time, from: write }
    const first = this.#typedForServer(creation, carrier)
    return first > time
      ? { time: first, from: creation }
      : { time, from: write }
  }

  /** The item as it was new, or the calendar as it was added again. */
  #creationOf({ key, at }: Write): Write | null {
    const all = [...this.#writes.values()].flat()
    const isEarlier = (one: Write) =>
      one.isCreation && one.key === key && one.at <= at
    return (
      all
        .filter(isEarlier)
        .toSorted((one, other) => one.at - other.at)
        .at(-1) ?? null
    )
  }

  /**
   * The arrivals of this value, and of those that took its place on its device
   * before it had arrived itself. After that, its own time was compared. One that
   * the device gave back has no time, so any other value would look later.
   */
  #arrivalsOf(later: Write): readonly Arrival[] {
    const own = later.carriers.find(({ isRepair }) => !isRepair)?.at ?? Infinity
    const isOfChain = (one: Write | null): boolean =>
      one !== null && (one === later || isOfChain(one.replaced))
    return (this.#writes.get(later.what) ?? [])
      .filter(isOfChain)
      .flatMap((write) => write.carriers.map((carrier) => ({ write, carrier })))
      .filter(({ carrier }) => !carrier.isRepair)
      .filter(({ write, carrier }) => write === later || carrier.at <= own)
  }

  /** The times that the server has say that the earlier value is the later one. */
  #looksLater(earlier: Write, later: Write): boolean {
    const { time } = this.#latestTime(earlier)
    return this.#arrivalsOf(later).some(
      ({ write, carrier }) => this.#typedForServer(write, carrier) <= time,
    )
  }

  /** The earlier value has or took over a wrong time, and looks typed after this one. */
  #whyTimedLater(earlier: Write, later: Write): Exception | null {
    const { time, from } = this.#latestTime(earlier)
    if (!this.#looksLater(earlier, later)) return null
    // Sent once more with its own time, by a device or a copy whose clock was put back,
    // and that "never got that answer" (D02, 2), under any id: what a device gives back
    // has a new one. The way of that request alone never makes it look that late.
    if (from === earlier) {
      const isByClock = earlier.carriers.some(
        (one) =>
          time > earlier.at + one.delay &&
          this.#typedForServer(earlier, one) === time &&
          !earlier.carriers.some(({ id }) =>
            this.#isTold(one.device, id, { by: one.at }),
          ),
      )
      return isByClock && !this.#isAfterReceived(earlier, later)
        ? "clock"
        : null
    }
    return from.isUncertain ? "clock" : "delay"
  }

  /**
   * D02, 2 (a). The server had forgotten the id of the earlier value when a device
   * sent it once more, or sent the later one, which names that id. The device had
   * never got the answer, and the times say that the earlier value is the later one.
   */
  #isAfterForgotten(earlier: Write, later: Write): boolean {
    const { idForgottenAt, carriers } = earlier
    if (idForgottenAt === null) return false
    const arrivals = this.#arrivalsOf(later)
    // Refused before that, the later value was lost for another reason.
    const isLater = (sent: Carrier, { write, carrier }: Arrival) =>
      (carrier.isWritten || carrier.at >= sent.at) &&
      this.#timeOf(earlier, sent).time >= this.#typedForServer(write, carrier)
    const isSentAgain = carriers.some(
      (one) =>
        one.at > idForgottenAt &&
        one.isWritten &&
        !this.#isTold(one.device, one.id, { by: one.at }) &&
        arrivals.some((other) => isLater(one, other)),
    )
    if (isSentAgain) return true
    const { time } = this.#latestTime(earlier, idForgottenAt)
    return arrivals.some(
      ({ write, carrier }) =>
        carrier.at > idForgottenAt &&
        this.#isOfFamily(write.device, earlier.device) &&
        !this.#hasReceived(write, earlier, carrier) &&
        time >= this.#typedForServer(write, carrier),
    )
  }

  /** One is a copy of the other, or both are copies of a third one. */
  #isOfFamily(device: number, other: number): boolean {
    const family = this.#originsOf(other)
    return [...this.#originsOf(device)].some((one) => family.has(one))
  }

  /**
   * The student had this value on the screen when the later one was typed, or the
   * device had the answer about it before it sent the later one. A page that comes
   * between the two does not count: a change tells "up to which the device had read
   * everything at that moment" (D02, `seen`).
   */
  #hasReceived(
    later: Write,
    earlier: Write,
    sent: Pick<Carrier, "at" | "device">,
  ): boolean {
    const heard = getRead(later)
    // One that arrives again before the 180 days does nothing.
    const last = earlier.carriers.findLast(
      (one) => one.at < sent.at && this.#isNew(earlier, one),
    )
    if (!last) return false
    const { course } = last
    if (
      heard &&
      course?.epoch === heard.epoch &&
      heard.position >= course.position
    )
      return true
    return this.#isTold(sent.device, last.id, { since: last.at, by: sent.at })
  }

  /**
   * The device had received the earlier value when it first sent the later one, so this
   * one replaces it. No time counts then, right or wrong (D02, `seen`).
   */
  #isAfterReceived(earlier: Write, later: Write): boolean {
    const sent = later.carriers.find(({ isRepair }) => !isRepair)
    return sent !== undefined && this.#hasReceived(later, earlier, sent)
  }

  /** The device had an answer about this change, and had written it. */
  #isTold(
    device: number,
    id: string,
    { since = 0, by }: { since?: number; by: number },
  ): boolean {
    return (this.#told.get(device) ?? []).some(
      ({ at, ids }) => at >= since && at < by && ids.includes(id),
    )
  }

  /**
   * The account had this value "only inside the creation of the item" (D02, 4): the
   * edit itself had not arrived by then, not even with an answer that was lost.
   */
  #isOnlyInCreation({ carriers }: Write, before = Infinity): boolean {
    const [creation, ...others] = carriers
    return (
      creation?.isCreation === true &&
      others.every(({ id, at }) => id === creation.id || at >= before)
    )
  }

  /** Each device that held this edit went away with it: D02, 4 or D04. */
  #whyHoldersLeft({ holders, what, value }: Write): Exception | null {
    const reasons = [...holders].map((device) => {
      const { holding, reason } = this.#left.get(device) ?? {}
      const hadIt =
        holding &&
        (this.#valueIn(holding.dump, what) === value ||
          toText(holding.offers).includes(value))
      return hadIt ? (reason ?? null) : null
    })
    return reasons.includes(null) ? null : (reasons.at(-1) ?? null)
  }

  /**
   * D02, "One rare case remains": a new item waits on a phone and on its copy. The
   * account takes the creation with the new value, and the device that made the
   * change is lost before it sends the edit. "The other one" then sends an older
   * value: an edit that waited there, or "the creation itself, sent again more than
   * 180 days later, when the server has forgotten its id".
   */
  #whyOnlyInCreation(older: Write, lost: Write): Exception | null {
    const [creation] = lost.carriers
    if (!creation || lost.isCreation || older.at >= lost.at) return null
    if (!this.#isOnlyInCreation(lost)) return null
    const isSentSince = older.carriers.some(
      ({ id, at, isRepair }) =>
        !isRepair &&
        at > creation.at &&
        (id !== creation.id ||
          (older.idForgottenAt !== null && older.idForgottenAt < at)),
    )
    return this.#isOfFamily(older.device, lost.device) && isSentSince
      ? this.#whyHoldersLeft(lost)
      : null
  }

  /**
   * D02, "One rare case remains". The phone or its copy deletes the item, whose
   * creation still waits there, and names it as replaced. So the account does not
   * offer the text of the other one, which it had only inside that creation.
   */
  #isOfCreator({ device, waiting, key }: Deletion, text: Write): boolean {
    const death = this.#side(text.account ?? 0).deaths.get(key)
    return (
      waiting.has(text.key) &&
      !text.holders.has(device) &&
      this.#isOnlyInCreation(text, death?.at)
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
   *
   * With `death`, the item was deleted then. A device that had not compared its data
   * again still showed the lost value: there the deletion did throw it away, also when
   * it is a copied phone that `canKnow` leaves out.
   */
  #isWrongOrder(
    account: number,
    what: string,
    source: Write,
    lost: Write,
    death: Death | null = null,
  ): boolean {
    const { restores: all, copies } = this.#side(account)
    const restores = all.filter(({ at }) => at < (death?.at ?? Infinity))
    if (source.value === lost.value) return false
    const field = fieldOf({ what })
    const holds = ({ dump }: { dump: Dump }) => this.#holds(dump, lost)
    return restores.some((second, index) => {
      const spans = getSpans(restores, second.backUp.at)
      // Yes and no come again: a device that has not heard of the restore before
      // this value was typed since that backup holds the one of before.
      const typed = (this.#writes.get(what) ?? []).filter(
        (one) =>
          one.account === account &&
          one.value === lost.value &&
          // One typed before the value that stays is not lost with it.
          one.at > source.at &&
          one.acceptedAt.some((at) => !isIn(spans, at)),
      )
      const canKnow = (id: number, first: Restored | undefined) => {
        const next = restores[first ? restores.indexOf(first) + 1 : 0]
        return (
          !next ||
          [lost, ...typed].some((one) => {
            // Only a copy of the phone may hold it before the account does.
            const isCopy = this.#originsOf(id).has(one.device)
            const knownAt = isCopy ? one.at : (one.acceptedAt[0] ?? one.at)
            return id === one.device || knownAt < next.at
          })
        )
      }
      /** The device compared with an older backup, and this one goes on from there. */
      const isNewer = ({ at, backUp }: Restored) =>
        !spans.some(({ from }) => from === at) &&
        [...source.acceptedAt, ...source.enteredAt].some((time) =>
          isIn(getSpansAfter(getSpans(restores, backUp.at), spans), time),
        )
      const heard = [
        ...second.holders.filter(holds).map(({ id }) => ({
          id,
          first: this.#lastHeard(account, id, second.at),
        })),
        ...copies
          .filter((one) => one.at > second.at && holds(one))
          .map(({ id, heard: first }) => ({ id, first })),
      ].filter(({ id, first }) => canKnow(id, first))
      // One that keeps a calendar of its own at that address shows both (D05).
      const stays = (dump: Dump | undefined) =>
        dump !== undefined &&
        (this.#valueIn(dump, what) === source.value ||
          source.value === encode(dump.get(source.key)?.fields[field]))
      const stillHolds = (id: number) => {
        const dump = death?.screens.get(id)
        return dump !== undefined && holds({ dump })
      }
      const hasDeletedIt = (id: number) =>
        this.#deletions.some((one) => one.device === id && one.key === lost.key)
      return (
        heard.length > 0 &&
        // The value that stays is the one of this backup, and of all those after. Or it was
        // everywhere before the next one, so the devices give it back.
        restores
          .slice(index)
          .every(
            ({ backUp, before, holders }, after) =>
              this.#valueIn(backUp.live, what) === source.value ||
              (after > 0 &&
                this.#valueIn(before, what) === source.value &&
                !holders.some(holds)),
          ) &&
        lost.acceptedAt.some((at) => !isIn(spans, at)) &&
        heard.every(({ first }) => first !== undefined && isNewer(first)) &&
        (death
          ? heard.every(
              ({ id }) => stays(death.screens.get(id)) || hasDeletedIt(id),
            ) && !second.holders.some(({ id }) => stillHolds(id))
          : this.#witnesses.every(({ dump }) => stays(dump)))
      )
    })
  }

  /** An earlier value had already won when the item was deleted. */
  #whyBeaten(account: number, last: Write): Exception | null {
    const { last: fieldsOf, deaths } = this.#side(account)
    const fields = fieldsOf.get(last.key)
    const death = deaths.get(last.key)
    if (!fields || !death) return null
    const value = encode(fields[fieldOf(last)])
    const why = this.#whyLost(last, value)
    if (why) return why
    if (this.#isAfterCopy(account, last, death)) return "restore"
    // "For the rest, the value of the newer backup stays" (D02, 3), and only that one
    // was there when the item was deleted.
    const isOfNewerBackup = (this.#writes.get(last.what) ?? []).some(
      (one) =>
        one.value === value &&
        one.account === account &&
        this.#isWrongOrder(account, last.what, one, last, death),
    )
    return isOfNewerBackup ? "wrongOrder" : null
  }

  /**
   * After the restore that took this value, a change of the whole series wrote its own in
   * this changed date, as a copy without a time. This one came later, given back without a
   * time too, while the date was still there: the first one to arrive decides (D02, 3).
   */
  #isAfterCopy(account: number, last: Write, death: Death): boolean {
    const restoredAt = this.#side(account).restores.at(-1)?.at ?? Infinity
    const since = last.carriers.filter(({ at }) => at > restoredAt)
    return (
      last.isTakenAway &&
      !this.#isBack(account, last) &&
      since.some((one) => one.at < death.at && !one.isRefused && !one.isGone) &&
      since.every(({ isRepair }) => isRepair) &&
      (this.#writes.get(last.what) ?? []).some(
        (one) =>
          one.isRepair &&
          one.account === account &&
          one.at > restoredAt &&
          one.enteredAt.some((at) => since.every((later) => at < later.at)),
      )
    )
  }

  /** The case of D02, 2 that let an earlier value win over this one. */
  #whyLost(last: Write, value: string): Exception | null {
    if (!last.isCompared || value === last.value) return null
    // The account had a calendar there already, so the server ignored this link.
    if (isLink(last)) return last.isIgnored ? "secondLink" : null
    if (this.#isPassed(last, value)) return "restore"
    // Accepted once, it lost only to what the account took after that.
    // A field that was cleared counts as accepted each time that it arrives.
    const isTaken = (time: number) =>
      last.value !== NOTHING ||
      last.carriers.some(({ at, isWritten }) => at === time && isWritten)
    const since = last.acceptedAt.findLast(isTaken) ?? 0
    const winners = (this.#writes.get(last.what) ?? []).filter(
      (one) =>
        one.value === value &&
        one.account === last.account &&
        one.at < last.at &&
        // Two devices can send at the same moment: the account has the one that came last.
        (since === 0 || one.acceptedAt.some((at) => at >= since)),
    )
    // The date of one of the two devices was changed before it sent its value, by enough
    // to turn the two around.
    if (
      winners.some(
        (one) =>
          (one.isUncertain || last.isUncertain) &&
          !this.#isAfterReceived(one, last) &&
          this.#looksLater(one, last),
      )
    )
      return "clock"
    if (winners.some((one) => this.#isByDelay(one, last))) return "delay"
    if (winners.some((one) => this.#isAfterForgotten(one, last)))
      return "forgotten"
    const taken = winners.map((one) => this.#whyTimedLater(one, last))
    const why = taken.find((one) => one !== null)
    if (why) return why
    // A joining brought it, and the account never took it.
    if (last.enteredAt.length + since > 0) return null
    const own = (this.#writes.get(last.what) ?? []).filter(
      (one) => one.value === value,
    )
    return own.map((one) => this.#whyFillStays(one, last)).find(Boolean) ?? null
  }

  /** The last value typed on this device in a field, of those that `isIt` lets pass. */
  #typedOn(
    id: number,
    what: string,
    isIt: (one: Write) => boolean,
  ): Write | undefined {
    const origins = this.#originsOf(id)
    return (this.#writes.get(what) ?? []).findLast(
      (one) => origins.has(one.device) && isIt(one),
    )
  }

  /**
   * A text took the place of the last one of the account, on the device that typed it:
   * the device had shown or received that one before. Otherwise it offers both (D02).
   */
  #hasReplaced(typed: Write | undefined, last: Write): boolean {
    if (!typed) return false
    const { at, device, previous, value } = typed
    const heard = getRead(typed)
    return (
      previous === last.value ||
      this.#wasShown(device, last, at) ||
      value.normalize("NFC") === last.value.normalize("NFC") ||
      last.carriers.some(
        ({ course, isWritten }) =>
          isWritten &&
          heard !== null &&
          course?.epoch === heard.epoch &&
          heard.position >= course.position,
      )
    )
  }

  /**
   * The texts that a later one may hide, although neither replaced the other (D02): the
   * one that the account had when the item was deleted, whoever won there and also when a
   * joining brought it, and the last one that waits on each device. Not one that a later
   * text of the account replaced, nor one that was replaced before a restore took it away.
   */
  #getHidden(account: number, writes: readonly Write[]): readonly Write[] {
    const waiting = new Map<number, Write>()
    for (const one of writes.filter(({ isFill }) => !isFill)) {
      if (one.isSent) waiting.delete(one.device)
      else waiting.set(one.device, one)
    }
    const { dead, last } = this.#side(account)
    const inAccount = writes.findLast((one) => {
      const fields = dead.has(one.key) ? last.get(one.key) : undefined
      // Also one whose answer was lost: the account has it, and its device waits.
      const hasArrived = one.isSent || one.arrivedAt.length > 0
      return hasArrived && encode(fields?.[fieldOf(one)]) === one.value
    })
    const lastSent = writes.findLast((one) => one.isSent && !one.isFill)
    const hidden = inAccount ?? lastSent
    const isReplaced = (one: Write) =>
      one !== inAccount &&
      writes
        .slice(writes.indexOf(one) + 1)
        .some(
          (later) =>
            !later.isFill &&
            ((later.isSent && !later.isTakenAway) || one.isTakenAway) &&
            this.#hasReplaced(later, one),
        )
    return [...(hidden ? [hidden] : []), ...waiting.values()].filter(
      (one) => !isReplaced(one),
    )
  }

  /**
   * The device that typed it left the account, was lost or had its tables emptied, before
   * it could send it. Only its copies still had the text, and on each of them the student
   * typed another one in its place.
   */
  #isLeftToCopies(text: Write, later: readonly Write[]): boolean {
    const hasLeft = (device: number) =>
      (this.#left.get(device)?.at ?? 0) > text.at
    const isTypedOver = (device: number) =>
      later.some(
        (one) =>
          one.device === device && !one.isFill && this.#hasReplaced(one, text),
      )
    return (
      text.arrivedAt.length === 0 &&
      hasLeft(text.device) &&
      [...text.holders].every(
        (device) => device === text.device || isTypedOver(device),
      )
    )
  }

  /**
   * The task came back by itself, with the event that a student restored. Somebody saw
   * this text in it and typed another one, which the account took: a change as any other.
   */
  #isTypedOverWhenBack(
    account: number,
    item: string,
    field: string,
    value: string,
  ): boolean {
    const [kind = "", record = ""] = item.split("/")
    const restored = `${kind}/${getRestoredId({ kind, record })}`
    const { live } = this.#side(account)
    return (
      kind === "task" &&
      live.has(restored) &&
      (this.#writes.get(`${restored}.${field}`) ?? []).some(
        (one) =>
          one.account === account &&
          !one.isFill &&
          one.isSent &&
          one.previous === value,
      )
    )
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
      const own = writes.filter((one) => one.account === account)
      // Joining sends a text without a time: it is still the text of a student.
      const last =
        own.findLast(({ isFill }) => !isFill) ??
        own.findLast(({ isRepair }) => !isRepair)
      if (!offered.includes(field) || !last) return []
      // The date followed its series after that, or a part was cut: the student saw the
      // later text there.
      const isFollowed = (text: Write) =>
        own.some(
          (one, index) =>
            one.isRepair &&
            (one.device === text.device || one.previous === text.value) &&
            index > own.indexOf(text),
        )
      const typed = own.filter(({ isRepair }) => !isRepair)
      return [...new Set([last, ...this.#getHidden(account, typed)])]
        .filter((one) => !isFollowed(one))
        .map((one) => ({
          item,
          field,
          last: one,
          latest: last,
          since: typed.slice(typed.indexOf(one) + 1),
        }))
    })
    for (const { item, field, last, latest, since } of texts) {
      const { value } = last
      if (live.has(item) || isEmptyText(value)) continue
      const events = this.#ownersOf(item)
      const itsDeletions = deleted.filter(
        (one) =>
          (one.item === item || events.has(one.item)) &&
          // A restore took this one, and the text was typed in what came back.
          !(one.excuse === "restoredItem" && one.at < last.at),
      )
      const [kind = "", record = ""] = last.key.split("/")
      const restored = `${kind}/${getRestoredId({ kind, record })}`
      const showsIt = (one: Deletion) => encode(one.shown[field]) === value
      const isSeen =
        itsDeletions.some((one) => one.item === item && showsIt(one)) ||
        // It came back from its line, and was deleted with this text on the screen.
        deleted.some((one) => one.item === restored && showsIt(one))
      if (isSeen || itsDeletions.length === 0) continue
      const first = Math.min(...itsDeletions.map(({ at }) => at))
      // Whoever deleted it had typed another one in its place, or had it on the screen
      // before. Not who deleted only the event that it moved to since.
      const isReplaced = (one: Deletion) => {
        const isBefore = ({ at }: Write) => at <= one.at
        const typed = this.#typedOn(one.device, last.what, isBefore)
        return (
          (typed !== last && this.#hasReplaced(typed, last)) ||
          (one.item === item && this.#wasShown(one.device, last, one.at))
        )
      }
      if (last !== latest && itsDeletions.some(isReplaced)) continue
      // It came to the account before the item was deleted there, or with it, and lost.
      // Or the later one did, and took the place of this one. So did an earlier one that
      // whoever deleted the item had typed, if the account took it.
      const { at: diedAt = first } =
        this.#side(account).deaths.get(last.key) ?? {}
      const ofDeleter = since.filter(
        ({ device, isSent }) =>
          isSent && itsDeletions.some((one) => one.device === device),
      )
      const came = last.isSent ? [latest, ...ofDeleter] : [last]
      const isOver = came.some(({ arrivedAt }) =>
        arrivedAt.some((at) => at <= diedAt),
      )
      if (last !== latest && isOver) continue
      if (givenBack.includes(value)) continue
      if (this.#isTypedOverWhenBack(account, item, field, value)) continue
      if (last.excuse) {
        this.#use(last.excuse, last)
        continue
      }
      const beaten = this.#whyBeaten(account, last) ?? last.hadLost
      if (beaten) {
        this.#use(beaten, last)
        continue
      }
      if (last !== latest && this.#isLeftToCopies(last, since)) continue
      // Typed a second time, and a restore took that one: the account has the
      // first, which the deletion saw.
      if (last.isTakenAway && this.#isTypedAgain(last)) {
        this.#use("restore", last)
        continue
      }
      if (last.isSent && this.#now() - first > 30 * DAY) {
        // A line that waited for the account has its 30 days after them.
        const isShown = devices.some(({ offers }) =>
          toText(offers).includes(value),
        )
        if (!isShown) this.#use("lateDevice", last)
        continue
      }
      // The last text typed there, that no other device knows, stays in its offer.
      const isOwn = ({ id, fields }: { id: number; fields: Fields }) => {
        const text = encode(fields[field])
        return (
          this.#lastTyped.get(id)?.get(last.what) === text &&
          this.#hasReplaced(
            this.#typedOn(id, last.what, ({ value: typed }) => typed === text),
            last,
          )
        )
      }
      const hasIt = ({ dump, offers }: Holding) =>
        toText(getListed(offers)).includes(value) ||
        [...dump.values()].some((one) => encode(one.fields[field]) === value)
      const isBesideItem = (one: LocalRecord) =>
        one.kind === kind && one.record === getEarlierId({ ...one, record })
      const broughtBackBy = (id: number) =>
        [...this.#originsOf(id)].flatMap((one) => this.#taken.get(one) ?? [])
      const holds = ({ id, dump, offers }: Witness) =>
        hasIt({ dump, offers }) ||
        // It stood in the offer that another device restored with that text.
        isOwn({ id, fields: dump.get(restored)?.fields ?? {} }) ||
        [
          ...offers.flatMap((offer) => [offer, ...offer.tasks]),
          ...broughtBackBy(id),
        ].some(
          (one) =>
            `${one.kind}/${one.record}` === item &&
            isOwn({ id, fields: one.fields }),
        ) ||
        // It came back from the line of its own that comes next.
        broughtBackBy(id).some(
          (one) => isBesideItem(one) && isOwn({ id, fields: one.fields }),
        ) ||
        // Another device brought that line back: the text stands in the item beside.
        [...dump.values()].some(
          (one) =>
            one.kind === kind &&
            one.record ===
              getRestoredId({
                kind,
                record: getEarlierId({ ...one, record }),
              }) &&
            isOwn({ id, fields: one.fields }),
        ) ||
        // Beside the item that is back on this device, or was deleted again since, it
        // has an open line of its own, with an id made from the text (design.md). The
        // student may close it. A line that is older than this deletion does not count.
        ((dump.has(restored) || this.#side(account).dead.has(restored)) &&
          offers.some(
            (one) =>
              !(one.closed && !this.#isClosedByStudent(id, one, first)) &&
              !one.restored &&
              Date.parse(one.offeredAt) >= this.#leastShown(id, first) &&
              [one, ...one.tasks].some(
                (part) =>
                  isBesideItem(part) && isOwn({ id, fields: part.fields }),
              ),
          ))
      // The server forgot who deleted it with a restore, and can tell nobody
      // new. A device that heard it before still holds the text. A restore may
      // also have taken the text, and the deletion came first after it.
      const isThrownAway =
        !last.isTakenAway ||
        encode(this.#side(account).last.get(last.key)?.[field]) === value
      // A restore took that deletion too, with the text: a device that had not received it
      // before cannot hear of it any more. The others owe the text, and one of them has it.
      // So does a device that still showed the text then.
      const death = this.#side(account).deaths.get(last.key)
      const takenBy = last.isTakenAway
        ? this.#side(account).restores.find(
            ({ at, backUp }) => at >= diedAt && !backUp.dead.has(last.key),
          )
        : undefined
      const showedIt = ({ id }: Witness) => {
        // A phone that was copied since shows what the first one did.
        const [one] = [...this.#originsOf(id)].flatMap(
          (origin) =>
            takenBy?.holders.filter((held) => held.id === origin) ?? [],
        )
        return encode(one?.dump.get(last.key)?.fields[field]) === value
      }
      const isTellable = (one: Witness) =>
        !takenBy || !death?.course || death.heardBy.has(one.id) || showedIt(one)
      const isTold =
        last.isSent &&
        isThrownAway &&
        !itsDeletions.some(({ excuse }) => excuse === "restoredItem")
      const isOfCreator = itsDeletions.every((one) =>
        this.#isOfCreator(one, last),
      )
      // "Only the device that made the change can still offer" it (D02).
      const isOffered =
        offeredOut.includes(value) ||
        devices.some((one) => last.holders.has(one.id) && hasIt(one))
      if (isTold && isOfCreator && isOffered) continue
      const nobody =
        offeredOut.includes(value) || devices.some(hasIt)
          ? undefined
          : devices[0]
      const silent = isTold
        ? (devices.find(
            (one) => one.joinedAt < first && isTellable(one) && !holds(one),
          ) ?? (takenBy ? nobody : undefined))
        : nobody
      const whyLeft = silent && isOfCreator ? this.#whyHoldersLeft(last) : null
      if (whyLeft) {
        this.#use(whyLeft, last)
        continue
      }
      if (silent)
        throw new Violation(
          "TEXT",
          `${value}, typed in ${item} on device ${last.device}, was thrown away by a deletion, and device ${silent.id} says nothing`,
          last,
        )
    }
  }
}
