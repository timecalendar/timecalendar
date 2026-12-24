import { SharedDatabaseModule } from "@lyrolab/nest-shared/database"
import { AddAccountsAndSync1795000000000 } from "migrations/1795000000000-AddAccountsAndSync"
import { Account } from "modules/account/models/account.entity"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { DataSource } from "typeorm"

const TABLES = [
  "account",
  "account_calendar",
  "client_version_limit",
  "closed_account",
  "sync_accepted",
  "sync_record",
]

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

  /** An account with one row in each of its tables. */
  const createAccount = async (subject: string, calendarId: string) => {
    const [{ id }] = await dataSource.query(
      `INSERT INTO "account" ("issuer", "subject") VALUES ('login', $1) RETURNING "id"`,
      [subject],
    )
    await dataSource.query(
      `INSERT INTO "sync_record" ("accountId", "kind", "recordId", "version", "fields")
       VALUES ($1, 'calendar', 'c1', 1, '{"name": "Cours"}')`,
      [id],
    )
    await dataSource.query(
      `INSERT INTO "account_calendar" ("accountId", "subscriptionId", "calendarId", "addressKey")
       VALUES ($1, 'c1', $2, 'hash')`,
      [id, calendarId],
    )
    await dataSource.query(
      `INSERT INTO "sync_accepted" ("accountId", "changeId", "result")
       VALUES ($1, 'change', '{"status": "ok", "version": 1}')`,
      [id],
    )
    return id as string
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
    await createAccount("alice", calendar.id)
  })

  it("are all erased with the account", async () => {
    const withAnAccount = await dataSource.query(
      `SELECT c.table_name AS "table",
              EXISTS (
                SELECT 1
                FROM pg_constraint f
                JOIN pg_attribute a ON a.attrelid = f.conrelid AND a.attnum = f.conkey[1]
                WHERE f.contype = 'f'
                  AND f.conrelid = format('%I', c.table_name)::regclass
                  AND f.confrelid = '"account"'::regclass
                  AND f.confdeltype = 'c'
                  AND a.attname = c.column_name
              ) AS "isErased"
       FROM information_schema.columns c
       WHERE c.table_schema = 'public'
         AND c.column_name ~* '^account_?id$'
       ORDER BY 1`,
    )

    // A new table goes here once its foreign key erases it with the account.
    expect(withAnAccount).toEqual([
      { table: "account_calendar", isErased: true },
      { table: "sync_accepted", isErased: true },
      { table: "sync_record", isErased: true },
    ])

    const calendar = await calendarFactory().create()
    const alice = await createAccount("alice", calendar.id)
    await createAccount("bob", calendar.id)
    await dataSource.query(`DELETE FROM "account" WHERE "id" = $1`, [alice])

    for (const { table } of withAnAccount) {
      expect(await count(table)).toBe(1)
    }
    expect(await count("calendar")).toBe(1)
  })

  it("lose their link, and nothing else, with a calendar deleted from the server", async () => {
    const [gone, kept] = await Promise.all([
      calendarFactory().create(),
      calendarFactory().create(),
    ])
    await createAccount("alice", gone.id)
    await createAccount("bob", kept.id)

    await dataSource.query(`DELETE FROM "calendar" WHERE "id" = $1`, [gone.id])

    expect(await count("account_calendar")).toBe(1)
    expect(await count("account")).toBe(2)
    expect(await count("sync_record")).toBe(2)
  })

  it("accept one live subscription of an account for one address", async () => {
    const calendar = await calendarFactory().create()
    const id = await createAccount("alice", calendar.id)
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
