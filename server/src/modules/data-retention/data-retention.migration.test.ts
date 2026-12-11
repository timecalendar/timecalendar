import { NestExpressApplication } from "@nestjs/platform-express"
import { AddCascadeDeletesForRetention1794000000000 } from "migrations/1794000000000-AddCascadeDeletesForRetention"
import { AddRetentionIndexes1794000000001 } from "migrations/1794000000001-AddRetentionIndexes"
import { DataRetentionModule } from "modules/data-retention/data-retention.module"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

describe("Data retention migrations (1794000000000 & 1794000000001)", () => {
  let app: NestExpressApplication
  let dataSource: DataSource

  beforeAll(async () => {
    app = await createTestApp({ imports: [DataRetentionModule] })
    dataSource = app.get(DataSource)
  })

  const getDeleteRule = async (table: string, column: string) => {
    const rows: { confdeltype: string }[] = await dataSource.query(
      `SELECT c.confdeltype
       FROM pg_constraint c
       JOIN pg_class rel ON rel.oid = c.conrelid
       JOIN pg_namespace ns ON ns.oid = rel.relnamespace
       JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(c.conkey)
       WHERE c.contype = 'f'
         AND ns.nspname = current_schema()
         AND rel.relname = $1
         AND att.attname = $2`,
      [table, column],
    )
    return rows[0]?.confdeltype
  }

  const indexExists = async (indexName: string) => {
    const [{ exists }] = await dataSource.query<{ exists: boolean }[]>(
      `SELECT to_regclass($1) IS NOT NULL AS "exists"`,
      [`public."${indexName}"`],
    )
    return exists
  }

  it("round-trips cascade foreign keys and retention indexes cleanly", async () => {
    const fkMigration = new AddCascadeDeletesForRetention1794000000000()
    const idxMigration = new AddRetentionIndexes1794000000001()
    const runner = dataSource.createQueryRunner()
    await runner.connect()

    try {
      // down() restores NO ACTION and drops indexes
      await fkMigration.down(runner)
      await idxMigration.down(runner)

      expect(await getDeleteRule("calendar_content", "calendarId")).toBe("a")
      expect(await getDeleteRule("calendar_subject", "calendarId")).toBe("a")
      expect(await getDeleteRule("calendar_log", "calendarId")).toBe("a")
      expect(
        await getDeleteRule(
          "fcm_notification_channel",
          "notificationSubscriptionId",
        ),
      ).toBe("a")
      expect(await indexExists("IDX_calendar_lastAccessedAt")).toBe(false)
      expect(await indexExists("IDX_calendar_failure_createdAt")).toBe(false)
      expect(await indexExists("IDX_migration_report_receivedAt")).toBe(false)

      // up() applies CASCADE and creates indexes
      await fkMigration.up(runner)
      await idxMigration.up(runner)

      expect(await getDeleteRule("calendar_content", "calendarId")).toBe("c")
      expect(await getDeleteRule("calendar_subject", "calendarId")).toBe("c")
      expect(await getDeleteRule("calendar_log", "calendarId")).toBe("c")
      expect(
        await getDeleteRule(
          "fcm_notification_channel",
          "notificationSubscriptionId",
        ),
      ).toBe("c")
      expect(await indexExists("IDX_calendar_lastAccessedAt")).toBe(true)
      expect(await indexExists("IDX_calendar_failure_createdAt")).toBe(true)
      expect(await indexExists("IDX_migration_report_receivedAt")).toBe(true)
    } finally {
      await fkMigration.up(runner)
      await idxMigration.up(runner)
      await runner.release()
    }
  })
})
