import "@/lib/zod-setup"
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start"
import { getRequest, setResponseHeader } from "@tanstack/react-start/server"
import type {
  AccountAnswer,
  CalendarMatchesAnswer,
  NetworkAnswer,
  SignOutOthersAnswer,
  SyncAnswer,
  SyncRequest,
} from "@timecalendar/client-core/sync"
import type { SyncRequest as SyncBody } from "@timecalendar/api-client"
import { z } from "zod"
import type { AccountCall } from "@/lib/session/accountApi.server"
import { readLeftSession, readSessionId } from "@/lib/session/cookies.server"
import { NO_STORE } from "@/lib/session/noStore"
import { getSessionServices } from "@/lib/session/services.server"
import { deleteAccount } from "../../account-deletion/data/accountDeletion.server"
import type { DeletionResult } from "../../account-deletion/types/deletion"
import {
  ACCOUNT_TIMEOUT,
  askAccount,
  endSession,
  readIsOffered,
  readSession,
  type SessionAnswer,
  type Shape,
  wasAccountDeleted,
} from "./account.server"

// What the page of the calendar can ask of the web server. src/start.ts refuses
// these calls from another site. None of them clears the cookies: an answer can
// come after the next student signed in to this browser.

const person = z.string().regex(/^[0-9a-f]{32}$/)
const whoSchema = z.object({ person })
const accountSchema = whoSchema.extend({ account: z.uuid() })
const matchSchema = accountSchema.extend({ tokens: z.array(z.string()) })
const syncSchema = whoSchema.extend({
  // Our API reads it, and says what is wrong.
  request: z.custom<SyncRequest>(
    (value) => typeof value === "object" && value !== null,
  ),
})

const openRequest = createServerOnlyFn(() => {
  for (const [name, value] of Object.entries(NO_STORE))
    setResponseHeader(name, value)
  const request = getRequest()
  return {
    sessions: getSessionServices()?.sessions,
    id: readSessionId(request),
    leftId: readLeftSession(request),
  }
})

const ask = createServerOnlyFn(
  async <T>(
    who: string,
    isAnswer: (value: Shape) => boolean,
    call: AccountCall<unknown>,
  ): Promise<NetworkAnswer<T>> => {
    const { sessions, id } = openRequest()
    return sessions
      ? askAccount(sessions, id, who, isAnswer, call)
      : { status: "none", isOffline: false }
  },
)

const timeout = { timeout: ACCOUNT_TIMEOUT }

const isAccountAnswer = ({ person: who, status, account }: Shape) =>
  typeof who === "string" &&
  (status === "open"
    ? typeof account === "object" && account !== null
    : status === "none" || status === "closed")

export type AccountOffer = { isOffered: boolean; session: SessionAnswer }

export const readAccountOffer = createServerFn({ method: "GET" }).handler(
  async (): Promise<AccountOffer> => {
    const { sessions, id } = openRequest()
    if (!sessions) return { isOffered: false, session: { status: "unknown" } }
    const [isOffered, session] = await Promise.all([
      readIsOffered(),
      readSession(sessions, id),
    ])
    return { isOffered, session }
  },
)

export const syncFn = createServerFn({ method: "POST" })
  .validator(syncSchema)
  .handler(({ data }) =>
    ask<SyncAnswer>(
      data.person,
      ({ epoch, restart, position, results, records }) =>
        typeof epoch === "string" &&
        typeof restart === "boolean" &&
        typeof position === "number" &&
        Array.isArray(results) &&
        Array.isArray(records),
      (_, sync) =>
        sync.sync(data.request as unknown as SyncBody, undefined, timeout),
    ),
  )

// Not a GET: the address of a request can end in a log, and names nobody.
export const readAccountFn = createServerFn({ method: "POST" })
  .validator(whoSchema)
  .handler(({ data }) =>
    ask<AccountAnswer>(data.person, isAccountAnswer, (accounts) =>
      accounts.getAccount(timeout),
    ),
  )

export const startAccountFn = createServerFn({ method: "POST" })
  .validator(whoSchema)
  .handler(({ data }) =>
    ask<AccountAnswer>(data.person, isAccountAnswer, (accounts) =>
      accounts.startAccount({ person: data.person }, timeout),
    ),
  )

export const matchCalendarsFn = createServerFn({ method: "POST" })
  .validator(matchSchema)
  .handler(({ data: { person: who, account, tokens } }) =>
    ask<CalendarMatchesAnswer>(
      who,
      ({ matches }) => Array.isArray(matches),
      (accounts) => accounts.matchCalendars({ account, tokens }, timeout),
    ),
  )

export const signOutOthersFn = createServerFn({ method: "POST" })
  .validator(accountSchema)
  .handler(({ data: { person: who, account } }) =>
    ask<SignOutOthersAnswer>(
      who,
      ({ currentSessionKept }) => currentSessionKept === true,
      (accounts) => accounts.signOutOthers({ account }, timeout),
    ),
  )

/** With the confirmation of Apple when the student went there. */
export const deleteMyAccountFn = createServerFn({ method: "POST" })
  .validator(accountSchema)
  .handler(async ({ data }): Promise<DeletionResult> => {
    const { sessions, id } = openRequest()
    return sessions
      ? deleteAccount(sessions, id, { ...data, withApple: true })
      : { status: "notOffered" }
  })

/** For a browser whose session is over: it still holds what was deleted. */
export const wasAccountDeletedFn = createServerFn({ method: "POST" })
  .validator(z.object({ account: z.uuid() }))
  .handler(async ({ data }): Promise<{ isDeleted: boolean }> => ({
    isDeleted: await wasAccountDeleted(data.account),
  }))

/**
 * Ends the session of `person`. The page took away the cookie that it can read,
 * so the session usually comes as one that the browser left.
 */
export const endSessionFn = createServerFn({ method: "POST" })
  .validator(whoSchema)
  .handler(async ({ data }): Promise<{ isEnded: boolean }> => {
    const { sessions, id, leftId } = openRequest()
    return {
      isEnded: sessions
        ? await endSession(sessions, leftId ?? id, data.person)
        : true,
    }
  })
