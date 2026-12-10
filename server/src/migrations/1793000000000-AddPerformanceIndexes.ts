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

export class AddPerformanceIndexes1793000000000 implements MigrationInterface {
  name = "AddPerformanceIndexes1793000000000"
  // Required by PostgreSQL for `CREATE INDEX CONCURRENTLY` so index builds
  // never block concurrent production calendar sync writes.
  transaction = false

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Covering index for keyset Activity v1 pagination `(createdAt DESC, id DESC)`
    // (scanned backwards cleanly in Postgres) and index-only scans for `unreadCount`.
    await ensureValidConcurrentIndex(
      queryRunner,
      "IDX_calendar_log_calendar_createdAt_id",
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_calendar_log_calendar_createdAt_id"
       ON "calendar_log" ("calendarId", "createdAt", "id")`,
    )

    // Indexes for mobile/SEO school catalogue queries.
    await ensureValidConcurrentIndex(
      queryRunner,
      "IDX_school_visible_name",
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_school_visible_name"
       ON "school" ("visible", "name")
       WHERE "deletedAt" IS NULL`,
    )
    await ensureValidConcurrentIndex(
      queryRunner,
      "IDX_school_seoUrl",
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_school_seoUrl"
       ON "school" ("seoUrl")
       WHERE "deletedAt" IS NULL`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."IDX_school_seoUrl"`)
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."IDX_school_visible_name"`,
    )
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."IDX_calendar_log_calendar_createdAt_id"`,
    )
  }
}
