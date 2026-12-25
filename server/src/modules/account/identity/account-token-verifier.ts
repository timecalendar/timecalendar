import type { AccountIdentity } from "modules/account/identity/account-identity"

/** Checks the access token of a request. */
export abstract class AccountTokenVerifier {
  /**
   * Null when the token is refused, for any reason. When the login server does
   * not answer, it throws a 503 without a code of ours: the device keeps its
   * session and tries later.
   */
  abstract verify(token: string): Promise<AccountIdentity | null>
}
