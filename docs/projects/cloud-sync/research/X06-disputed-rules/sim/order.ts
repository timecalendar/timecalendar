import fc from "fast-check"
import pg from "pg"
import { core } from "./variant.ts"
import type { Action } from "./script.ts"
import { World } from "./world.ts"

// P10: two full phones, signed out, join one account. Either order must give the same set of records.
const connection = { host: process.env.PGHOST ?? "127.0.0.1", port: Number(process.env.PGPORT ?? 5432), user: "postgres" }
const admin = new pg.Client(connection)
await admin.connect()
await admin.query(`create database x01_order_${process.pid}`)
const pool = new pg.Pool({ ...connection, database: `x01_order_${process.pid}`, max: 4 })
await pool.query(core.schema)
let sameFields = 0, runs = 0
const join = async (local: Action[], order: number[]) => {
  const joins = order.flatMap((d): Action[] => [{ a: "signIn", d, account: 0, choice: "add" }, { a: "sync", d, fates: [] }])
  const world: any = new World(core, pool, { devices: 2, signedIn: false, oldApp: false, accounts: 1, kinds: [0, 1, 2, 3, 4, 5], shared: 0, muted: [], actions: [...local, ...joins] })
  await world.run()
  const dump: Map<string, any> = await world.server.dump(world.accounts[0])
  const named = [...dump].map(([k, v]) => [k.startsWith("calendar/") ? `calendar/${world.tokens.get(v.token)}` : k, { ...v, token: 0 }] as const).sort(([a], [b]) => (a < b ? -1 : 1))
  return { names: named.map(([k]) => k).join(), all: JSON.stringify(named) }
}
const local = fc.oneof(
  { weight: 3, arbitrary: fc.record({ a: fc.constant("add" as const), d: fc.nat({ max: 1 }), kind: fc.nat({ max: 5 }), n: fc.nat({ max: 5 }) }) },
  { weight: 1, arbitrary: fc.record({ a: fc.constant("edit" as const), d: fc.nat({ max: 1 }), kind: fc.nat({ max: 5 }), n: fc.nat({ max: 5 }), field: fc.nat({ max: 5 }) }) },
  { weight: 1, arbitrary: fc.record({ a: fc.constant("delete" as const), d: fc.nat({ max: 1 }), kind: fc.nat({ max: 2 }), n: fc.nat({ max: 5 }) }) })
const result = await fc.check(fc.asyncProperty(fc.array(local, { maxLength: 25, size: "max" }), async (actions) => {
  const a = await join(actions as Action[], [0, 1]), b = await join(actions as Action[], [1, 0])
  runs++
  if (a.all === b.all) sameFields++
  if (a.names !== b.names) throw new Error(`${a.names} != ${b.names}`)
}), { numRuns: Number(process.argv[2] ?? 300), seed: 5 })
console.log(result.failed ? `P10 FAILS: ${JSON.stringify(result.counterexample)} ${result.errorInstance}` : `P10 ok: same set of records in both orders, ${runs} pairs. In ${runs - sameFields} of them some field values differ, because the first phone to join wins a tie.`)
await pool.end()
await admin.query(`drop database x01_order_${process.pid}`)
await admin.end()
