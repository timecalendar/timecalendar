import type { ClassCopy } from "../../../src/classes"
import {
  type AnyChange,
  type AnyRecord,
  type CalendarOnServer,
  type ChangeResult,
  type Edit,
  type ErrorCode,
  type Fields,
  getSubjectRecordId,
  type JoiningSheet,
  type JoinStep,
  KINDS,
  type KindName,
  type LocalRecord,
  type NetworkAnswer,
  type OfferedText,
  type QueueEdit,
  type QueueRow,
  type RecordRef,
  type Refusal,
  type SignOutList,
  type Snapshot,
  type SyncAnswer,
  type SyncClient,
  type SyncNetwork,
  type SyncOperation,
  type SyncStorage,
} from "../../../src/sync/contract"
import { isExpired } from "../../../src/sync/engine/offers"
import { normalizeSubjectKey } from "../../../src/subjects"
import { createMemoryStorage } from "../../../src/sync/testing"
import { type App, getOldApp, NEW_APP, STORING_APP } from "./apps"
import { keyOfDate, ownerIn } from "./calendar"
import { CalendarJudge, type Did } from "./calendarJudge"
import {
  checkEdit,
  findChosen,
  findStill,
  isWithoutDate,
  screenOf,
  type Screen,
} from "./calendarStep"
import { getCommonPoint } from "./commonPoint"
import { EditRules } from "./editRules"
import { addInvented, INVENTED_CHOICES, INVENTED_FIELD } from "./invented"
import {
  checkAdded,
  checkCopyKept,
  checkEnded,
  checkNoPages,
  checkNotAdded,
  checkOffers,
  type GoneBy,
  checkQuestion,
  checkAsks,
  checkKept,
  checkUntouched,
  type Copy,
  isSameDump,
  type Joining,
  type Holding,
} from "./joining"
import {
  type Before,
  type Dump,
  type Giver,
  type Heard,
  Judge,
  isRefused,
  makeRefused,
  Violation,
} from "./judge"
import {
  answersTo,
  ask,
  fill,
  type Form,
  newEvent,
  type NewEvent,
  pickDate,
  plan,
  type Plan,
  type Shown,
  takeBack,
} from "./plannedEdits"
import {
  type Action,
  type Busy,
  createRandom,
  type Random,
  type Fate,
  type Script,
  type SignIn,
  type Under,
} from "./script"
import {
  addOfSeries,
  followSeries,
  REPEATS_PLAIN_EVENT,
  ruleOf,
  SERIES_CHOICES,
} from "./series"
import { SeriesRules } from "./seriesRules"
import { createModel, type SimulatedServer } from "./server"
import { toText } from "./toText"

// Several devices, one server and one judge, on a clock of their own. Only the
// judge and the server know the real time.

const START = Date.UTC(2026, 9, 1, 8)
/** After a sync that nothing stopped. What still waits cannot be sent. */
const ALL_HEARD: readonly string[] = ["upToDate", "itemsRefused", "waiting"]
const MINUTE = 60 * 1000
/** Between two actions of the students. */
const PACE = MINUTE
/** For a request to reach the server. */
const TRANSIT = 200
const MOST_REQUESTS = 80
const MOST_DEVICES = 5

const ADDRESSES = ["group-a", "group-b"] as const
const TITLES = ["Algebra", "History", "Chemistry"] as const

/** The student deleted it, or a restore came from a backup older than it. */
const OF_AN_ERASED_ACCOUNT: ReadonlySet<string> = new Set([
  "ACCOUNT_DELETED",
  "ACCOUNT_NOT_STARTED",
  "OTHER_ACCOUNT",
])

/** What the actions of a script are about: a kind, and the fields they edit. */
export const KIND_CHOICES: readonly {
  readonly kind: KindName
  readonly fields: readonly string[]
  /** Only the items that have this field. */
  readonly having?: string
}[] = [
  { kind: "calendar", fields: ["name", "visible", "color"] },
  {
    kind: "personalEvent",
    fields: ["title", "color", "time", "description", "exam", "location"],
  },
  { kind: "task", fields: ["text", "done"] },
  { kind: "classMark", fields: ["hidden"] },
  { kind: "classMark", fields: ["exam"] },
  { kind: "subject", fields: ["title", "color", "emoji", "note"] },
  ...SERIES_CHOICES,
  ...INVENTED_CHOICES,
]
type KindChoice = (typeof KIND_CHOICES)[number]

const CLASSES: readonly ClassCopy[] = TITLES.slice(0, 2).map(
  (title, index) => ({
    uid: `class-${index}`,
    title,
    titleKey: normalizeSubjectKey(title),
    start: `2026-10-0${index + 5}T08:00:00Z`,
    end: null,
    location: null,
    calendarId: null,
    hadTwin: false,
  }),
)

const keyOf = ({ kind, record }: RecordRef) => `${kind}/${record}`

/**
 * A database gives its rows in the order of their ids, and the storage in memory in the
 * order in which they were written. No rule of the engine depends on it, so one device
 * out of two has each. The scripts name an item by its place in the order of writing.
 */
const inOrderOf = <T extends RecordRef>(
  device: Device,
  rows: readonly T[],
): readonly T[] =>
  device.id % 2 === 0
    ? rows.toSorted((a, b) => (keyOf(a) < keyOf(b) ? -1 : 1))
    : rows
/** What the student was told before the data left the device. */
const getTold = ({ waiting, refused, offered }: SignOutList) => {
  const tasks = offered.flatMap((offer) => offer.tasks)
  return new Set([...waiting, ...refused, ...offered, ...tasks].map(keyOf))
}

/** How far a device is, from the pages it was sent and what it wrote after them. */
type Progress = {
  readonly received: Heard | null
  /** The end of a full download that it holds, and has not compared yet. */
  readonly downloaded: Heard | null
}
const hasErased = (one: SyncOperation, part: "memory" | "download") =>
  one.do === "erase" && one.parts.includes(part)

/**
 * The position in the memory of the engine is what the engine says: a mistake
 * there would hide what the student had on the screen. So it is not read here. An
 * answer counts once the device has written it, and a full download once it is
 * compared. `page`: the last answer that the app received and has not written yet.
 */
function goOn(
  { received, downloaded }: Progress,
  operations: readonly SyncOperation[],
  page: SyncAnswer | null,
): Progress {
  const end =
    page && !page.restart
      ? { epoch: page.epoch, position: page.position }
      : null
  if (operations.some((one) => one.do === "hold"))
    return { received, downloaded: end }
  // The engine keeps a page without a result in its head, until the last one.
  const isFinished = page !== null && (!page.more || page.results.length > 0)
  const isLeft = operations.some((one) => hasErased(one, "download"))
  const isRead = operations.some(
    (one) => one.do === "remember" && one.memory.status === "on",
  )
  const isForgotten = operations.some(
    (one) => one.do === "putBack" || hasErased(one, "memory"),
  )
  const next = isLeft ? downloaded : isFinished ? end : null
  return {
    received: (isRead ? next : null) ?? (isForgotten ? null : received),
    downloaded: isLeft ? null : downloaded,
  }
}
const isRefusedCreation = ({ action, refused }: QueueRow) =>
  action === "create" && refused.length > 0
/** The fields that the device has not finished sending. */
const toWaiting = (queue: readonly QueueRow[]): ReadonlySet<string> =>
  new Set(
    queue
      .filter(({ accepted }) => accepted === null)
      .flatMap((row) => row.fields.map((field) => `${keyOf(row)}.${field}`)),
  )
const toRefused = (queue: readonly QueueRow[]): ReadonlySet<string> =>
  new Set(queue.filter(({ refused }) => refused.length > 0).map(keyOf))
const isDeletion = (edit: Edit) => edit.do === "delete"
const isCreation = ({ action }: QueueRow) => action === "create"
const isIncomplete = ({ reason }: Refusal) => reason === "incomplete"
const rowsIn = (operations: readonly SyncOperation[]): readonly QueueRow[] =>
  operations.flatMap((one) => (one.do === "queue" ? [one.row] : []))
const toDump = (records: readonly LocalRecord[]): Dump =>
  new Map(records.map((record) => [keyOf(record), record]))
const onlyKnown = (dump: Dump, { knows }: App): Dump =>
  new Map(
    [...dump].map(([key, one]) => {
      const fields = Object.entries(one.fields).filter(([field]) =>
        knows(one.kind, field),
      )
      return [key, { ...one, fields: Object.fromEntries(fields) }]
    }),
  )
/** The screen after an edit, which only writes and removes items. */
function edited(before: Dump, operations: readonly SyncOperation[]): Dump {
  const after = new Map(before)
  for (const one of operations)
    if (one.do === "remove") after.delete(keyOf(one))
    else if (one.do === "put") {
      const { do: _, ...record } = one
      const old = after.get(keyOf(one))
      const fields = { ...old?.fields, ...record.fields }
      after.set(keyOf(one), { ...old, ...record, fields })
    }
  return after
}
/** What the student changed, also a value that the same tap put back: the apps send it. */
function changedIn(before: Dump, operations: readonly SyncOperation[]) {
  const changed = new Set<string>()
  let now = before
  for (const one of operations) {
    if (one.do !== "put" || "isRepair" in one) continue
    const old = now.get(keyOf(one))?.fields
    for (const [field, value] of Object.entries(one.fields))
      if (toText(old?.[field]) !== toText(value))
        changed.add(`${keyOf(one)}.${field}`)
    now = edited(now, [one])
  }
  return changed
}
const ownerEventOf = ({ fields }: Pick<LocalRecord, "fields">) =>
  (fields.owner as { personalEvent?: string } | undefined)?.personalEvent

const isAlreadyHere = (edit: Edit, records: readonly LocalRecord[]) => {
  const present = records.find((one) => keyOf(one) === keyOf(edit))
  return (
    edit.do === "change" &&
    present !== undefined &&
    Object.entries(edit.fields).every(
      ([field, value]) => toText(present.fields[field]) === toText(value),
    )
  )
}

type Course = Parameters<typeof getCommonPoint>[0]
/**
 * `design.md`: an answer holds the present state of the records of every change that
 * was repeated, `older`, `gone` or `merged`, "whatever their version". The device
 * drops the change with the result, so it would show an old value without the record.
 */
function checkRecords(
  { changes }: Request,
  { results, records }: SyncAnswer,
  {
    known,
    readStored,
  }: {
    /** The ids of the changes that the account answered before. */
    known: ReadonlySet<string>
    readStored: () => ReadonlySet<string>
  },
): void {
  const shown = new Set(records.map(keyOf))
  for (const result of results) {
    const change = changes.find(({ id }) => id === result.id)
    const isShown =
      ["older", "gone", "merged"].includes(result.status) ||
      "older" in result ||
      (result.status === "ok" && known.has(result.id))
    if (!change || !isShown) continue
    const { kind } = change
    const needed = [keyOf(change)]
    if (result.status === "merged")
      needed.push(keyOf({ kind, record: result.into }))
    for (const key of needed)
      // After a restore, the server can know a change without its record.
      if (!shown.has(key) && readStored().has(key))
        throw new Violation(
          "ANSWER",
          `a change of ${keyOf(change)} is ${result.status}, and the answer does not hold ${key}`,
        )
  }
}

/** The device went further than the restore that this page belongs to. */
function isAhead(memory: Course, page: Course): boolean {
  const commonPoint = getCommonPoint(memory, page)
  return (
    page.epoch !== memory.epoch &&
    commonPoint > 0 &&
    memory.position > commonPoint
  )
}
/**
 * What a device shows once it has compared its data with a whole download. A
 * field that waits, or that the device sends back, keeps its own value.
 */
function showPage(
  dump: Dump,
  page: readonly AnyRecord[],
  { waiting, isSentBack }: { waiting: readonly string[]; isSentBack: boolean },
): {
  shown: Dump
  sentBack: readonly string[]
  /** Those that the account does not have so. They wait from then on. */
  repairs: readonly string[]
} {
  const shown = new Map(dump)
  const sentBack: string[] = []
  const repairs: string[] = []
  for (const one of page) {
    const key = keyOf(one)
    const isWaiting = waiting.some((what) => what.startsWith(`${key}.`))
    const here = dump.get(key)
    if (one.fields === undefined) {
      if (!isWaiting) shown.delete(key)
      continue
    }
    const fields: Record<string, Fields[string]> = { ...here?.fields }
    for (const [name, value] of Object.entries(one.fields)) {
      const isHere = here !== undefined && name in here.fields
      if (isHere && waiting.includes(`${key}.${name}`)) continue
      if (isHere && isSentBack) {
        sentBack.push(`${key}.${name}`)
        if (toText(here.fields[name]) !== toText(value))
          repairs.push(`${key}.${name}`)
      } else fields[name] = value
    }
    const { kind, record, calendar } = one
    shown.set(key, {
      ...(here ?? { kind, record }),
      fields,
      ...(calendar !== undefined && !here && { calendar }),
    })
  }
  return { shown, sentBack, repairs }
}

type LeavingReason = Parameters<Judge["leaves"]>[4]

/** One running app, or one tab. It dies between two steps, never inside one. */
type Process = {
  client: SyncClient
  /** What its state comes from. */
  lastRead: Snapshot["revision"] | null
  /** The student gives back a deleted item: not a download. */
  isStudent: boolean
  isDead: boolean
  /** The last answer that it received, and has not written yet. */
  page: SyncAnswer | null
  /** The changes that this answer settled. An app that is killed forgets them. */
  answered: readonly string[]
  died: Promise<"killed">
  kill: () => void
}

/** What an app writes, and when it decided to: another tab may write in between. */
type Decided = {
  operations: readonly SyncOperation[]
  revision: Snapshot["revision"]
  decidedAt: number
}

/** The storage, and all that was ever written in it, to copy a device. */
type Disk = {
  storage: SyncStorage
  log: (readonly SyncOperation[])[]
  /** The end of the last write. */
  written: Promise<unknown>
}
/** One write in that log: a copy of the device has the same ones. */
type Written = Disk["log"][number]

type Device = {
  readonly id: number
  disk: Disk
  tabs: (Process | null)[]
  /** Whose session it has. */
  session: number | null
  /** Whose data it holds, signed in or not. */
  account: number | null
  joinedAt: number
  /** Minutes of difference with the real time. */
  clock: number
  app: App
  /** A version from before the queue. */
  isWithoutQueue: boolean
  isGone: boolean
  killAfter: number | null
  undo: readonly LocalRecord[] | null
  /** What takes back its last change of a date. */
  undoEdit: UndoEdit | null
  form: LocalRecord | null
  /** What it held before it joined, while the copy set aside is there. */
  copy: Dump | null
  /** Why an item is not on this device any more, until it is there again. */
  gone: Map<string, GoneBy>
  /** What happens to the next requests. Then `rest`. */
  fates: Fate[]
  rest: "ok" | "offline"
  onTheWay: (() => Promise<void>) | null
  busy: Busy | null
  /** What the server said last, when it was no page. */
  lastError: ErrorCode | null
  /** What it held when the server last said that it does not know its account. */
  unknownWith: Holding | null
}

type UndoEdit = {
  /** It never writes in the account of another person. Null: before the student joined. */
  readonly account: number | null
  readonly done: Plan
  /** The records as the edit left them. */
  readonly left: Dump
}

type Kept = Pick<
  Device,
  | "id"
  | "session"
  | "account"
  | "joinedAt"
  | "clock"
  | "app"
  | "undo"
  | "copy"
  | "gone"
> & {
  log: Disk["log"]
  pending: ReturnType<Judge["remember"]>
}

export type WorldOptions = {
  readonly trace?: (line: string) => void
  /** Draws another order for what happens at once, as in two tabs. */
  readonly order?: number | undefined
  /** A script written by hand: a sign-in that does nothing is a mistake in it. */
  readonly isWritten?: boolean
  /** T54 connects the real server here. */
  readonly createServer?: (options: {
    now: () => number
    newId: () => string
    pageSize: number
    isSpread?: boolean | undefined
  }) => SimulatedServer
  /** The version from before, with a bug planted in it too. */
  readonly getOldApp?: () => Promise<App>
  /** Other versions than the newest one, and the first one that stores its names. */
  readonly apps?: { readonly newest: App; readonly storing: App }
  /** An app puts its own storage here: a new and empty one at each call. */
  readonly createStorage?: () => SyncStorage
}

/** Then the question comes back although nothing changed under it. */
const MOST_ASKED = 5

type Request = Parameters<SyncNetwork["sync"]>[0]
type EditDate = Extract<Action, { a: "editDate" }>
/** Null: the student is asked again. */
type Edits = readonly Edit[] | null
/** What the device held just before a save, and just after. */
type Saved = {
  readonly before: Dump
  readonly after: Dump
  /** The fields that waited just before. */
  readonly waits: ReadonlySet<string>
  /** The fields that the account gets with the time of this save. Null when signed out. */
  readonly sent: ReadonlySet<string> | null
}

export class World {
  readonly judge: Judge
  readonly series = new SeriesRules()
  readonly edits = new EditRules()
  /** For the scripts that change the dates of a series as the apps do. */
  readonly calendar: CalendarJudge | null
  /** What the judge said in the middle of a write. */
  violation: Violation | null = null
  readonly server: SimulatedServer
  readonly devices: Device[] = []
  readonly #script: Script
  readonly #createStorage: () => SyncStorage
  readonly #trace: (line: string) => void
  readonly #getOldApp: () => Promise<App>
  readonly #apps: NonNullable<WorldOptions["apps"]>
  readonly #random: Random
  readonly #isWritten: boolean
  /** The calendars that the server once had: their token, then their id. */
  readonly #imported = new Map<string, string>()
  /** Only the model spreads the records of a change over two pages. */
  readonly #isSpread: boolean
  readonly #addresses = new Map<string, string>()
  /** The address of each subscription, also when its calendar is lost. */
  readonly #subscriptions = new Map<string, string>()
  /** Nobody adds these as a new subscription: two of them would merge. */
  readonly #lostAddresses = new Set<string>()
  /** The changes refused while the server did not have their calendar. */
  readonly #rightlyRefused = new Set<string>()
  readonly #kept = new Map<number, Kept>()
  /** How far a device was after each of its writes. */
  readonly #progress = new WeakMap<Written, Progress>()
  /** The server erased the ids of the changes. */
  #isForgetful = false
  /** A new item may have been refused with nothing wrong in it. */
  #wasFull = false
  /** The accounts that a restore erased, or replaced by an earlier one. */
  readonly #erased = new Set<number>()
  /** The accounts that a student deleted: nobody signs in to them again. */
  readonly #ended = new Set<number>()
  /** The accounts that their student deleted, by id, each with its person. */
  readonly #deletedIds = new Map<string, string>()
  /** Those whose deletion was done again after a restore, maybe under an older id. */
  readonly #deletedAgain = new Set<string>()
  /** The offers that a device held when it joined an account. */
  readonly offersMet = { kept: 0, ended: 0 }
  /** The changes of an item that the account lacks. */
  readonly #incomplete = new Set<string>()
  #sent: { person: string; request: Request; device: number; at: number }[] = []
  /** The changes that each epoch answered. A restore, or a new account, has another. */
  readonly #answered = new Map<string, ReadonlySet<string>>()
  readonly #requested: { device: number; request: Request }[] = []
  readonly #synced: Synced[] = []
  #now = START
  #ids = 0
  #values = 0
  #requests = 0

  constructor(script: Script, options: WorldOptions = {}) {
    this.#script = script
    this.#random = createRandom(options.order ?? 7)
    this.#createStorage =
      options.createStorage ?? (() => createMemoryStorage({ keeps: "device" }))
    this.#trace = options.trace ?? (() => {})
    this.#getOldApp = options.getOldApp ?? getOldApp
    this.#isWritten = options.isWritten ?? false
    this.#apps = options.apps ?? { newest: NEW_APP, storing: STORING_APP }
    this.#isSpread = script.isSpread === true && !options.createServer
    const isPlanned = script.actions.some(({ a }) => a === "editDate")
    this.calendar = isPlanned ? new CalendarJudge() : null
    this.judge = new Judge(
      () => this.#now,
      (token) => this.#addresses.get(token) ?? token,
    )
    this.server = (options.createServer ?? createModel)({
      now: () => this.#now,
      newId: this.#newId,
      pageSize: script.page,
      isSpread: script.isSpread,
    })
  }

  #newId = (): string => {
    this.#ids += 1
    return `00000000-0000-4000-8000-${String(this.#ids).padStart(12, "0")}`
  }

  // --- The disk of a device --------------------------------------------------

  async #openDisk(log: Disk["log"] = []): Promise<Disk> {
    const storage = this.#createStorage()
    for (const operations of log) {
      const { revision } = await storage.read([])
      await storage.apply(operations, revision)
    }
    return { storage, log: [...log], written: Promise.resolve() }
  }

  async #commit(
    { storage, log }: Disk,
    operations: readonly SyncOperation[],
    revision: Snapshot["revision"],
    page: SyncAnswer | null = null,
  ) {
    const result = await storage.apply(operations, revision)
    if (result === "applied") {
      this.#progress.set(
        operations,
        goOn(this.#getProgress(log), operations, page),
      )
      log.push(operations)
    }
    return result
  }

  #getProgress(log: Disk["log"]): Progress {
    const last = log.at(-1)
    return (
      (last && this.#progress.get(last)) ?? {
        received: null,
        downloaded: null,
      }
    )
  }

  /** What the device had received of its account by now. */
  #getHeard = ({ log }: Disk): Heard | null => this.#getProgress(log).received

  /**
   * One write after the other, whichever tab asks, so that the judge hears of
   * each one with what the device held just before it and just after.
   */
  #inTurn<T>(disk: Disk, write: () => Promise<T>): Promise<T> {
    const turn = disk.written.then(write)
    disk.written = turn.catch(() => {})
    return turn
  }

  async #dump({ disk }: Device): Promise<Dump> {
    return toDump((await disk.storage.read("all")).records)
  }

  async #holdingOf(device: Device) {
    const { queue, records, offers } = await device.disk.storage.read("all")
    const refusedItems = new Set(
      queue.filter(isRefusedCreation).map((row) => keyOf(row)),
    )
    return { dump: toDump(records), offers, refusedItems }
  }

  // --- An app that runs ------------------------------------------------------

  #start(device: Device): Process {
    let kill = () => {}
    const died = new Promise<"killed">((resolve) => {
      kill = () => {
        resolve("killed")
      }
    })
    const process: Process = {
      lastRead: null,
      isStudent: false,
      isDead: false,
      page: null,
      answered: [],
      died,
      kill: () => {
        process.isDead = true
        this.#trace(`    device ${device.id} is killed`)
        kill()
      },
      client: device.app.createSyncClient({
        storage: this.#watch(device, () => process),
        network: this.#connect(device, () => process),
        platform: {
          now: () => this.#now + device.clock * MINUTE,
          newId: this.#newId,
          random: () => this.#random.next(),
        },
        server: "https://api.example",
        whenDeleted: "keepData",
        compare: device.app.compare,
        format: device.app.format,
      }),
    }
    return process
  }

  /** A moment where the app may be killed. A dead one waits for ever. */
  async #step(device: Device, process: Process): Promise<void> {
    if (!process.isDead && device.killAfter !== null) {
      if (device.killAfter === 0) {
        device.killAfter = null
        process.kill()
      } else device.killAfter -= 1
    }
    if (process.isDead) await new Promise(() => {})
    // The other tab, or the other device, may go first.
    for (let turns = this.#random.upTo(3); turns > 0; turns -= 1)
      await Promise.resolve()
  }

  #watch(device: Device, getProcess: () => Process): SyncStorage {
    let writes = 0
    return {
      keeps: "device",
      read: async (records) => {
        const process = getProcess()
        await this.#step(device, process)
        const read = device.disk.storage.read(records)
        // Not awaited here: that would change which tab goes first.
        return read.then((snapshot) => {
          process.lastRead = snapshot.revision
          return {
            ...snapshot,
            offers: inOrderOf(device, snapshot.offers),
            records:
              records === "all"
                ? inOrderOf(device, snapshot.records)
                : snapshot.records,
          }
        })
      },
      readDownload: async () => {
        await this.#step(device, getProcess())
        const rows = await device.disk.storage.readDownload()
        return inOrderOf(device, rows)
      },
      apply: async (operations, revision) => {
        const process = getProcess()
        // The app has just decided. Another tab may take time before this is written.
        const decidedAt = this.#now
        const { busy } = device
        if (busy && !process.isStudent && writes++ >= busy.before) {
          device.busy = null
          writes = 0
          const { kind, n, field, value } = busy
          await this.#edit(device, this.#kindOf(kind), n, field, value)
        }
        await this.#step(device, process)
        const result = await this.#inTurn(device.disk, () =>
          this.#applyOf(device, process, { operations, revision, decidedAt }),
        )
        await this.#step(device, process)
        return result
      },
    }
  }

  /** What a running app writes. The judge hears of it. */
  async #applyOf(
    device: Device,
    process: Process,
    { operations, revision, decidedAt }: Decided,
  ) {
    const before = await this.#dump(device)
    const { offers, queue, memory } = await device.disk.storage.read([])
    const isJoining = operations.some(
      (one) => one.do === "remember" && one.memory.account !== memory?.account,
    )
    const dropped = await this.#droppedBefore(device, operations)
    const closed = await this.#closedDeletions(device, operations)
    const isEnd = operations.some(
      (one) => one.do === "remember" && one.memory.status === "deleted",
    )
    const held = isEnd ? await this.#read(device) : null
    if (process.isStudent)
      this.series.mayCreate(
        rowsIn(operations),
        operations.filter((one) => one.do === "put"),
      )
    // The account lacks the item of an edit, so the device sends all that it has of it.
    const isLacking = operations.some(
      (one) =>
        one.do === "unqueue" && one.ids.some((id) => this.#incomplete.has(id)),
    )
    if (isLacking)
      this.series.mayCreate(
        rowsIn(operations).filter(({ replaces }) => replaces.length === 0),
        [...before.values()],
      )
    const result = await this.#commit(
      device.disk,
      operations,
      revision,
      process.page,
    )
    if (result !== "applied") return result
    if (operations.some((one) => one.do === "hold" || one.do === "remember"))
      process.page = null
    const after = await this.#dump(device)
    if (this.calendar && device.account !== null) {
      const { queue: left } = await device.disk.storage.read([])
      const course = this.server.getCourse(String(device.account))
      const heard = this.#getHeard(device.disk)
      this.calendar.heard(device.id, heard)
      if (left.length === 0) this.calendar.sentAll(device.id, heard, course)
    }
    for (const key of after.keys()) device.gone.delete(key)
    this.#checkSeries((rules) => {
      rules.holds(`device ${device.id}`, after)
    })
    const isErased = operations.some(
      (one) =>
        one.do === "putBack" ||
        (one.do === "erase" && one.parts.includes("records")),
    )
    if (!process.isStudent) this.judge.droppedBefore(device.id, dropped)
    if (!process.isStudent && !isErased) {
      if (device.account !== null) {
        const deleted = this.server.readDeleted(String(device.account))
        for (const key of deleted)
          if (before.has(key) && !after.has(key))
            device.gone.set(key, "deleted")
      }
      this.judge.closedDeletions(device.id, closed, { before, after })
      await this.#checkWrite(async () => {
        await this.#checkOffering(device, offers, {
          dump: before,
          waiting: toWaiting(queue),
          refused: toRefused(queue),
          isStudent: false,
        })
        const now = await this.#holdingOf(device)
        // Joining another account ends the lines: see `leaves`.
        if (device.account !== null)
          this.judge.keepsAsked(
            device.id,
            { dump: before, offers },
            now,
            decidedAt,
          )
        const heard = this.#getHeard(device.disk)
        this.judge.received(
          device.id,
          device.account,
          before,
          now,
          heard,
          process.answered,
        )
        process.answered = []
        this.series.keeps(`device ${device.id}`, before, after, { isJoining })
      })
    }
    if (held) {
      // The app signs out by itself (D10).
      device.session = null
      const holds = await this.#read(device)
      await this.#checkWrite(() => checkEnded(held, holds))
    }
    return result
  }

  /** The items whose deletion waits no more after these operations. */
  async #closedDeletions(
    { disk }: Pick<Device, "disk">,
    operations: readonly SyncOperation[],
  ): Promise<ReadonlySet<string>> {
    const ids = new Set(
      operations.flatMap((one) => (one.do === "unqueue" ? one.ids : [])),
    )
    const { queue } = await disk.storage.read([])
    return new Set(
      queue
        .filter(({ id, action }) => action === "delete" && ids.has(id))
        .map((row) => keyOf(row)),
    )
  }

  /** The engine takes it for a storage that failed, and may go on. */
  async #checkWrite(check: () => void | Promise<void>): Promise<void> {
    try {
      await check()
    } catch (error) {
      if (error instanceof Violation) this.violation ??= error
      throw error
    }
  }

  #checkSeries(check: (rules: SeriesRules) => void): void {
    try {
      check(this.series)
    } catch (error) {
      if (error instanceof Violation) this.violation ??= error
      throw error
    }
  }

  /** Joining another account ends the offers of the first: see `leaves`. */
  async #checkOffering(
    device: Device,
    before: readonly OfferedText[],
    was?: Before,
  ) {
    if (device.account === null) return
    this.judge.keepsOffering(
      device.id,
      before,
      await this.#holdingOf(device),
      device.app.knows,
      was,
    )
  }

  /** The deletions that a download of before a restore says are done. */
  async #droppedBefore(
    { account, disk }: Device,
    operations: readonly SyncOperation[],
  ): Promise<ReadonlySet<string>> {
    const course =
      account === null ? null : this.server.getCourse(String(account))
    const isOld = operations.some(
      (one) => one.do === "remember" && one.memory.epoch !== course?.epoch,
    )
    if (!course || !isOld) return new Set()
    const deleted = new Set(
      (await disk.storage.readDownload())
        .filter((one) => "deleted" in one)
        .map((one) => keyOf(one)),
    )
    const closed = await this.#closedDeletions({ disk }, operations)
    return new Set([...closed].filter((key) => deleted.has(key)))
  }

  /** Runs what an app does until it ends or is killed. */
  async #run<T>(
    device: Device,
    tab: number,
    work: (client: SyncClient) => Promise<T>,
  ): Promise<T | "killed"> {
    let process = device.tabs[tab]
    if (!process || process.isDead) {
      process = this.#start(device)
      device.tabs[tab] = process
    }
    const { client, died } = process
    return Promise.race([work(client), died])
  }

  // --- The network -----------------------------------------------------------

  #connect(device: Device, getProcess: () => Process): SyncNetwork {
    const offline = { status: "none", isOffline: true } as const
    const send = async <T>(
      serve: (
        person: string,
        leftAt: number,
      ) => { answer: T } | { error: ErrorCode },
      what: unknown,
      sync?: {
        readonly changes: readonly AnyChange[]
        readonly toPage: (answer: T) => SyncAnswer
      },
    ): Promise<NetworkAnswer<T>> => {
      const process = getProcess()
      if (sync) process.page = null
      await this.#step(device, process)
      const fate = device.fates.shift() ?? device.rest
      if (fate === "offline" || device.session === null) return offline
      this.#requests += 1
      if (this.#requests > MOST_REQUESTS)
        throw new Violation(
          "END",
          `device ${device.id} still has work after ${MOST_REQUESTS} requests`,
        )
      const person = String(device.session)
      process.answered = []
      const { onTheWay } = device
      device.onTheWay = null
      const leftAt = this.#now
      await onTheWay?.()
      this.#now = Math.max(this.#now, leftAt + TRANSIT)
      const delay = this.#now - leftAt
      const lost = { status: "none", isOffline: false } as const
      this.#trace(`    device ${device.id}, ${fate}: ${JSON.stringify(what)}`)
      if (fate === "loseRequest") return lost
      // What travels is text.
      const read = () => structuredClone(serve(person, leftAt))
      const toPage = (one: ReturnType<typeof read>) =>
        "answer" in one ? sync?.toPage(one.answer) : undefined
      let served = read()
      this.#observeSync(device.id, sync?.changes, toPage(served), delay)
      if (fate === "twice") {
        const second = read()
        this.#observeSync(device.id, sync?.changes, toPage(second), delay)
        if (this.#random.isTrue()) served = second
      }
      const page = toPage(served)
      for (const one of page?.results ?? [])
        if (one.status === "refused" && one.refused.some(isIncomplete))
          this.#incomplete.add(one.id)
      this.#trace(`      -> ${JSON.stringify(served)}`)
      await this.#step(device, process)
      if (fate === "loseAnswer") return lost
      device.lastError = "error" in served ? served.error : null
      if ("error" in served) {
        const { error: code } = served
        if (code === "ACCOUNT_NOT_STARTED")
          device.unknownWith = await this.#read(device)
        const isErased = this.#erased.has(Number(person))
        // The request names its person, and somebody else took the session.
        const isOther =
          typeof what === "object" &&
          what !== null &&
          "person" in what &&
          what.person !== person
        const isExpected =
          (isErased && OF_AN_ERASED_ACCOUNT.has(code)) ||
          (isOther && code === "OTHER_ACCOUNT")
        if (!isExpected) throw new Error(`The server answers ${code}`)
        return { status: "error", code, retryAfter: null }
      }
      process.answered = (page?.results ?? [])
        .filter(({ status }) => status === "ok")
        .map(({ id }) => id)
      if (page) process.page = page
      return { status: "ok", answer: served.answer }
    }
    return {
      sync: (request) =>
        send(
          (person, at) => {
            const inAccount = new Set(this.server.read(person).map(keyOf))
            this.#checkSeries((rules) => {
              rules.sent(device.id, device.app, request.changes, inAccount)
            })
            this.#sent.push({ person, request, device: device.id, at })
            this.#requested.push({ device: device.id, request })
            const served = this.#serve(person, request)
            this.#checkAnswer(request, served)
            return served
          },
          request,
          { changes: request.changes, toPage: (answer) => answer },
        ),
      readAccount: () =>
        send((person) => this.server.readAccount(person), "read the account"),
      startAccount: (request) =>
        send((person) => this.server.startAccount(person, request), request),
      matchCalendars: (request) =>
        send((person) => this.server.matchCalendars(person, request), request),
    }
  }

  #ask(person: string, request: Request) {
    const before = this.server.readEdits?.(person)
    const served = this.server.sync(person, request)
    // `design.md`: "only if it was the account of this login and was deleted".
    if (
      "error" in served &&
      served.error === "ACCOUNT_DELETED" &&
      this.#deletedIds.get(request.account) !== person &&
      !this.#deletedAgain.has(person)
    )
      throw new Violation(
        "ACCOUNT",
        `${request.account} was not deleted by its student, and the server says so`,
      )
    if (!("answer" in served)) return served
    const { answer } = served
    const after = this.server.readEdits?.(person)
    if (before && after)
      this.#checkSeries(() => {
        this.edits.served(request, answer, before, after, this.#now)
      })
    const { epoch, results } = answer
    const known = this.#answered.get(epoch) ?? new Set()
    if (!this.#isSpread)
      checkRecords(request, answer, {
        known,
        readStored: () =>
          new Set([
            ...this.server.read(person).map(keyOf),
            ...this.server.readDeleted(person),
          ]),
      })
    const ids = results.map(({ id }) => id)
    this.#answered.set(epoch, new Set([...known, ...ids]))
    return served
  }

  /** With `isCut`, the message ends between a creation and an edit of its item. */
  #serve(
    person: string,
    request: Request,
  ): ReturnType<SimulatedServer["sync"]> {
    const live = this.#script.isCut
      ? this.#readAccount(Number(person))
      : new Map()
    const end = request.changes.findIndex(
      (change, at) =>
        this.#script.isCut &&
        change.set !== undefined &&
        request.changes
          .slice(0, at)
          .some(
            (one) =>
              keyOf(one) === keyOf(change) &&
              (one.link !== undefined || !live.has(keyOf(one))),
          ),
    )
    if (end === -1) return this.#ask(person, request)
    const changes = request.changes.slice(0, end)
    const served = this.#ask(person, { ...request, changes })
    if (!("answer" in served) || served.answer.restart) return served
    return { answer: { ...served.answer, more: true, count: null } }
  }

  #readAccount(account: number): Dump {
    return toDump(
      this.server
        .read(String(account))
        .map(({ fields = {}, ...record }) => ({ ...record, fields })),
    )
  }

  /** What one message changed, and the changes that its page answers. */
  #observeSync(
    device: number,
    asked?: readonly AnyChange[],
    page?: SyncAnswer,
    delay = 0,
  ): void {
    const results = new Map(page?.results.map((one) => [one.id, one]))
    // A page may be cut before the result, and hold the deletion.
    const isDeleted = new Set(
      page?.records.filter(({ deleted }) => deleted).map(keyOf),
    )
    this.#observe(
      device,
      asked,
      results,
      (one) =>
        results.has(one.id) ||
        (one.delete === true && isDeleted.has(keyOf(one))),
      delay,
    )
  }

  #observe(
    device: number | null = null,
    asked: readonly AnyChange[] = [],
    results: ReadonlyMap<string, ChangeResult> = new Map(),
    isSettled: (change: AnyChange) => boolean = () => false,
    delay = 0,
  ): void {
    const settled = asked.filter(isSettled)
    const sent = this.judge.toSent(settled)
    const added = settled
      .filter((one) => one.link !== undefined && !one.delete)
      .map(keyOf)
    const isRefused = ({ id }: AnyChange) =>
      results.get(id)?.status === "refused"
    const refused = new Set(settled.filter(isRefused).map(keyOf))
    for (let account = 0; account < this.#script.accounts; account += 1) {
      // With an account go all its items, and nobody deleted one of them.
      if (this.#ended.has(account)) continue
      const live = this.#readAccount(account)
      this.#checkSeries((rules) => {
        rules.holds(`account ${account}`, live)
      })
      const isAsked =
        device !== null && this.devices[device]?.session === account
      this.judge.served(account, live, {
        device,
        sent: isAsked ? sent : new Map(),
        asked,
        settled: settled.map((change) => ({
          change,
          result: results.get(change.id) ?? null,
        })),
        added: isAsked ? added : [],
        refused,
        course: this.server.getCourse(String(account)),
        delay,
      })
    }
  }

  // --- What a student writes -------------------------------------------------

  /**
   * The write function of an app: the items and their rows at once. What depends on the
   * items is worked out here, with those of the transaction. Null: nothing was written.
   */
  async #write(
    device: Device,
    given: readonly Edit[] | ((records: readonly LocalRecord[]) => Edits),
    { isFill = false, isTap = false } = {},
  ): Promise<Saved | null> {
    if (typeof given !== "function" && given.length === 0) return null
    this.#now += PACE
    const { storage } = device.disk
    // Signed out, a deletion is the last word only when nobody else has the item.
    const isLeft =
      device.session === null &&
      (typeof given === "function" || given.some(isDeletion))
    const others = isLeft ? await this.#others(device) : []
    for (;;) {
      const snapshot = await storage.read("all")
      const { memory, queue, records, revision, offers } = snapshot
      const isPlanned = typeof given === "function"
      const edits = isPlanned ? given(records) : given
      if (!edits || edits.length === 0) return null
      // The other tab brought this value since the tap: nothing is written.
      if (isTap && edits.every((one) => isAlreadyHere(one, records)))
        return null
      // Read with the rest: the other tab may bring a title that was typed for one date.
      const dates =
        !isPlanned && device.app.shows("personalEvent", "partOf")
          ? edits.flatMap((edit) => followSeries(edit, records))
          : []
      this.series.typed(
        [...edits, ...dates].filter((one) => one.do !== "delete"),
      )
      const now = this.#timeOn(device)
      const operations = this.#toOperations(device, snapshot, [
        ...edits,
        ...dates,
      ])
      this.series.mayCreate(
        rowsIn(operations),
        edits.filter((one) => one.do === "create"),
      )
      const before = toDump(records)
      const after = edited(before, operations)
      const result = await this.#inTurn(device.disk, async () => {
        const saved = await this.#commit(device.disk, operations, revision)
        if (saved !== "applied") return saved
        for (const key of after.keys()) device.gone.delete(key)
        // What the app writes by itself, then what the student typed in the same tap.
        // What it writes on an item that the same tap deletes is on no screen.
        const own = operations.filter(
          (one) =>
            one.do === "put" && "isRepair" in one && after.has(keyOf(one)),
        )
        const filled = own.length > 0 ? edited(before, own) : before
        const type = (from: Dump, to: Dump, isRepair: boolean) => {
          this.judge.typed(device.id, device.account, from, to, {
            isSignedIn: memory?.status === "on",
            isRepair,
            isFill: isFill || isRepair,
            heard: this.#getHeard(device.disk),
            creations: toWaiting(queue.filter(isCreation)),
            waits: toWaiting(queue),
            others: others.map(({ dump }) => dump),
            changed: isRepair ? new Set() : changedIn(from, operations),
          })
        }
        if (own.length > 0) type(before, filled, true)
        type(filled, after, false)
        // An event that repeats from here on begins a family, also when it goes at once.
        this.#checkSeries((rules) => {
          rules.holds(`device ${device.id}`, after)
        })
        await this.#checkOffering(device, offers, {
          dump: before,
          waiting: toWaiting(queue),
          refused: toRefused(queue),
          isStudent: true,
        })
        return saved
      })
      if (result === "applied")
        return {
          before,
          after,
          waits: toWaiting(queue),
          sent:
            memory?.status === "on"
              ? toWaiting(rowsIn(operations).filter(({ at }) => at === now))
              : null,
        }
    }
  }

  async #save(
    device: Device,
    edits: readonly Edit[],
    options?: { isFill?: boolean; isTap?: boolean },
  ): Promise<void> {
    const saved = await this.#write(device, edits, options)
    if (saved) this.#tell(device, { do: "other" }, saved)
  }

  /** The judge of the calendar hears of all that a student does. */
  #tell(device: Device, did: Did, saved: Saved): void {
    this.calendar?.heard(device.id, this.#getHeard(device.disk))
    this.calendar?.wrote(device.id, did, saved)
  }

  /** The device refuses what the account would never take, like the id of a deleted item. */
  #queueEdit({ app }: Device, ...given: Parameters<QueueEdit>) {
    try {
      return app.queueEdit(...given)
    } catch (error) {
      if (!(error instanceof Error)) throw error
      throw new Violation("REFUSED HERE", error.message)
    }
  }

  #timeOn({ clock }: Device): string {
    return new Date(this.#now + clock * MINUTE).toISOString()
  }

  #toOperations(
    device: Device,
    { memory, queue, records, offers }: Snapshot,
    edits: readonly Edit[],
  ): SyncOperation[] {
    const now = this.#timeOn(device)
    const operations: SyncOperation[] = []
    let rows: readonly QueueRow[] = queue
    let present = records
    for (const edit of edits) {
      const isEventDeleted =
        edit.do === "delete" && edit.kind === "personalEvent"
      const isAbout = (one: LocalRecord) =>
        keyOf(one) === keyOf(edit) ||
        (isEventDeleted &&
          one.kind === "task" &&
          ownerEventOf(one) === edit.record)
      const concerned = present.filter(isAbout)
      // It left between the tap and the save: an app says so, and writes nothing.
      if (edit.do === "change" && concerned.length === 0) continue
      const about = new Set([edit, ...concerned].map(keyOf))
      const context = {
        memory,
        rows: rows.filter((row) => about.has(keyOf(row))),
        records: concerned,
        offers: offers.filter((offer) => !offer.closed && isAbout(offer)),
        now,
        newId: this.#newId,
      }
      const added: ReturnType<QueueEdit> = device.isWithoutQueue
        ? []
        : this.#queueEdit(device, edit, context)
      this.edits.wrote(edit, context, added)
      for (const one of added)
        if (one.do === "queue") rows = [...rows, one.row]
        else if (one.do === "unqueue")
          rows = rows.filter(({ id }) => !one.ids.includes(id))
      operations.push(...added)
      if (edit.do === "delete")
        for (const { kind, record } of concerned)
          operations.push({ do: "remove", kind, record })
      else operations.push({ ...edit, do: "put" })
      const isThere = present.some((one) => keyOf(one) === keyOf(edit))
      if (edit.do === "delete")
        present = present.filter((one) => !concerned.includes(one))
      else if (isThere)
        present = present.map((one) =>
          keyOf(one) === keyOf(edit)
            ? { ...one, fields: { ...one.fields, ...edit.fields } }
            : one,
        )
      else if (edit.do === "create") present = [...present, edit]
    }
    return operations
  }

  #value(kind: KindName, field: string): Fields[string] {
    this.#values += 1
    const n = this.#values
    if (field === "color") return `#${n.toString(16).padStart(6, "0")}`
    if (field === "repeat") return ruleOf(n)
    if (field === "time") {
      const start = START + n * 60 * MINUTE
      return {
        startsAt: new Date(start).toISOString(),
        endsAt: new Date(start + 90 * MINUTE).toISOString(),
      }
    }
    return `${kind} ${field} ${n}`
  }

  #kindOf(choice: number): KindChoice {
    const { kinds } = this.#script
    const chosen = KIND_CHOICES[kinds[choice % kinds.length] ?? 1]
    if (!chosen) throw new Error(`No kind ${choice}`)
    return chosen
  }

  /** The items of one kind on a device, always in the same order. */
  async #listItems(
    device: Device,
    { kind, fields, having }: KindChoice,
  ): Promise<LocalRecord[]> {
    const { records } = await device.disk.storage.read("all")
    return records.filter(
      (one) =>
        one.kind === kind &&
        (having === undefined || Boolean(one.fields[having])) &&
        // A mark is either hidden or an exam in the scripts.
        (kind !== "classMark" || (fields[0] ?? "") in one.fields),
    )
  }

  async #pick(device: Device, choice: KindChoice, n: number) {
    const items = await this.#listItems(device, choice)
    return items[n % items.length]
  }

  async #add(device: Device, choice: KindChoice, n: number): Promise<void> {
    const { kind } = choice
    const { records } = await device.disk.storage.read("all")
    const text = (field: string) => this.#value(kind, field)
    const create = (
      record: string | null,
      fields: Fields,
      more: Partial<LocalRecord> = {},
    ) => {
      if (
        record === null ||
        records.some((r) => keyOf(r) === `${kind}/${record}`)
      )
        return
      return this.#save(device, [
        { do: "create", kind, record, fields, ...more },
      ])
    }
    if (choice.having || kind === "dateMark") {
      if (!device.app.shows(kind, choice.having ?? "date")) return
      const hand = { value: text, newId: this.#newId }
      if (INVENTED_CHOICES.includes(choice)) {
        const isFilled = n === REPEATS_PLAIN_EVENT
        return this.#save(device, addInvented(choice, records, isFilled, hand))
      }
      return this.#save(device, addOfSeries(choice, records, n, hand))
    }
    switch (kind) {
      case "calendar":
        return this.#addCalendar(device, records, n)
      case "personalEvent":
        return create(this.#newId(), {
          title: text("title"),
          color: text("color"),
          time: text("time"),
        })
      case "task": {
        const owners = [
          ...records
            .filter((one) => one.kind === "personalEvent")
            .map(({ record }) => ({ personalEvent: record })),
          ...CLASSES.map((copy) => ({ class: copy })),
        ]
        return create(this.#newId(), {
          owner: owners[n % owners.length] ?? null,
          text: text("text"),
          done: false,
          position: `a${++this.#values}`,
        })
      }
      case "classMark": {
        const copy = CLASSES[n % CLASSES.length]
        const [field = "hidden"] = choice.fields
        return create(`${field}:${copy?.uid}`, {
          class: copy ?? null,
          [field]: field === "exam" ? "yes" : true,
        })
      }
      default: {
        const rawTitle = TITLES[n % TITLES.length] ?? TITLES[0]
        return create(getSubjectRecordId(normalizeSubjectKey(rawTitle)), {
          rawTitle,
          title: text("title"),
        })
      }
    }
  }

  async #addCalendar(
    device: Device,
    records: readonly LocalRecord[],
    n: number,
  ): Promise<void> {
    const address = ADDRESSES[n % ADDRESSES.length] ?? ADDRESSES[0]
    const isHere = records.some(
      (one) =>
        one.kind === "calendar" &&
        this.#subscriptions.get(one.record) === address &&
        !this.#isMissing(one),
    )
    if (isHere || this.#lostAddresses.has(address)) return
    const calendar = this.#importCalendar(address)
    const fields = {
      name: this.#value("calendar", "name"),
      visible: true,
      ...(n >= ADDRESSES.length && { color: this.#value("calendar", "color") }),
    }
    const kind = "calendar"
    const record = this.#newId()
    this.#subscriptions.set(record, address)
    await this.#save(device, [{ do: "create", kind, record, fields, calendar }])
  }

  #importCalendar(address: string): CalendarOnServer {
    const token = `token-${++this.#ids}`
    const createdAt = new Date(this.#now).toISOString()
    const calendar = {
      id: this.#newId(),
      token,
      name: address,
      schoolName: null,
      schoolId: null,
      lastUpdatedAt: createdAt,
      createdAt,
    }
    this.#addresses.set(token, address)
    this.#imported.set(token, calendar.id)
    this.server.addCalendar(address, calendar)
    return calendar
  }

  /** The app knows it: a request about that calendar finds nothing. */
  #isMissing = ({ calendar }: LocalRecord) =>
    !calendar || !this.server.hasCalendar(calendar.id)

  /** The app sends no name: an old one must not get the time of now. */
  async #addAgain(device: Device, n: number, name?: string): Promise<void> {
    const { records } = await device.disk.storage.read("all")
    const missing = records.filter(
      (one) => one.kind === "calendar" && this.#isMissing(one),
    )
    const found = missing[n % missing.length]
    const address = this.#subscriptions.get(found?.record ?? "")
    if (!found || address === undefined) return
    const { kind, record } = found
    const calendar = this.#importCalendar(address)
    const fields = { visible: true, ...(name && { name }) }
    await this.#save(device, [{ do: "create", kind, record, fields, calendar }])
  }

  #loseCalendar(n: number, isSeveral: boolean): void {
    const address = ADDRESSES[n % ADDRESSES.length] ?? ADDRESSES[0]
    const known = [...this.#subscriptions.values()].filter(
      (one) => one === address,
    )
    if (known.length > 1 && !isSeveral) return
    if (!isSeveral) this.#lostAddresses.add(address)
    this.judge.calendarsLost(this.server.loseCalendars(address))
  }

  async #edit(
    device: Device,
    choice: KindChoice,
    n: number,
    fieldNumber: number,
    value?: Fields[string],
  ): Promise<void> {
    const item = await this.#pick(device, choice, n)
    if (!item) return
    const { kind, record } = item
    const known = choice.fields.filter((name) => device.app.shows(kind, name))
    const field = known[fieldNumber % known.length]
    // An app from before shows nothing of it.
    if (field === undefined) return
    const now = item.fields[field]
    const next =
      value === undefined ? this.#next(choice.kind, field, now) : value
    if (toText(next) === toText(now ?? null)) return
    await this.#save(
      device,
      [{ do: "change", kind, record, fields: { [field]: next } }],
      {
        isTap: true,
      },
    )
  }

  async #changeOwner(device: Device, n: number, to: number): Promise<void> {
    const { records } = await device.disk.storage.read("all")
    const tasks = records.filter(({ kind }) => kind === "task")
    const events = records.filter(({ kind }) => kind === "personalEvent")
    const [task, event] = [tasks[n % tasks.length], events[to % events.length]]
    if (!task || !event) return
    if (ownerIn(task.fields) === event.record) return
    // An app makes the date an event of its own first: a series never gets a task this way.
    if (this.calendar && event.fields.repeat) return
    const fields = { owner: { personalEvent: event.record } }
    await this.#save(device, [
      { do: "change", kind: "task", record: task.record, fields },
    ])
  }

  async #addEvent(device: Device, event: NewEvent): Promise<void> {
    if (device.app.shows("personalEvent", "repeat"))
      await this.#save(device, [newEvent(event, this.#newId())])
  }

  /** The form, the question, and the plan in the transaction that writes. */
  async #editDate(
    device: Device,
    { on, edit, answer = 0, opened = [], asked = [] }: EditDate,
  ): Promise<void> {
    if (!device.app.shows("personalEvent", "repeat")) return
    const read = async () => (await device.disk.storage.read("all")).records
    const then = await read()
    const shown = pickDate(then, on)
    if (!shown) return this.#isMistake(`no date on ${on}`)
    const form = fill(shown, edit)
    for (const action of opened) await this.#act(action)
    for (let times = 1; times <= MOST_ASKED; times += 1) {
      const question = ask(await read(), form)
      if (!question) return this.#isGivenUp(await read(), shown, form)
      const offered = answersTo(question)
      const chosen =
        typeof answer === "number"
          ? offered[answer % offered.length]
          : offered.find((one) => one === answer)
      if (!chosen) return this.#isMistake(`${answer} is not offered`)
      if (times === 1) for (const action of asked) await this.#act(action)
      const plans: Plan[] = []
      const saved = await this.#write(device, (records) => {
        const how = { question, answer: chosen }
        const planned = plan(records, form, how, this.#newId)
        if (planned) plans.push(planned)
        return planned?.edits ?? null
      })
      const planned = plans.at(-1)
      // The content changed under the question: the app asks again.
      if (!planned) continue
      const { edit: typed, task } = form
      const chosenIn = (screen: Screen) => {
        const opening = screenOf(new Map(then.map((one) => [keyOf(one), one])))
        const on = { event: shown.event.id, startsAt: shown.startsAt.getTime() }
        const open = findChosen(opening, on, screen)
        if (!open) throw new Violation("CALENDAR", "the open date is gone")
        return { open, edit: typed, task, answer: chosen }
      }
      if (!saved) {
        // Nothing to write: the calendar reads already as the student typed it.
        const now = screenOf(
          new Map((await read()).map((one) => [keyOf(one), one])),
        )
        const faults = this.calendar ? checkEdit(now, now, chosenIn(now)) : []
        if (faults.length > 0)
          throw new Violation(
            "CALENDAR",
            `nothing is written: ${faults.join("; ")}`,
          )
        return
      }
      const { account } = device
      device.undoEdit = { account, done: planned, left: saved.after }
      if (this.calendar)
        this.#tell(
          device,
          { do: "edit", ...chosenIn(screenOf(saved.before)) },
          saved,
        )
      this.#forget(device, saved)
      return
    }
    throw new Violation("ASKED AGAIN", "the same question again and again")
  }

  /** The items that this edit deleted: the account does not take them back. */
  #forget(device: Device, { before, after }: Saved): void {
    for (const key of before.keys())
      if (!after.has(key)) device.gone.set(key, "deleted")
  }

  async #undoEdit(device: Device): Promise<void> {
    const { undoEdit: last, account } = device
    device.undoEdit = null
    if (!last || (last.account ?? account) !== account) return
    const saved = await this.#write(device, (records) =>
      takeBack(last.done, last.left, records),
    )
    if (!saved) return
    this.#tell(device, { do: "undo" }, saved)
    this.#forget(device, saved)
  }

  /** The app writes nothing: the date that was open must be gone from its day. */
  #isGivenUp(
    records: readonly LocalRecord[],
    { event, startsAt }: Shown,
    { edit }: Form,
  ): void {
    if (!this.calendar) return
    const now = screenOf(new Map(records.map((one) => [keyOf(one), one])))
    const seen = {
      event: event.id,
      isRepeated: Boolean(event.repeat),
      startsAt: startsAt.getTime(),
    }
    const still = findStill(now, seen, edit.do === "change")
    if (still && !isWithoutDate(now, still, edit))
      throw new Violation(
        "CALENDAR",
        `${JSON.stringify(edit)} writes nothing, and its date still shows: ${keyOfDate(still)}`,
      )
  }

  /** In a script written by hand, an edit that does nothing is a mistake. */
  #isMistake(what: string): void {
    if (this.#isWritten) throw new Error(`An edit does nothing: ${what}`)
  }

  #next(
    kind: KindName,
    field: string,
    now: Fields[string] | undefined,
  ): Fields[string] {
    if (typeof now === "boolean") return !now
    if (field === "hidden") return true
    if (field === "exam") return now === "yes" ? "no" : "yes"
    return this.#value(kind, field)
  }

  async #delete(device: Device, choice: KindChoice, n: number): Promise<void> {
    if (!KINDS[choice.kind].deletable) return
    const item = await this.#pick(device, choice, n)
    if (!item) return
    const { kind, record } = item
    const { records } = await device.disk.storage.read("all")
    const tasks = records.filter(
      (one) =>
        kind === "personalEvent" &&
        one.kind === "task" &&
        ownerEventOf(one) === record,
    )
    await this.#save(device, [{ do: "delete", kind, record }])
    for (const one of [item, ...tasks]) device.gone.set(keyOf(one), "deleted")
    if (kind !== "calendar") device.undo = [item, ...tasks]
  }

  /** Under new ids: the account has already told every device to delete. */
  async #undo(device: Device): Promise<void> {
    const [item, ...tasks] = device.undo ?? []
    device.undo = null
    if (!item) return
    const { records } = await device.disk.storage.read("all")
    const event = ownerEventOf(item)
    if (event && !records.some(({ record }) => record === event)) return
    const record = this.#newId()
    await this.#save(device, [
      { ...item, do: "create", record },
      ...tasks.map((task): Edit => ({
        ...task,
        do: "create",
        record: this.#newId(),
        fields: { ...task.fields, owner: { personalEvent: record } },
      })),
    ])
  }

  async #saveForm(
    device: Device,
    fieldNumber: number,
    mode: "all" | "changed",
  ): Promise<void> {
    const { form } = device
    device.form = null
    const { records } = await device.disk.storage.read("all")
    const present = form && records.find((one) => keyOf(one) === keyOf(form))
    if (!form || !present) return
    const choice = KIND_CHOICES.find(({ kind }) => kind === form.kind)
    const known = (choice?.fields ?? []).filter((name) =>
      device.app.shows(form.kind, name),
    )
    const field = known[fieldNumber % known.length]
    if (field === undefined) return
    const kind = form.kind as KindName
    const typed = { [field]: this.#next(kind, field, form.fields[field]) }
    const all: Fields = mode === "all" ? { ...form.fields, ...typed } : typed
    const fields = Object.fromEntries(
      Object.entries(all).filter(
        ([name, value]) => toText(value) !== toText(present.fields[name]),
      ),
    )
    await this.#save(device, [
      { do: "change", kind, record: form.record, fields },
    ])
  }

  // --- Syncing ---------------------------------------------------------------

  /** The app starts and syncs, again after each failure that it should retry. */
  async #sync(device: Device, tab = 0): Promise<void> {
    if (device.isWithoutQueue || device.session === null) return
    this.#requests = 0
    const since = this.#now
    const isAlone = !device.busy && !device.onTheWay
    await this.#run(device, tab, (client) => client.start())
    const { download } = await device.disk.storage.read([])
    const before = await this.#read(device)
    Object.assign(device, { unknownWith: null })
    for (let failures = 0; failures < 3; failures += 1) {
      const run = await this.#run(device, tab, (client) => client.syncNow())
      if (run === "killed") return
      if (isAlone && device.unknownWith) {
        // A download that was whole is compared first, and changes what is here.
        if (download?.count == null) checkAsks(before, device.unknownWith)
        checkKept(device.unknownWith, await this.#read(device))
      }
      await this.#checkState(device, tab)
      const status = device.tabs[tab]?.client.getState().status ?? "offline"
      if (ALL_HEARD.includes(status) && run.retryAfterMs === null)
        this.judge.synced(device, since, (await this.#read(device)).queue)
      if (run.retryAfterMs === null) return
      if (device.rest === "offline" && device.fates.length === 0) return
    }
  }

  /**
   * A refusal is something that the student can correct. Only a change that this version
   * can send now comes before it on the screen: another one may wait for weeks. A write
   * of the student or of another tab after the last read is not in the state yet. The
   * website reads again at once, and the phone at its next sync, so the client reads
   * first.
   */
  async #checkState(device: Device, tab: number): Promise<void> {
    const { id, app, disk } = device
    const process = device.tabs[tab]
    if (!process || process.isDead) return
    const { queue, revision } = await disk.storage.read([])
    if (process.lastRead !== revision) {
      await this.#run(device, tab, (client) => client.listOffers())
      return this.#checkState(device, tab)
    }
    const state = process.client.getState()
    if (state.status !== "waiting" && state.status !== "itemsRefused") return
    const isHeld = new Set(queue.filter(isRefusedCreation).map(keyOf))
    const canGo = queue.some(
      (row) =>
        row.accepted === null &&
        row.refused.length === 0 &&
        app.knows(row.kind, row.fields[0] ?? "") &&
        !(row.action === "set" && isHeld.has(keyOf(row))),
    )
    const isRefused = queue.some((row) => row.refused.length > 0)
    const expected = canGo || !isRefused ? "waiting" : "itemsRefused"
    if (state.status !== expected)
      throw new Violation(
        "STATE",
        `device ${id} says ${state.status}, and not ${expected}: ${toText(queue)}`,
      )
  }

  async #syncWith(
    device: Device,
    fates: readonly Fate[],
    { rest = "ok", busy = null as Busy | null, tab = 0 } = {},
  ): Promise<void> {
    Object.assign(device, { fates: [...fates], rest, busy })
    await this.#sync(device, tab)
    Object.assign(device, { fates: [], rest: "ok", busy: null, onTheWay: null })
  }

  // --- Accounts --------------------------------------------------------------

  /** What they can still give back: an app from before says no field of its update. */
  async #others({ id, account }: Device) {
    const others = this.devices.filter(
      (one) => one.id !== id && one.account === account && !one.isGone,
    )
    return Promise.all(
      others.map(async (one) => ({
        id: one.id,
        dump: onlyKnown(await this.#dump(one), one.app),
      })),
    )
  }

  /** What the judge must know if the data of this device goes. */
  async #prepareLeaving(device: Device, reason: LeavingReason) {
    const { id, account } = device
    if (account === null) return () => undefined
    const holding = await this.#holdingOf(device)
    const others = await this.#others(device)
    return ({ areOffersKept = false } = {}) => {
      // Those that stay are not lost: the judge looks for them at the end.
      const lost = areOffersKept ? { ...holding, offers: [] } : holding
      this.judge.leaves(id, account, lost, others, reason)
    }
  }

  async #leave(device: Device, reason: LeavingReason): Promise<void> {
    const leave = await this.#prepareLeaving(device, reason)
    leave()
    device.account = null
  }

  /** A random script does it often. In one written by hand, it is a mistake. */
  #doesNothing({ id }: Device): void {
    if (this.#isWritten) throw new Error(`signIn does nothing on device ${id}`)
  }

  /**
   * What the student sees until the account is joined, or is not. D04 is checked
   * at each step: see `joining.ts`.
   */
  async #signIn(
    device: Device,
    {
      account,
      choice,
      under,
      isSessionFirst,
      fates = [],
    }: Omit<SignIn, "a" | "d">,
  ): Promise<void> {
    if (device.isWithoutQueue || account >= this.#script.accounts)
      return this.#doesNothing(device)
    // The world also does it at the end, for each device.
    if (this.#ended.has(account)) return
    const { account: old, session: was } = device
    const { memory, download } = await device.disk.storage.read([])
    // The app opens first, so the pages of one that was killed go. Killed again before
    // that, it opens again.
    if (download) {
      const start = () => this.#run(device, 0, (client) => client.start())
      if ((await start()) === "killed") await start()
    }
    const isToldOfEnd =
      old !== null &&
      this.#ended.has(old) &&
      (memory === null || memory.status === "deleted")
    const isOurs = old === account && memory?.account === this.#idOf(account)
    // A restore erased the account. Its student starts it again.
    const isAgain = old === account && !isOurs
    if (was !== null && !(was === account && isAgain))
      return this.#doesNothing(device)
    this.#now += PACE
    if (isOurs) {
      this.judge.allows(account, await this.#dump(device))
      this.judge.returned(account, await this.#readGiver(device, account))
    }
    Object.assign(device, { session: account, fates: [...fates] })
    const identity = {
      person: String(account),
      method: "email",
      address: null,
    } as const
    const attempt = (
      work: (client: SyncClient) => Promise<JoinStep>,
      hasAnswered: boolean,
    ) => this.#attempt(device, account, { work, hasAnswered, isOurs })

    let tried = await attempt((client) => client.beginJoin(identity), false)
    let asked = 0
    let sheet: JoiningSheet | null = null
    for (; tried.step !== "killed" && tried.step.step === "ask"; asked += 1) {
      if (isOurs)
        throw new Violation("JOIN", "a question about the own account")
      if (asked > 4) throw new Violation("END", "The joining sheet never ends")
      sheet = tried.step.sheet
      checkQuestion(sheet, tried.joining, {
        isOpen: this.#idOf(account) !== undefined,
        isOther: old !== null && old !== account && !isToldOfEnd,
      })
      if (asked === 0 && under) await this.#actUnder(device, was, under)
      if (choice === "cancel") {
        const before = await this.#read(device)
        await this.#run(device, 0, async (client) => {
          const ended = isSessionFirst && client.sessionEnded()
          await Promise.all([ended, client.cancelJoin()])
        })
        checkUntouched(before, await this.#read(device))
        break
      }
      tried = await attempt((client) => client.answerJoin(choice), true)
    }
    device.fates = []
    if (!tried.isJoined) {
      const { memory: now, download: held } = await device.disk.storage.read([])
      // Those of the account in use, whose session ended, wait for its return.
      const isInUse = now?.status === "on" && now.account === held?.account
      if (tried.step !== "killed" && !isInUse)
        checkNoPages(await device.disk.storage.readDownload())
      if (was !== null)
        await this.#run(device, 0, (client) => client.sessionEnded())
      device.session = null
      return
    }
    device.account = account
    const areOffersKept = old === account
    // A restore under the sheet brought its own account back: it goes on.
    const isBack = old === account && memory?.account === this.#idOf(account)
    const isRefused = asked > 0 && choice === "doNotAdd"
    const met = checkOffers(tried.joining, {
      areKept: areOffersKept,
      isAdded: !isOurs && !isBack && !isRefused,
      whyGone: (key) => device.gone.get(key),
    })
    if (areOffersKept)
      this.judge.keepsOffering(
        device.id,
        tried.joining.before.offers,
        tried.joining.after,
        device.app.knows,
      )
    this.offersMet[areOffersKept ? "kept" : "ended"] += met
    if (isOurs) return
    if (isBack) {
      this.judge.allows(account, tried.joining.before.dump)
      this.judge.returned(account, await this.#readGiver(device, account))
      return
    }

    const { joining, step } = tried
    const hasAnswered = asked > 0
    if (!hasAnswered)
      checkQuestion(null, joining, { isOpen: true, isOther: false })
    const { before, after } = joining
    // D04: [Do not add] replaces an older copy only when the sheet said so. Then
    // nothing was left to ask, and no value differs.
    const { earlierCopy } = joining
    const isCopySaid =
      !earlierCopy ||
      before.dump.size === 0 ||
      sheet?.replaces?.savedAt === earlierCopy.savedAt
    if (isRefused || !isAgain) tried.leave({ areOffersKept })
    device.joinedAt = this.#now
    if (joining.setAside) device.copy = joining.setAside.dump
    if (isRefused)
      for (const key of before.dump.keys())
        if (!after.dump.has(key)) device.gone.set(key, "setAside")
    const result =
      step !== "killed" && step.step === "done" ? step.result : null
    if (isRefused) return checkNotAdded(joining, result, isCopySaid)
    // Another device moved a task to an event that it has not sent yet.
    const others = await this.#others({ ...device, account })
    checkAdded(
      joining,
      result,
      sheet,
      (task, event) =>
        this.judge.isMovedAlone(account, task, event) ||
        others.some(({ dump }) => dump.has(event)),
    )
    if (hasAnswered) this.judge.allows(account, before.dump)
    else this.judge.allowsEmptied(account, before.dump)
    if (isAgain)
      this.judge.startedAgain(
        device.id,
        account,
        before.dump,
        after.dump,
        await this.#others({ ...device, account }),
        {
          offers: after.offers,
          told: result?.differences ?? null,
        },
      )
    this.judge.added(device.id, old, account, {
      live: joining.account,
      before: before.dump,
      after: after.dump,
    })
  }

  /** One call of the engine: the account is joined, or nothing changed. */
  async #attempt(
    device: Device,
    account: number,
    {
      work,
      hasAnswered,
      isOurs,
    }: {
      work: (client: SyncClient) => Promise<JoinStep>
      hasAnswered: boolean
      isOurs: boolean
    },
  ) {
    const old = device.account
    const leave = await this.#prepareLeaving(device, "joined")
    const before = await this.#read(device)
    const earlierCopy = await this.#readSetAside(device)
    const dump = this.#readAccount(account)
    const deleted = new Set(this.server.readDeleted(String(account)))
    const accounts = this.#describeAccounts()
    this.#requests = 0
    if (!isOurs) device.account = null
    const step = await this.#run(device, 0, work)
    device.account = old
    const after = await this.#read(device)
    // Killed: the app starts again with what is stored.
    const { memory } = await device.disk.storage.read([])
    const id = this.#idOf(account)
    const isJoined =
      id !== undefined &&
      memory?.status === "on" &&
      memory.stopped?.reason !== "sessionEnded" &&
      memory.account === id
    if (!isJoined) checkUntouched(before, after)
    // Joining sends nothing, and starts an account only once it is agreed.
    const mayStart = hasAnswered && device.session === account
    const now = this.#describeAccounts()
    for (const [index, was] of accounts.entries()) {
      const is = now[index]
      const isStarted = mayStart && index === account && !was.id
      if (is?.text !== was.text || (is.id !== was.id && !isStarted))
        throw new Violation("JOIN", `account ${index} changed while joining`)
    }
    const joining: Joining = {
      before,
      after,
      account: dump,
      deleted,
      setAside: await this.#readSetAside(device),
      earlierCopy,
      isCopyOver:
        earlierCopy !== null &&
        isExpired(earlierCopy.savedAt, this.#now + device.clock * MINUTE),
      // The server pairs two calendars by address only while it has both. Once a
      // restore took the one of the device, nobody can know (`design.md`).
      // The school link of a calendar that the server lost is known no more. So
      // the sheet can count as added a calendar that the account holds already.
      addressOf: (token) =>
        this.server.hasCalendar(this.#imported.get(token) ?? "")
          ? (this.#addresses.get(token) ?? token)
          : token,
      knows: device.app.knows,
    }
    if (!isJoined || isOurs) checkCopyKept(joining)
    return { step, joining, isJoined, leave }
  }

  #describeAccounts = () =>
    Array.from({ length: this.#script.accounts }, (_, account) => ({
      id: this.#idOf(account),
      text: JSON.stringify(this.server.read(String(account))),
    }))

  async #read({ disk }: Device) {
    const { queue, records, offers } = await disk.storage.read("all")
    return { dump: toDump(records), queue, offers }
  }

  /** The copy, read as the student would put it back. */
  async #readSetAside({ disk }: Device): Promise<Copy | null> {
    const { setAside } = await disk.storage.read([])
    if (!setAside) return null
    const { storage } = await this.#openDisk([...disk.log, [{ do: "putBack" }]])
    const { records } = await storage.read("all")
    return { savedAt: setAside.savedAt, dump: toDump(records) }
  }

  /** Something happens while the sheet is on the screen. */
  async #actUnder(
    device: Device,
    was: number | null,
    under: Under,
  ): Promise<void> {
    this.#trace(`  under the sheet: ${JSON.stringify(under)}`)
    if (under.a === "session") {
      const take = () => {
        if (!this.#ended.has(under.account)) device.session = under.account
        return Promise.resolve()
      }
      if (under.isLate) device.onTheWay = take
      else await take()
      return
    }
    const { session, fates } = device
    // The device is not in the account yet, whatever happens to the server.
    Object.assign(device, { fates: [], session: was })
    for (const action of under.a === "all" ? under.actions : [under])
      await this.#act(action)
    Object.assign(device, { fates, session })
  }

  /**
   * Case 111 of `edge-cases.md`: a restore erased the account of this device, and its
   * student deleted the next one. The server knows neither, and tells it nothing more.
   */
  async #isForgotten({ disk, session, lastError }: Device): Promise<boolean> {
    const { memory } = await disk.storage.read([])
    return (
      session !== null &&
      this.#ended.has(session) &&
      lastError === "ACCOUNT_NOT_STARTED" &&
      memory !== null &&
      !this.#deletedIds.has(memory.account)
    )
  }

  /** Whether the account of this device was erased, and maybe started again. */
  async #needsStart({ disk, session, account }: Device): Promise<boolean> {
    const { memory } = await disk.storage.read([])
    return (
      session !== null &&
      session === account &&
      memory?.account !== this.#idOf(session)
    )
  }

  /** What the server told this device about a restore, and it has not handled. */
  async #whatItWasTold({ disk, account }: Device) {
    const { memory } = await disk.storage.read([])
    // It was told that the account is gone, and with it all that it had. The log
    // says so even when the device forgot it: only a good answer ends that.
    const isErased = disk.log
      .flat()
      .flatMap((one) => (one.do === "remember" ? [one.memory] : []))
      .reduce((was, one) => {
        if (one.account !== memory?.account) return false
        if (one.stopped?.reason === "notStarted") return true
        if (one.lastError === "ACCOUNT_NOT_STARTED") return true
        return was && (one.status !== "on" || one.lastError !== null)
      }, false)
    const isGone =
      memory?.status === "deleted" ||
      (memory === null && account !== null && this.#ended.has(account)) ||
      isErased
    // It was told of a restore, and has not compared since. So does the log.
    const heard = disk.log
      .flat()
      .flatMap((one) => (one.do === "hold" ? [one.download] : []))
      .findLast((one) => one.account === memory?.account)
    const isUnread = heard !== undefined && heard.epoch !== memory?.epoch
    return { isGone, isUnread }
  }

  /** Then nothing leaves this device without a word (D02, 9). */
  async #hasHeard(device: Device): Promise<boolean> {
    const { isGone, isUnread } = await this.#whatItWasTold(device)
    return isGone || isUnread || (await this.#hasSynced(device))
  }

  /** Whether this device may say, as far as it knows, that nothing is lost. */
  async #isAllInAccount(device: Device): Promise<boolean> {
    const { id, account } = device
    if (account === null) return true
    const dump = await this.#dump(device)
    const { isGone, isUnread } = await this.#whatItWasTold(device)
    // A deletion that waits says nothing to an account that is gone.
    if (isGone) return dump.size === 0
    if (isUnread && dump.size > 0) return false
    return this.judge.isEverythingSent(id, account, dump)
  }

  /** The data from before joining. The device then never had an account. */
  async #putBack(device: Device): Promise<void> {
    if (device.session !== null || device.isWithoutQueue) return
    const { revision, setAside } = await device.disk.storage.read([])
    if (!setAside) return
    const holding = await this.#holdingOf(device)
    const others = await this.#others(device)
    const isAllThere = await this.#isAllInAccount(device)
    const hasHeard = await this.#hasHeard(device)
    const { isGone } = await this.#whatItWasTold(device)
    const step = await this.#run(device, 0, (client) => client.putBack(-1))
    let told: ReadonlySet<string> = new Set()
    if (step !== "killed" && step.step === "ask") {
      const { list } = step
      told = getTold(list)
      if (list.count === 0 || list.revision !== revision)
        throw new Violation("PUT BACK", "asks about something else")
      await this.#run(device, 0, (client) => client.putBack(list.revision))
    } else if (step !== "killed" && !isAllThere)
      throw new Violation("PUT BACK", "says nothing of what the account lacks")
    const now = await device.disk.storage.read("all")
    // Killed before the end.
    if (now.setAside) return
    if (now.memory || now.queue.length + now.offers.length > 0)
      throw new Violation("PUT BACK", "something of the account is left")
    if (!device.copy || !isSameDump(toDump(now.records), device.copy))
      throw new Violation("PUT BACK", "this is not the copy of before joining")
    if (device.account !== null)
      this.judge.leaves(device.id, device.account, holding, others, "removed", {
        told,
        hasHeard,
        isGone,
      })
    Object.assign(device, { account: null, undo: null, form: null, copy: null })
  }

  #deleteAccount(account: number) {
    const id = this.#idOf(account)
    if (id !== undefined) this.#deletedIds.set(id, String(account))
    this.server.deleteAccount(String(account))
  }

  #idOf(account: number): string | undefined {
    const read = this.server.readAccount(String(account))
    return "answer" in read ? read.answer.account?.id : undefined
  }

  async #signOut(
    device: Device,
    mode: "keep" | "remove" | "ended",
    isOnline = false,
  ): Promise<void> {
    if (device.session === null) return
    if (mode === "ended") {
      await this.#run(device, 0, (client) => client.sessionEnded())
      device.session = null
      return
    }
    this.#requests = 0
    device.rest = isOnline ? "ok" : "offline"
    const left = await this.#run(device, 0, (client) => client.prepareSignOut())
    device.rest = "ok"
    if (left === "killed") return
    // It heard that the account is deleted, and signed out by itself.
    if (device.session === null) return
    // The server knows, whatever the device believes.
    const isAccountGone =
      isOnline &&
      (await this.#needsStart(device)) &&
      (await this.#dump(device)).size > 0
    if (left.count === 0 && isAccountGone)
      throw new Violation(
        "SIGN OUT",
        `device ${device.id} asked the server, and says nothing of an account that is gone`,
      )
    if (left.count === 0 && !(await this.#isAllInAccount(device)))
      throw new Violation(
        "SIGN OUT",
        `device ${device.id} says that everything is in the account`,
      )
    const holding = await this.#holdingOf(device)
    const hasHeard = isOnline || (await this.#hasHeard(device))
    const { isGone } = await this.#whatItWasTold(device)
    const step = await this.#run(device, 0, (client) =>
      mode === "keep"
        ? client.signOut("keep")
        : client.signOut("remove", left.revision),
    )
    if (step !== "killed" && step.step === "ask")
      throw new Violation("SIGN OUT", "asks again although nothing changed")
    const { memory, queue, records, offers } =
      await device.disk.storage.read("all")
    if (memory?.status === "on") return
    device.session = null
    if (mode === "remove") {
      if (memory || queue.length + records.length + offers.length > 0)
        throw new Violation("SIGN OUT", "`remove` left something on the device")
      // The dump of before: what the student agreed to remove.
      const others = await this.#others(device)
      const told = getTold(left)
      if (device.account !== null)
        this.judge.leaves(
          device.id,
          device.account,
          holding,
          others,
          "removed",
          { told, hasHeard, isGone },
        )
      Object.assign(device, {
        account: null,
        undo: null,
        form: null,
        copy: null,
      })
    } else if (toText([...toDump(records)]) !== toText([...holding.dump]))
      throw new Violation("SIGN OUT", "`keep` changed what the device shows")
  }

  // --- What happens to a device ----------------------------------------------

  async #addDevice(from?: Kept): Promise<Device> {
    const isOld = this.#script.oldApp && this.devices.length === 1
    const app = isOld ? await this.#getOldApp() : this.#apps.newest
    const device: Device = {
      disk: await this.#openDisk(from?.log),
      tabs: [null, null],
      session: null,
      account: null,
      joinedAt: this.#now,
      clock: 0,
      app,
      undo: null,
      undoEdit: null,
      copy: null,
      gone: new Map(from?.gone),
      ...(from && {
        session: from.session,
        account: from.account,
        joinedAt: from.joinedAt,
        clock: from.clock,
        app: from.app,
        undo: from.undo,
        copy: from.copy,
      }),
      id: this.devices.length,
      isWithoutQueue: false,
      isGone: false,
      killAfter: null,
      form: null,
      fates: [],
      rest: "ok",
      onTheWay: null,
      busy: null,
      lastError: null,
      unknownWith: null,
    }
    this.devices.push(device)
    if (from) {
      const dump = await this.#dump(device)
      this.judge.copied(device, from.id, from.pending, dump)
      const { session, account } = device
      if (account !== null && session === account)
        this.judge.returned(account, await this.#readGiver(device, account))
    }
    // A backup holds edits too.
    if (this.#isForgetful) await this.#tellForgotten()
    return device
  }

  async #tellForgotten(): Promise<void> {
    const waiting = await Promise.all(
      this.devices.map(async ({ disk }) => {
        const { queue, records } = await disk.storage.read("all")
        const dump = toDump(records)
        const rows = queue.filter(({ accepted }) => accepted === null)
        return rows.flatMap((row) =>
          row.fields.map((field) => ({
            field: `${keyOf(row)}.${field}`,
            value: dump.get(keyOf(row))?.fields[field],
            isCreation: isCreation(row),
            isAlone:
              row.replaces.length === 0 &&
              rows.every(
                (one) =>
                  one === row ||
                  keyOf(one) !== keyOf(row) ||
                  !one.fields.includes(field),
              ),
          })),
        )
      }),
    )
    this.judge.forgot(waiting.flat())
  }

  /** The fields whose rows have no answer yet. */
  async #getWaiting({ disk }: Device): Promise<ReadonlySet<string>> {
    return toWaiting((await disk.storage.read([])).queue)
  }

  async #keep(device: Device): Promise<Kept> {
    const hasSynced = await this.#hasSynced(device)
    return {
      ...device,
      gone: new Map(device.gone),
      log: [...device.disk.log],
      pending: this.judge.remember(device.id, device.account, hasSynced),
    }
  }

  #restart(device: Device, change: Partial<Device> = {}): void {
    for (const process of device.tabs) if (process) process.isDead = true
    Object.assign(device, { tabs: [null, null] }, change)
  }

  async #fromBackup(device: Device, isLost: boolean): Promise<void> {
    const kept = this.#kept.get(device.id)
    if (!kept || this.devices.length >= MOST_DEVICES) return
    await this.#addDevice(kept)
    if (!isLost) return
    await this.#leave(device, "lostDevice")
    this.#restart(device, { isGone: true, session: null })
  }

  async #wipe(device: Device): Promise<void> {
    const { account } = device
    for (const key of (await this.#dump(device)).keys())
      device.gone.set(key, "damaged")
    const pending = this.judge.remember(device.id, account, false)
    await this.#leave(device, "lostDevice")
    device.account = account
    device.undo = null
    device.form = null
    this.judge.damaged(device.id, pending)
    const { revision } = await device.disk.storage.read([])
    const operations = [{ do: "erase", parts: ["records"] } as const]
    await this.#commit(device.disk, operations, revision)
  }

  async #restoreServer(back = 0): Promise<void> {
    const ids = this.#describeAccounts().map(({ id }) => id)
    const holders = await this.#listHolders()
    const there = [...this.#imported].filter(([, id]) =>
      this.server.hasCalendar(id),
    )
    if (!this.server.restore(back)) return
    const present = this.devices.filter((one) => !one.isGone)
    this.calendar?.serverRestored(
      await Promise.all(present.map((one) => this.#dump(one))),
    )
    // Its backup holds every table: a calendar imported since is gone (T37).
    const gone = there.filter(([, id]) => !this.server.hasCalendar(id))
    this.judge.calendarsLost(new Set(gone.map(([token]) => token)))
    this.judge.calendarsBack(
      new Set(
        [...this.#imported]
          .filter(([, id]) => this.server.hasCalendar(id))
          .map(([token]) => token),
      ),
    )
    // The deletions are done again before the server opens (D10).
    for (const account of this.#ended) {
      this.server.deleteAccount(String(account))
      this.#deletedAgain.add(String(account))
    }
    for (let account = 0; account < this.#script.accounts; account += 1) {
      if (this.#ended.has(account)) continue
      const own = this.devices.filter(
        (one) => one.account === account && !one.isGone,
      )
      const isIn = ({ session }: Device) => session === account
      const signedIn = this.devices.filter((one) => isIn(one) && !one.isGone)
      const dumps = await Promise.all(signedIn.map((one) => this.#dump(one)))
      if (ids[account] !== this.#idOf(account)) this.#erased.add(account)
      const restored = this.#readAccount(account)
      const readGivers = async (devices: readonly Device[]) => {
        const read = devices.map((one) => this.#readGiver(one, account))
        return (await Promise.all(read)).filter((one) => one !== null)
      }
      this.judge.serverRestored(
        account,
        restored,
        dumps,
        await readGivers(signedIn),
        await readGivers(own.filter((one) => !isIn(one))),
        back,
        holders.filter((one) => one.account === account),
        holders.map(({ dump }) => dump),
      )
    }
  }

  /** What this device can give to its account, as the server has it now. */
  async #readGiver(
    { id: device, disk, session, app: { knows } }: Device,
    account: number,
  ): Promise<Giver | null> {
    const { memory, queue, download } = await disk.storage.read([])
    if (!memory) return null
    const dump = toDump((await disk.storage.read("all")).records)
    const waiting = new Set(
      queue.flatMap((row) =>
        row.fields.map((field) => `${keyOf(row)}.${field}`),
      ),
    )
    const creations = toWaiting(queue.filter(isCreation))
    const course = this.server.getCourse(String(account))
    // It starts the account again with all that it holds, or joins it: then the
    // account keeps the values it has (D02, 5).
    if (!course || memory.account !== this.#idOf(account)) {
      const inAccount = this.#readAccount(account)
      const lacked = [...dump].flatMap(([key, { fields }]) =>
        Object.keys(fields)
          .filter((name) => !(name in (inAccount.get(key)?.fields ?? {})))
          .map((name) => `${key}.${name}`),
      )
      const fields = course ? new Set(lacked) : ("all" as const)
      return { device, dump, fields, waiting, creations, knows }
    }
    // Downloaded whole and not compared yet: the device shows it at its next
    // start, before it asks the server anything. Nobody ever sees the page of a
    // sign-in that did not finish: the next one downloads another (D02, 9).
    const page =
      session === account &&
      download?.account === memory.account &&
      download.count !== null
        ? download
        : null
    const { shown, sentBack, repairs } = page
      ? showPage(dump, await disk.storage.readDownload(), {
          waiting: [...waiting],
          isSentBack: isAhead(memory, page),
        })
      : { shown: dump, sentBack: [], repairs: [] }
    const present = page ?? memory
    const reached = Math.max(
      present.position,
      ...queue.map(({ accepted }) => accepted ?? 0),
    )
    const isFurther = reached > getCommonPoint(present, course)
    return {
      device,
      dump: shown,
      fields: isFurther ? "all" : new Set([...waiting, ...sentBack]),
      waiting: new Set([...waiting, ...repairs]),
      creations,
      knows,
    }
  }

  /** Whether this device knows the present course of its account. */
  async #hasSynced({ account, disk }: Device): Promise<boolean> {
    const { memory } = await disk.storage.read([])
    const course = this.server.getCourse(String(account))
    return course !== null && memory?.epoch === course.epoch
  }

  async #listHolders() {
    const present = this.devices.filter(({ isGone }) => !isGone)
    return Promise.all(
      present.map(async (device) => ({
        id: device.id,
        account: device.account,
        dump: await this.#dump(device),
        hasSynced: await this.#hasSynced(device),
      })),
    )
  }

  // --- A script --------------------------------------------------------------

  async #open(
    device: Device,
    offerNumber: number,
    {
      closed: isClosed = false,
      text,
    }: { closed?: boolean; text?: string } = {},
  ): Promise<OfferedText | null> {
    const offers = await this.#run(device, 0, (client) => client.listOffers())
    if (offers === "killed") return null
    const open = offers.filter(
      ({ closed, name }) =>
        closed === isClosed && (text === undefined || name === text),
    )
    return open[offerNumber % open.length] ?? null
  }

  async #restoreOffer(
    device: Device,
    n: number,
    which: { closed?: boolean; text?: string },
  ): Promise<void> {
    const { closed: isClosed = false } = which
    if (device.isWithoutQueue) return
    const offer = await this.#open(device, n, which)
    if (!offer) return
    this.#now += PACE
    const before = await this.#dump(device)
    const { queue, offers: offered } = await device.disk.storage.read([])
    for (const one of offered) this.series.mayComeBack(one)
    const process = device.tabs[0]
    if (process) process.isStudent = true
    const run = await this.#run(device, 0, (client) =>
      client.restoreOffer(offer),
    )
    if (process) process.isStudent = false
    const { memory, offers } = await device.disk.storage.read([])
    const isStillThere = offers.some(
      (one) =>
        one.closed === isClosed && !one.restored && keyOf(one) === keyOf(offer),
    )
    const after = await this.#dump(device)
    const isSame = JSON.stringify([...before]) === JSON.stringify([...after])
    if (run !== "killed" && isStillThere && isSame)
      throw new Violation(
        "OFFER",
        `device ${device.id} brings ${keyOf(offer)} back, and nothing happens`,
      )
    // The student asked for this text: closed or not, it is somewhere now. So are
    // those of a line that ends with it, the one of its event for example.
    const isLeft = new Set(offers.map(keyOf))
    const ended = offered.filter((one) => !isLeft.has(keyOf(one)))
    const asked = offered.map((one) =>
      ended.includes(one) || keyOf(one) === keyOf(offer)
        ? { ...one, closed: false }
        : one,
    )
    await this.#checkOffering(device, asked)
    if (run !== "killed")
      this.judge.showsLines(device.id, offered, [offer, ...ended], before, {
        dump: after,
        offers,
      })
    // A closed line stays when only a part of it could come back.
    if (!isStillThere || (isClosed && !isSame))
      this.judge.gaveBack(device.id, device.account, offer, before, {
        dump: after,
        offers,
      })
    this.judge.stillOffers(ended)
    this.judge.gaveAlong(
      device.id,
      device.account,
      offered.filter((one) => keyOf(one) !== keyOf(offer)),
      before,
      after,
    )
    this.#tell(
      device,
      { do: "other" },
      // `sent` is only read for an edit of a date. An offer gives back, and deletes none.
      { before, after, waits: toWaiting(queue), sent: null },
    )
    this.judge.typed(device.id, device.account, before, after, {
      isSignedIn: memory?.status === "on",
      isFill: true,
      heard: this.#getHeard(device.disk),
    })
  }

  async #act(action: Action): Promise<void> {
    const device =
      this.devices["d" in action ? action.d % this.devices.length : 0]
    this.#now += PACE
    // What happens to the server needs no device.
    if (!device || ("d" in action && device.isGone)) return
    switch (action.a) {
      case "add":
        return this.#add(device, this.#kindOf(action.kind), action.n)
      case "edit":
        return this.#edit(
          device,
          this.#kindOf(action.kind),
          action.n,
          action.field,
          action.value,
        )
      case "editBack": {
        const choice = this.#kindOf(action.kind)
        const item = await this.#pick(device, choice, action.n)
        const field = choice.fields[action.field % choice.fields.length] ?? ""
        const was = item?.fields[field]
        if (!item || typeof was !== "string") return
        if (!device.app.shows(item.kind, field)) return
        const { kind, record } = item
        const change = (value: Fields[string]): Edit => ({
          do: "change",
          kind,
          record,
          fields: { [field]: value },
        })
        await this.#save(device, [change(this.#next(choice.kind, field, was))])
        return this.#save(device, [change(was)])
      }
      case "clear": {
        const choice = this.#kindOf(action.kind)
        const field = choice.fields[action.field % choice.fields.length] ?? ""
        const canBeCleared =
          choice.kind === "subject" ||
          field === "exam" ||
          field === "repeat" ||
          field === INVENTED_FIELD ||
          (choice.kind === "personalEvent" &&
            ["description", "location"].includes(field))
        if (!canBeCleared || !device.app.shows(choice.kind, field)) return
        return this.#edit(
          device,
          { ...choice, fields: [field] },
          action.n,
          0,
          null,
        )
      }
      case "tooLong":
        return this.#edit(
          device,
          { kind: "personalEvent", fields: ["title"] },
          action.n,
          0,
          makeRefused(++this.#values),
        )
      case "addAgain":
        return this.#addAgain(device, action.n, action.name)
      case "delete":
        return this.#delete(device, this.#kindOf(action.kind), action.n)
      case "undo":
        return this.#undo(device)
      case "move":
        return this.#edit(
          device,
          { kind: "task", fields: ["position"] },
          action.n,
          0,
          `b${++this.#values}`,
        )
      case "changeOwner":
        return this.#changeOwner(device, action.n, action.to)
      case "addEvent":
        return this.#addEvent(device, action)
      case "editDate":
        return this.#editDate(device, action)
      case "undoEdit":
        return this.#undoEdit(device)
      case "openForm":
        device.form =
          (await this.#pick(device, this.#kindOf(action.kind), action.n)) ??
          null
        return
      case "saveForm":
        return this.#saveForm(device, action.field, action.mode)
      case "restoreOffer":
        return this.#restoreOffer(device, action.n, action)
      case "closeOffer": {
        const offer = await this.#open(device, action.n)
        if (!offer) return
        this.judge.closes(device.id, offer)
        await this.#run(device, 0, (client) => client.closeOffer(offer))
        return
      }
      default:
        return this.#happen(action, device)
    }
  }

  async #happen(action: Action, device: Device): Promise<void> {
    switch (action.a) {
      case "sync": {
        await this.#syncWith(device, action.fates, action)
        if (!this.calendar) return
        const { records } = await device.disk.storage.read("all")
        this.#synced.push({ device: device.id, records })
        return
      }
      case "step":
        return this.#syncWith(device, [action.fate], {
          ...action,
          rest: "offline",
        })
      case "tabs": {
        Object.assign(device, {
          fates: [...action.fates],
          busy: action.busy ?? null,
        })
        await Promise.all([this.#sync(device, 0), this.#sync(device, 1)])
        Object.assign(device, { fates: [], busy: null })
        return
      }
      case "together": {
        const other = this.devices[action.e % this.devices.length]
        if (!other || other.isGone) return
        await Promise.all([
          this.#syncWith(device, []),
          ...(other === device ? [] : [this.#syncWith(other, [])]),
        ])
        return
      }
      case "slow": {
        const other = this.devices[action.e % this.devices.length]
        const choice = this.#kindOf(action.kind)
        const act = (one: Device) => {
          if (action.does === "delete")
            return this.#delete(one, choice, action.n)
          if (action.does === "addAgain") return this.#addAgain(one, action.n)
          if (action.does === "changeOwner")
            return this.#changeOwner(one, action.n, action.field)
          if (action.does === "press")
            return this.#restoreOffer(one, action.n, action)
          return this.#edit(one, choice, action.n, action.field)
        }
        device.onTheWay = async () => {
          if (other && !other.isGone) await act(other)
          for (const next of action.meanwhile ?? []) await this.#act(next)
          this.#now += action.minutes * MINUTE
        }
        return this.#syncWith(device, [action.fate], { rest: "offline" })
      }
      case "replay": {
        const sent = this.#sent.at(-1 - (action.n % (this.#sent.length || 1)))
        if (!sent) return
        const { person, request, device: from, at } = sent
        const served = this.#ask(person, request)
        const page = "answer" in served ? served.answer : undefined
        this.#observeSync(from, request.changes, page, this.#now - at)
        return
      }
      case "signIn":
        return this.#signIn(device, action)
      case "putBack":
        return this.#putBack(device)
      case "signOut":
        return device.isWithoutQueue
          ? undefined
          : this.#signOut(device, action.mode, action.online)
      case "deleteAccount": {
        const { session } = device
        if (session === null) return
        device.onTheWay = async () => {
          this.#deleteAccount(session)
          this.#erased.add(session)
          await this.#signOut(device, "remove")
          await this.#signIn(device, { account: action.account, choice: "add" })
          await this.#add(device, this.#kindOf(0), 0)
        }
        return this.#syncWith(device, [], { tab: 1 })
      }
      case "endAccount": {
        const { session } = device
        if (session === null || this.#idOf(session) === undefined) return
        this.#deleteAccount(session)
        this.#erased.add(session)
        this.#ended.add(session)
        await this.#run(device, 0, (client) => client.accountDeleted())
        return
      }
      case "closeMessage":
        await this.#run(device, 0, async (client) => {
          await client.start()
          await client.closeAccountDeleted()
        })
        return
      case "kill":
        device.killAfter = action.after
        return
      case "clone":
        if (this.devices.length < MOST_DEVICES - 1)
          await this.#addDevice(await this.#keep(device))
        return
      case "backUp":
        this.#kept.set(device.id, await this.#keep(device))
        return
      case "fromBackup":
        return this.#fromBackup(device, action.lost ?? false)
      case "upgrade":
        this.#restart(device, {
          app: action.first ? this.#apps.storing : this.#apps.newest,
        })
        return
      case "downgrade": {
        const app = await this.#getOldApp()
        const waiting = await this.#getWaiting(device)
        const dump = await this.#dump(device)
        const others = await this.#others(device)
        this.judge.takenBack({ dump, waiting, knows: app.knows }, others)
        const { queue } = await device.disk.storage.read([])
        this.series.takenBack(queue)
        this.#restart(device, { app })
        return
      }
      case "withoutQueue":
      case "withQueue":
        this.#restart(device, { isWithoutQueue: action.a === "withoutQueue" })
        return
      case "wipe":
        return this.#wipe(device)
      case "clock":
        if (device.clock !== action.minutes)
          this.judge.clockChanged(
            device.id,
            await this.#dump(device),
            await this.#getWaiting(device),
            (action.minutes - device.clock) * MINUTE,
          )
        device.clock = action.minutes
        return
      case "wait":
        this.#now += action.hours * 60 * MINUTE
        return
      case "backUpServer":
        this.server.backUp()
        this.judge.backedUp()
        return
      case "restoreServer":
        return this.#restoreServer(action.back)
      case "loseCalendar":
        return this.#loseCalendar(action.n, action.several ?? false)
      case "fillAccounts":
        this.server.fill(action.isFull)
        this.#wasFull ||= action.isFull
        if (action.isFull) this.calendar?.accountFull()
        return
      case "forget":
        this.server.forgetChanges()
        this.#answered.clear()
        this.judge.idsForgotten()
        this.#isForgetful = true
        await this.#tellForgotten()
        // No message stays that long on the way.
        this.#sent = []
        return
      default:
        throw new Error(`Unknown action ${action.a}`)
    }
  }

  async run(): Promise<void> {
    const { devices, signedIn, kinds, shared, actions } = this.#script
    for (let index = 0; index < devices; index += 1) {
      const device = await this.#addDevice()
      if (signedIn) await this.#signIn(device, { account: 0, choice: "add" })
    }
    const [first] = this.devices
    for (let index = 0; first && index < shared; index += 1) {
      const choice = this.#kindOf(index % kinds.length)
      // The tasks belong to the first event, when there is one.
      await this.#add(first, choice, choice.kind === "task" ? 0 : index)
    }
    if (signedIn)
      for (const device of this.devices) await this.#syncWith(device, [])
    this.server.backUp()
    this.judge.backedUp()
    for (const action of actions) {
      this.#trace(`${action.a} ${JSON.stringify(action)}`)
      this.judge.step = action
      await this.#act(action)
    }
    await this.#settle()
  }

  // --- The end ---------------------------------------------------------------

  async #settle(): Promise<void> {
    this.#trace("The end: everybody syncs, on the newest version")
    for (const device of this.devices)
      this.#restart(device, {
        killAfter: null,
        app: this.#apps.newest,
        isWithoutQueue: false,
      })
    for (const device of this.devices)
      if (device.account !== null && (await this.#needsStart(device)))
        await this.#signIn(device, { account: device.account, choice: "add" })
    const signedIn = this.devices.filter(({ session }) => session !== null)
    // The last to sync tells the others something new, and they answer.
    for (let round = 0; round < 3; round += 1)
      for (const device of signedIn) await this.#syncWith(device, [])

    const forgotten = new Set<Device>()
    for (const device of signedIn)
      if (await this.#isForgotten(device)) forgotten.add(device)
    for (const device of this.devices) {
      if (device.isGone) continue
      const holding = await this.#holdingOf(device)
      this.judge.stillOffers(holding.offers)
      if (device.session === null || forgotten.has(device))
        this.judge.stillOut(device.id, device.account, holding)
    }
    for (let account = 0; account < this.#script.accounts; account += 1) {
      const own = signedIn.filter(
        (one) => one.session === account && !forgotten.has(one),
      )
      if (own.length === 0) continue
      for (const device of own) await this.#compare(device, account)
      const witnesses = await Promise.all(
        own.map(async (device) => ({
          ...(await this.#holdingOf(device)),
          id: device.id,
          joinedAt: device.joinedAt,
        })),
      )
      this.judge.finish(account, witnesses)
      const holders = witnesses.map(({ dump, ...one }) => ({
        ...one,
        records: dump,
      }))
      const faults = this.calendar?.finish(holders) ?? []
      if (faults.length > 0) throw new Violation("CALENDAR", faults.join("\n"))
    }
  }

  async getEnd(): Promise<End> {
    const { accounts } = this.#script
    return {
      accounts: Array.from({ length: accounts }, (_, account) => [
        ...this.#readAccount(account).values(),
      ]),
      devices: await Promise.all(
        this.devices.map(({ disk }) => disk.storage.read("all")),
      ),
      requests: this.#requested,
      calendarMet: this.calendar?.met ?? new Map(),
      synced: this.#synced,
    }
  }

  /**
   * `calendar_not_found` is right only for the link of a calendar that a server gave
   * once, and does not have at that moment.
   */
  #checkAnswer(
    request: Request,
    served: ReturnType<SimulatedServer["sync"]>,
  ): void {
    if (!("answer" in served)) return
    for (const result of served.answer.results) {
      const refused = "refused" in result ? (result.refused ?? []) : []
      if (!refused.some(({ reason }) => reason === "calendar_not_found"))
        continue
      const { id } = result
      const change = request.changes.find((one) => one.id === id)
      if (!change) continue
      const { kind, link } = change
      const calendar =
        kind === "calendar" ? this.#imported.get(link ?? "") : undefined
      if (!calendar)
        throw new Violation(
          "REFUSED",
          `the server finds no calendar for a ${kind} with the link ${link}, which nobody gave`,
        )
      if (this.server.hasCalendar(calendar))
        throw new Violation(
          "REFUSED",
          `the server has the calendar of ${link}, and refuses it`,
        )
      if (refused.every(({ reason }) => reason === "calendar_not_found"))
        this.#rightlyRefused.add(id)
    }
  }

  /**
   * The server refuses a text that is too long, a calendar it does not have, and
   * any new item in an account that is full.
   */
  #checkRefusal(
    { id }: Device,
    dump: Dump,
    row: QueueRow,
    { queue, theirs }: { queue: readonly QueueRow[]; theirs: Dump },
  ): void {
    if (row.refused.length === 0) return
    // No text and no lost calendar makes a change that the engine built wrong.
    const isBadlyBuilt = row.refused.some(
      ({ reason }) =>
        reason === "invalid" ||
        (reason === "incomplete" && row.action === "create"),
    )
    if (isBadlyBuilt)
      throw new Violation(
        "REFUSED",
        `device ${id} sent ${row.action} of ${keyOf(row)}, which no server can take: ${JSON.stringify(row)}`,
      )
    const item = dump.get(keyOf(row))
    if (!item) return
    // Without its creation, refused for its text, every edit is `incomplete`.
    const isWhole =
      row.action === "create" ||
      row.refused.every(({ reason }) => reason === "incomplete")
    const names = isWhole ? Object.keys(item.fields) : row.fields
    const isTooLong = names.some((name) =>
      isRefused(JSON.stringify(item.fields[name] ?? null)),
    )
    // The account has the item: nothing is refused for its calendar any more. And a lost
    // calendar refuses its creation for its link, and the edits that wait behind it.
    const refusalOfLost =
      row.action === "create" ? "calendar_not_found" : "incomplete"
    const isLost =
      !theirs.has(keyOf(row)) &&
      item.kind === "calendar" &&
      this.#isMissing(item) &&
      row.refused.every(({ reason }) => reason === refusalOfLost)
    // "New items are refused, edits and deletions still work" (edge case 75): nothing of
    // an item that the account has stays refused because the account was full.
    const isFull = this.#wasFull && isWhole && !theirs.has(keyOf(row))
    // It was right when the server gave it (`#checkAnswer`). A restore may have
    // brought the calendar back since: it stays refused until the student changes it
    // (D05), and so do the edits that wait behind it. But not once the account has it.
    const isRight =
      !theirs.has(keyOf(row)) &&
      queue.some(
        (one) =>
          this.#rightlyRefused.has(one.id) &&
          (one.id === row.id ||
            (keyOf(one) === keyOf(row) &&
              row.refused.every(({ reason }) => reason === "incomplete"))),
      )
    const isFirst = () => this.#isFirstRefusal(id, keyOf(row), names)
    if (!isTooLong && !isLost && !isFull && !isRight && !isFirst())
      throw new Violation(
        "REFUSED",
        `device ${id} may not send ${keyOf(row)}, and nothing is wrong with it: ${JSON.stringify(row.refused)}`,
      )
  }

  /**
   * "A repeated change receives its first result, with `older` and `refused`"
   * (`design.md`): the one of the phone that this device was copied from.
   */
  #isFirstRefusal(
    device: number,
    key: string,
    names: readonly string[],
  ): boolean {
    const sentBy = (isOwn: boolean) =>
      this.#requested
        .filter((one) => (one.device === device) === isOwn)
        .flatMap(({ request }) => request.changes)
    const own = new Set(sentBy(true).map((one) => one.id))
    return sentBy(false).some(
      (one) =>
        own.has(one.id) &&
        keyOf(one) === key &&
        Object.entries(one.set ?? {}).some(
          ([name, value]) =>
            names.includes(name) && isRefused(JSON.stringify(value)),
        ),
    )
  }

  /** The same items on the device and in the account, but for what it refused. */
  async #compare(device: Device, account: number): Promise<void> {
    const { queue, records } = await device.disk.storage.read("all")
    const theirs = this.#readAccount(account)
    // The edits of an item wait until the student corrects its creation. Not
    // when the account has the item: only the refused value stays here.
    const isRefused = new Set(
      queue
        .filter(isRefusedCreation)
        .map(keyOf)
        .filter((key) => !theirs.has(key)),
    )
    const waiting = queue.filter(
      (row) => row.refused.length === 0 && !isRefused.has(keyOf(row)),
    )
    if (waiting.length > 0)
      throw new Violation(
        "END",
        `device ${device.id} still has ${JSON.stringify(waiting)}`,
      )
    const refused = new Set(
      queue.flatMap(({ kind, record, action, fields, refused: reasons }) => {
        if (reasons.length === 0) return []
        const key = `${kind}/${record}`
        if (action !== "create") return fields.map((field) => `${key}.${field}`)
        if (isRefused.has(key)) return [key]
        return reasons.map(({ field }) => `${key}.${field ?? ""}`)
      }),
    )
    const mine = toDump(records)
    for (const row of queue)
      this.#checkRefusal(device, mine, row, { queue, theirs })
    const describe = (dump: Dump, key: string) => {
      const found = dump.get(key)
      if (!found) return "nothing"
      const fields = Object.entries(found.fields)
        .filter(([field]) => !refused.has(`${key}.${field}`))
        .toSorted(([a], [b]) => (a < b ? -1 : 1))
      const isLost = this.#isMissing(found)
      return toText([fields, isLost ? null : found.calendar?.token])
    }
    for (const key of new Set([...mine.keys(), ...theirs.keys()]))
      if (!refused.has(key) && describe(mine, key) !== describe(theirs, key))
        throw new Violation(
          "AGREE",
          `${key} is ${describe(mine, key)} on device ${device.id} and ${describe(theirs, key)} in the account`,
        )
  }
}

/** What the devices and the accounts hold after a last sync. */
export type End = {
  readonly accounts: readonly (readonly LocalRecord[])[]
  readonly devices: readonly Pick<
    Snapshot,
    "records" | "offers" | "queue" | "setAside"
  >[]
  /** All that reached the server, with the device it came from. */
  readonly requests: readonly { device: number; request: Request }[]
  /** What two devices left of a calendar, and nothing prevents. */
  readonly calendarMet: CalendarJudge["met"]
  /** What each device held after each `sync` of a script with a calendar. */
  readonly synced: readonly Synced[]
}
export type Synced = {
  readonly device: number
  readonly records: readonly LocalRecord[]
}

export type Outcome = {
  /** Null when the judge has nothing to say. */
  readonly failure: Error | null
  readonly used: Judge["used"]
  readonly losses: Judge["losses"]
  /** The offers that a device held when it joined, and what became of them. */
  readonly offersMet: World["offersMet"]
  /** What students wrote of repeating events. */
  readonly seriesMet: SeriesRules["met"]
  /** What two devices left of a calendar, and nothing prevents. */
  readonly calendarMet: CalendarJudge["met"]
  /** Null when the script did not get there. */
  readonly end: End | null
}

/** Runs a script from the beginning to the judgement. */
export async function runScript(
  script: Script,
  options: WorldOptions = {},
): Promise<Outcome> {
  const world = new World(script, options)
  const { offersMet } = world
  const seriesMet = world.series.met
  const { used, losses } = world.judge
  const calendarMet = world.calendar?.met ?? new Map()
  try {
    await world.run()
    const end = await world.getEnd()
    return {
      failure: world.violation,
      used,
      losses,
      offersMet,
      seriesMet,
      calendarMet,
      end,
    }
  } catch (error) {
    if (!(error instanceof Error)) throw error
    return {
      failure: world.violation ?? error,
      used,
      losses,
      offersMet,
      seriesMet,
      calendarMet,
      end: null,
    }
  }
}
