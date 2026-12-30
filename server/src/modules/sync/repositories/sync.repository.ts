import { Injectable } from "@nestjs/common"
import { InjectDataSource } from "@nestjs/typeorm"
import { Account } from "modules/account/models/account.entity"
import type { Login } from "modules/account/login-lock"
import type { ItemName, SyncItem } from "modules/sync/engine/sync-item"
import { SyncAccepted } from "modules/sync/models/sync-accepted.entity"
import { DataSource, type EntityManager, LessThanOrEqual } from "typeorm"

const DAY = 24 * 60 * 60 * 1000

/** Rows in one query. A page holds ~1,500–2,000 typical records. */
const READ_BATCH = 2_000
const WRITE_BATCH = 500

const COLUMNS = `"kind", "recordId", "version", "fields", "fieldVersions",
  "deletedAt", "mergedInto", "discarded"`

type Row = Omit<SyncItem, "version"> & { version: string }

/** The same item, with the counter as a number: Postgres returns it as text. */
const toItem = (row: Row): SyncItem => ({
  ...row,
  version: Number(row.version),
})

export type AcceptedChange = Pick<
  SyncAccepted,
  "changeId" | "result" | "kind" | "recordId" | "written"
>

/**
 * Every query of a sync. Each one names the account of the token, never the one
 * of the request.
 */
@Injectable()
export class SyncRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** For a query outside a transaction. */
  get manager(): EntityManager {
    return this.dataSource.manager
  }

  /** Each query sees what was committed while the lock was awaited. */
  inTransaction<T>(run: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.dataSource.transaction("READ COMMITTED", run)
  }

  /**
   * Consistent snapshot without acquiring row locks, so parallel downloads on
   * the same account never serialize behind `SELECT ... FOR UPDATE`.
   */
  async inReadOnlyTransaction<T>(
    run: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    const runner = this.dataSource.createQueryRunner()
    let started = false
    try {
      await runner.connect()
      await runner.query(
        "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY",
      )
      started = true
      const result = await run(runner.manager)
      await runner.query("COMMIT")
      started = false
      return result
    } catch (error) {
      if (started) {
        await runner.query("ROLLBACK").catch(() => undefined)
      }
      throw error
    } finally {
      await runner.release()
    }
  }

  findAccount(manager: EntityManager, { issuer, subject }: Login) {
    return manager.findOneBy(Account, { issuer, subject })
  }

  /** Waits for the sync, the deletion or the job that holds the account. */
  lockAccount(manager: EntityManager, id: string, login?: Login) {
    return manager.findOne(Account, {
      where: login
        ? { id, issuer: login.issuer, subject: login.subject }
        : { id },
      lock: { mode: "pessimistic_write" },
    })
  }

  needsMarkUsed(account: Pick<Account, "lastUsedAt">, now: Date): boolean {
    return account.lastUsedAt.getTime() <= now.getTime() - DAY
  }

  /**
   * Writes at most once a day, and otherwise takes no lock. It takes back the
   * warning of an unused account, as `AccountRepository.markUsed` does.
   */
  async markUsed(manager: EntityManager, account: Account, now: Date) {
    if (!this.needsMarkUsed(account, now)) return
    const aDayAgo = new Date(now.getTime() - DAY)
    await manager.update(
      Account,
      { id: account.id, lastUsedAt: LessThanOrEqual(aDayAgo) },
      { lastUsedAt: now, unusedWarningSentAt: null },
    )
  }

  async loadItems(
    manager: EntityManager,
    accountId: string,
    names: ItemName[],
  ): Promise<SyncItem[]> {
    if (names.length === 0) return []
    const rows: Row[] = await manager.query(
      `SELECT ${COLUMNS} FROM "sync_record"
       WHERE "accountId" = $1 AND ("kind", "recordId") IN
         (SELECT * FROM unnest($2::text[], $3::text[]))`,
      [
        accountId,
        names.map(({ kind }) => kind),
        names.map(({ recordId }) => recordId),
      ],
    )
    return rows.map(toItem)
  }

  /** `condition` uses $2 and following. */
  async loadItemsWhere(
    manager: EntityManager,
    accountId: string,
    condition: string,
    parameters: unknown[],
  ): Promise<SyncItem[]> {
    const rows: Row[] = await manager.query(
      `SELECT ${COLUMNS} FROM "sync_record"
       WHERE "accountId" = $1 AND (${condition})`,
      [accountId, ...parameters],
    )
    return rows.map(toItem)
  }

  /** The items above a version, the lowest first, in batches. */
  async *itemsAbove(
    manager: EntityManager,
    accountId: string,
    position: number,
  ): AsyncGenerator<SyncItem> {
    let last = position
    while (true) {
      const rows: Row[] = await manager.query(
        `SELECT ${COLUMNS} FROM "sync_record"
         WHERE "accountId" = $1 AND "version" > $2
         ORDER BY "version" LIMIT ${READ_BATCH}`,
        [accountId, last],
      )
      for (const row of rows) yield toItem(row)
      if (rows.length < READ_BATCH) return
      last = Number(rows[rows.length - 1].version)
    }
  }

  async loadAccepted(
    manager: EntityManager,
    accountId: string,
    ids: string[],
  ): Promise<AcceptedChange[]> {
    if (ids.length === 0) return []
    return manager.query(
      `SELECT "changeId", "result", "kind", "recordId", "written"
       FROM "sync_accepted"
       WHERE "accountId" = $1 AND "changeId" = ANY($2::text[])`,
      [accountId, ids],
    )
  }

  async saveItems(
    manager: EntityManager,
    accountId: string,
    items: readonly SyncItem[],
  ) {
    for (let start = 0; start < items.length; start += WRITE_BATCH)
      await manager.query(
        `INSERT INTO "sync_record" ("accountId", ${COLUMNS})
         SELECT $1, ${COLUMNS} FROM jsonb_to_recordset($2::jsonb) AS item(
           "kind" text, "recordId" text, "version" bigint, "fields" jsonb,
           "fieldVersions" jsonb, "deletedAt" timestamptz, "mergedInto" text,
           "discarded" jsonb)
         ON CONFLICT ("accountId", "kind", "recordId") DO UPDATE SET
           "version" = excluded."version",
           "fields" = excluded."fields",
           "fieldVersions" = excluded."fieldVersions",
           "deletedAt" = excluded."deletedAt",
           "mergedInto" = excluded."mergedInto",
           "discarded" = excluded."discarded"`,
        [accountId, JSON.stringify(items.slice(start, start + WRITE_BATCH))],
      )
  }

  async saveAccepted(
    manager: EntityManager,
    accountId: string,
    accepted: readonly AcceptedChange[],
    now: Date,
  ) {
    if (accepted.length === 0) return
    await manager.query(
      `INSERT INTO "sync_accepted" ("accountId", "changeId", "result", "kind",
         "recordId", "written", "acceptedAt")
       SELECT $1, "changeId", "result", "kind", "recordId", "written", $3
       FROM jsonb_to_recordset($2::jsonb) AS change(
         "changeId" text, "result" jsonb, "kind" text, "recordId" text,
         "written" jsonb)`,
      [accountId, JSON.stringify(accepted), now],
    )
  }
}
