import { AccountsApi, SyncApi } from "@timecalendar/api-client"
import { isAxiosError, type AxiosResponse } from "axios"
import {
  ERROR_STATUS,
  type ErrorCode,
  type NetworkAnswer,
} from "@timecalendar/client-core/sync"
import { createApiInstance } from "../api"
import { UnavailableError } from "./unavailable"
import type { Session } from "./sessionStore.server"
import type { WebSessions } from "./webSessions.server"

const isOurCode = (code: unknown): code is ErrorCode =>
  typeof code === "string" && Object.hasOwn(ERROR_STATUS, code)

/** An axios error holds the token of its request: none leaves this file. */
const toAnswer = (error: unknown): NetworkAnswer<never> => {
  const response = isAxiosError(error) ? error.response : undefined
  const code = (response?.data as { code?: unknown } | undefined)?.code
  if (!isOurCode(code)) return { status: "none", isOffline: false }
  const retryAfter = Number(response?.headers["retry-after"])
  return { status: "error", code, retryAfter: retryAfter || null }
}

export type AccountCall<T> = (
  accounts: AccountsApi,
  sync: SyncApi,
) => Promise<AxiosResponse<T>>

/**
 * Calls an account route for the student of this session: adds the access
 * token, and renews it once when the server refuses it. `null` when the session
 * is over. It fails only with `UnavailableError`.
 */
export async function callAccountApi<T>(
  sessions: WebSessions,
  id: string,
  call: AccountCall<T>,
  session?: Session,
): Promise<NetworkAnswer<T> | null> {
  const tryWith = (token: string) => {
    const headers = { Authorization: `Bearer ${token}` }
    return call(
      createApiInstance(AccountsApi, headers),
      createApiInstance(SyncApi, headers),
    ).then(
      ({ data }): NetworkAnswer<T> => ({ status: "ok", answer: data }),
      toAnswer,
    )
  }

  const token = await sessions.accessToken(id, undefined, session)
  if (!token) return null
  const answer = await tryWith(token)
  if (answer.status !== "error" || answer.code !== "UNAUTHENTICATED")
    return answer
  const renewed = await sessions.accessToken(id, token)
  return renewed ? tryWith(renewed) : null
}

/** Runs `work`, or gives `otherwise` when Redis or the login server is away. */
export const unlessAway = <T, O>(work: () => Promise<T>, otherwise: O) =>
  work().catch((error: unknown): O => {
    if (error instanceof UnavailableError) return otherwise
    throw error
  })
