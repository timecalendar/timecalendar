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

export class AddRetentionIndexes1794000000001 implements MigrationInterface {
  name = "AddRetentionIndexes1794000000001"
  // Required by PostgreSQL for `CREATE INDEX CONCURRENTLY` so index builds
  // never block concurrent production writes.
  transaction = false

  public async up(queryRunner: QueryRunner): Promise<void> {
    await ensureValidConcurrentIndex(
      queryRunner,
      "IDX_calendar_lastAccessedAt",
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_calendar_lastAccessedAt"
       ON "calendar" ("lastAccessedAt")`,
    )
    await ensureValidConcurrentIndex(
      queryRunner,
      "IDX_calendar_failure_createdAt",
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_calendar_failure_createdAt"
       ON "calendar_failure" ("createdAt")`,
    )
    await ensureValidConcurrentIndex(
      queryRunner,
      "IDX_migration_report_receivedAt",
      `CREATE INDEX CONCURRENTLY IF NOT EXISTS "IDX_migration_report_receivedAt"
       ON "migration_report" ("receivedAt")`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."IDX_migration_report_receivedAt"`,
    )
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."IDX_calendar_failure_createdAt"`,
    )
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."IDX_calendar_lastAccessedAt"`,
    )
  }
}
