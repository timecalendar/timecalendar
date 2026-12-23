import type { Pool, PoolClient } from "pg"
import { KINDS, type Command, type Data, type PullRequest, type PullResponse, type PushRequest, type PushResponse, type Reset, type Result, type Wire } from "./shared.ts"

export const SCHEMA_SQL = `
create table sync_account (
  account_id uuid primary key,
  epoch      uuid   not null default gen_random_uuid(),
  base       bigint not null default 0,  -- counter value at the last database restore
  version    bigint not null default 0   -- the per-account counter
);
create table sync_record (
  account_id uuid    not null references sync_account on delete cascade,
  kind       text    not null,
  key        text    not null,
  version    bigint  not null,
  deleted    boolean not null default false,
  data       jsonb   not null,
  unique_key text,                        -- normalised feed URL, calendars only
  updated_at timestamptz not null default now(),
  primary key (account_id, kind, key)
);
create unique index sync_record_version on sync_record (account_id, version);
create unique index sync_record_unique  on sync_record (account_id, kind, unique_key) where not deleted;
create table sync_command (
  account_id uuid  not null references sync_account on delete cascade,
  id         uuid  not null,
  result     jsonb not null,
  created_at timestamptz not null default now(),
  primary key (account_id, id)
);
create table calendar (token text primary key, url text not null);  -- stand-in for the existing table
`

type Row = { kind: string; key: string; version: number; deleted: boolean; data: Data; unique_key: string | null }
const toWire = ({ kind, key, version, deleted, data }: Row): Wire => ({ kind: kind as Wire["kind"], key, version, ...(deleted ? { deleted } : { data }) })
const rowKey = (kind: string, key: string) => `${kind}/${key}`

async function transaction<T>(pool: Pool, body: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect()
  try {
    await c.query("begin")
    const result = await body(c)
    await c.query("commit")
    return result
  } catch (error) {
    await c.query("rollback")
    throw error
  } finally {
    c.release()
  }
}

export async function push(pool: Pool, body: PushRequest, beforeCommit?: () => Promise<void>): Promise<PushResponse | Reset> {
  return transaction(pool, async (c) => {
    // The row lock makes one account's pushes run one after another, so commit order is counter order.
    const account = (await c.query("select epoch, base::int, version::int from sync_account where account_id = $1 for update", [body.account])).rows[0]
    const { epoch, base } = account
    if (epoch !== body.epoch) return { epoch, base, reset: true }

    const known = await c.query("select id, result from sync_command where account_id = $1 and id = any($2)", [body.account, body.commands.map((x) => x.id)])
    const done = new Map<string, Result>(known.rows.map((r) => [r.id, r.result]))
    const fresh = body.commands.filter((x) => !done.has(x.id))
    const loaded = await load(c, body.account, body.commands)
    const changed = new Set<Row>()
    let version: number = account.version
    const touch = (row: Row) => { row.version = ++version; changed.add(row) }

    for (const command of fresh) if (!done.has(command.id)) done.set(command.id, { id: command.id, ...apply(command, loaded, touch) })

    if (fresh.length > 0) {
      const sorted = [...changed].sort((a, b) => a.version - b.version)
      await c.query(
        `insert into sync_record (account_id, kind, key, version, deleted, data, unique_key)
         select $1, r.* from jsonb_to_recordset($2::jsonb) as r(kind text, key text, version bigint, deleted boolean, data jsonb, unique_key text)
         on conflict (account_id, kind, key) do update
           set version = excluded.version, deleted = excluded.deleted, data = excluded.data, unique_key = excluded.unique_key, updated_at = now()`,
        [body.account, JSON.stringify(sorted)])
      await c.query("insert into sync_command (account_id, id, result) select $1, (r->>'id')::uuid, r from jsonb_array_elements($2::jsonb) r",
        [body.account, JSON.stringify(fresh.map((x) => done.get(x.id)))])
      await c.query("update sync_account set version = $2 where account_id = $1", [body.account, version])
    }
    await beforeCommit?.()
    const repeated = known.rowCount === 0 ? [] : body.commands.filter((x) => !fresh.includes(x))
    const records = repeated.map((x) => loaded.rows.get(rowKey(x.kind, x.key))).filter((r) => r !== undefined).map(toWire)
    return { epoch, base, version, results: body.commands.map((x) => done.get(x.id)!), records }
  })
}

type Loaded = { rows: Map<string, Row>; feeds: Map<string, string>; counts: Map<string, number> }

/** Everything the batch can touch, read once: the records, their owner events, children of deleted events, live calendars. */
async function load(c: PoolClient, account: string, commands: Command[]): Promise<Loaded> {
  const rows = new Map<string, Row>()
  const add = (found: Row[]) => found.forEach((r) => rows.has(rowKey(r.kind, r.key)) || rows.set(rowKey(r.kind, r.key), r))
  const select = "select kind, key, version::int, deleted, data, unique_key from sync_record where account_id = $1"
  const wanted = commands.map((x) => [x.kind, x.key])
  for (const x of commands) if (x.kind === "checklistItem" && x.set?.eventUid) wanted.push(["personalEvent", String(x.set.eventUid)])
  add((await c.query(`${select} and (kind, key) in (select * from unnest($2::text[], $3::text[]))`, [account, wanted.map((w) => w[0]), wanted.map((w) => w[1])])).rows)

  const removedEvents = commands.filter((x) => x.kind === "personalEvent" && x.delete).map((x) => x.key)
  if (removedEvents.length > 0) add((await c.query(`${select} and kind = 'checklistItem' and data->>'eventUid' = any($2)`, [account, removedEvents])).rows)

  const tokens = commands.filter((x) => x.kind === "calendar" && x.set?.token).map((x) => String(x.set!.token))
  if (tokens.length > 0) add((await c.query(`${select} and kind = 'calendar' and not deleted`, [account])).rows)
  const feeds = tokens.length > 0 ? (await c.query("select token, url from calendar where token = any($1)", [tokens])).rows : []

  const creates = commands.some((x) => x.set && !rows.has(rowKey(x.kind, x.key)))
  const counts = creates ? (await c.query("select kind, count(*)::int as n from sync_record where account_id = $1 and not deleted group by kind", [account])).rows : []
  return { rows, feeds: new Map(feeds.map((f) => [f.token, f.url])), counts: new Map(counts.map((r) => [r.kind, r.n])) }
}

/** The merge rules, on rows already in memory. No I/O. */
function apply(command: Command, { rows, feeds, counts }: Loaded, touch: (row: Row) => void): Omit<Result, "id"> {
  const refused = (code: string) => ({ status: "refused" as const, code })
  const kind = KINDS[command.kind]
  if (!kind) return refused("unknown_kind")
  const row = rows.get(rowKey(command.kind, command.key))

  if (command.delete) {
    if (!kind.item) return refused("not_deletable")
    if (!row || row.deleted) return { status: "ok" }
    row.deleted = true
    touch(row)
    if (command.kind === "personalEvent")
      for (const child of rows.values())
        if (child.kind === "checklistItem" && !child.deleted && child.data.eventUid === command.key) { child.deleted = true; touch(child) }
    return { status: "ok" }
  }

  const set = command.set ?? {}
  if (row?.deleted) return { status: "gone" }
  if (command.kind === "checklistItem" && rows.get(rowKey("personalEvent", String(set.eventUid)))?.deleted) return { status: "gone" }
  for (const [name, value] of Object.entries(set)) {
    const field = kind.fields[name]
    if (!field) return refused(`unknown_field:${name}`)
    if (value === null ? field.required : !field.check(value)) return refused(`invalid:${name}`)
  }
  if (row) {
    Object.assign(row.data, set)
    touch(row)
    return { status: "ok" }
  }

  if (Object.entries(kind.fields).some(([name, field]) => field.required && !(name in set))) return refused("incomplete")
  let feed: string | null = null
  if (command.kind === "calendar") {
    feed = feeds.get(String(set.token)) ?? null
    if (feed === null) return refused("unknown_token")
    for (const other of rows.values()) if (other.kind === "calendar" && !other.deleted && other.unique_key === feed) return { status: "merged", into: other.key }
  }
  const count = (counts.get(command.kind) ?? 0) + 1
  if (count > kind.quota) return refused("over_quota")
  counts.set(command.kind, count)
  const created: Row = { kind: command.kind, key: command.key, version: 0, deleted: false, data: { ...set }, unique_key: feed }
  rows.set(rowKey(command.kind, command.key), created)
  touch(created)
  return { status: "ok" }
}

export async function pull(pool: Pool, body: PullRequest): Promise<PullResponse | Reset> {
  const read = () => pool.query("select epoch, base::int, version::int from sync_account where account_id = $1", [body.account])
  let account = (await read()).rows[0]
  if (!account) {
    await pool.query("insert into sync_account (account_id) values ($1) on conflict do nothing", [body.account])
    account = (await read()).rows[0]
  }
  const { epoch, base, version } = account // Read before the records: a later push can only add to them.
  if ((body.epoch !== null && epoch !== body.epoch) || body.cursor > version) return { epoch, base, reset: true }
  const { rows } = await pool.query(
    "select kind, key, version::int, deleted, data from sync_record where account_id = $1 and version > $2 order by version limit $3",
    [body.account, body.cursor, body.limit])
  return {
    epoch, base,
    records: rows.map(toWire),
    cursor: rows.at(-1)?.version ?? body.cursor,
    more: rows.length === body.limit,
  }
}
