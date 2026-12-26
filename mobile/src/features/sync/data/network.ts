import {
  ERROR_STATUS,
  type ErrorCode,
  type NetworkAnswer,
  type SyncNetwork,
} from "@timecalendar/client-core/sync"

import {
  accountControllerGetAccount,
  accountControllerStartAccount,
  calendarMatchesControllerMatchCalendars,
} from "@/api/generated/accounts/accounts"
import { syncControllerSync } from "@/api/generated/sync/sync"
import type { SyncRequest as SyncRequestBody } from "@/api/generated/timeCalendar.schemas"
import { ApiError } from "@/api/mutator"

/**
 * `withAccessToken` of the session of this phone: it refreshes the token once after
 * a 401. `none` and `later` say that there is no token now.
 */
export type WithAccessToken = <T>(
  call: (token: string) => Promise<T>,
) => Promise<
  | { readonly status: "answered"; readonly value: T }
  | { readonly status: "none" }
  | { readonly status: "later" }
>

type Shape = Readonly<Record<string, unknown>>

/** Calls our server with the token of the session. Never throws. */
export type AskServer = <T>(
  call: (options: RequestInit) => Promise<unknown>,
  isAnswer: (value: Shape) => boolean,
) => Promise<NetworkAnswer<T>>

type Connection = {
  readonly withAccessToken: WithAccessToken
  readonly isOnline: () => boolean
}

const isObject = (value: unknown): value is Shape =>
  typeof value === "object" && value !== null

function readError(error: unknown): NetworkAnswer<never> | null {
  if (!(error instanceof ApiError) || !isObject(error.body)) return null
  const { code } = error.body
  // A proxy can answer 429 or 503 too: only the code says that we did.
  const isOurs =
    typeof code === "string" &&
    Object.hasOwn(ERROR_STATUS, code) &&
    ERROR_STATUS[code as ErrorCode] === error.status
  return isOurs
    ? {
        status: "error",
        code: code as ErrorCode,
        retryAfter: error.retryAfter,
      }
    : null
}

const isSyncAnswer = ({ epoch, restart, results, records, position }: Shape) =>
  typeof epoch === "string" &&
  typeof restart === "boolean" &&
  typeof position === "number" &&
  Array.isArray(results) &&
  Array.isArray(records)

const isAccountAnswer = ({ person, status, account }: Shape) =>
  typeof person === "string" &&
  (status === "open"
    ? isObject(account) && typeof account.id === "string"
    : status === "none" || status === "closed")

const isMatchesAnswer = ({ matches }: Shape) => Array.isArray(matches)

/**
 * An answer that is not ours (the page of a hotel Wi-Fi, a proxy, a server that is
 * down) is "try later", whatever its status.
 */
export const createAskServer =
  ({ withAccessToken, isOnline }: Connection): AskServer =>
  async (call, isAnswer) => {
    try {
      const result = await withAccessToken((token) =>
        call({ headers: { Authorization: `Bearer ${token}` } }),
      )
      if (
        result.status === "answered" &&
        isObject(result.value) &&
        isAnswer(result.value)
      )
        return { status: "ok", answer: result.value as never }
    } catch (error) {
      const answer = readError(error)
      if (answer) return answer
    }
    return { status: "none", isOffline: !isOnline() }
  }

/** The calls of the sync engine, through the generated client. */
export function createSyncNetwork(connection: Connection): SyncNetwork {
  const ask = createAskServer(connection)
  return {
    sync: (request) =>
      ask(
        (options) =>
          syncControllerSync(request as unknown as SyncRequestBody, options),
        isSyncAnswer,
      ),
    readAccount: () => ask(accountControllerGetAccount, isAccountAnswer),
    startAccount: ({ person }) =>
      ask(
        (options) => accountControllerStartAccount({ person }, options),
        isAccountAnswer,
      ),
    matchCalendars: ({ account, tokens }) =>
      ask(
        (options) =>
          calendarMatchesControllerMatchCalendars(
            { account, tokens: [...tokens] },
            options,
          ),
        isMatchesAnswer,
      ),
  }
}
