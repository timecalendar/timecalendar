import { SharedDatabaseModule } from "@lyrolab/nest-shared/database"
import { DATABASE_URL } from "config/constants"
import { dataSourceOptions } from "data-source"
import { AddAccountsAndSync1795000000000 } from "migrations/1795000000000-AddAccountsAndSync"
import { Account } from "modules/account/models/account.entity"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { randomUUID } from "node:crypto"
import { DataSource, type DataSourceOptions, type QueryRunner } from "typeorm"

const TABLES = [
  "account",
  "account_calendar",
  "client_version_limit",
  "closed_account",
  "sync_accepted",
  "sync_record",
]

/** An account with one row in each of its tables. */
const createAccount = async (
  database: Pick<DataSource | QueryRunner, "query">,
  subject: string,
  calendarId: string,
) => {
  const [{ id }] = await database.query(
    `INSERT INTO "account" ("issuer", "subject") VALUES ('login', $1) RETURNING "id"`,
    [subject],
  )
  await database.query(
    `INSERT INTO "sync_record" ("accountId", "kind", "recordId", "version", "fields")
     VALUES ($1, 'calendar', 'c1', 1, '{"name": "Cours"}')`,
    [id],
  )
  await database.query(
    `INSERT INTO "account_calendar" ("accountId", "subscriptionId", "calendarId", "addressKey")
     VALUES ($1, 'c1', $2, 'hash')`,
    [id, calendarId],
  )
  await database.query(
    `INSERT INTO "sync_accepted" ("accountId", "changeId", "result")
     VALUES ($1, 'change', '{"status": "ok", "version": 1}')`,
    [id],
  )
  return id as string
}

/**
 * Columns that name an account or its person, in a table that stays when the
 * account is erased. Each one needs a reason.
 */
const KEPT: Record<string, string> = {
  "closed_account.id":
    "The proof of a deletion: it answers 410, and replays it on a restored database.",
  "closed_account.issuer":
    "Refuses an older token of the deleted person. Emptied after a day.",
  "closed_account.subject":
    "Refuses an older token of the deleted person. Emptied after a day.",
}

describe("the complete schema, after every migration", () => {
  const name = `accounts_${randomUUID()}`
  let migrated: DataSource

  beforeAll(async () => {
    await SharedDatabaseModule.getTestDataSource().query(
      `CREATE DATABASE "${name}"`,
    )
    const url = new URL(DATABASE_URL)
    url.pathname = `/${name}`
    migrated = await new DataSource({
      ...dataSourceOptions,
      url: url.toString(),
    } as DataSourceOptions).initialize()
    await migrated.runMigrations()
    // Compiles and runs every migration, on a computer that may be busy.
  }, 180_000)

  afterAll(async () => {
    if (migrated?.isInitialized) await migrated.destroy()
    await SharedDatabaseModule.getTestDataSource().query(
      `DROP DATABASE IF EXISTS "${name}"`,
    )
  })

  /** Every foreign key to `account`, whatever its column is called. */
  const findLinks = (runner: QueryRunner) =>
    runner.query(
      `SELECT f.conrelid::regclass::text AS "table", f.confdeltype = 'c' AS "isErased"
       FROM pg_constraint f
       WHERE f.contype = 'f' AND f.confrelid = '"account"'::regclass
       ORDER BY 1`,
    )

  /** Every column that names an account or its person, and has no such key. */
  const findUnlinked = async (runner: QueryRunner): Promise<string[]> => {
    const rows = await runner.query(
      `SELECT t.relname || '.' || c.attname AS "column"
       FROM pg_class t
       JOIN pg_namespace n ON n.oid = t.relnamespace
       JOIN pg_attribute c ON c.attrelid = t.oid
       WHERE t.relkind IN ('r', 'p')
         AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
         AND t.oid <> '"account"'::regclass
         AND c.attnum > 0
         AND NOT c.attisdropped
         AND (
           c.attname ~* '(account|person|owner|issuer|user_?id)'
           OR (t.relname ~* 'account' AND c.attname ~* '^(id|subject)$')
         )
         AND NOT EXISTS (
           SELECT 1 FROM pg_constraint f
           WHERE f.contype = 'f'
             AND f.conrelid = t.oid
             AND f.confrelid = '"account"'::regclass
             AND c.attnum = ANY(f.conkey)
         )
       ORDER BY 1`,
    )
    return rows.map(({ column }: { column: string }) => column)
  }

  /** Changes nothing: what it does is undone. */
  const tryOut = async (work: (runner: QueryRunner) => Promise<void>) => {
    const runner = migrated.createQueryRunner()
    await runner.startTransaction()
    try {
      await work(runner)
    } finally {
      await runner.rollbackTransaction()
      await runner.release()
    }
  }

  it("erases every table that belongs to an account with it", () =>
    tryOut(async (runner) => {
      const links = await findLinks(runner)

      // A new table goes here once its foreign key erases it with the account.
      expect(links).toEqual([
        { table: "account_calendar", isErased: true },
        { table: "sync_accepted", isErased: true },
        { table: "sync_record", isErased: true },
      ])

      const countRows = async () => {
        const counts: Record<string, number> = {}
        for (const { table } of [...links, { table: "calendar" }]) {
          const [{ count }] = await runner.query(
            `SELECT count(*)::int AS "count" FROM ${table}`,
          )
          counts[table] = count
        }
        return counts
      }
      const [calendar] = await runner.query(
        `INSERT INTO "calendar" ("token", "name", "url", "lastUpdatedAt")
         VALUES ('token', 'Cours', 'https://example.test', now()) RETURNING "id"`,
      )
      const alice = await createAccount(runner, "alice", calendar.id)
      await createAccount(runner, "bob", calendar.id)
      expect(await countRows()).toEqual({
        account_calendar: 2,
        sync_accepted: 2,
        sync_record: 2,
        calendar: 1,
      })

      await runner.query(`DELETE FROM "account" WHERE "id" = $1`, [alice])

      expect(await countRows()).toEqual({
        account_calendar: 1,
        sync_accepted: 1,
        sync_record: 1,
        calendar: 1,
      })
    }))

  it("names an account without a foreign key only for a reason", () =>
    tryOut(async (runner) => {
      expect(await findUnlinked(runner)).toEqual(Object.keys(KEPT))
    }))

  it("would show a new table that is forgotten", () =>
    tryOut(async (runner) => {
      const before = await findLinks(runner)
      await runner.query(
        `CREATE TABLE "device" ("holder" uuid REFERENCES "account"("id"))`,
      )
      await runner.query(`CREATE TABLE "consent" ("forAccount" uuid)`)

      expect(await findLinks(runner)).toEqual([
        ...before.slice(0, 1),
        { table: "device", isErased: false },
        ...before.slice(1),
      ])
      expect(await findUnlinked(runner)).toEqual([
        ...Object.keys(KEPT),
        "consent.forAccount",
      ])
    }))
})

describe("the tables of accounts and sync", () => {
  let dataSource: DataSource

  beforeAll(() => {
    dataSource = SharedDatabaseModule.getTestDataSource()
  })

  const count = async (table: string) => {
    const [row] = await dataSource.query(
      `SELECT count(*)::int AS "count" FROM "${table}"`,
    )
    return row.count
  }

  it("come out of the migration exactly as the entities describe them", async () => {
    const describeTables = async () => ({
      columns: await dataSource.query(
        `SELECT table_name, column_name, data_type, is_nullable, column_default
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = ANY($1)
         ORDER BY 1, 2`,
        [TABLES],
      ),
      constraints: await dataSource.query(
        `SELECT conrelid::regclass::text AS "table", conname, pg_get_constraintdef(oid) AS "definition"
         FROM pg_constraint
         WHERE conrelid::regclass::text = ANY($1)
         ORDER BY 1, 2`,
        [TABLES],
      ),
      indexes: await dataSource.query(
        `SELECT tablename, indexname, indexdef
         FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = ANY($1)
         ORDER BY 1, 2`,
        [TABLES],
      ),
    })
    const calendar = await calendarFactory().create()
    const fromEntities = await describeTables()
    const migration = new AddAccountsAndSync1795000000000()
    const runner = dataSource.createQueryRunner()

    try {
      await runner.startTransaction()
      await migration.down(runner)
      await runner.commitTransaction()
      expect((await describeTables()).columns).toEqual([])
      expect(await count("calendar")).toBe(1)
    } finally {
      await runner.startTransaction()
      await migration.up(runner)
      await runner.commitTransaction()
      await runner.release()
    }

    expect(fromEntities.columns).not.toEqual([])
    expect(await describeTables()).toEqual(fromEntities)
    await createAccount(dataSource, "alice", calendar.id)
  })

  it("lose their link, and nothing else, with a calendar deleted from the server", async () => {
    const [gone, kept] = await Promise.all([
      calendarFactory().create(),
      calendarFactory().create(),
    ])
    await createAccount(dataSource, "alice", gone.id)
    await createAccount(dataSource, "bob", kept.id)

    await dataSource.query(`DELETE FROM "calendar" WHERE "id" = $1`, [gone.id])

    expect(await count("account_calendar")).toBe(1)
    expect(await count("account")).toBe(2)
    expect(await count("sync_record")).toBe(2)
  })

  it("accept one live subscription of an account for one address", async () => {
    const calendar = await calendarFactory().create()
    const id = await createAccount(dataSource, "alice", calendar.id)
    const link = (subscription: string) =>
      dataSource.query(
        `INSERT INTO "account_calendar" ("accountId", "subscriptionId", "calendarId", "addressKey")
         VALUES ($1, $2, $3, 'hash')`,
        [id, subscription, calendar.id],
      )

    await expect(link("c2")).rejects.toThrow("UQ_account_calendar_live_address")

    await dataSource.query(`UPDATE "account_calendar" SET "deletedAt" = now()`)
    await link("c2")
    expect(await count("account_calendar")).toBe(2)
  })

  it("give the counters of an account as numbers", async () => {
    const accounts = dataSource.getRepository(Account)
    const { id } = await accounts.save({ issuer: "login", subject: "alice" })

    expect(await accounts.findOneByOrFail({ id })).toMatchObject({
      version: 0,
      storedBytes: 0,
      liveRecords: 0,
      totalRecords: 0,
      restores: [],
      epoch: expect.stringMatching(/^[0-9a-f-]{36}$/),
      lastUsedAt: expect.any(Date),
      unusedWarningSentAt: null,
      blockedAt: null,
    })
  })
})
