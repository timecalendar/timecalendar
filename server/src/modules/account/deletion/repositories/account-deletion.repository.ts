import { randomUUID } from "node:crypto"
import { Injectable } from "@nestjs/common"
import { UNFINISHED } from "modules/account/deletion/deletion.constants"
import { lockLogin, type Login } from "modules/account/login-lock"
import { Account } from "modules/account/models/account.entity"
import { ClosedAccount } from "modules/account/models/closed-account.entity"
import {
  DataSource,
  type EntityManager,
  In,
  IsNull,
  LessThanOrEqual,
  Not,
  type SelectQueryBuilder,
} from "typeorm"

/** An account about to be judged, without its content. */
export type AccountLogin = Pick<Account, "id" | "issuer" | "subject">

/** Every row a deletion writes or reads. */
@Injectable()
export class AccountDeletionRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Erases the row of the account, and all its content with it, in one
   * transaction, and remembers it as closed. `mayClose` reads the account
   * again, under the lock. Null: nothing to delete, or `mayClose` refused.
   */
  close(
    login: Login,
    mayClose: (account: Account) => boolean = () => true,
    dates: Partial<Pick<ClosedAccount, "closedAt" | "recordWrittenAt">> = {},
  ): Promise<ClosedAccount | null> {
    return this.dataSource.transaction(async (manager) => {
      await lockLogin(manager, login)
      const account = await manager.findOne(Account, {
        where: { issuer: login.issuer, subject: login.subject },
        lock: { mode: "pessimistic_write" },
      })
      if (!account || !mayClose(account)) return null
      const closed: ClosedAccount = {
        id: account.id,
        issuer: account.issuer,
        subject: account.subject,
        closedAt: new Date(),
        recordWrittenAt: null,
        loginErasedAt: null,
        ...dates,
      }
      await manager.insert(ClosedAccount, closed)
      await manager.delete(Account, { id: account.id })
      return closed
    })
  }

  isClosed(id: string): Promise<boolean> {
    return this.dataSource.manager.existsBy(ClosedAccount, { id })
  }

  findClosed(id: string): Promise<ClosedAccount | null> {
    return this.dataSource.manager.findOneBy(ClosedAccount, { id })
  }

  /** The oldest first. */
  findUnfinished(): Promise<ClosedAccount[]> {
    return this.dataSource.manager.find(ClosedAccount, {
      where: UNFINISHED,
      order: { closedAt: "ASC" },
    })
  }

  async findOldestUnfinishedDate(): Promise<Date | null> {
    const oldest = await this.dataSource.manager.findOne(ClosedAccount, {
      select: { id: true, closedAt: true },
      where: UNFINISHED,
      order: { closedAt: "ASC" },
    })
    return oldest?.closedAt ?? null
  }

  async setRecordWritten(id: string): Promise<void> {
    await this.dataSource.manager.update(
      ClosedAccount,
      { id },
      { recordWrittenAt: new Date() },
    )
  }

  async setLoginErased(id: string): Promise<void> {
    await this.dataSource.manager.update(
      ClosedAccount,
      { id },
      { loginErasedAt: new Date() },
    )
  }

  /** Who the accounts belonged to, when their login was erased before this. */
  async forgetPeople(erasedBefore: Date): Promise<void> {
    await this.dataSource.manager.update(
      ClosedAccount,
      {
        issuer: Not(IsNull()),
        loginErasedAt: LessThanOrEqual(erasedBefore),
      },
      { issuer: null, subject: null },
    )
  }

  /** Never one whose login is still there. */
  async forgetClosed(closedBefore: Date): Promise<void> {
    await this.dataSource.manager.delete(ClosedAccount, {
      issuer: IsNull(),
      closedAt: LessThanOrEqual(closedBefore),
    })
  }

  /** Unused since that day, and the 30 days started before the other one. */
  findExpired(
    unusedSince: Date,
    warnedBefore: Date,
    kept: readonly string[],
  ): Promise<AccountLogin[]> {
    return this.unused(unusedSince, kept)
      .andWhere(`account."unusedWarningSentAt" > account."lastUsedAt"`)
      .andWhere(`account."unusedWarningSentAt" <= :warnedBefore`, {
        warnedBefore,
      })
      .getMany()
  }

  /** Unused since that day, and the 30 days did not start since the last use. */
  findToWarn(
    issuer: string,
    unusedSince: Date,
    kept: readonly string[],
  ): Promise<AccountLogin[]> {
    return this.unused(unusedSince, kept)
      .andWhere("account.issuer = :issuer", { issuer })
      .andWhere(
        `(account."unusedWarningSentAt" IS NULL OR account."unusedWarningSentAt" <= account."lastUsedAt")`,
      )
      .getMany()
  }

  isUnused(id: string, since: Date): Promise<boolean> {
    return this.dataSource.manager.existsBy(Account, {
      id,
      lastUsedAt: LessThanOrEqual(since),
    })
  }

  /**
   * The account of this issuer that was used, or created, last. These accounts
   * and the kept logins are left out. Of several with this date, always the same.
   */
  findLast(
    date: "lastUsedAt" | "createdAt",
    issuer: string,
    except: readonly string[],
    kept: readonly string[],
  ): Promise<AccountLogin | null> {
    return this.dataSource.manager.findOne(Account, {
      select: { id: true, issuer: true, subject: true },
      where: {
        issuer,
        id: Not(In([...except])),
        subject: Not(In([...kept])),
      },
      order: { [date]: "DESC", id: "DESC" },
    })
  }

  /**
   * Starts the 30 days of all of them, or of none. An account that was used in
   * between is left out. Returns how many started.
   */
  async setWarned(
    ids: readonly string[],
    unusedSince: Date,
    now: Date,
  ): Promise<number> {
    const { affected } = await this.dataSource.manager.update(
      Account,
      { id: In([...ids]), lastUsedAt: LessThanOrEqual(unusedSince) },
      { unusedWarningSentAt: now },
    )
    return affected ?? 0
  }

  /** The accounts whose 30 days started. */
  countWarnings(): Promise<number> {
    return this.dataSource.manager.countBy(Account, {
      unusedWarningSentAt: Not(IsNull()),
    })
  }

  /**
   * The 30 days of every account start again, with a new email. After a pause, or
   * after a restore of the database, a warning proves nothing: the student may
   * have come back since, and nothing kept it.
   */
  async forgetWarnings(): Promise<number> {
    const { affected } = await this.dataSource.manager.update(
      Account,
      { unusedWarningSentAt: Not(IsNull()) },
      { unusedWarningSentAt: null },
    )
    return affected ?? 0
  }

  /** The logins of this issuer that have an account, and that had one. */
  async findKnownSubjects(
    issuer: string,
  ): Promise<{ open: string[]; closed: string[] }> {
    const { manager } = this.dataSource
    const select = { subject: true } as const
    const open = await manager.find(Account, { select, where: { issuer } })
    const closed = await manager.find(ClosedAccount, {
      select,
      where: { issuer },
    })
    return {
      open: open.map(({ subject }) => subject),
      closed: closed.flatMap(({ subject }) => subject ?? []),
    }
  }

  /**
   * Runs `erase` while nobody can start or delete an account of this login, and
   * only if it has none and never had one. A token given a minute ago must not
   * start an account whose login is gone: the login is remembered as closed, for
   * a day like any other, under an id that was never an account.
   */
  eraseUnusedLogin(login: Login, erase: () => Promise<void>): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      await lockLogin(manager, login)
      if (await isKnown(manager, login)) return false
      const now = new Date()
      await manager.insert(ClosedAccount, {
        id: randomUUID(),
        issuer: login.issuer,
        subject: login.subject,
        closedAt: now,
        recordWrittenAt: now,
        loginErasedAt: now,
      })
      await erase()
      return true
    })
  }

  findAllAccounts(): Promise<(AccountLogin & Pick<Account, "createdAt">)[]> {
    return this.dataSource.manager.find(Account, {
      select: { id: true, issuer: true, subject: true, createdAt: true },
    })
  }

  async findAllClosedIds(): Promise<string[]> {
    const rows = await this.dataSource.manager.find(ClosedAccount, {
      select: { id: true },
    })
    return rows.map(({ id }) => id)
  }

  /** From its record alone: there is nobody left to erase or to forget. */
  async rememberClosed(id: string, closedAt: Date): Promise<void> {
    const now = new Date()
    await this.dataSource.manager
      .createQueryBuilder()
      .insert()
      .into(ClosedAccount)
      .values({ id, closedAt, recordWrittenAt: now, loginErasedAt: now })
      .orIgnore()
      .execute()
  }

  private unused(
    since: Date,
    kept: readonly string[],
  ): SelectQueryBuilder<Account> {
    return this.dataSource.manager
      .createQueryBuilder(Account, "account")
      .select(["account.id", "account.issuer", "account.subject"])
      .where(`account."lastUsedAt" <= :since`, { since })
      .andWhere("NOT (account.subject = ANY(:kept))", { kept })
      .orderBy("account.lastUsedAt", "ASC")
  }
}

const isKnown = async (
  manager: EntityManager,
  { issuer, subject }: Login,
): Promise<boolean> =>
  (await manager.existsBy(Account, { issuer, subject })) ||
  (await manager.existsBy(ClosedAccount, { issuer, subject }))
