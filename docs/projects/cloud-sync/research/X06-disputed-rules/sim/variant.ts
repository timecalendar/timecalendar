import type { Pool } from "pg"
import type { LocalStore } from "../src/local-store.ts"
import { SCHEMA_SQL, pull, push, sync, whole, type Rules } from "../src/server.ts"
import { SYNC_MIGRATION, newDatabaseFile } from "../src/client-schema.ts"
import { BASE_MIGRATION, BaseClient } from "../src/base-client.ts"
import { FINAL_MIGRATION, FinalClient } from "../src/final-client.ts"
import { IDS_MIGRATION, IdsClient } from "../src/ids-client.ts"
import { SyncClient, type Clock, type JoinChoice } from "../src/client.ts"
import { NAMES_MIGRATION, NamesClient } from "../src/names-client.ts"
import { canonical, type Data, type Kind } from "../src/shared.ts"
import type { Dump } from "./world.ts"

export type ClientOptions = { uuid: () => string; schemaVersion: number; batch: number; page: number; clock: () => Clock; device: string; feedOf: (token: string) => string }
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
  /** Text the student typed that lost to a delete, offered back on this device. */
  lost?(): object[]
}
export interface Server {
  forget(account: string): Promise<void>
  deleted(account: string): Promise<{ kind: string; key: string; data: Data; gone_with: string | null }[]>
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
  server(pool: Pool, feedOf: (token: string) => string, now: () => number, rules: Rules): Server
  isWrite(request: object): boolean
}

const strip = (data: Data): Data => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null))

const pick = <T extends string>(name: string, fallback: T) => (process.env[name] ?? fallback) as T
export const rulesFromEnv = (): Rules => ({ winner: pick<Rules["winner"]>("WINNER", "arrival"), deletes: pick<Rules["deletes"]>("DELETES", "win") })
const which = pick("CLIENT", "A1")
const make = { A1: SyncClient, A2: NamesClient, A3: BaseClient, F2: FinalClient, F1: SyncClient, F3: IdsClient }[which] as unknown as new (store: LocalStore, options: object) => any
const migration = { A1: SYNC_MIGRATION, A2: NAMES_MIGRATION, A3: BASE_MIGRATION, F2: FINAL_MIGRATION, F1: SYNC_MIGRATION, F3: IDS_MIGRATION }[which]!

/** Which fields the server refused, from each client's own tables. */
function refused(client: any, kind: Kind, key: string): string[] | "record" {
  if (which === "A2" || which === "F2") {
    const fields = client.rows("refused IS NOT NULL AND kind = ? AND key = ?", kind, key).map((r: { field: string }) => r.field)
    return fields.includes("*") ? "record" : fields
  }
  if (which === "A3") {
    const s = client.read(), fields = Object.keys(s.refused[`${kind}/${key}`] ?? {}).filter((f) => canonical(client.store.get(kind, key)?.[f]) === s.refused[`${kind}/${key}`][f])
    return fields.length > 0 && !s.base[`${kind}/${key}`] ? "record" : fields
  }
  const patches = client.pending(kind, key).filter((p: any) => p.refused !== null).map((p: any) => p.patch ?? {})
  return patches.some((p: Data) => "title" in p && "color" in p && "time" in p) ? "record" : patches.flatMap((p: Data) => Object.keys(p))
}

export const core: Variant = {
  name: process.env.VARIANT ?? [which + (process.env.NET ? "+count" : ""), process.env.WINNER, process.env.DELETES].filter(Boolean).join("+"),
  schema: SCHEMA_SQL,
  newFile: (path) => newDatabaseFile(path, migration),
  isWrite: (request) => { const r = request as { type: string; batch?: unknown }; return r.type === "push" || Boolean(r.batch) },
  client(store, options) {
    const client = new make(store, { ...options, revive: rulesFromEnv().deletes === "revive", net: process.env.NET === "1" })
    return Object.assign(client, { refused: (record: string) => refused(client, record.slice(0, record.indexOf("/")) as Kind, record.slice(record.indexOf("/") + 1)) }) as unknown as Client
  },
  server: (pool, _feedOf, now, rules) => ({
    handle(request, beforeCommit) {
      const env = { pool, now, rules }
      return { push, pull, sync, whole }[request.type as "push"](env, request, beforeCommit)
    },
    // What 90 days do to the memory of answers, and 30 days to deleted content.
    async forget(account) {
      await pool.query("delete from sync_command where account_id = $1", [account])
      await pool.query("update sync_account set forgotten = version where account_id = $1", [account])
      await pool.query("update sync_record set data = '{}', stamps = '{}', blank = true where account_id = $1 and deleted", [account])
    },
    deleted: async (account) => (await pool.query("select kind, key, data, gone_with from sync_record where account_id = $1 and deleted", [account])).rows,
    async reset(accounts) {
      for (const a of accounts) await pool.query("insert into sync_account (account_id) values ($1)", [a])
    },
    async dump(account) {
      const { rows } = await pool.query("select kind, key, data from sync_record where account_id = $1 and not deleted", [account])
      return new Map(rows.map((r) => [`${r.kind}/${r.key}`, strip(r.data)]))
    },
    async snapshot(account) {
      const version = (await pool.query("select version::float8, forgotten::float8 from sync_account where account_id = $1", [account])).rows[0]
      const records = (await pool.query("select * from sync_record where account_id = $1", [account])).rows
      const commands = (await pool.query("select * from sync_command where account_id = $1", [account])).rows
      return { ...version, records, commands }
    },
    // What a database restore does, for one account, plus the runbook step: new epoch, base = counter.
    async restore(account, saved) {
      const { version, forgotten, records, commands } = saved as { version: number; forgotten: number; records: object[]; commands: object[] }
      await pool.query("delete from sync_account where account_id = $1", [account])
      await pool.query("insert into sync_account (account_id, version, base, forgotten) values ($1, $2, $2, $3)", [account, version, forgotten])
      await pool.query("insert into sync_record select * from jsonb_populate_recordset(null::sync_record, $1)", [JSON.stringify(records)])
      await pool.query("insert into sync_command select * from jsonb_populate_recordset(null::sync_command, $1)", [JSON.stringify(commands)])
    },
  }),
}
