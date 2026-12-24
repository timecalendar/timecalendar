import type { DataSource } from "typeorm"

/**
 * Which database this is, and how recent. Two copies of two days have the same
 * accounts, and nothing else tells an operator that the wrong one was restored.
 */
export const describeDatabase = async ({
  manager,
}: Pick<DataSource, "manager">): Promise<string[]> => {
  const [{ name, refresh, change }]: {
    name: string
    refresh: Date | null
    change: Date | null
  }[] = await manager.query(
    `SELECT current_database() AS "name",
       (SELECT max("lastUpdatedAt") FROM "calendar") AS "refresh",
       (SELECT max("acceptedAt") FROM "sync_accepted") AS "change"`,
  )
  return [
    `Database: ${name}`,
    `Last refresh of a calendar in it: ${refresh?.toISOString() ?? "none"}`,
    `Last sync change accepted in it: ${change?.toISOString() ?? "none"}`,
  ]
}
