import { setTimeout as wait } from "node:timers/promises"
import type { DataSource } from "typeorm"

/** Until this many connections of the test database wait for a lock. */
export const untilLocked = async (dataSource: DataSource, count: number) => {
  for (let turn = 0; turn < 200; turn++) {
    const [{ waiting }] = await dataSource.query(
      `SELECT count(*)::int AS "waiting" FROM pg_stat_activity
       WHERE "datname" = current_database() AND "wait_event_type" = 'Lock'`,
    )
    if (waiting === count) return
    await wait(10)
  }
  throw new Error(`Never saw ${count} connections wait for a lock`)
}
