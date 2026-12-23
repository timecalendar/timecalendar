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

  const getForeignKeyMeta = async (table: string, column: string) => {
    const rows = await dataSource.query<
      { confdeltype: string; convalidated: boolean }[]
    >(
      `SELECT c.confdeltype, c.convalidated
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
    return rows[0]
  }

  const indexExists = async (indexName: string) => {
    const [{ exists }] = await dataSource.query<{ exists: boolean }[]>(
      `SELECT to_regclass($1) IS NOT NULL AS "exists"`,
      [`public."${indexName}"`],
    )
    return exists
  }

  const expectedIndexes = [
    "IDX_calendar_retention_activity",
    "IDX_calendar_deletedAt",
    "IDX_subscriber_calendar_log_calendarLogId",
    "IDX_calendar_failure_createdAt",
    "IDX_migration_report_receivedAt",
    "IDX_notification_subscription_updatedAt",
  ]

  it("round-trips validated cascade foreign keys and retention indexes cleanly", async () => {
    const fkMigration = new AddCascadeDeletesForRetention1794000000000()
    const idxMigration = new AddRetentionIndexes1794000000001()
    const runner = dataSource.createQueryRunner()
    await runner.connect()

    try {
      await fkMigration.down(runner)
      await idxMigration.down(runner)

      expect(await getForeignKeyMeta("calendar_content", "calendarId")).toEqual(
        { confdeltype: "a", convalidated: true },
      )
      expect(await getForeignKeyMeta("calendar_subject", "calendarId")).toEqual(
        { confdeltype: "a", convalidated: true },
      )
      expect(await getForeignKeyMeta("calendar_log", "calendarId")).toEqual({
        confdeltype: "a",
        convalidated: true,
      })
      expect(
        await getForeignKeyMeta(
          "fcm_notification_channel",
          "notificationSubscriptionId",
        ),
      ).toEqual({ confdeltype: "a", convalidated: true })
      for (const idx of expectedIndexes) {
        expect(await indexExists(idx)).toBe(false)
      }

      await fkMigration.up(runner)
      await idxMigration.up(runner)

      expect(await getForeignKeyMeta("calendar_content", "calendarId")).toEqual(
        { confdeltype: "c", convalidated: true },
      )
      expect(await getForeignKeyMeta("calendar_subject", "calendarId")).toEqual(
        { confdeltype: "c", convalidated: true },
      )
      expect(await getForeignKeyMeta("calendar_log", "calendarId")).toEqual({
        confdeltype: "c",
        convalidated: true,
      })
      expect(
        await getForeignKeyMeta(
          "fcm_notification_channel",
          "notificationSubscriptionId",
        ),
      ).toEqual({ confdeltype: "c", convalidated: true })
      for (const idx of expectedIndexes) {
        expect(await indexExists(idx)).toBe(true)
      }
    } finally {
      await fkMigration.up(runner)
      await idxMigration.up(runner)
      await runner.release()
    }
  })

  const getForeignKeyOid = async (table: string, constraintName: string) => {
    const [row] = await dataSource.query<{ oid: string }[]>(
      `SELECT oid::text FROM pg_constraint
       WHERE conrelid = to_regclass($1) AND conname = $2`,
      [`"${table}"`, constraintName],
    )
    return row.oid
  }

  it("leaves foreign keys that already cascade untouched when it runs again", async () => {
    const constraintName = "FK_de4563304d05267a24390d9127b"
    const runner = dataSource.createQueryRunner()
    await runner.connect()

    try {
      const before = await getForeignKeyOid("calendar_log", constraintName)

      await new AddCascadeDeletesForRetention1794000000000().up(runner)

      expect(await getForeignKeyOid("calendar_log", constraintName)).toBe(
        before,
      )
    } finally {
      await runner.release()
    }
  })

  it("only validates a cascade foreign key left unvalidated by an interrupted run", async () => {
    const constraintName = "FK_de4563304d05267a24390d9127b"
    const fkMigration = new AddCascadeDeletesForRetention1794000000000()
    const runner = dataSource.createQueryRunner()
    await runner.connect()

    try {
      await runner.query(
        `ALTER TABLE "calendar_log" DROP CONSTRAINT "${constraintName}"`,
      )
      await runner.query(
        `ALTER TABLE "calendar_log" ADD CONSTRAINT "${constraintName}"
         FOREIGN KEY ("calendarId") REFERENCES "calendar"("id")
         ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID`,
      )
      const interrupted = await getForeignKeyOid("calendar_log", constraintName)
      expect(await getForeignKeyMeta("calendar_log", "calendarId")).toEqual({
        confdeltype: "c",
        convalidated: false,
      })

      await fkMigration.up(runner)

      expect(await getForeignKeyMeta("calendar_log", "calendarId")).toEqual({
        confdeltype: "c",
        convalidated: true,
      })
      expect(await getForeignKeyOid("calendar_log", constraintName)).toBe(
        interrupted,
      )
    } finally {
      await fkMigration.up(runner)
      await runner.release()
    }
  })
})
