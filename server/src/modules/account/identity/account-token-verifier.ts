import { Injectable } from "@nestjs/common"
import type { AccountIdentity } from "modules/account/identity/account-identity"

/** Checks the access token of a request. */
export abstract class AccountTokenVerifier {
  /** Null when the token is refused, for any reason. */
  abstract verify(token: string): Promise<AccountIdentity | null>
}

/** Stands here until T16 writes the real check: nobody is accepted. */
@Injectable()
export class RefuseEveryToken extends AccountTokenVerifier {
  verify(): Promise<null> {
    return Promise.resolve(null)
  }
}
