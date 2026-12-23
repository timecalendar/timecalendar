import type { Pool, PoolClient } from "pg"
import { KINDS, type Change, type Command, type Data, type PullRequest, type PullResponse, type PushRequest, type PushResponse, type Reset, type Result, type Sender, type SyncRequest, type SyncResponse, type Timed, type WholeRequest, type WholeResponse, type Wire } from "./shared.ts"

// One server, one merge, three request shapes (A1 push/pull, A2 sync, A3 whole). The disputed rules are options.
export type Rules = {
  winner: "arrival" | "typed" | "repaired" | "noBase" | "typedMono" | "typedBoth" | "hlc" | "rawClock"
  deletes: "win" | "revive"
}

export const SCHEMA_SQL = `
create table sync_account (
  account_id uuid primary key,
  epoch      uuid   not null default gen_random_uuid(),
  base       bigint not null default 0,  -- counter value at the last database restore
  version    bigint not null default 0,  -- the per-account counter
  forgotten  bigint not null default 0   -- highest version of a batch we no longer remember (A2)
);
create table sync_record (
  account_id uuid    not null references sync_account on delete cascade,
  kind       text    not null,
  key        text    not null,
  version    bigint  not null,
  deleted    boolean not null default false,
  data       jsonb   not null,
  unique_key text,                        -- normalised feed URL, calendars only
  stamps     jsonb   not null default '{}', -- field -> {v: version, t: typed at, d: device, h: hybrid clock, raw: device clock}
  gone       jsonb,                       -- the same stamp for the delete
  gone_with  text,                        -- id of the event whose delete took this task along
  blank      boolean not null default false, -- content erased, 30 days after the delete
  updated_at timestamptz not null default now(),
  primary key (account_id, kind, key)
);
create unique index sync_record_version on sync_record (account_id, version);
create unique index sync_record_unique  on sync_record (account_id, kind, unique_key) where not deleted;
create table sync_command (                -- commands of A1, batches of A2 and A3
  account_id uuid  not null references sync_account on delete cascade,
  id         uuid  not null,
  result     jsonb not null,
  created_at timestamptz not null default now(),
  primary key (account_id, id)
);
create table calendar (token text primary key, url text not null);  -- stand-in for the existing table
`

type Stamp = { v: number; t: number; d: string; h: number; raw: number }
type Row = { kind: string; key: string; version: number; deleted: boolean; data: Data; unique_key: string | null
  stamps: Record<string, Stamp>; gone: Stamp | null; gone_with: string | null; blank: boolean }
type Account = { epoch: string; base: number; version: number; forgotten: number }
const COLUMNS = "kind, key, version::int, deleted, data, unique_key, stamps, gone, gone_with, blank"
const ACCOUNT = "select epoch, base::int, version::int, forgotten::int from sync_account where account_id = $1"
const highest = (row: Row) => Math.max(0, row.gone?.h ?? 0, ...Object.values(row.stamps).map((s) => s.h))
const toWire = (row: Row): Wire => ({ kind: row.kind as Wire["kind"], key: row.key, version: row.version, h: highest(row), ...(row.deleted ? { deleted: true as const } : { data: row.data }) })
const rowKey = (kind: string, key: string) => `${kind}/${key}`

async function transaction<T>(pool: Pool, body: (c: PoolClient) => Promise<T>, begin = "begin"): Promise<T> {
  const c = await pool.connect()
  try {
    await c.query(begin)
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

// --- Who wins ------------------------------------------------------------------------------------

type Context = { rules: Rules; now: number; from: Sender; fieldwise: boolean; seen: number; allSoft: boolean }

/** When the change was typed, in server time. The age is measured on the device, so a wrong clock that stays wrong does not matter. */
function stampOf(c: Timed, { rules, now, from }: Context): Stamp {
  const wall = from.sentAt - (c.at ?? 0)
  const mono = c.boot === from.boot ? from.mono - (c.mono ?? 0) : null // null: rebooted since, the age is unknown
  const age = rules.winner === "typedMono" ? (mono ?? 0) : rules.winner === "typedBoth" ? (mono ?? wall) : wall
  return { v: 0, t: c.at ? Math.min(now, now - age) : 0, d: from.device, h: c.h ?? 0, raw: c.at ?? 0 }
}

/** Does this change replace the stored value? */
function wins({ winner }: Rules, stored: Stamp | null | undefined, mine: Stamp, base: number): boolean {
  if (!stored || winner === "arrival") return true
  if (winner === "hlc") return mine.h >= stored.h
  if (winner === "rawClock") return mine.raw >= stored.raw
  // A repair (time 0) only fills what nobody wrote since: two phones repairing after a restore must not overwrite each other.
  if (winner === "repaired") return !(stored.v > base && (stored.t > mine.t || mine.t === 0))
  if (winner === "noBase") return !(stored.t > mine.t)
  return !(stored.v > base && stored.d !== mine.d && stored.t > mine.t)
}

// --- The merge, on rows already in memory. No I/O. ---------------------------------------------------

type Loaded = { rows: Map<string, Row>; feeds: Map<string, string>; counts: Map<string, number>; started: Map<string, number> }
type Applied = Omit<Result, "id">

function apply(change: Change, { rows, feeds, counts, started }: Loaded, touch: (row: Row) => number, ctx: Context): Applied {
  const refused = (code: string, fields?: string[]): Applied => ({ status: "refused", code, ...(fields && { fields }) })
  const { rules } = ctx
  const kind = KINDS[change.kind]
  if (!kind) return refused("unknown_kind")
  const name = rowKey(change.kind, change.key)
  const row = rows.get(name)
  const stamp = stampOf(change, ctx), base = change.base ?? 0
  const soft = (change.soft || ctx.allSoft) && (started.get(name) ?? 0) > ctx.seen // Somebody wrote since the sender looked.
  const children = () => [...rows.values()].filter((r) => r.kind === "checklistItem" && r.data.eventUid === change.key)

  if (change.delete) {
    if (!kind.item) return refused("not_deletable")
    if (!row) { // Never seen here, but a copy of this phone may still hold its creation.
      const marker: Row = { kind: change.kind, key: change.key, version: 0, deleted: true, data: {}, unique_key: null, stamps: {}, gone: null, gone_with: null, blank: false }
      rows.set(name, marker)
      touch(marker)
    }
    if (!row) return { status: "ok" }
    if (row.deleted) {
      if (row.gone && stamp.t > row.gone.t) row.gone = { ...stamp, v: row.gone.v }
      return { status: "ok" }
    }
    if (soft) return { status: "skipped" }
    // C2: a content edit typed after this delete keeps the item.
    if (rules.deletes === "revive" && Object.entries(row.stamps).some(([f, s]) => kind.fields[f]?.content && !wins(rules, s, stamp, base))) return { status: "older" }
    row.deleted = true
    row.gone = { ...stamp, v: touch(row) }
    row.gone_with = null
    if (change.kind === "personalEvent") for (const child of children()) if (!child.deleted) { child.deleted = true; child.gone = { ...stamp, v: touch(child) }; child.gone_with = change.key }
    return { status: "ok" }
  }

  let set = change.set ?? {}
  if (row?.deleted && (rules.deletes === "win" || row.blank)) return { status: "gone" }
  const owner = change.kind === "checklistItem" ? rows.get(rowKey("personalEvent", String(set.eventUid ?? row?.data.eventUid))) : undefined
  if (owner?.deleted && (rules.deletes === "win" || (!row && owner.blank))) return { status: "gone" }
  const bad: string[] = []
  for (const [field, value] of Object.entries(set)) {
    const f = kind.fields[field]
    if (f && (value === null ? !f.required : f.check(value))) continue
    if (!ctx.fieldwise) return refused(f ? `invalid:${field}` : `unknown_field:${field}`)
    bad.push(field)
  }
  if (bad.length > 0) set = Object.fromEntries(Object.entries(set).filter(([f]) => !bad.includes(f)))
  const done = (status: Applied["status"] = "ok"): Applied => (bad.length > 0 ? refused("invalid", bad) : { status, ...(rows.get(name) && { v: rows.get(name)!.version }) })

  if (row) {
    const wanted = Object.entries(set)
    const taken = wanted.filter(([f]) => (soft ? !(f in row.data) : wins(rules, row.stamps[f], stamp, base)))
    const revives = row.deleted && taken.some(([f]) => kind.fields[f]!.content) && wins(rules, row.gone, stamp, base)
    if (taken.length > 0 || revives) {
      // Fields are merged on a deleted record too: a later edit may bring it back.
      const v = !row.deleted || revives ? touch(row) : row.version
      // repaired: a stamp never goes backwards.
      for (const [f, value] of taken) { row.data[f] = value; row.stamps[f] = { ...stamp, v, ...(rules.winner === "repaired" && { t: Math.max(stamp.t, (row.stamps[f]?.t ?? -1) + 1) }) } }
    }
    if (revives) {
      row.deleted = false
      row.gone_with = null
      if (change.kind === "personalEvent") for (const child of children()) if (child.deleted && child.gone_with === change.key) { child.deleted = false; child.gone_with = null; touch(child) }
    }
    if (row.deleted) return { status: "gone" }
    return done(taken.length === wanted.length ? "ok" : soft ? "skipped" : "older")
  }

  if (Object.entries(kind.fields).some(([f, x]) => x.required && !(f in set))) return refused("incomplete", bad)
  let feed: string | null = null
  if (change.kind === "calendar") {
    feed = feeds.get(String(set.token)) ?? null
    if (feed === null) return refused("unknown_token", ["token"])
    for (const other of rows.values()) if (other.kind === "calendar" && !other.deleted && other.unique_key === feed) return { status: "merged", into: other.key }
  }
  const count = (counts.get(change.kind) ?? 0) + 1
  if (count > kind.quota) return refused("over_quota", Object.keys(set))
  counts.set(change.kind, count)
  const created: Row = { kind: change.kind, key: change.key, version: 0, deleted: false, data: { ...set }, unique_key: feed, stamps: {}, gone: null, gone_with: null, blank: false }
  rows.set(name, created)
  const v = touch(created)
  created.stamps = Object.fromEntries(Object.keys(set).map((f) => [f, { ...stamp, v }]))
  return done()
}

/** Everything the batch can touch, read once: the records, their owner events, children of touched events, live calendars. */
async function load(c: PoolClient, account: string, commands: Change[]): Promise<Loaded> {
  const rows = new Map<string, Row>()
  const add = (found: Row[]) => found.forEach((r) => rows.has(rowKey(r.kind, r.key)) || rows.set(rowKey(r.kind, r.key), r))
  const select = `select ${COLUMNS} from sync_record where account_id = $1`
  const read = async (wanted: string[][]) => add((await c.query(`${select} and (kind, key) in (select * from unnest($2::text[], $3::text[]))`, [account, wanted.map((w) => w[0]), wanted.map((w) => w[1])])).rows)
  await read(commands.map((x) => [x.kind, x.key]))
  const owners = commands.filter((x) => x.kind === "checklistItem" && !x.delete).map((x) => String(x.set?.eventUid ?? rows.get(rowKey(x.kind, x.key))?.data.eventUid))
  if (owners.length > 0) await read(owners.map((o) => ["personalEvent", o]))

  const events = commands.filter((x) => x.kind === "personalEvent").map((x) => x.key)
  if (events.length > 0) add((await c.query(`${select} and kind = 'checklistItem' and data->>'eventUid' = any($2)`, [account, events])).rows)

  const tokens = commands.filter((x) => x.kind === "calendar" && x.set?.token).map((x) => String(x.set!.token))
  if (tokens.length > 0) add((await c.query(`${select} and kind = 'calendar' and not deleted`, [account])).rows)
  const feeds = tokens.length > 0 ? (await c.query("select token, url from calendar where token = any($1)", [tokens])).rows : []

  const creates = commands.some((x) => x.set && !rows.has(rowKey(x.kind, x.key)))
  const counts = creates ? (await c.query("select kind, count(*)::int as n from sync_record where account_id = $1 and not deleted group by kind", [account])).rows : []
  return { rows, feeds: new Map(feeds.map((f) => [f.token, f.url])), counts: new Map(counts.map((r) => [r.kind, r.n])), started: new Map([...rows].map(([k, r]) => [k, r.version])) }
}

async function save(c: PoolClient, account: string, loaded: Loaded, version: number, remember: { id: string; result: unknown }[]): Promise<void> {
  await c.query(
    `insert into sync_record (account_id, kind, key, version, deleted, data, unique_key, stamps, gone, gone_with, blank)
     select $1, r.* from jsonb_to_recordset($2::jsonb) as r(kind text, key text, version bigint, deleted boolean, data jsonb, unique_key text, stamps jsonb, gone jsonb, gone_with text, blank boolean)
     on conflict (account_id, kind, key) do update
       set version = excluded.version, deleted = excluded.deleted, data = excluded.data, unique_key = excluded.unique_key, stamps = excluded.stamps,
           gone = excluded.gone, gone_with = excluded.gone_with, blank = excluded.blank, updated_at = now()`,
    [account, JSON.stringify([...loaded.rows.values()].sort((a, b) => a.version - b.version))])
  await c.query("insert into sync_command (account_id, id, result) select $1, (r->>'id')::uuid, r->'result' from jsonb_array_elements($2::jsonb) r on conflict do nothing", [account, JSON.stringify(remember)])
  await c.query("update sync_account set version = $2 where account_id = $1", [account, version])
}

export type Env = { pool: Pool; rules: Rules; now: () => number }
const NOBODY: Sender = { device: "?", sentAt: 0, mono: 0, boot: "?" }
// The row lock makes one account's pushes run one after another, so commit order is counter order.
const lock = async (c: PoolClient, account: string): Promise<Account> => (await c.query(`${ACCOUNT} for update`, [account])).rows[0]

function merger(account: Account, loaded: Loaded, ctx: Context) {
  let version = account.version
  return { version: () => version, apply: (change: Change) => apply(change, loaded, (row) => (row.version = ++version), ctx) }
}

// --- A1: push and pull, one id per change ------------------------------------------------------------

/** F3: the ids of the edits that this one replaced get the same answer, so a copied phone cannot bring them back. */
const remembered = (x: Command, result: Applied) =>
  [{ id: x.id, result }, ...(result.status === "refused" ? [] : (x.also ?? []).map((id) => ({ id, result: x.delete ? { ...result, status: "gone" as const } : result })))]

export async function push({ pool, rules, now }: Env, body: PushRequest, beforeCommit?: () => Promise<void>): Promise<PushResponse | Reset> {
  return transaction(pool, async (c) => {
    const account = await lock(c, body.account)
    const { epoch, base } = account
    if (epoch !== body.epoch) return { epoch, base, reset: true }
    const known = await c.query("select id, result from sync_command where account_id = $1 and id = any($2)", [body.account, body.commands.flatMap((x) => [x.id, ...(x.also ?? [])])])
    const done = new Map<string, Applied>(known.rows.map((r) => [r.id, r.result]))
    const fresh = body.commands.filter((x) => !done.has(x.id))
    const loaded = await load(c, body.account, body.commands)
    const merge = merger(account, loaded, { rules, now: now(), from: body.from ?? NOBODY, fieldwise: false, seen: 0, allSoft: false })
    // An edit has seen the edits it replaced, also when their answer never reached the phone. Only the "typed" rules look at `base`.
    const seen = (x: Command) => (x.also ?? []).map((id) => done.get(id)).reduce((v, r) => (r?.status === "ok" ? Math.max(v, r.v ?? 0) : v), x.base ?? 0)
    for (const command of fresh) if (!done.has(command.id)) done.set(command.id, merge.apply({ ...command, base: seen(command) }))
    if (fresh.length > 0) await save(c, body.account, loaded, merge.version(), fresh.flatMap((x) => remembered(x, done.get(x.id)!)))
    await beforeCommit?.()
    // The record as it is now, for a repeated change and for a change that lost.
    const again = body.commands.filter((x: Command) => !fresh.includes(x) || done.get(x.id)!.status === "older" || (rules.deletes === "revive" && done.get(x.id)!.status === "gone"))
    const records = again.map((x) => loaded.rows.get(rowKey(x.kind, x.key))).filter((r) => r !== undefined).map(toWire)
    return { epoch, base, version: merge.version(), results: body.commands.map((x) => ({ id: x.id, ...done.get(x.id)! })), records }
  })
}

async function open(pool: Pool, account: string): Promise<Account> {
  const read = async () => (await pool.query(ACCOUNT, [account])).rows[0]
  const found = await read()
  if (found) return found
  await pool.query("insert into sync_account (account_id) values ($1) on conflict do nothing", [account])
  return read()
}

export async function pull({ pool }: Env, body: PullRequest): Promise<PullResponse | Reset> {
  const { epoch, base, version } = await open(pool, body.account) // Read before the records: a later push can only add to them.
  if ((body.epoch !== null && epoch !== body.epoch) || body.cursor > version) return { epoch, base, reset: true }
  const { rows } = await pool.query(`select ${COLUMNS} from sync_record where account_id = $1 and version > $2 order by version limit $3`, [body.account, body.cursor, body.limit])
  const more = rows.length === body.limit
  // Read after the records. A push in between makes the count differ once: that costs one download, never data.
  const count = more ? undefined : (await pool.query("select count(*)::int as n from sync_record where account_id = $1 and not deleted", [body.account])).rows[0].n
  return { epoch, base, records: rows.map(toWire), cursor: rows.at(-1)?.version ?? body.cursor, more, count }
}

// --- A2: one call, one frozen batch, soft changes ----------------------------------------------------

export async function sync({ pool, rules, now }: Env, body: SyncRequest, beforeCommit?: () => Promise<void>): Promise<SyncResponse | Reset> {
  if (!body.batch) await open(pool, body.account)
  return transaction(pool, async (c) => {
    const { batch, cursor } = body
    const account: Account = batch ? await lock(c, body.account) : (await c.query(ACCOUNT, [body.account])).rows[0]
    const { epoch, base } = account
    const known = batch ? (await c.query("select result from sync_command where account_id = $1 and id = $2", [body.account, batch.id])).rows[0]?.result as Result[] | undefined : undefined
    if ((body.epoch !== null && body.epoch !== epoch) || cursor > account.version) return { epoch, base, reset: true, results: known ?? null }
    const changedSince = async (limit: number): Promise<Row[]> =>
      (await c.query(`select ${COLUMNS} from sync_record where account_id = $1 and version > $2 order by version limit $3`, [body.account, cursor, limit])).rows
    const behind = await changedSince(body.limit + 1)
    if (behind.length > body.limit) { // Too far behind: read first, the same batch comes again later.
      const page = behind.slice(0, body.limit)
      return { epoch, base, results: null, records: page.map(toWire), cursor: page.at(-1)!.version, more: true }
    }
    const live = async (): Promise<number> => (await c.query("select count(*)::int as n from sync_record where account_id = $1 and not deleted", [body.account])).rows[0].n
    if (!batch) return { epoch, base, results: null, records: behind.map(toWire), cursor: account.version, more: false, count: await live() }
    let results = known, version = account.version
    const loaded = await load(c, body.account, batch.changes)
    if (!results) {
      const allSoft = batch.retry && batch.seen <= account.forgotten && account.forgotten > 0
      const merge = merger(account, loaded, { rules, now: now(), from: body.from ?? NOBODY, fieldwise: true, seen: batch.seen, allSoft })
      results = batch.changes.map((change, i) => ({ id: String(i), ...merge.apply(change) }))
      version = merge.version()
      await save(c, body.account, loaded, version, [{ id: batch.id, result: results }])
    }
    const records = new Map((await changedSince(100000)).map((r) => [rowKey(r.kind, r.key), toWire(r)]))
    for (const x of batch.changes) { const row = loaded.rows.get(rowKey(x.kind, x.key)); if (row) records.set(rowKey(x.kind, x.key), toWire(row)) }
    await beforeCommit?.()
    return { epoch, base, results, records: [...records.values()].sort((a, b) => a.version - b.version), cursor: version, more: false, count: await live() }
  }, body.batch ? "begin" : "begin isolation level repeatable read read only")
}

// --- A3: one call, whole account back ----------------------------------------------------------------

type Remembered = { refused: WholeResponse["refused"]; merged: WholeResponse["merged"] }
export async function whole({ pool, rules, now }: Env, body: WholeRequest, beforeCommit?: () => Promise<void>): Promise<WholeResponse> {
  if (!body.batch) await open(pool, body.account)
  return transaction(pool, async (c) => {
    const { batch } = body
    const account: Account = batch ? await lock(c, body.account) : (await c.query(ACCOUNT, [body.account])).rows[0]
    const { epoch, base: restored } = account
    let version = account.version, applied = false, exact = body.epoch === epoch && body.version === version
    let told: Remembered = { refused: [], merged: [] }
    if (batch && body.epoch === epoch) {
      applied = true
      const known = (await c.query("select result from sync_command where account_id = $1 and id = $2", [body.account, batch.id])).rows[0]?.result as Remembered | undefined
      if (known) { told = known; exact = false } else {
        const loaded = await load(c, body.account, batch.changes)
        const merge = merger(account, loaded, { rules, now: now(), from: body.from ?? NOBODY, fieldwise: true, seen: 0, allSoft: false })
        for (const change of batch.changes) {
          const { kind, key } = change
          if (change.set && !change.create && !loaded.rows.has(rowKey(kind, key))) { exact = false; continue } // Unknown here: the client looks again.
          const r = merge.apply(change)
          if (r.status !== "ok") exact = false
          if (r.status === "refused") told.refused.push({ kind, key, fields: r.fields ?? [], reason: r.code! })
          if (r.status === "merged") told.merged.push({ from: key, to: r.into! })
        }
        version = merge.version()
        await save(c, body.account, loaded, version, [{ id: batch.id, result: told }])
      }
    }
    const records = exact ? null : (await c.query(`select ${COLUMNS} from sync_record where account_id = $1 and not deleted order by version`, [body.account])).rows.map(toWire)
    await beforeCommit?.()
    return { epoch, restored, version, applied, ...told, records }
  }, body.batch ? "begin" : "begin isolation level repeatable read read only")
}
