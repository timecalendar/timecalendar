import { Injectable } from "@nestjs/common"
import { DataSource } from "typeorm"

@Injectable()
export class DataRetentionRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Deletes inactive calendars (older than cutoff) and any legacy soft-deleted
   * calendars (`deletedAt IS NOT NULL`), except those an account holds. Only a
   * live link holds one: a calendar removed from its accounts goes after a year
   * without use, as the privacy policy says, and its ended links too.
   *
   * The first query locks its rows with `FOR UPDATE SKIP LOCKED`: a calendar that
   * somebody refreshes, or adds to an account, at this moment is left alone, and
   * no locked one can change after that. It may still miss a link that was
   * committed after it began, because its lock does not read `account_calendar`
   * again. The last query begins later and sees every such link: a new one
   * needs the calendar, so it waits for this transaction.
   *
   * The ended links go with their calendar, and the deletion of their account
   * takes them in another order. So this never waits for one: a calendar with an
   * ended link that somebody else holds is left for the next run.
   */
  deleteInactiveCalendarsBatch(cutoff: Date, limit: number): Promise<number> {
    return this.dataSource.transaction("READ COMMITTED", async (manager) => {
      const inactive: { id: string }[] = await manager.query(
        `SELECT c."id"
         FROM "calendar" c
         WHERE (COALESCE(c."lastAccessedAt", c."updatedAt", c."createdAt") < $1
            OR c."deletedAt" IS NOT NULL)
           AND NOT EXISTS (
             SELECT 1 FROM "account_calendar" l
             WHERE l."calendarId" = c."id" AND l."deletedAt" IS NULL)
         ORDER BY COALESCE(c."lastAccessedAt", c."updatedAt", c."createdAt") ASC
         LIMIT $2
         FOR UPDATE OF c SKIP LOCKED`,
        [cutoff, limit],
      )
      if (inactive.length === 0) return 0
      const ids = inactive.map(({ id }) => id)
      const ended: { accountId: string; subscriptionId: string }[] =
        await manager.query(
          `SELECT "accountId", "subscriptionId" FROM "account_calendar"
           WHERE "calendarId" = ANY($1::uuid[]) AND "deletedAt" IS NOT NULL
           FOR UPDATE SKIP LOCKED`,
          [ids],
        )
      // Any other link keeps its calendar: a live one, or one held elsewhere.
      const [, deleted]: [unknown, number] = await manager.query(
        `DELETE FROM "calendar" c
         WHERE c."id" = ANY($1::uuid[]) AND NOT EXISTS (
           SELECT 1 FROM "account_calendar" l
           WHERE l."calendarId" = c."id"
             AND (l."accountId", l."subscriptionId") NOT IN (
               SELECT * FROM unnest($2::uuid[], $3::text[])))`,
        [
          ids,
          ended.map(({ accountId }) => accountId),
          ended.map(({ subscriptionId }) => subscriptionId),
        ],
      )
      return deleted
    })
  }

  async deleteOldCalendarLogsBatch(
    cutoff: Date,
    limit: number,
  ): Promise<number> {
    const [{ count }] = await this.dataSource.query<{ count: number }[]>(
      `WITH doomed AS (
         SELECT "id"
         FROM "calendar_log"
         WHERE "createdAt" < $1
         ORDER BY "createdAt" ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED
       ),
       deleted AS (
         DELETE FROM "calendar_log" cl
         USING doomed d
         WHERE cl."id" = d."id"
           AND cl."createdAt" < $1
         RETURNING cl."id"
       )
       SELECT count(*)::int AS "count" FROM deleted`,
      [cutoff, limit],
    )
    return count
  }

  async deleteOldCalendarFailuresBatch(
    cutoff: Date,
    limit: number,
  ): Promise<number> {
    const [{ count }] = await this.dataSource.query<{ count: number }[]>(
      `WITH doomed AS (
         SELECT "id"
         FROM "calendar_failure"
         WHERE "createdAt" < $1
         ORDER BY "createdAt" ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED
       ),
       deleted AS (
         DELETE FROM "calendar_failure" cf
         USING doomed d
         WHERE cf."id" = d."id"
           AND cf."createdAt" < $1
         RETURNING cf."id"
       )
       SELECT count(*)::int AS "count" FROM deleted`,
      [cutoff, limit],
    )
    return count
  }

  async deleteOldMigrationReportsBatch(
    cutoff: Date,
    limit: number,
  ): Promise<number> {
    const [{ count }] = await this.dataSource.query<{ count: number }[]>(
      `WITH doomed AS (
         SELECT "reportId"
         FROM "migration_report"
         WHERE "receivedAt" < $1
         ORDER BY "receivedAt" ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED
       ),
       deleted AS (
         DELETE FROM "migration_report" mr
         USING doomed d
         WHERE mr."reportId" = d."reportId"
           AND mr."receivedAt" < $1
         RETURNING mr."reportId"
       )
       SELECT count(*)::int AS "count" FROM deleted`,
      [cutoff, limit],
    )
    return count
  }

  /**
   * Deletes abandoned notification subscriptions whose `updatedAt` is older
   * than the retention cutoff (every active, authorized mobile client refreshes
   * its subscription on launch via PUT, so an unrefreshed subscription older
   * than 90 days is abandoned — including legacy pre-upgrade denied tokens).
   */
  async deleteStaleNotificationSubscriptionsBatch(
    cutoff: Date,
    limit: number,
  ): Promise<number> {
    const [{ count }] = await this.dataSource.query<{ count: number }[]>(
      `WITH doomed AS (
         SELECT ns."id"
         FROM "notification_subscription" ns
         WHERE ns."updatedAt" < $1
         ORDER BY ns."updatedAt" ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED
       ),
       deleted AS (
         DELETE FROM "notification_subscription" ns
         USING doomed d
         WHERE ns."id" = d."id"
           AND ns."updatedAt" < $1
         RETURNING ns."id"
       )
       SELECT count(*)::int AS "count" FROM deleted`,
      [cutoff, limit],
    )
    return count
  }

  async deleteExpiredRevokedFcmTokensBatch(
    cutoff: Date,
    limit: number,
  ): Promise<number> {
    const [{ count }] = await this.dataSource.query<{ count: number }[]>(
      `WITH doomed AS (
         SELECT "tokenHash"
         FROM "revoked_fcm_token"
         WHERE "revokedAt" < $1
         ORDER BY "revokedAt" ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED
       ),
       deleted AS (
         DELETE FROM "revoked_fcm_token" r
         USING doomed d
         WHERE r."tokenHash" = d."tokenHash"
           AND r."revokedAt" < $1
         RETURNING r."tokenHash"
       )
       SELECT count(*)::int AS "count" FROM deleted`,
      [cutoff, limit],
    )
    return count
  }
}
