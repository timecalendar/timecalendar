import { onlineManager } from "@tanstack/react-query"
import type {
  DeleteAccountAnswer,
  NetworkAnswer,
  SignOutOthersAnswer,
} from "@timecalendar/client-core/sync"

import {
  accountDeletionControllerDeleteAccount,
  accountSessionsControllerSignOutOthers,
} from "@/api/generated/accounts/accounts"
import { syncStorage } from "@/db"
import type { PhoneSession } from "@/features/account/data/session"
import { createAskServer } from "@/features/sync/data/network"

import type { AccountServer } from "./account-server"

const NOT_STARTED = {
  status: "error",
  code: "ACCOUNT_NOT_STARTED",
  retryAfter: null,
} as const

/** Asking again cannot help: the student has to sign in. */
const SIGN_IN_FIRST = { ...NOT_STARTED, code: "UNAUTHENTICATED" } as const

/** Any status that says how Apple went, also one of a later version. */
const isDeletion = ({ apple }: Readonly<Record<string, unknown>>) =>
  typeof apple === "string"

const isSignOut = ({ currentSessionKept }: Readonly<Record<string, unknown>>) =>
  currentSessionKept === true

/**
 * What leaving asks of our server. Each request names an account, so that a session of
 * somebody else can never end it.
 */
export function createServerCalls(
  session: Pick<PhoneSession, "withAccessToken" | "getState">,
): Pick<AccountServer, "deleteAccount" | "signOutOthers"> {
  const ask = createAskServer({
    withAccessToken: session.withAccessToken,
    isOnline: () => onlineManager.isOnline(),
  })

  async function askSignedIn<T>(
    ...asked: Parameters<typeof ask<T>>
  ): Promise<NetworkAnswer<T>> {
    const answer = await ask<T>(...asked)
    // Also when the login server ended the session during this call.
    return answer.status === "none" && session.getState().status !== "signedIn"
      ? SIGN_IN_FIRST
      : answer
  }

  return {
    deleteAccount: (request) =>
      askSignedIn<DeleteAccountAnswer>(
        (options) => accountDeletionControllerDeleteAccount(request, options),
        isDeletion,
      ),
    signOutOthers: async () => {
      const { memory } = await syncStorage.read([])
      if (memory?.status !== "on") return NOT_STARTED
      const { account } = memory
      return askSignedIn<SignOutOthersAnswer>(
        (options) =>
          accountSessionsControllerSignOutOthers({ account }, options),
        isSignOut,
      )
    },
  }
}
