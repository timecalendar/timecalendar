import { MigrationInterface, QueryRunner } from "typeorm"

const ensureValidConcurrentIndex = async (
  queryRunner: QueryRunner,
  indexName: string,
  createSql: string,
): Promise<void> => {
  const existing = (await queryRunner.query(
    `SELECT i.indisvalid
     FROM pg_index i
     JOIN pg_class c ON c.oid = i.indexrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = current_schema() AND c.relname = $1`,
    [indexName],
  )) as { indisvalid: boolean }[]
  if (existing.length > 0 && existing[0].indisvalid) {
    return
  }
  if (existing.length > 0 && !existing[0].indisvalid) {
    await queryRunner.query(`DROP INDEX CONCURRENTLY IF EXISTS "${indexName}"`)
  }
  await queryRunner.query(createSql)
}

export class AddApiAndSyncPerformanceIndexes1799000000000 implements MigrationInterface {
  name = "AddApiAndSyncPerformanceIndexes1799000000000"
  // Required by PostgreSQL for `CREATE INDEX CONCURRENTLY` and
  // `DROP INDEX CONCURRENTLY` so index builds and rollbacks never block
  // concurrent production reads or writes. Note: reverting via TypeORM CLI
  // requires `--transaction none` (`migration:revert --transaction none`).
  transaction = false

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Partial covering index for `CalendarRepository.findDueCalendarIds`.
    await ensureValidConcurrentIndex(
      queryRunner,
      "IDX_calendar_active_due",
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_calendar_active_due"
       ON "calendar" ("lastAccessedAt", "syncPlannedAt") INCLUDE ("id")
       WHERE "deletedAt" IS NULL`,
    )

    // Covering index for `CalendarRefreshRepository.findEvidence` per-host
    // newest-successes sampling (`Index Only Scan` without heap fetches).
    await ensureValidConcurrentIndex(
      queryRunner,
      "IDX_calendar_refresh_host_workedAt_cover",
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_calendar_refresh_host_workedAt_cover"
       ON "calendar_refresh" ("host", "workedAt" DESC) INCLUDE ("linkHash")`,
    )

    // Partial expression index for `loadTasksOf` when deleting personal events.
    await ensureValidConcurrentIndex(
      queryRunner,
      "IDX_sync_record_task_personal_event",
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_sync_record_task_personal_event"
       ON "sync_record" ("accountId", ("fields" #>> '{owner,personalEvent}'))
       WHERE "kind" = 'task' AND "deletedAt" IS NULL AND ("fields" #>> '{owner,personalEvent}') IS NOT NULL`,
    )

    // Partial index for `NotificationSubscriptionRepository.findRefreshingInBackground`.
    await ensureValidConcurrentIndex(
      queryRunner,
      "IDX_notification_subscription_bg_active_id",
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_notification_subscription_bg_active_id"
       ON "notification_subscription" ("id")
       WHERE "refreshesInBackground" = true AND "isActive" = true`,
    )

    // Partial index for `AccountDeletionRepository.findUnfinished` / `findOldestUnfinishedDate`.
    await ensureValidConcurrentIndex(
      queryRunner,
      "IDX_closed_account_unfinished_closedAt",
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_closed_account_unfinished_closedAt"
       ON "closed_account" ("closedAt")
       WHERE "recordWrittenAt" IS NULL OR ("loginErasedAt" IS NULL AND "issuer" IS NOT NULL)`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop concurrently to avoid ACCESS EXCLUSIVE locks across production
    // tables. TypeORM CLI revert must be invoked with `--transaction none`.
    await queryRunner.query(
      `DROP INDEX CONCURRENTLY IF EXISTS "IDX_closed_account_unfinished_closedAt"`,
    )
    await queryRunner.query(
      `DROP INDEX CONCURRENTLY IF EXISTS "IDX_notification_subscription_bg_active_id"`,
    )
    await queryRunner.query(
      `DROP INDEX CONCURRENTLY IF EXISTS "IDX_sync_record_task_personal_event"`,
    )
    await queryRunner.query(
      `DROP INDEX CONCURRENTLY IF EXISTS "IDX_calendar_refresh_host_workedAt_cover"`,
    )
    await queryRunner.query(
      `DROP INDEX CONCURRENTLY IF EXISTS "IDX_calendar_active_due"`,
    )
  }
}
