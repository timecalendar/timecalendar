import type { Pool } from "pg"
import { KINDS, type Data, type Kind } from "./shared.ts"

// Variant 4: one JSON document per account, replaced as a whole with If-Match.
export type Doc = Record<string, Data> // "kind/key" -> fields
export type GetRequest = { type: "get"; account: string; epoch: string | null; version: number }
export type PutRequest = { type: "put"; account: string; epoch: string; version: number; doc: Doc }
export type DocResponse = { epoch: string; base: number; version: number; doc?: Doc; conflict?: true; refused?: string[] }

export const DOC_SCHEMA_SQL = `
create table sync_document (
  account_id uuid primary key,
  epoch      uuid   not null default gen_random_uuid(),
  base       bigint not null default 0,
  version    bigint not null default 0,  -- the ETag
  doc        jsonb  not null default '{}'
);
create table calendar (token text primary key, url text not null);
`

export async function getDoc(pool: Pool, body: GetRequest): Promise<DocResponse> {
  await pool.query("insert into sync_document (account_id) values ($1) on conflict do nothing", [body.account])
  const { rows } = await pool.query(
    "select epoch, base::int, version::int, case when epoch::text = $2 and version = $3 then null else doc end as doc from sync_document where account_id = $1",
    [body.account, body.epoch, body.version])
  const { doc, ...rest } = rows[0]
  return doc ? { ...rest, doc } : rest // No doc: 304 Not Modified.
}

export async function putDoc(pool: Pool, body: PutRequest): Promise<DocResponse> {
  const refused = Object.entries(body.doc).filter(([name, data]) => !valid(name, data)).map(([name]) => name)
  if (refused.length > 0) return { epoch: body.epoch, base: 0, version: body.version, refused }
  const { rows } = await pool.query(
    "update sync_document set doc = $4, version = version + 1 where account_id = $1 and epoch = $2 and version = $3 returning epoch, base::int, version::int",
    [body.account, body.epoch, body.version, JSON.stringify(body.doc)])
  return rows[0] ?? { epoch: body.epoch, base: 0, version: body.version, conflict: true }
}

function valid(name: string, data: Data): boolean {
  const kind = KINDS[name.slice(0, name.indexOf("/")) as Kind]
  return Boolean(kind) && Object.entries(kind.fields).every(([f, d]) => (data[f] ?? null) === null ? !d.required : d.check(data[f]))
}
