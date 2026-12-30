import { Injectable } from "@nestjs/common"
import { AccountException } from "modules/account/errors/account.exception"
import type { AccountIdentity } from "modules/account/identity/account-identity"
import type { Account } from "modules/account/models/account.entity"
import type { AccountState } from "modules/account/models/account-state.model"
import { getPerson } from "modules/account/person"
import {
  AccountRepository,
  type FoundAccount,
} from "modules/account/repositories/account.repository"
import { AccountSwitches } from "modules/client-configuration/services/account-switches.service"

@Injectable()
export class AccountService {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly switches: AccountSwitches,
  ) {}

  /** The account of this person, whatever a request names. */
  find(identity: AccountIdentity): Promise<FoundAccount> {
    return this.accounts.find(identity)
  }

  /** The account that a request names, when it is the one of this person. */
  async findNamed(identity: AccountIdentity, named: string): Promise<Account> {
    const found = await this.accounts.find(identity)
    if (found.status === "open" && found.account.id === named)
      return found.account
    throw new AccountException(await this.accounts.whyRefused(identity, named))
  }

  /**
   * Never creates anything. Ignores a pause and a block by support: a student
   * who leaves reads here which account they delete.
   */
  async getState(identity: AccountIdentity): Promise<AccountState> {
    const person = getPerson(identity)
    const found = await this.accounts.find(identity)
    if (found.status !== "open")
      return { status: found.status, account: null, person }
    return this.use(found.account, person)
  }

  /** `person` is the one the student confirmed on the screen. */
  async start(
    identity: AccountIdentity,
    person: string,
  ): Promise<AccountState> {
    if (person !== getPerson(identity))
      throw new AccountException("OTHER_ACCOUNT")
    const account = await this.accounts.start(
      identity,
      await this.switches.areNewAccountsOn(),
    )
    // Blocked by support: the person sees a pause.
    if (account.blockedAt) throw new AccountException("SYNC_PAUSED")
    return this.use(account, person)
  }

  private async use(account: Account, person: string): Promise<AccountState> {
    await this.accounts.markUsed(account.id, account.lastUsedAt)
    return {
      status: "open",
      account: { id: account.id, createdAt: account.createdAt.toISOString() },
      person,
    }
  }
}
