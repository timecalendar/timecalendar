import { Injectable } from "@nestjs/common"
import { DataSource } from "typeorm"

@Injectable()
export class DataRetentionRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Deletes inactive calendars (older than cutoff) and any legacy soft-deleted
   * calendars (`deletedAt IS NOT NULL`). Uses `FOR UPDATE SKIP LOCKED` plus a
   * re-checked eligibility predicate on DELETE so a calendar concurrently
   * refreshed by a sync request is never deleted.
   */
  async deleteInactiveCalendarsBatch(
    cutoff: Date,
    limit: number,
  ): Promise<number> {
    const [{ count }] = await this.dataSource.query<{ count: number }[]>(
      `WITH doomed AS (
         SELECT "id"
         FROM "calendar"
         WHERE COALESCE("lastAccessedAt", "updatedAt", "createdAt") < $1
            OR "deletedAt" IS NOT NULL
         ORDER BY COALESCE("lastAccessedAt", "updatedAt", "createdAt") ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED
       ),
       deleted AS (
         DELETE FROM "calendar" c
         USING doomed d
         WHERE c."id" = d."id"
           AND (
             COALESCE(c."lastAccessedAt", c."updatedAt", c."createdAt") < $1
             OR c."deletedAt" IS NOT NULL
           )
         RETURNING c."id"
       )
       SELECT count(*)::int AS "count" FROM deleted`,
      [cutoff, limit],
    )
    return count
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
