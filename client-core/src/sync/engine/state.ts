import {
  getNotInAccount,
  getSupportCode,
  type Snapshot,
  type SyncDetails,
  type SyncState,
  type SyncStorage,
} from "../contract"
import { getSendable } from "./request"

/** What this client knows and does not store. */
export type Session = {
  readonly isJoining: boolean
  /** The session belongs to somebody else. */
  readonly isOtherAccount: boolean
  /** How the last request ended. */
  readonly network: "works" | "offline" | "paused"
}

function getSignedInState(
  details: SyncDetails,
  session: Session,
  canSend: boolean,
): SyncState {
  const { lastError, waiting, refused } = details
  if (session.network === "offline") return { ...details, status: "offline" }
  if (session.network === "paused" || lastError !== null)
    return { ...details, status: "paused" }
  if (canSend) return { ...details, status: "waiting" }
  if (refused > 0) return { ...details, status: "itemsRefused" }
  if (waiting > 0) return { ...details, status: "waiting" }
  return { ...details, status: "upToDate" }
}

/**
 * What a screen shows. When several things are true, the first one wins. A change that
 * only an update of the app can send waits for longer than the others, so it hides no
 * refusal: the student can do something about that one.
 */
export function getState(
  { memory, queue, setAside }: Snapshot,
  session: Session,
  {
    keeps,
    isDataKept,
  }: Pick<SyncStorage, "keeps"> & { readonly isDataKept: boolean },
): SyncState {
  if (session.isOtherAccount) return { status: "otherAccount" }
  if (session.isJoining) return { status: "joining", keeps }
  if (memory?.status === "deleted")
    return { status: "accountDeleted", isDataKept, setAside }
  if (memory?.status !== "on") return { status: "signedOut", keeps, setAside }

  const { waiting, refused } = getNotInAccount(queue)
  const details: SyncDetails = {
    waiting: waiting.length,
    refused: refused.length,
    lastSyncAt: memory.lastSyncAt,
    supportCode: getSupportCode(memory.account),
    lastError: memory.lastError,
    keeps,
    setAside,
  }
  return memory.stopped
    ? {
        ...details,
        status: memory.stopped.reason,
        since: memory.stopped.since,
      }
    : getSignedInState(details, session, getSendable(queue).length > 0)
}
