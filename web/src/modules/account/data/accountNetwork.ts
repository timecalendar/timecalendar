import type {
  AccountAnswer,
  NetworkAnswer,
  SyncNetwork,
} from "@timecalendar/client-core/sync"
import {
  matchCalendarsFn,
  readAccountFn,
  signOutOthersFn,
  startAccountFn,
  syncFn,
} from "./accountServerFns"

// The requests about the account, through the web server. They never throw, as
// the engine asks: without an answer of ours, it tries later.

/** Longer than the web server waits for our API. */
const PATIENCE_MS = 30_000

const isAnswer = (value: unknown): value is NetworkAnswer<unknown> =>
  typeof value === "object" &&
  value !== null &&
  "status" in value &&
  (value.status === "ok" || value.status === "error" || value.status === "none")

/**
 * One route. After "too many requests" it asks nothing until the time that our
 * server gave, also when a button asks before the engine does.
 */
function careful<Request, Answer>(
  call: (request: Request, signal: AbortSignal) => Promise<unknown>,
) {
  let silentUntil = 0
  return async (request: Request): Promise<NetworkAnswer<Answer>> => {
    const wait = silentUntil - performance.now()
    if (wait > 0)
      return {
        status: "error",
        code: "TOO_MANY_REQUESTS",
        retryAfter: Math.ceil(wait / 1000),
      }
    try {
      const answer = await call(request, AbortSignal.timeout(PATIENCE_MS))
      if (isAnswer(answer)) {
        if (answer.status === "error" && answer.code === "TOO_MANY_REQUESTS")
          silentUntil = performance.now() + (answer.retryAfter ?? 0) * 1000
        return answer as NetworkAnswer<Answer>
      }
    } catch {
      // No network, a server that is down, or a page of somebody else.
    }
    return { status: "none", isOffline: !navigator.onLine }
  }
}

/** The requests for `person`: the web server refuses them for anybody else. */
export function createNetwork(person: string): SyncNetwork {
  const readAccount = careful<undefined, AccountAnswer>((_, signal) =>
    readAccountFn({ data: { person }, signal }),
  )
  return {
    sync: careful((request, signal) =>
      syncFn({ data: { person, request }, signal }),
    ),
    readAccount: () => readAccount(undefined),
    startAccount: careful((data, signal) => startAccountFn({ data, signal })),
    matchCalendars: careful(({ account, tokens }, signal) =>
      matchCalendarsFn({
        data: { person, account, tokens: [...tokens] },
        signal,
      }),
    ),
  }
}

export const createSignOutOthers = (person: string) =>
  careful<string, unknown>((account, signal) =>
    signOutOthersFn({ data: { person, account }, signal }),
  )
