import { AccountsApi, ClientConfigurationApi } from "@timecalendar/api-client"
import type {
  ClientConfiguration,
  NetworkAnswer,
  SignInIdentity,
} from "@timecalendar/client-core/sync"
import {
  getOffer,
  keepConfiguration,
} from "@timecalendar/client-core/sync/configuration"
import { createApiInstance } from "@/lib/api"
import {
  type AccountCall,
  callAccountApi,
  unlessAway,
} from "@/lib/session/accountApi.server"
import {
  appleConfirmation,
  identityOf,
  type WebSessions,
} from "@/lib/session/webSessions.server"

// What the page asks of the session and of the account routes, on the web
// server. `id` is the id of the session, from the cookie. `person` is who the
// page shows: a tab that stayed open never acts for the next student.

/** Longer than the usual ten seconds: a first download is large. */
export const ACCOUNT_TIMEOUT = 20_000

export type Shape = Readonly<Record<string, unknown>>

const LATER = { status: "none", isOffline: false } as const
const refused = (code: "UNAUTHENTICATED" | "OTHER_ACCOUNT") =>
  ({ status: "error", code, retryAfter: null }) as const

let configuration: ClientConfiguration | null = null

/** Whether the website offers to sign in. An answer that is lost changes nothing. */
export async function readIsOffered(): Promise<boolean> {
  const answer = await createApiInstance(ClientConfigurationApi)
    .getClientConfiguration()
    .then(
      ({ data }) => data,
      () => null,
    )
  configuration = keepConfiguration(configuration, answer)
  return getOffer(configuration, { platform: "web" }).signIn
}

export type SessionAnswer =
  | {
      status: "signedIn"
      identity: SignInIdentity
      /** The step with Apple before a deletion is done. */
      isAppleConfirmed: boolean
    }
  | { status: "signedOut" }
  /** Our server cannot tell now. */
  | { status: "unknown" }

export const readSession = (
  sessions: WebSessions,
  id: string | null,
): Promise<SessionAnswer> =>
  unlessAway<SessionAnswer, SessionAnswer>(
    async () => {
      const session = id && (await sessions.read(id))
      if (!session) return { status: "signedOut" }
      return {
        status: "signedIn",
        identity: identityOf(session),
        isAppleConfirmed: appleConfirmation(session, Date.now()) !== null,
      }
    },
    { status: "unknown" },
  )

/**
 * Asks our API for `person`. Something in between, such as a proxy, can answer
 * 200 with a page of its own: only what `isAnswer` knows is an answer.
 */
export const askAccount = <T>(
  sessions: WebSessions,
  id: string | null,
  person: string,
  isAnswer: (value: Shape) => boolean,
  call: AccountCall<unknown>,
): Promise<NetworkAnswer<T>> =>
  unlessAway<NetworkAnswer<T>, NetworkAnswer<T>>(async () => {
    const session = id && (await sessions.read(id))
    if (!session) return refused("UNAUTHENTICATED")
    if (session.person !== person) return refused("OTHER_ACCOUNT")
    const answer = await callAccountApi(sessions, id, call)
    // The login server ended the session.
    if (!answer) return refused("UNAUTHENTICATED")
    if (answer.status !== "ok")
      // A token renewed a moment ago: the session itself is not over.
      return answer.status === "error" && answer.code === "UNAUTHENTICATED"
        ? LATER
        : answer
    const value = answer.answer
    return typeof value === "object" && value !== null && isAnswer({ ...value })
      ? { status: "ok", answer: value as T }
      : LATER
  }, LATER)

/** False when nobody can tell whether the session is over. */
export const endSession = (
  sessions: WebSessions,
  id: string | null,
  person: string,
): Promise<boolean> =>
  unlessAway(async () => {
    if (id) await sessions.end(id, person)
    return true
  }, false)

/** False also when our API does not answer: the page asks again. */
export const wasAccountDeleted = (account: string): Promise<boolean> =>
  createApiInstance(AccountsApi)
    .wasAccountDeleted(account, { timeout: ACCOUNT_TIMEOUT })
    .then(
      ({ data }) => data.closed === true,
      () => false,
    )
