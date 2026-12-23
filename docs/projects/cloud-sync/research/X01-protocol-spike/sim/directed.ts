import pg from "pg"
import type { Action, Script } from "./script.ts"
import type { Variant } from "./variant.ts"
import { World } from "./world.ts"

// Hand-written scripts for rare paths. node sim/directed.ts <variant module>
// The value of an edit alternates between a text and "cleared", which is why some edits come in pairs.
const script = (kinds: number[], shared: number, actions: Action[], more: Partial<Script> = {}): Script =>
  ({ devices: 2, signedIn: true, oldApp: false, accounts: 1, kinds, shared, muted: [], actions, ...more })
const edit = (d: number, kind: number, field: number): Action => ({ a: "edit", d, kind, n: 0, field })
const sync = (d: number): Action => ({ a: "sync", d, fates: [] })
const note = 3, emoji = 2, title = 0

/** The document client asks for the latest version before it writes, so its write is the second request. */
const readsFirst = process.argv[2]!.includes("doc")

export const SCRIPTS: Record<string, Script> = {
  "a cleared note stays cleared after Keep and return": script([5], 1, [
    edit(0, 0, note), edit(0, 0, note), sync(0), sync(1), { a: "signOut", d: 1, mode: "keep" }, edit(0, 0, note), sync(0), { a: "signIn", d: 1, account: 0, choice: "add" }]),
  "lost answer, Keep, newer edit elsewhere, return (no restore)": script([5], 1, [
    edit(1, 0, title), { a: "step", d: 1, fate: "loseResponse" }, { a: "signOut", d: 1, mode: "keep" }, sync(0), edit(0, 0, title), sync(0), { a: "signIn", d: 1, account: 0, choice: "add" }]),
  "two pushes at once, one slow to commit, a third phone reads": script([5, 1], 2, [
    edit(0, 0, title), edit(1, 1, title), { a: "overlap", first: 0, second: 1, reader: 2 }], { devices: 3 }),
  "accepted, then a server restore before the next pull": script([5], 1, [
    { a: "signIn", d: 0, account: 0, choice: "add" }, sync(0), { a: "snapshot" }, edit(0, 0, title), { a: "step", d: 0, fate: "ok" }, { a: "restore" }], { signedIn: false }),
  "the same request twice at the same moment": script([5], 1, [
    edit(1, 0, title), { a: "step", d: 1, fate: "twice" }]),
  "a phone moves a task while another phone moves another one": script([2], 5, [
    { a: "move", d: 0, n: 0, to: 2 }, { a: "move", d: 1, n: 4, to: 1 }, sync(0), sync(1)]),
  "one phone moves the start of an event, another moves its end": script([1], 1, [
    edit(0, 0, 2), edit(1, 0, 10), sync(0), sync(1)]),
  "a task deleted while signed out comes back at sign-in": script([2], 1, [
    { a: "signOut", d: 1, mode: "keep" }, { a: "delete", d: 1, kind: 0, n: 0 }, { a: "signIn", d: 1, account: 0, choice: "add" }]),
  "a write is accepted, its answer is lost, another phone edits the same field": script([5], 1, [
    edit(1, 0, title), { a: "sync", d: 1, fates: readsFirst ? ["ok", "loseResponse", "loseRequest", "loseRequest"] : ["loseResponse", "loseRequest", "loseRequest"] }, sync(0), edit(0, 0, title), sync(0)]),
  "an event is deleted while another phone adds a task to it": script([1, 2], 2, [
    { a: "add", d: 1, kind: 1, n: 0 }, { a: "delete", d: 0, kind: 0, n: 0 }, sync(0), sync(1)]),
  "an app update brings a field the old app skipped": script([5], 1, [
    edit(0, 0, emoji), edit(0, 0, emoji), sync(0), sync(1), { a: "upgrade", d: 1 }], { oldApp: true }),
}

const module = await import(new URL(process.argv[2]!, `file://${process.cwd()}/`).href)
const variant: Variant = module.default
const connection = { host: process.env.PGHOST ?? "127.0.0.1", port: Number(process.env.PGPORT ?? 5432), user: "postgres" }
const database = `x01_directed_${process.pid}`
const admin = new pg.Client(connection)
await admin.connect()
await admin.query(`create database ${database}`)
const pool = new pg.Pool({ ...connection, database, max: 8 })
await pool.query(variant.schema)
for (const [name, s] of Object.entries(SCRIPTS)) {
  const world = new World(variant, pool, s, process.argv.includes("--trace"))
  const result = await world.run().then(() => "ok", (e: Error) => `FAILS ${e.message.slice(0, 220)}`)
  console.log(`${variant.name} | ${name} | ${result}`)
  if (process.argv.includes("--trace")) console.log(world.trace.join("\n"))
}
await pool.end()
await admin.query(`drop database ${database}`)
await admin.end()
