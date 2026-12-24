import { Injectable } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { whyRefused } from "modules/account/access/why-refused"
import { AccountException } from "modules/account/errors/account.exception"
import { lockLogin, type Login } from "modules/account/login-lock"
import { Account } from "modules/account/models/account.entity"
import { ClosedAccount } from "modules/account/models/closed-account.entity"
import { type EntityManager, Repository } from "typeorm"

export type FoundAccount =
  | { status: "none" }
  | { status: "open"; account: Account }
  | { status: "closed" }

@Injectable()
export class AccountRepository {
  constructor(
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
  ) {}

  find(login: Login): Promise<FoundAccount> {
    return findIn(this.accounts.manager, login)
  }

  whyRefused(login: Login, named: string) {
    return whyRefused(this.accounts.manager, login, named)
  }

  /**
   * Gives the account of this login, and creates it when it has none and
   * `mayCreate` allows it. Two calls at once give the same account.
   */
  start(login: Login, mayCreate: boolean): Promise<Account> {
    return this.accounts.manager.transaction(async (manager) => {
      await lockLogin(manager, login)
      const before = await findIn(manager, login)
      if (before.status === "open") return before.account
      if (before.status === "none") {
        if (!mayCreate) throw new AccountException("NEW_ACCOUNTS_PAUSED")
        await manager
          .createQueryBuilder()
          .insert()
          .into(Account)
          .values({ issuer: login.issuer, subject: login.subject })
          .orIgnore()
          .execute()
      }
      // Again after inserting: a deletion wins, whatever it waited for. The
      // exception takes the new row back.
      const after = await findIn(manager, login)
      if (after.status !== "open") throw new AccountException("ACCOUNT_DELETED")
      return after.account
    })
  }

  /**
   * Moves the date of last use, at most once a day. It takes no lock otherwise.
   * An account that was warned is 23 months old, so its first use counts, and
   * takes the warning back.
   */
  async markUsed(id: string): Promise<void> {
    await this.accounts
      .createQueryBuilder()
      .update()
      .set({ lastUsedAt: () => "now()", unusedWarningSentAt: null })
      .where({ id })
      .andWhere(`"lastUsedAt" < now() - interval '1 day'`)
      .execute()
  }
}

/**
 * `account` first, then `closed_account`: a deletion fills the second when it
 * empties the first, so one that ends in between is still seen.
 */
const findIn = async (
  manager: EntityManager,
  { issuer, subject }: Login,
): Promise<FoundAccount> => {
  const account = await manager.findOneBy(Account, { issuer, subject })
  if (await manager.existsBy(ClosedAccount, { issuer, subject }))
    return { status: "closed" }
  return account ? { status: "open", account } : { status: "none" }
}
