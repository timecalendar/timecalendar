import type { Pool } from "pg"
import type { LocalStore } from "../src/local-store.ts"
import { SCHEMA_SQL, pull, push } from "../src/server.ts"
import { SYNC_MIGRATION, newDatabaseFile } from "../src/client-schema.ts"
import { SyncClient, type JoinChoice } from "../src/client.ts"
import type { Data, Kind } from "../src/shared.ts"
import type { Dump } from "./world.ts"

export type ClientOptions = { uuid: () => string; schemaVersion: number; batch: number; page: number; now: () => number; feedOf: (token: string) => string }
export interface Client {
  store: LocalStore
  save(kind: Kind, key: string, patch: Data): void
  remove(kind: Kind, key: string): void
  signIn(account: string, choice: JoinChoice): void
  signOut(mode: "keep" | "remove"): void
  start(): void
  next(): object | null
  receive(request: object, response: object | null): void
  state(): { state: string }
  unsent(): unknown[]
  /** Which fields of a record the server refused; "record" when it refused to create it. */
  refused(record: string): string[] | "record"
}
export interface Server {
  handle(request: any, beforeCommit?: () => Promise<void>): Promise<object>
  reset(accounts: string[]): Promise<void>
  dump(account: string): Promise<Dump>
  snapshot(account: string): Promise<unknown>
  restore(account: string, saved: unknown): Promise<void>
}
export interface Variant {
  name: string
  schema: string
  newFile(path: string): void
  client(store: LocalStore, options: ClientOptions): Client
  server(pool: Pool, feedOf: (token: string) => string): Server
  isWrite(request: object): boolean
}

const strip = (data: Data): Data => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null))

export const core: Variant = {
  name: process.env.VARIANT ?? "core",
  schema: SCHEMA_SQL,
  newFile: (path) => newDatabaseFile(path, SYNC_MIGRATION),
  isWrite: (request) => (request as { type: string }).type === "push",
  client(store, options) {
    const client = new SyncClient(store, options)
    return Object.assign(client, {
      refused(record: string): string[] | "record" {
        const slash = record.indexOf("/")
        const patches = client.pending(record.slice(0, slash) as Kind, record.slice(slash + 1)).filter((p) => p.refused !== null).map((p) => p.patch ?? {})
        return patches.some((p) => "title" in p && "color" in p && "time" in p) ? "record" : patches.flatMap((p) => Object.keys(p))
      },
    }) as unknown as Client
  },
  server: (pool) => ({
    handle: (request, beforeCommit) => (request.type === "push" ? push(pool, request, beforeCommit) : pull(pool, request)),
    async reset(accounts) {
      for (const a of accounts) await pool.query("insert into sync_account (account_id) values ($1)", [a])
    },
    async dump(account) {
      const { rows } = await pool.query("select kind, key, data from sync_record where account_id = $1 and not deleted", [account])
      return new Map(rows.map((r) => [`${r.kind}/${r.key}`, strip(r.data)]))
    },
    async snapshot(account) {
      const version = (await pool.query("select version::float8 from sync_account where account_id = $1", [account])).rows[0].version
      const records = (await pool.query("select * from sync_record where account_id = $1", [account])).rows
      const commands = (await pool.query("select * from sync_command where account_id = $1", [account])).rows
      return { version, records, commands }
    },
    // What a database restore does, for one account, plus the runbook step: new epoch, base = counter.
    async restore(account, saved) {
      const { version, records, commands } = saved as { version: number; records: object[]; commands: object[] }
      await pool.query("delete from sync_account where account_id = $1", [account])
      await pool.query("insert into sync_account (account_id, version, base) values ($1, $2, $2)", [account, version])
      await pool.query("insert into sync_record select * from jsonb_populate_recordset(null::sync_record, $1)", [JSON.stringify(records)])
      await pool.query("insert into sync_command select * from jsonb_populate_recordset(null::sync_command, $1)", [JSON.stringify(commands)])
    },
  }),
}
