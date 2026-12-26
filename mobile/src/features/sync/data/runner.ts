import type { SyncClient, SyncStatus } from "@timecalendar/client-core/sync"

import { isRemovingData } from "@/config/data-removal"
import { recordUnknownError } from "@/firebase"

const SECOND = 1000
/** An edit leaves two seconds after the last one, so a burst is one request. */
export const EDIT_WAIT_MS = 2 * SECOND
/** A check waits for the end of the two seconds that follow an answer. */
export const QUIET_MS = 2 * SECOND
const FIRST_WAIT_MS = 5 * SECOND
const LONGEST_WAIT_MS = 60 * 60 * SECOND
/**
 * A longer time than a timer can hold would end at once. It is cut in several timers:
 * the time that the server asked for stays whole.
 */
const LONGEST_TIMER_MS = 24 * 60 * 60 * SECOND

type Asking = "everything" | "checksOnly" | "nothing"

/** What each state allows. A stopped sync is only tried again at a check. */
const ASKING: Record<SyncStatus, Asking> = {
  upToDate: "everything",
  waiting: "everything",
  itemsRefused: "everything",
  offline: "everything",
  paused: "everything",
  updateRequired: "checksOnly",
  notStarted: "checksOnly",
  signedOut: "nothing",
  joining: "nothing",
  sessionEnded: "nothing",
  otherAccount: "nothing",
  accountDeleted: "nothing",
}

export const isSyncing = (status: SyncStatus): boolean =>
  ASKING[status] !== "nothing"

export type SyncRunner = {
  /** The app starts or returns, the network is back, the student pulls. */
  readonly check: () => void
  /**
   * The student opens an event. They do it all the time, and ask for nothing: after a
   * failure, the next try keeps its time.
   */
  readonly askForNews: () => void
  readonly edited: () => void
  /** The student left the app: no timer runs until `returned`. */
  readonly left: () => void
  readonly returned: () => void
  readonly stop: () => void
}

/**
 * Decides when to sync, and only that: the engine decides what to send, and says
 * after a failure how long to wait. There is one timer at most.
 */
export function createSyncRunner({
  client,
  hasUnsent,
  isAway: isAwayAtFirst = false,
}: {
  client: Pick<SyncClient, "getState" | "syncNow">
  /** An edit waits in the queue. */
  hasUnsent: () => boolean
  isAway?: boolean
}): SyncRunner {
  let timer: ReturnType<typeof setTimeout> | undefined
  let isAway = isAwayAtFirst
  let isStopped = false
  let isRunning = false
  let leftWhileRunning = false
  let failures = 0
  // Times of the clock below, null when nothing is asked.
  let checkAt: number | null = null
  let editAt: number | null = null
  let retryAt: number | null = null
  let quietUntil = 0
  /** The server asked for silence: a check waits for `retryAt` too. */
  let isTooMany = false

  // Not the time of the phone, which the student can change.
  const now = () => performance.now()

  const getAsking = (): Asking =>
    isStopped || isRemovingData() ? "nothing" : ASKING[client.getState().status]

  function plan(): void {
    clearTimeout(timer)
    timer = undefined
    if (isAway || isRunning || getAsking() === "nothing") return
    const nextTry = Math.min(checkAt ?? Infinity, retryAt ?? Infinity)
    const next = Math.min(nextTry, editAt ?? Infinity)
    if (next === Infinity) return
    const wait = Math.max(0, next - now())
    timer = setTimeout(
      wait > LONGEST_TIMER_MS ? plan : next < nextTry ? sendEdit : wake,
      Math.min(wait, LONGEST_TIMER_MS),
    )
  }

  function wake(): void {
    if (getAsking() !== "nothing") void run()
  }

  function sendEdit(): void {
    // A sync that was running may have taken the edit with it.
    editAt = null
    send()
    plan()
  }

  /** The time to wait before the next try, null when it worked. */
  async function sync(): Promise<number | null> {
    try {
      const { state, retryAfterMs } = await client.syncNow()
      failures = 0
      isTooMany =
        "lastError" in state && state.lastError === "TOO_MANY_REQUESTS"
      return retryAfterMs
    } catch (error) {
      // The storage could not write. Trying at once would fail the same way.
      if (failures === 0) recordUnknownError(error, "sync/run")
      const wait = Math.min(LONGEST_WAIT_MS, FIRST_WAIT_MS * 2 ** failures)
      failures += 1
      isTooMany = false
      return wait * (0.5 + Math.random())
    }
  }

  async function run(): Promise<void> {
    clearTimeout(timer)
    timer = undefined
    checkAt = null
    editAt = null
    retryAt = null
    isRunning = true
    leftWhileRunning = false
    const wait = await sync()
    isRunning = false
    quietUntil = now() + QUIET_MS
    if (wait === null) {
      if (checkAt !== null) checkAt = quietUntil
      // The edit may have come after the engine read the queue for the last time.
      if (isAway && leftWhileRunning) send()
    } else {
      retryAt = now() + wait
      editAt = null
      checkAt = null
    }
    plan()
  }

  /** One try, without waiting. */
  function send(): void {
    if (getAsking() === "everything" && hasUnsent()) void run()
  }

  function check(): void {
    const from = isTooMany ? (retryAt ?? 0) : 0
    checkAt = Math.max(now(), quietUntil, from)
    plan()
  }

  return {
    check,
    askForNews: () => {
      if (retryAt === null) check()
    },
    edited: () => {
      // The next try takes the edit with it.
      if (retryAt !== null || getAsking() !== "everything") return
      editAt = now() + EDIT_WAIT_MS
      plan()
    },
    left: () => {
      isAway = true
      plan()
      if (isRunning) leftWhileRunning = true
      else if (!(isTooMany && retryAt !== null)) send()
    },
    returned: () => {
      isAway = false
      check()
    },
    stop: () => {
      isStopped = true
      plan()
    },
  }
}
