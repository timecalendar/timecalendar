import { Injectable } from "@nestjs/common"
import { InjectDataSource } from "@nestjs/typeorm"
import { Account } from "modules/account/models/account.entity"
import { storedSizeOf } from "modules/sync/engine/sync-item"
import { AccountCalendar } from "modules/sync/calendars/models/account-calendar.entity"
import { calendarKind } from "modules/sync/kinds/calendar.model"
import { SyncRecord } from "modules/sync/models/sync-record.entity"
import { DataSource, In, IsNull, LessThanOrEqual } from "typeorm"

const EMPTY = { fields: {}, fieldVersions: {}, discarded: null }

const toBlank = (limit: Date) => ({
  deletedAt: LessThanOrEqual(limit),
  blankedAt: IsNull(),
})

@Injectable()
export class SyncCleanupRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** The account of the oldest item deleted before `limit` and not erased. */
  async findAccountToBlank(limit: Date): Promise<string | null> {
    const oldest = await this.dataSource.manager.findOne(SyncRecord, {
      select: { accountId: true, kind: true, recordId: true },
      where: toBlank(limit),
      order: { deletedAt: "ASC" },
    })
    return oldest?.accountId ?? null
  }

  /**
   * Erases the texts of these items of one account. Their markers stay, with
   * the version and `mergedInto`: a deleted id never comes back. The link of a
   * removed calendar is deleted, so nothing keeps that calendar on the server. It
   * locks the account first, as a sync does, so the two never block each other for good.
   */
  blank(
    accountId: string,
    limit: Date,
    now: Date,
    batch: number,
  ): Promise<number> {
    return this.dataSource.transaction("READ COMMITTED", async (manager) => {
      const account = await manager.findOne(Account, {
        where: { id: accountId },
        lock: { mode: "pessimistic_write" },
      })
      // Deleted in between, and its items with it.
      if (!account) return 0
      const items = await manager.find(SyncRecord, {
        where: { accountId, ...toBlank(limit) },
        take: batch,
      })
      for (const kind of new Set(items.map((item) => item.kind))) {
        const ids = items
          .filter((item) => item.kind === kind)
          .map(({ recordId }) => recordId)
        await manager.update(
          SyncRecord,
          { accountId, kind, recordId: In(ids) },
          { ...EMPTY, blankedAt: now },
        )
        // Until now support could bring the calendar back.
        if (kind === calendarKind.kind)
          await manager.delete(AccountCalendar, {
            accountId,
            subscriptionId: In(ids),
          })
      }
      const freed = items.reduce(
        (size, item) => size + storedSizeOf(item) - storedSizeOf(EMPTY),
        0,
      )
      await manager.update(
        Account,
        { id: accountId },
        { storedBytes: Math.max(0, account.storedBytes - freed) },
      )
      return items.length
    })
  }

  /** Deletes accepted changes older than `limit`. Returns how many. */
  async forget(limit: Date, batch: number): Promise<number> {
    const [, deleted]: [unknown, number] = await this.dataSource.query(
      `DELETE FROM "sync_accepted" WHERE ("accountId", "changeId") IN (
         SELECT "accountId", "changeId" FROM "sync_accepted"
         WHERE "acceptedAt" <= $1 LIMIT $2)`,
      [limit, batch],
    )
    return deleted
  }
}
