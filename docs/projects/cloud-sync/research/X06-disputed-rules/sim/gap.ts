import pg from "pg"

// The commit-order gap, for real: two transactions of one account on two connections, and a reader.
const pool = new pg.Pool({ host: process.env.PGHOST ?? "127.0.0.1", port: Number(process.env.PGPORT ?? 5432), user: "postgres" })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
await pool.query("drop schema if exists gap cascade; create schema gap; create sequence gap.seq")
await pool.query("create table gap.account (id int primary key, version bigint not null); insert into gap.account values (1, 0)")
await pool.query("create table gap.item (name text, cursor text, n numeric)")

const cursors = {
  "Postgres sequence": async (c: pg.PoolClient) => (await c.query("select nextval('gap.seq')::text as n")).rows[0].n,
  "updated_at = now()": async (c: pg.PoolClient) => (await c.query("select (extract(epoch from now()) * 1000000)::bigint::text as n")).rows[0].n,
  "per-account counter": async (c: pg.PoolClient) => (await c.query("update gap.account set version = version + 1 where id = 1 returning version::text as n")).rows[0].n,
}
for (const [kind, take] of Object.entries(cursors)) {
  const a = await pool.connect(), b = await pool.connect()
  let cursor = "0"
  const read = async (who: string) => {
    const { rows } = await pool.query("select name, n::text from gap.item where cursor = $1 and n > $2 order by n", [kind, cursor])
    cursor = rows.at(-1)?.n ?? cursor
    console.log(`  ${who}: sees [${rows.map((r) => r.name)}]`)
    return rows.map((r) => r.name)
  }
  console.log(kind)
  await a.query("begin")
  await a.query("insert into gap.item values ('A', $1, $2)", [kind, await take(a)]) // phone A takes its number, then is slow
  const second = (async () => {
    await b.query("begin")
    await b.query("insert into gap.item values ('B', $1, $2)", [kind, await take(b)])
    await b.query("commit")
    return Date.now()
  })()
  const finished = await Promise.race([second, sleep(150)])
  console.log(`  B ${finished ? "commits while A is still open" : "waits for A"}`)
  const seen = await read("laptop, first pull ")
  await a.query("commit")
  await second
  seen.push(...(await read("laptop, second pull")), ...(await read("laptop, third pull ")))
  console.log(`  => ${seen.includes("A") ? "nothing lost" : "A IS NEVER SEEN"}`)
  a.release(); b.release()
}
await pool.query("drop schema gap cascade")
await pool.end()
