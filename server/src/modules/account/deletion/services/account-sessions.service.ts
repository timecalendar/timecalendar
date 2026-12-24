import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common"
import {
  LoginAdmin,
  LoginGone,
} from "modules/account/deletion/outside/login-admin"
import { describeSafely } from "modules/account/deletion/outside/outside-error"
import { AccountException } from "modules/account/errors/account.exception"
import type { AccountIdentity } from "modules/account/identity/account-identity"

@Injectable()
export class AccountSessionsService {
  private readonly logger = new Logger(AccountSessionsService.name)

  constructor(private readonly logins: LoginAdmin) {}

  /** Ends every session of the person but the one of this request. */
  async signOutOthers({
    issuer,
    subject,
    sessionId,
  }: AccountIdentity): Promise<void> {
    if (this.logins.issuer !== issuer) throw new AccountException("NOT_OFFERED")
    // Without its name, the session of this request would end with the others.
    if (!sessionId) {
      this.logger.error("A token names no session: nothing was ended")
      throw new ServiceUnavailableException("The session is not named")
    }
    try {
      await this.logins.endOtherSessions(subject, sessionId)
    } catch (error) {
      // The login was erased since the token was given.
      if (error instanceof LoginGone)
        throw new AccountException("UNAUTHENTICATED")
      this.logger.warn(`Sessions were not all ended: ${describeSafely(error)}`)
      // Without a code: the device tries again, and what is left ends then.
      throw new ServiceUnavailableException("The login server does not answer")
    }
  }
}
