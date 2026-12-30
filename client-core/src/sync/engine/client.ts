import {
  type AnyChange,
  type CalendarMatch,
  type Compare,
  type Download,
  getNotInAccount,
  type JoiningSheet,
  type JoinResult,
  type JoinStep,
  type NamedOffer,
  type NetworkAnswer,
  type PageAnswer,
  type RecordRef,
  type NotInAccount,
  type RefusedItem,
  type SetAside,
  type SignInIdentity,
  type SignOutList,
  type SignOutStep,
  type Snapshot,
  type SyncAnswer,
  type SyncClient,
  type SyncClientOptions,
  type SyncMemory,
  type SyncOperation,
  type SyncRequest,
  type SyncRun,
  type SyncState,
} from "../contract"
import { applyPage, getRefsToAnswer } from "./answer"
import { Draft } from "./draft"
import { meetAccount } from "./fullDownload"
import { getRestoredId } from "./derivedIds"
import { getContents, getName, getOwnerEvent } from "./items"
import {
  eventRef,
  getExpiredOffers,
  getRefsToExpire,
  getRestoredRefs,
  isExpired,
  restoreOffer,
} from "./offers"
import { getOutgoing, getRefsToSend, getSendable, MOST_BYTES } from "./request"
import { hasAccount, isOnlyHere, keyOf, refuse } from "./rows"
import { getState, type Session } from "./state"

export type EngineOptions = SyncClientOptions & {
  /** The comparison of a device with a full download. */
  readonly compare: Compare
  /**
   * The number of this app in `sync/format`. Without a default: an app that forgets
   * its own would say that it has a place for fields that it only keeps aside.
   */
  readonly format: number
}

type Failure = Exclude<NetworkAnswer<never>, { status: "ok" }>
type Message = SyncRequest<AnyChange>
type FailedReason = Extract<JoinStep, { step: "failed" }>["reason"]

const FIRST_WAIT = 5 * 1000
const LONGEST_WAIT = 60 * 60 * 1000
const ALL_PARTS = [
  "records",
  "queue",
  "memory",
  "download",
  "offers",
  "setAside",
] as const

/**
 * Every record, or those that the state asks for. `deep`: the records that were
 * read may ask for more of them.
 */
type ReadRefs =
  | "all"
  | ((state: Omit<Snapshot, "records">) => readonly RecordRef[])
  | { readonly deep: (snapshot: Snapshot) => readonly RecordRef[] }
const NO_REFS = () => []

/**
 * A restore of the server erased this account, and with it all that it had. The
 * last error keeps saying so when the device stops for another reason, or signs
 * out: the next good answer of an account clears it.
 */
const isAccountErased = (memory: SyncMemory | null) =>
  memory?.stopped?.reason === "notStarted" ||
  memory?.lastError === "ACCOUNT_NOT_STARTED"
const keepErased = (
  memory: SyncMemory,
  lastError: SyncMemory["lastError"],
): SyncMemory["lastError"] =>
  isAccountErased(memory) ? "ACCOUNT_NOT_STARTED" : lastError

/**
 * The server was restored, and the comparison that finds what it lost is not
 * done. A download of the same epoch has another reason, and takes nothing away.
 */
const isRestoreUnread = ({
  memory,
  download,
}: Pick<Snapshot, "memory" | "download">) =>
  download !== null &&
  download.account === memory?.account &&
  download.epoch !== memory.epoch

/** These pages are of the account that this device syncs. */
const isDownloadInUse = ({ memory, download }: Snapshot) =>
  memory?.status === "on" && memory.account === download?.account

/** The account was deleted, or left: a copy without a memory is in no account. */
const isAccountDeleted = ({
  memory,
  setAside,
}: Pick<Snapshot, "memory" | "setAside">) =>
  memory ? memory.status === "deleted" : setAside !== null

const compareText = (a: string, b: string) => Number(a > b) - Number(a < b)

/**
 * The lines that a student reads. A `restored` one has its texts on the screen. One
 * deletion can open two lines at the same time. Each storage gives them in an order of
 * its own, so their ids decide: the website and the phone show the same order.
 */
const nameOffers = (offers: Snapshot["offers"]): readonly NamedOffer[] =>
  offers
    .filter(({ restored }) => !restored)
    .sort(
      (a, b) =>
        compareText(a.offeredAt, b.offeredAt) ||
        compareText(a.kind, b.kind) ||
        compareText(a.record, b.record),
    )
    .map((offer) => ({ ...offer, name: getName(offer, offer.fields) }))

/**
 * What leaving would lose: what is not in the account, and every text thrown away
 * that is still offered. A closed one too, because the engine closes some by
 * itself and the student can still bring them back. Not a `restored` one: its
 * text counts once, as its item.
 */
function getLeft(snapshot: Snapshot): SignOutList {
  const { waiting, refused } = getUnsent(snapshot)
  const offered = nameOffers(snapshot.offers)
  return {
    waiting,
    refused,
    offered,
    count: new Set([...waiting, ...refused, ...offered].map(keyOf)).size,
    revision: snapshot.revision,
  }
}

/**
 * What is not in the account, read with every record. The queue is not enough when
 * the account may lack what was sent before: then every item is listed, because
 * one too many is better than one too few. A deletion that waits is listed too,
 * unless there is no account left where its item could come back.
 *
 * A change that the account accepted counts until its page came. Another device may
 * have been first, and only that page says whose text stayed. The number `waiting`
 * of `SyncState` leaves it out: it says what still has to be sent.
 *
 * Exported for an app that counts this by itself: it gives every record.
 */
export function getUnsent(
  snapshot: Omit<Snapshot, "revision" | "offers">,
): Pick<NotInAccount, "waiting" | "refused"> {
  const { memory, queue, records } = snapshot
  const isInNoAccount = isAccountErased(memory) || isAccountDeleted(snapshot)
  // A row leaves the queue with its page.
  const inQueue = getNotInAccount(
    queue.map((row) => ({ ...row, accepted: null })),
  )
  if (!isInNoAccount && !isRestoreUnread(snapshot)) return inQueue
  const present = new Set(records.map(keyOf))
  const { waiting, refused } = inQueue
  const deletions = waiting.filter((ref) => !present.has(keyOf(ref)))
  const gone = isInNoAccount ? [] : deletions
  const refusedHere = refused.filter((ref) => present.has(keyOf(ref)))
  const isRefused = new Set(refusedHere.map(keyOf))
  return {
    waiting: [
      ...records
        .filter((one) => !isRefused.has(keyOf(one)))
        .map(({ kind, record }) => ({ kind, record })),
      ...gone,
    ],
    refused: refusedHere,
  }
}

/**
 * What is new in the account, up to a page that others follow. It is not saved:
 * the position of the device says that everything up to it was read.
 */
type Pages = {
  readonly session: number
  readonly account: string
  readonly epoch: string
  /** The position of the device when the first page was asked. */
  readonly from: number
  readonly position: number
  readonly restores: PageAnswer["restores"]
  readonly recordsByKey: Map<string, PageAnswer["records"][number]>
}

/** Of the calendars of this device. */
const getTokens = ({ records }: Snapshot): readonly string[] =>
  records.flatMap((record) =>
    record.kind === "calendar" && record.calendar
      ? [record.calendar.token]
      : [],
  )

/** What the server said of the calendars with these tokens. */
type CalendarMatches = {
  readonly tokens: readonly string[]
  readonly matches: readonly CalendarMatch[]
}

/** Who a request was about. Its answer says nothing about anybody else. */
type Asked = { readonly session: number; readonly account: string }

/** The storage refused a write, for lack of room as a rule. */
class WriteFailure extends Error {}

/**
 * Whose data the storage holds, and whether the account is in use. After a
 * deletion it is nobody's, also once the message about it is closed.
 */
const getOwner = (memory: SyncMemory | null): string => {
  if (!memory || memory.status === "deleted") return ""
  const { account, person, status, stopped } = memory
  const isEnded = stopped?.reason === "sessionEnded"
  return JSON.stringify([account, person, status, isEnded])
}

/** The account being joined, from the sign-in to the answer of the student. */
type Joining = {
  /** Who the student saw on the sheet. An answer about another one stops it. */
  readonly person: string
  /** Whose data was here when the joining began, undefined until it is read. */
  readonly owner: string | undefined
  /** The sheet on the screen, as text, null while the account is read. */
  readonly shown: string | null
  /** The copy that this sheet said [Do not add] would replace. */
  readonly replaces: SetAside | null
}

/** The account whose pages a joining downloads: another object each time. */
type JoiningPages = { readonly account: string }

/** Two sheets that ask the same question. An account just started is empty. */
const toText = (sheet: JoiningSheet) =>
  JSON.stringify({
    ...sheet,
    account: sheet.account === "notStarted" ? "empty" : sheet.account,
  })

const isSameDownload = (a: Download | null, b: Download | null) =>
  a?.account === b?.account &&
  a?.epoch === b?.epoch &&
  a?.position === b?.position &&
  a?.count === b?.count

/** The pages as one: an item that changed between two of them comes once. */
function addPage(
  pages: Pages | null,
  { position, restores, records }: PageAnswer,
): Pick<Pages, "position" | "restores" | "recordsByKey"> {
  const recordsByKey =
    pages?.recordsByKey ?? new Map<string, PageAnswer["records"][number]>()
  for (const record of records) {
    const key = keyOf(record)
    recordsByKey.delete(key)
    recordsByKey.set(key, record)
  }
  return {
    position,
    restores: pages ? pages.restores : restores,
    recordsByKey,
  }
}

class Engine {
  readonly #options: EngineOptions
  readonly #format: number
  readonly #listeners = new Set<() => void>()

  /** Another number once the account or the person changed: work begun before stops. */
  #session = 0
  #joining: Joining | null = null
  /** Kept when the joining is given up, until they are erased. */
  #joiningPages: JoiningPages | null = null
  /** The account that is not the one of the person signed in. */
  #otherAccount: string | null = null
  #network: Session["network"] = "works"
  #failures = 0
  #mostBytes = MOST_BYTES
  /** The last write asked of the storage, which may still run. */
  #written: Promise<unknown> = Promise.resolve()
  /** Every joining and session that is being left. */
  #left: Promise<unknown> = Promise.resolve()
  /** Once after each start and each comparison, because it reads every record. */
  #isCountDue = true
  #state: SyncState
  #shown: Snapshot | null = null
  #pages: Pages | null = null
  #running: Promise<SyncRun> | null = null
  #next: Promise<SyncRun> | null = null

  constructor(options: EngineOptions) {
    this.#options = options
    this.#format = options.format
    const { keeps } = options.storage
    this.#state = { status: "signedOut", keeps, setAside: null }
  }

  getState = (): SyncState => this.#state

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  #now(): string {
    return new Date(this.#options.platform.now()).toISOString()
  }

  // --- The storage -----------------------------------------------------------

  #show(snapshot = this.#shown): void {
    if (!snapshot) return
    this.#shown = snapshot
    const { storage, whenDeleted } = this.#options
    const state = getState(
      snapshot,
      {
        isJoining: this.#joining !== null,
        isOtherAccount: this.#isOfOther(snapshot.memory),
        network: this.#network,
      },
      { keeps: storage.keeps, isDataKept: whenDeleted === "keepData" },
    )
    if (JSON.stringify(state) === JSON.stringify(this.#state)) return
    this.#state = state
    for (const listener of this.#listeners) listener()
  }

  /** Reads until nothing that `getRefs` asks for is missing. */
  async #read(
    getRefs: ReadRefs,
    first: readonly RecordRef[] = [],
  ): Promise<Snapshot> {
    if (getRefs === "all") {
      const snapshot = await this.#options.storage.read("all")
      this.#show(snapshot)
      return snapshot
    }
    const isDeep = typeof getRefs !== "function"
    const ask = isDeep ? getRefs.deep : getRefs
    let refs = first
    let asked: Snapshot["revision"] | null = null
    for (;;) {
      const snapshot = await this.#options.storage.read(refs)
      const isRead = new Set(refs.map(keyOf))
      // The same state asks for the same records, and the ids cost much.
      const missing =
        snapshot.revision === asked
          ? []
          : ask(snapshot).filter((ref) => !isRead.has(keyOf(ref)))
      if (!isDeep) asked = snapshot.revision
      if (missing.length === 0) {
        this.#show(snapshot)
        return snapshot
      }
      refs = [...refs, ...missing]
    }
  }

  /**
   * Decides on what is stored now, and decides again each time somebody wrote
   * meanwhile. Null means that there is nothing left to decide: false.
   */
  async #write(
    decide: (snapshot: Snapshot) => readonly SyncOperation[] | null,
    getRefs: ReadRefs = NO_REFS,
  ): Promise<boolean> {
    for (;;) {
      const snapshot = await this.#read(getRefs)
      const operations = decide(snapshot)
      if (!operations) return false
      if (await this.#apply(operations, snapshot)) return true
    }
  }

  async #apply(
    operations: readonly SyncOperation[],
    { revision }: Snapshot,
  ): Promise<boolean> {
    if (operations.length === 0) return true
    const written = this.#options.storage
      .apply(operations, revision)
      .catch((cause: unknown) => {
        throw new WriteFailure("The storage could not write", { cause })
      })
    this.#written = written
    const result = await written
    await this.#read(NO_REFS)
    return result === "applied"
  }

  /**
   * Changes what the device remembers after an answer, if it still syncs this
   * account. Looked at in each try: another tab may have left it meanwhile.
   */
  #remember(
    { session, account }: Asked,
    change: (memory: SyncMemory) => Partial<SyncMemory>,
  ): Promise<boolean> {
    return this.#write((snapshot) => {
      const memory = this.#getSyncing(snapshot)
      return session === this.#session && memory?.account === account
        ? [{ do: "remember", memory: { ...memory, ...change(memory) } }]
        : null
    })
  }

  start = async (): Promise<void> => {
    this.#isCountDue = true
    const now = this.#options.platform.now()
    await this.#write(
      (snapshot) => [
        ...this.#leaveForgotten(snapshot),
        ...getExpiredOffers(snapshot, now).map(
          ({ kind, record }) =>
            ({ do: "dropOffer", offer: { kind, record } }) as const,
        ),
        ...(snapshot.setAside && isExpired(snapshot.setAside.savedAt, now)
          ? [{ do: "erase", parts: ["setAside"] } as const]
          : []),
      ],
      (snapshot) => getRefsToExpire(snapshot, now),
    )
  }

  // --- One sync --------------------------------------------------------------

  syncNow = (): Promise<SyncRun> => {
    if (!this.#running) {
      this.#running = this.#run().finally(() => {
        this.#running = null
      })
      return this.#running
    }
    this.#next ??= this.#running
      .catch(() => null)
      .then(() => {
        this.#next = null
        return this.syncNow()
      })
    return this.#next
  }

  #end(retryAfterMs: number | null = null): SyncRun {
    this.#show()
    return { state: this.#state, retryAfterMs }
  }

  #isOfOther(memory: SyncMemory | null): boolean {
    return memory !== null && memory.account === this.#otherAccount
  }

  /** The account whose data is here, when this client may sync it now. */
  #getSyncing({ memory }: Snapshot): SyncMemory | null {
    const isSyncing =
      memory?.status === "on" &&
      memory.server === this.#options.server &&
      memory.stopped?.reason !== "sessionEnded" &&
      !this.#joining &&
      !this.#isOfOther(memory)
    return isSyncing ? memory : null
  }

  /** One sync is about one session: it stops when the student leaves or joins. */
  async #run(): Promise<SyncRun> {
    const session = this.#session
    let isUpToDate = false
    let count: number | null = null
    let hasCompared = false
    const answered = new Set<string>()

    for (;;) {
      const snapshot = await this.#read(({ queue }) => getRefsToSend(queue))
      const memory = this.#getSyncing(snapshot)
      // The student may have left while this was read.
      if (!memory || session !== this.#session) return this.#end()
      const { account } = memory

      const held =
        snapshot.download?.account === account ? snapshot.download : null
      if (held) this.#pages = null
      if (held?.count != null) {
        await this.#finishDownload(held)
        hasCompared = true
        isUpToDate = false
        continue
      }
      if (held) {
        const failure = await this.#downloadPage(
          account,
          held,
          (now) => this.#getSyncing(now)?.account === account,
        )
        if (failure) return this.#fail({ session, account }, failure)
        continue
      }
      if (memory.format !== this.#format) {
        await this.#beginDownload(memory)
        continue
      }

      const outgoing = getOutgoing(snapshot, this.#mostBytes)
      if (outgoing.emptied.length + outgoing.refused.length > 0) {
        await this.#apply(
          [
            { do: "unqueue", ids: outgoing.emptied.map(({ id }) => id) },
            ...outgoing.refused.map(
              ({ row, reason }) =>
                ({
                  do: "queue",
                  row: refuse(row, [{ field: null, reason }]),
                }) as const,
            ),
          ],
          snapshot,
        )
        continue
      }
      const { changes } = outgoing
      if (isUpToDate && changes.length === 0) {
        if (await this.#isCountRight(memory, count, hasCompared))
          return this.#end()
        continue
      }
      // A server that answers a change without settling it is asked later.
      if (changes.some(({ id }) => answered.has(id))) return this.#tryLater()

      const pages = this.#getPages(memory)
      const request = this.#toRequest(
        { ...memory, position: pages?.position ?? memory.position },
        changes,
      )
      const answer = await this.#send(request)
      if (session !== this.#session) return this.#end()
      if (answer.status !== "ok") {
        if (this.#isMadeSmaller(answer, changes.length)) continue
        return this.#fail({ session, account }, answer)
      }
      this.#works()
      const result = answer.answer
      if (!result.restart && result.more && result.results.length === 0) {
        // A server that does not go forward is asked later.
        if (result.position <= request.position) return this.#tryLater()
        this.#pages = {
          session,
          account,
          epoch: memory.epoch,
          from: memory.position,
          ...addPage(pages, result),
        }
        continue
      }
      this.#pages = null
      let merged: SyncAnswer
      if (result.restart) {
        merged = result
      } else {
        const combined = addPage(pages, result)
        merged = {
          ...result,
          position: combined.position,
          restores: combined.restores,
          records: [...combined.recordsByKey.values()],
        }
      }
      const isApplied = await this.#applyAnswer(
        session,
        { ...request, position: memory.position },
        merged,
      )
      if (!isApplied) continue
      for (const { id } of result.results) answered.add(id)
      isUpToDate = !result.restart && !result.more
      count = result.count
    }
  }

  /** The pages already here, when they still follow what the device has. */
  #getPages({ account, epoch, position }: SyncMemory): Pages | null {
    const pages = this.#pages
    const isNext =
      pages?.session === this.#session &&
      pages.account === account &&
      pages.epoch === epoch &&
      pages.from === position
    return isNext ? pages : null
  }

  /** The rows hold what the app of today writes, so these are its changes. */
  #send(request: Message): Promise<NetworkAnswer<SyncAnswer>> {
    return this.#options.network.sync(request as SyncRequest)
  }

  #toRequest(
    {
      account,
      epoch,
      position,
    }: Pick<Message, "account" | "epoch" | "position">,
    changes: readonly AnyChange[],
  ): Message {
    return {
      account,
      epoch,
      position,
      sentAt: this.#now(),
      format: this.#format,
      changes,
    }
  }

  /**
   * An answer is about one session, account, epoch and position. When the device
   * is no longer there, it is a lost answer: the same changes are sent again.
   */
  #applyAnswer(
    session: number,
    request: Message,
    answer: SyncAnswer,
  ): Promise<boolean> {
    const isCurrent = (snapshot: Snapshot) => {
      const memory = this.#getSyncing(snapshot)
      return (
        session === this.#session &&
        memory !== null &&
        memory.account === request.account &&
        memory.epoch === request.epoch &&
        memory.position === request.position &&
        snapshot.download?.account !== request.account
      )
    }
    if (answer.restart)
      return this.#write((snapshot) =>
        isCurrent(snapshot)
          ? this.#getEmptyDownload(request.account, answer)
          : null,
      )
    return this.#write(
      (snapshot) => {
        const { memory } = snapshot
        if (!memory || !isCurrent(snapshot)) return null
        const { position, restores, more } = answer
        const { newId } = this.#options.platform
        const now = this.#now()
        return [
          ...applyPage(snapshot, request, answer, { now, newId }),
          {
            do: "remember",
            memory: {
              ...memory,
              position,
              restores: restores ?? memory.restores,
              lastSyncAt: more ? memory.lastSyncAt : now,
              stopped: null,
              lastError: null,
            },
          },
        ]
      },
      { deep: (snapshot) => getRefsToAnswer(snapshot, answer) },
    )
  }

  /** Whether the device holds as many items as the account. */
  async #isCountRight(
    { account, position }: SyncMemory,
    inAccount: number | null,
    hasCompared: boolean,
  ): Promise<boolean> {
    if (!this.#isCountDue || inAccount === null) return true
    const session = this.#session
    const snapshot = await this.#read("all")
    if (session !== this.#session) return true
    const { memory, queue, records } = snapshot
    const isMoved = memory?.account !== account || memory.position !== position
    // Edited meanwhile: counted at the end of the next sync. An edit that waits
    // behind a refused creation may wait for ever, and changes no number.
    if (isMoved || getSendable(queue).length > 0) return true

    this.#isCountDue = false
    const onlyHere = new Set(
      queue
        .filter((row) => row.action === "create" && isOnlyHere(row))
        .map(keyOf),
    )
    const here = records.filter((one) => !onlyHere.has(keyOf(one))).length
    const known = memory.countDifference
    if (here === inAccount) return true
    if (known?.here === here && known.inAccount === inAccount) return true
    if (hasCompared) {
      const countDifference = { here, inAccount }
      await this.#remember({ session, account }, () => ({ countDifference }))
      return true
    }
    await this.#beginDownload(memory)
    return false
  }

  // --- A full download, held beside the data ---------------------------------

  #getEmptyDownload(
    account: string,
    { epoch, restores }: Pick<SyncMemory, "epoch" | "restores">,
  ): readonly SyncOperation[] {
    const download = { account, epoch, position: 0, restores, count: null }
    return [
      { do: "erase", parts: ["download"] },
      { do: "hold", download, records: [] },
    ]
  }

  /**
   * The pages go. That the server was restored stays known, as a download that
   * has not begun, until this account is compared or left.
   */
  #leaveDownload(snapshot: Snapshot): readonly SyncOperation[] {
    const { download } = snapshot
    if (!download || !isRestoreUnread(snapshot))
      return [{ do: "erase", parts: ["download"] }]
    // Empty already. Written again, it would make a good sign-out list old.
    if (download.position === 0 && download.count === null) return []
    return this.#getEmptyDownload(download.account, download)
  }

  /**
   * The pages of a joining that nobody ended, as when the phone stopped the app.
   * A tab that joins now downloads them again, which it does after its question
   * in any case.
   */
  #leaveForgotten(snapshot: Snapshot): readonly SyncOperation[] {
    if (!snapshot.download || isDownloadInUse(snapshot) || this.#joiningPages)
      return []
    return this.#leaveDownload(snapshot)
  }

  #beginDownload({ account, epoch }: SyncMemory): Promise<boolean> {
    const session = this.#session
    return this.#write((snapshot) => {
      const memory = this.#getSyncing(snapshot)
      return session === this.#session &&
        memory?.account === account &&
        snapshot.download?.account !== account
        ? this.#getEmptyDownload(account, { epoch, restores: memory.restores })
        : null
    })
  }

  /**
   * `held` is null for the first page of an account never met. `isStillOurs` is
   * asked in each try: another tab may have signed out or joined meanwhile.
   */
  async #downloadPage(
    account: string,
    held: Download | null,
    isStillOurs: (snapshot: Snapshot) => boolean,
  ): Promise<Failure | null> {
    const session = this.#session
    const { epoch = null, position = 0 } = held ?? {}
    const request = this.#toRequest({ account, epoch, position }, [])
    const answer = await this.#send(request)
    if (session !== this.#session) return null
    if (answer.status !== "ok") return answer
    const page = answer.answer
    this.#works()
    if (!page.restart && page.more && page.position <= position)
      return { status: "none", isOffline: false }
    await this.#write((snapshot) => {
      const { download } = snapshot
      if (session !== this.#session || !isSameDownload(download, held))
        return null
      if (!isStillOurs(snapshot)) return null
      // Another restart of the server erases what was downloaded.
      if (page.restart) return this.#getEmptyDownload(account, page)
      return [
        {
          do: "hold",
          download: {
            account,
            epoch: page.epoch,
            position: page.position,
            restores: page.restores ?? held?.restores ?? [],
            count: page.count,
          },
          records: page.records,
        },
      ]
    })
    return null
  }

  /** For a device that already has this account: nothing to ask. */
  async #finishDownload(held: Download): Promise<void> {
    const { compare, platform, server, storage } = this.#options
    const session = this.#session
    for (;;) {
      const device = await storage.read("all")
      const downloaded = await storage.readDownload()
      const memory = this.#getSyncing(device)
      if (
        session !== this.#session ||
        // Another tab joined for somebody else: these are not its pages.
        memory?.account !== held.account ||
        !isSameDownload(device.download, held)
      )
        return
      const { operations } = meetAccount(compare, {
        device,
        download: held,
        downloaded,
        person: memory.person,
        calendarMatches: [],
        now: this.#now(),
        newId: platform.newId,
        server,
        format: this.#format,
      })
      if (await this.#apply(operations("add"), device)) break
    }
    this.#isCountDue = true
  }

  // --- When it does not work -------------------------------------------------

  #works(): void {
    this.#network = "works"
    this.#failures = 0
  }

  /** Longer each time, with a random part: devices do not return together. */
  #tryLater(retryAfter: number | null = null): SyncRun {
    const wait = Math.min(LONGEST_WAIT, FIRST_WAIT * 2 ** this.#failures)
    this.#failures += 1
    const random = 0.5 + this.#options.platform.random()
    return this.#end(Math.round((retryAfter ?? 0) * 1000 + wait * random))
  }

  /** One change too many for a message: the next one is half as long. */
  #isMadeSmaller(failure: Failure, changes: number): boolean {
    const isTooLarge =
      failure.status === "error" && failure.code === "TOO_LARGE" && changes > 1
    if (isTooLarge) this.#mostBytes = Math.floor(this.#mostBytes / 2)
    return isTooLarge
  }

  async #fail(asked: Asked, failure: Failure): Promise<SyncRun> {
    if (failure.status === "none") {
      this.#network = failure.isOffline ? "offline" : "paused"
      await this.#remember(asked, (memory) => ({
        lastError: keepErased(memory, "NO_ANSWER"),
      }))
      return this.#tryLater()
    }
    const { code, retryAfter } = failure
    if (code === "ACCOUNT_DELETED") {
      const session = this.#changeSession()
      await this.#endAccount(
        ({ account }) => session === this.#session && account === asked.account,
      )
      return this.#end()
    }
    if (code === "OTHER_ACCOUNT") {
      this.#otherAccount = asked.account
      return this.#end()
    }
    // Tried again at each sync: an update or a new start ends it.
    const reason =
      code === "UPDATE_REQUIRED"
        ? "updateRequired"
        : code === "ACCOUNT_NOT_STARTED"
          ? "notStarted"
          : null
    this.#network = reason ? "works" : "paused"
    await this.#remember(asked, (memory) => ({
      lastError: keepErased(memory, code),
      ...(reason && {
        stopped:
          memory.stopped?.reason === reason
            ? memory.stopped
            : { reason, since: this.#now() },
      }),
    }))
    return reason ? this.#end() : this.#tryLater(retryAfter)
  }

  // --- Joining an account ----------------------------------------------------

  /**
   * Leaves a joining, whichever way it was given up: what it downloaded goes
   * too. The pages of another account, which another tab joins, stay, and so do
   * those of the account in use, which another tab downloads again.
   */
  #writeLeaving(
    decide: (snapshot: Snapshot) => readonly SyncOperation[] | null,
    getRefs?: ReadRefs,
  ): Promise<void> {
    const leaving = this.#eraseLeft(decide, getRefs)
    // Whoever leaves hears of a write that failed. A joining goes on without it.
    this.#left = Promise.all([this.#left, leaving.catch(() => null)])
    return leaving
  }

  async #eraseLeft(
    decide: (snapshot: Snapshot) => readonly SyncOperation[] | null,
    getRefs?: ReadRefs,
  ): Promise<void> {
    const pages = this.#joiningPages
    // A page that is being written now would come after the erasing.
    if (pages) await this.#written.catch(this.#ignoreWriteFailure)
    await this.#write((snapshot) => {
      const isOurs =
        pages !== null &&
        pages === this.#joiningPages &&
        !isDownloadInUse(snapshot) &&
        pages.account === snapshot.download?.account
      const left = isOurs ? this.#leaveDownload(snapshot) : []
      return [...left, ...(decide(snapshot) ?? [])]
    }, getRefs)
    if (pages === this.#joiningPages) this.#joiningPages = null
  }

  #changeSession(joining: Joining | null = null): number {
    this.#session += 1
    this.#joining = joining
    this.#otherAccount = null
    this.#works()
    this.#show()
    return this.#session
  }

  async #failJoining(session: number, reason: FailedReason): Promise<JoinStep> {
    // On a full device even this may fail: the next sign-in erases it.
    if (session === this.#session)
      await this.cancelJoin().catch(this.#ignoreWriteFailure)
    return { step: "failed", reason }
  }

  #ignoreWriteFailure = (error: unknown): void => {
    if (!(error instanceof WriteFailure)) throw error
  }

  #toReason(failure: Failure): FailedReason {
    if (failure.status === "none")
      return failure.isOffline ? "offline" : "unavailable"
    if (failure.code === "OTHER_ACCOUNT") return "otherAccount"
    return failure.code === "NEW_ACCOUNTS_PAUSED"
      ? "newAccountsPaused"
      : "unavailable"
  }

  beginJoin = ({ person }: SignInIdentity): Promise<JoinStep> => {
    const joining: Joining = {
      person,
      owner: undefined,
      shown: null,
      replaces: null,
    }
    return this.#tryJoin(this.#changeSession(joining), joining)
  }

  answerJoin = async (choice: "add" | "doNotAdd"): Promise<JoinStep> => {
    const joining = this.#joining
    if (!joining) return { step: "failed", reason: "unavailable" }
    return this.#tryJoin(this.#changeSession(joining), joining, choice)
  }

  async #tryJoin(
    session: number,
    ...rest: [Joining, ("add" | "doNotAdd")?]
  ): Promise<JoinStep> {
    try {
      return await this.#join(session, ...rest)
    } catch (error) {
      this.#ignoreWriteFailure(error)
      return this.#failJoining(session, "noSpace")
    }
  }

  cancelJoin = async (): Promise<void> => {
    this.#changeSession()
    await this.#writeLeaving(() => null)
  }

  /** Nobody else joined or left in another tab since this joining began. */
  #isStillOurs = ({ memory }: Snapshot): boolean =>
    this.#joining?.owner === getOwner(memory)

  /**
   * Null when the storage is still ours. When another tab joined for the same
   * person, this joining begins again with what is here now, and has no question
   * if the account is the same. Else it stops, and writes nothing.
   */
  #followOwner(
    session: number,
    snapshot: Snapshot,
    choice: "add" | "doNotAdd" | null,
  ): Promise<JoinStep> | null {
    const { memory } = snapshot
    if (!this.#joining || this.#isStillOurs(snapshot)) return null
    if (memory?.status !== "on" || memory.person !== this.#joining.person)
      return this.#failJoining(session, "otherAccount")
    this.#joining = { ...this.#joining, owner: getOwner(memory) }
    return this.#join(session, this.#joining, choice)
  }

  /** The sheet to show, null when the student already answered this one. */
  #getQuestion(
    sheet: JoiningSheet | null,
    choice: "add" | "doNotAdd" | null,
  ): JoinStep | null {
    if (!sheet || !this.#joining) return null
    const shown = toText(sheet)
    if (choice && this.#joining.shown === shown) return null
    this.#joining = { ...this.#joining, shown, replaces: sheet.replaces }
    return { step: "ask", sheet }
  }

  async #join(
    session: number,
    { person }: Joining,
    choice: "add" | "doNotAdd" | null = null,
  ): Promise<JoinStep> {
    const { compare, network, platform, storage } = this.#options
    if (this.#joining?.owner === undefined) {
      // Those of a joining that this one takes the place of.
      if (this.#joiningPages) await this.#writeLeaving(() => null)
      // The end of the session before is not something that another tab did.
      await this.#left
      const { memory } = await storage.read([])
      if (session !== this.#session || !this.#joining)
        return { step: "failed", reason: "unavailable" }
      this.#joining = { ...this.#joining, owner: getOwner(memory) }
    }
    let answer = await network.readAccount()
    if (session !== this.#session)
      return { step: "failed", reason: "unavailable" }
    if (answer.status !== "ok")
      return this.#failJoining(session, this.#toReason(answer))
    if (answer.answer.person !== person)
      return this.#failJoining(session, "otherAccount")

    if (answer.answer.status !== "open") {
      const device = await storage.read("all")
      if (session !== this.#session)
        return { step: "failed", reason: "unavailable" }
      const next = this.#followOwner(session, device, choice)
      if (next) return next
      const { sheet } = compare({
        device,
        download: null,
        downloaded: [],
        account: answer.answer.status,
        person,
        calendarMatches: [],
        now: this.#now(),
        newId: platform.newId,
      })
      const question = this.#getQuestion(sheet, choice)
      if (question) return question
      answer = await network.startAccount({ person })
      if (session !== this.#session)
        return { step: "failed", reason: "unavailable" }
      if (answer.status !== "ok")
        return this.#failJoining(session, this.#toReason(answer))
      if (answer.answer.person !== person)
        return this.#failJoining(session, "otherAccount")
    }
    const account = answer.answer.account?.id
    if (account === undefined) return this.#failJoining(session, "unavailable")
    return this.#joinOpen(session, account, person, choice)
  }

  /** Downloads an account that exists, compares, asks when needed. */
  async #joinOpen(
    session: number,
    account: string,
    person: string,
    choice: "add" | "doNotAdd" | null,
  ): Promise<JoinStep> {
    const { compare, platform, server, storage } = this.#options
    this.#joiningPages = { account }
    await this.#write((snapshot) => {
      const { download } = snapshot
      if (session !== this.#session || !this.#isStillOurs(snapshot)) return null
      if (!download) return null
      return download.account === account
        ? this.#leaveDownload(snapshot)
        : [{ do: "erase", parts: ["download"] }]
    })
    let matched: CalendarMatches | null = null
    for (;;) {
      const state = await storage.read([])
      const held = state.download
      if (session !== this.#session || !this.#joining)
        return { step: "failed", reason: "unavailable" }
      const next = this.#followOwner(session, state, choice)
      if (next) return next
      // Pages of another account now are those of a tab that began to join later.
      if (held && held.account !== account)
        return this.#failJoining(session, "otherAccount")
      if (held?.count == null) {
        const failure = await this.#downloadPage(
          account,
          held,
          this.#isStillOurs,
        )
        if (failure) return this.#failJoining(session, this.#toReason(failure))
        continue
      }
      const device = await storage.read("all")
      const downloaded = await storage.readDownload()
      const currentHeld = device.download
      if (session !== this.#session || !this.#joining)
        return { step: "failed", reason: "unavailable" }
      const nextAfterRead = this.#followOwner(session, device, choice)
      if (nextAfterRead) return nextAfterRead
      if (currentHeld && currentHeld.account !== account)
        return this.#failJoining(session, "otherAccount")
      if (currentHeld?.count == null) continue
      // Asked once for the same calendars: a student who types meanwhile makes
      // this loop read again, and the server counts the requests.
      const tokens = getTokens(device)
      if (!matched || matched.tokens.join() !== tokens.join()) {
        const answer = await this.#matchCalendars(account, tokens)
        if (session !== this.#session)
          return { step: "failed", reason: "unavailable" }
        if ("status" in answer)
          return this.#failJoining(session, this.#toReason(answer))
        matched = { tokens, matches: answer }
      }
      // Looked at once more before the question: the calendars took a request,
      // and the device and its pages were two reads.
      const { revision } = await storage.read([])
      if (session !== this.#session || revision !== device.revision) continue
      const { comparison, operations } = meetAccount(compare, {
        device,
        download: currentHeld,
        downloaded,
        person,
        calendarMatches: matched.matches,
        now: this.#now(),
        newId: platform.newId,
        server,
        format: this.#format,
      })
      const { sheet, differences } = comparison
      const question = this.#getQuestion(sheet, choice)
      if (question) return question
      // A refusal counts for the whole joining. The device's own account has no
      // such choice. An older copy that no sheet named stays: the account then
      // lacks nothing worth asking about, and has no other value.
      const isCopySaid =
        !device.setAside ||
        device.records.length === 0 ||
        this.#joining?.replaces?.savedAt === device.setAside.savedAt
      const isRefused = choice === "doNotAdd" && comparison.doNotAdd.length > 0
      const chosen = operations(isRefused ? "doNotAdd" : "add").filter(
        (one) => !isRefused || isCopySaid || one.do !== "setAside",
      )
      if (!(await this.#apply(chosen, device))) continue
      return {
        step: "done",
        result: await this.#finishJoining(
          session,
          isRefused ? [] : differences,
        ),
      }
    }
  }

  /** It is written. Another joining of this client may have begun since. */
  async #finishJoining(
    session: number,
    differences: JoinResult["differences"],
  ): Promise<JoinResult> {
    if (session === this.#session) {
      this.#joining = null
      this.#joiningPages = null
    }
    this.#isCountDue = true
    const snapshot = await this.#options.storage.read("all")
    this.#show(snapshot)
    return { contents: getContents(snapshot.records), differences }
  }

  /** The calendars of this device that the account has, under any id. */
  async #matchCalendars(account: string, tokens: readonly string[]) {
    if (tokens.length === 0) return []
    const request = { account, tokens }
    const answer = await this.#options.network.matchCalendars(request)
    return answer.status === "ok" ? answer.answer.matches : answer
  }

  // --- Leaving ---------------------------------------------------------------

  prepareSignOut = async (): Promise<SignOutList> => {
    await this.syncNow()
    return getLeft(await this.#read("all"))
  }

  /**
   * Erases with the revision of the last read, so nothing written since the
   * student saw the list is lost without a word.
   */
  async #eraseAsShown(
    revision: Snapshot["revision"],
    decide: (snapshot: Snapshot) => readonly SyncOperation[] | null,
  ): Promise<SignOutStep> {
    this.#changeSession()
    let isAsShown = true
    await this.#writeLeaving((snapshot) => {
      isAsShown =
        snapshot.revision === revision || getLeft(snapshot).count === 0
      return isAsShown ? decide(snapshot) : null
    }, "all")
    if (isAsShown) return { step: "done" }
    // Read again: the pages of a joining may have gone since.
    return { step: "ask", list: getLeft(await this.#read("all")) }
  }

  signOut = async (
    ...[choice, revision]: Parameters<SyncClient["signOut"]>
  ): Promise<SignOutStep> => {
    if (choice === "remove")
      return this.#eraseAsShown(revision, () => [
        { do: "erase", parts: ALL_PARTS },
      ])
    this.#changeSession()
    await this.#writeLeaving((snapshot) => {
      const { memory } = snapshot
      // A deleted account stays so: what is here is in no account.
      if (!memory || memory.status === "deleted") return null
      const lastError = keepErased(memory, null)
      return [
        ...this.#leaveDownload(snapshot),
        {
          do: "remember",
          memory: { ...memory, status: "kept", stopped: null, lastError },
        },
      ]
    })
    return { step: "done" }
  }

  putBack = (revision: Snapshot["revision"]): Promise<SignOutStep> =>
    this.#eraseAsShown(revision, ({ setAside }) =>
      setAside ? [{ do: "putBack" }] : null,
    )

  /**
   * What the app says is about the account that this client showed. Before the
   * first read, it is the one that is found, and no other after that.
   */
  #isAboutShown(): (memory: SyncMemory) => boolean {
    let shown = this.#shown?.memory?.account
    return ({ account }) => {
      shown ??= account
      return account === shown
    }
  }

  sessionEnded = async (): Promise<void> => {
    const isAbout = this.#isAboutShown()
    this.#changeSession()
    const since = this.#now()
    await this.#writeLeaving(({ memory }) =>
      memory?.status === "on" &&
      memory.stopped?.reason !== "sessionEnded" &&
      isAbout(memory)
        ? [
            {
              do: "remember",
              memory: {
                ...memory,
                stopped: { reason: "sessionEnded", since },
                lastError: keepErased(memory, memory.lastError),
              },
            },
          ]
        : null,
    )
  }

  accountDeleted = async (): Promise<void> => {
    const isAbout = this.#isAboutShown()
    this.#changeSession()
    await this.#endAccount(isAbout)
  }

  /** `isAbout` is asked in each try: another tab may have joined meanwhile. */
  async #endAccount(isAbout: (memory: SyncMemory) => boolean): Promise<void> {
    const isDataKept = this.#options.whenDeleted === "keepData"
    await this.#writeLeaving(({ memory }) =>
      memory && isAbout(memory)
        ? [
            {
              do: "erase",
              // The offers go with the data, and end after their 30 days.
              parts: isDataKept ? ["queue", "download"] : ALL_PARTS,
            },
            { do: "remember", memory: { ...memory, status: "deleted" } },
          ]
        : null,
    )
  }

  closeAccountDeleted = async (): Promise<void> => {
    await this.#write(({ memory }) =>
      memory?.status === "deleted"
        ? [{ do: "erase", parts: ["memory"] }]
        : null,
    )
  }

  // --- What the account did not take -----------------------------------------

  listRefused = async (): Promise<readonly RefusedItem[]> => {
    const { queue, records } = await this.#read(({ queue: rows }) =>
      rows.filter(({ refused }) => refused.length > 0),
    )
    const names = new Map(records.map((one) => [keyOf(one), one]))
    const items = new Map<string, RefusedItem>()
    for (const { kind, record, refused } of queue) {
      if (refused.length === 0) continue
      const key = keyOf({ kind, record })
      const fields = names.get(key)?.fields ?? {}
      const present = items.get(key)?.refused ?? []
      items.set(key, {
        kind,
        record,
        name: getName({ kind }, fields),
        refused: [...present, ...refused],
      })
    }
    return [...items.values()]
  }

  listOffers = async (): Promise<readonly NamedOffer[]> => {
    const { offers } = await this.#read(NO_REFS)
    return nameOffers(offers)
  }

  restoreOffer = async (ref: RecordRef): Promise<void> => {
    const find = ({ offers }: Pick<Snapshot, "offers">) =>
      offers.find((offer) => keyOf(offer) === keyOf(ref))
    await this.#write(
      (snapshot) => {
        const offer = find(snapshot)
        if (!offer) return null
        const draft = new Draft(snapshot)
        const { newId } = this.#options.platform
        const isQueued = hasAccount(snapshot.memory)
        restoreOffer({ draft, newId, isQueued }, offer)
        return draft.getOperations()
      },
      (snapshot) => {
        const offer = find(snapshot)
        if (!offer) return []
        const event = getOwnerEvent(offer.fields)
        return [
          ...getRestoredRefs(snapshot.offers),
          ...(event === null
            ? []
            : [event, getRestoredId(eventRef(event))]
          ).map(eventRef),
        ]
      },
    )
  }

  closeOffer = async (ref: RecordRef): Promise<void> => {
    await this.#write(({ offers }) => {
      const offer = offers.find((one) => keyOf(one) === keyOf(ref))
      return offer ? [{ do: "offer", offer: { ...offer, closed: true } }] : null
    })
  }
}

export function createSyncClient(options: EngineOptions): SyncClient {
  const engine = new Engine(options)
  return engine
}
