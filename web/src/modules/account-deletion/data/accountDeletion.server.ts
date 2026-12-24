import type {
  AccountState,
  DeleteAccountAnswer,
} from "@timecalendar/api-client"
import type { ErrorCode, NetworkAnswer } from "@timecalendar/client-core/sync"
import { callAccountApi, unlessAway } from "@/lib/session/accountApi.server"
import {
  appleConfirmation,
  type WebSessions,
} from "@/lib/session/webSessions.server"
import type {
  DeletableAccount,
  DeletionResult,
  DeletionState,
  SignOutResult,
} from "../types/deletion"

// What the page asks of the session and of the account routes, on the web
// server. `id` is the id of the session, from the cookie.

/** The server withdraws the access at Apple and writes its proof first. */
const DELETION_TIMEOUT = 30_000

const readAccount = (sessions: WebSessions, id: string) =>
  callAccountApi(sessions, id, (accounts) => accounts.getAccount())

const ACCOUNT_OF_ERROR: Partial<
  Record<ErrorCode, Exclude<DeletableAccount["status"], "open">>
> = {
  NOT_OFFERED: "notOffered",
  ACCOUNT_NOT_STARTED: "none",
  ACCOUNT_DELETED: "closed",
}

const toAccount = (answer: NetworkAnswer<AccountState>): DeletableAccount => {
  if (answer.status === "error")
    return { status: ACCOUNT_OF_ERROR[answer.code] ?? "unreadable" }
  if (answer.status === "none") return { status: "unreadable" }
  const { status, account } = answer.answer
  if (status !== "open") return { status }
  // The document of the API cannot say that an open account always has an id.
  return account ? { status, id: account.id } : { status: "unreadable" }
}

export const readDeletionState = (
  sessions: WebSessions,
  id: string | null,
): Promise<DeletionState> =>
  unlessAway<DeletionState, DeletionState>(
    async () => {
      const answer = id && (await readAccount(sessions, id))
      const session = answer ? await sessions.read(id) : null
      if (!answer || !session) return { status: "signedOut" }
      return {
        status: "signedIn",
        person: session.person,
        account: toAccount(answer),
        isAppleConfirmed: appleConfirmation(session, Date.now()) !== null,
      }
    },
    { status: "unavailable" },
  )

/** No clear answer came back: only the account itself can tell. */
const checkAfterwards = async (
  sessions: WebSessions,
  id: string,
): Promise<DeletionResult> => {
  const state = await readDeletionState(sessions, id)
  const status = state.status === "signedIn" ? state.account.status : null
  if (status === "closed") return { status: "deleted", apple: "failed" }
  return { status: status === "open" ? "failed" : "unknown" }
}

/**
 * A code of ours is a refusal, before anything is deleted. For the codes that
 * are not here, such as `TOO_MANY_REQUESTS`, the deletion only did not happen.
 */
const RESULT_OF_ERROR: Partial<Record<ErrorCode, DeletionResult>> = {
  NOT_OFFERED: { status: "notOffered" },
  OTHER_PERSON: { status: "otherPerson" },
  OTHER_ACCOUNT: { status: "changed" },
  ACCOUNT_NOT_STARTED: { status: "changed" },
  // Deleted a moment ago, here or on another device.
  ACCOUNT_DELETED: { status: "deleted", apple: "failed" },
}

const toResult = async (
  sessions: WebSessions,
  id: string,
  answer: NetworkAnswer<DeleteAccountAnswer>,
): Promise<DeletionResult> => {
  if (answer.status === "ok")
    return { status: "deleted", apple: answer.answer.apple }
  if (answer.status === "error")
    return RESULT_OF_ERROR[answer.code] ?? { status: "failed" }
  return checkAfterwards(sessions, id)
}

export interface DeletionRequest {
  /** Who the page shows, so that an old tab never deletes for the next one. */
  person: string
  account: string
  /** `false` when the student skips the confirmation with Apple. */
  withApple: boolean
}

/**
 * The session is over with the account. Call it after a deletion, whatever
 * Redis says: the account is gone all the same.
 */
const endSession = (sessions: WebSessions, id: string) =>
  unlessAway(() => sessions.end(id), false)

export async function deleteAccount(
  sessions: WebSessions,
  id: string | null,
  { person, account, withApple }: DeletionRequest,
): Promise<DeletionResult> {
  const answer = await unlessAway(async () => {
    const session = id ? await sessions.read(id) : null
    if (!id || session?.person !== person) return null
    return callAccountApi(sessions, id, (accounts) =>
      accounts.deleteAccount(
        {
          account,
          appleConfirmation: withApple
            ? appleConfirmation(session, Date.now())
            : null,
        },
        { timeout: DELETION_TIMEOUT },
      ),
    )
  }, "away" as const)
  // Away before anything was asked: the account is as it was.
  if (answer === "away") return { status: "failed" }
  if (!id || !answer) return { status: "changed" }

  const result = await toResult(sessions, id, answer)
  if (result.status === "deleted") await endSession(sessions, id)
  return result
}

export const signOut = (
  sessions: WebSessions,
  id: string | null,
  person: string,
): Promise<SignOutResult> =>
  unlessAway<SignOutResult, SignOutResult>(
    async () =>
      !id || (await sessions.end(id, person)) ? "signedOut" : "changed",
    "unavailable",
  )
