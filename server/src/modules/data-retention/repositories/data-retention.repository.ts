import { Injectable } from "@nestjs/common"
import { DataSource } from "typeorm"

@Injectable()
export class DataRetentionRepository {
  constructor(private readonly dataSource: DataSource) {}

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
       ),
       deleted AS (
         DELETE FROM "calendar" c
         USING doomed d
         WHERE c."id" = d."id"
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
       ),
       deleted AS (
         DELETE FROM "calendar_log" cl
         USING doomed d
         WHERE cl."id" = d."id"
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
       ),
       deleted AS (
         DELETE FROM "calendar_failure" cf
         USING doomed d
         WHERE cf."id" = d."id"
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
       ),
       deleted AS (
         DELETE FROM "migration_report" mr
         USING doomed d
         WHERE mr."reportId" = d."reportId"
         RETURNING mr."reportId"
       )
       SELECT count(*)::int AS "count" FROM deleted`,
      [cutoff, limit],
    )
    return count
  }

  async deleteStaleNotificationSubscriptionsBatch(
    cutoff: Date,
    limit: number,
  ): Promise<number> {
    const [{ count }] = await this.dataSource.query<{ count: number }[]>(
      `WITH doomed AS (
         SELECT ns."id"
         FROM "notification_subscription" ns
         WHERE ns."updatedAt" < $1
           AND (
             ns."isActive" = false
             OR NOT EXISTS (
               SELECT 1
               FROM "calendar_notification_subscription" cns
               WHERE cns."notificationSubscriptionId" = ns."id"
             )
           )
         ORDER BY ns."updatedAt" ASC
         LIMIT $2
       ),
       deleted AS (
         DELETE FROM "notification_subscription" ns
         USING doomed d
         WHERE ns."id" = d."id"
         RETURNING ns."id"
       )
       SELECT count(*)::int AS "count" FROM deleted`,
      [cutoff, limit],
    )
    return count
  }
}
