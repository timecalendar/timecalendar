import { AddApiAndSyncPerformanceIndexes1799000000000 } from "migrations/1799000000000-AddApiAndSyncPerformanceIndexes"
import type { QueryRunner } from "typeorm"

describe("AddApiAndSyncPerformanceIndexes1799000000000", () => {
  it("disables transactions and drops all 5 indexes concurrently in down()", async () => {
    const migration = new AddApiAndSyncPerformanceIndexes1799000000000()
    expect(migration.transaction).toBe(false)

    const queries: string[] = []
    const runner = {
      query: jest.fn(async (sql: string) => {
        queries.push(sql.trim())
        return []
      }),
    } as unknown as QueryRunner

    await migration.down(runner)

    expect(queries).toHaveLength(5)
    for (const sql of queries) {
      expect(sql).toMatch(/^DROP INDEX CONCURRENTLY IF EXISTS "IDX_/)
    }
    expect(queries).toEqual([
      `DROP INDEX CONCURRENTLY IF EXISTS "IDX_closed_account_unfinished_closedAt"`,
      `DROP INDEX CONCURRENTLY IF EXISTS "IDX_notification_subscription_bg_active_id"`,
      `DROP INDEX CONCURRENTLY IF EXISTS "IDX_sync_record_task_personal_event"`,
      `DROP INDEX CONCURRENTLY IF EXISTS "IDX_calendar_refresh_host_workedAt_cover"`,
      `DROP INDEX CONCURRENTLY IF EXISTS "IDX_calendar_active_due"`,
    ])
  })
})
