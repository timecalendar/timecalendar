import type {
  DeleteAccountAnswer,
  DeleteAccountRequest,
  NetworkAnswer,
  SignOutOthersAnswer,
} from "@timecalendar/client-core/sync"
import { createContext, useContext } from "react"

export type AppleConfirmation =
  | { readonly status: "confirmed"; readonly token: string }
  /** The student closed Apple's page, or Apple said no. */
  | { readonly status: "refused" }
  /** No network, or Apple does not answer. */
  | { readonly status: "failed" }

/** What leaving asks of the network, apart from the sync itself. It never throws. */
export type AccountServer = {
  /** The second sign-in with Apple. It does not touch the session. Filled by T25. */
  readonly confirmWithApple: () => Promise<AppleConfirmation>
  /**
   * `DELETE /v1/account`. It sends the `account` of the request, and no other: the answer
   * is applied to that one. Filled by T56.
   */
  readonly deleteAccount: (
    request: DeleteAccountRequest,
  ) => Promise<NetworkAnswer<DeleteAccountAnswer>>
  /** `POST /v1/account/sign-out-others`. Filled by T56. */
  readonly signOutOthers: () => Promise<NetworkAnswer<SignOutOthersAnswer>>
}

const NOT_OFFERED = {
  status: "error",
  code: "NOT_OFFERED",
  retryAfter: null,
} as const

const NOT_CONNECTED: AccountServer = {
  confirmWithApple: () => Promise.resolve({ status: "failed" }),
  deleteAccount: () => Promise.resolve(NOT_OFFERED),
  signOutOthers: () => Promise.resolve(NOT_OFFERED),
}

const AccountServerContext = createContext(NOT_CONNECTED)

export const AccountServerProvider = AccountServerContext.Provider
export const useAccountServer = () => useContext(AccountServerContext)
