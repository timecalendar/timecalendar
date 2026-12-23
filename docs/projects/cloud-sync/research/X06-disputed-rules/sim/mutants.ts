import { cpSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { spawn } from "node:child_process"
import { join } from "node:path"

// Each planted bug is a text patch on a copy of the sources, so the real files carry no test switches.
// node sim/mutants.ts [--only 4,7] [--runs 1500] [--jobs 5] [--limit 75]
type Patch = [file: string, find: string, replace: string, every?: "every"]
const server = "src/server.ts", client = "src/client.ts", world = "sim/world.ts"
export const MUTANTS: Record<string, { what: string; patches: Patch[] }> = {
  "R06-1": { what: "latest row wins instead of latest field", patches: [[client, "this.enqueue(kind, key, send)\n", "this.enqueue(kind, key, withoutNulls(this.store.get(kind, key)!))\n"]] },
  "R06-2": { what: "cursor saved before the data", patches: [[client, `    this.store.transaction(() => {
      for (const record of records) this.applyRecord(record)
      this.db.prepare("DELETE FROM sync_outbox WHERE accepted <= ?").run(cursor)
      this.db.prepare("UPDATE sync_state SET cursor = ?").run(cursor)
    })`, `    this.db.prepare("UPDATE sync_state SET cursor = ?").run(cursor)
    this.store.transaction(() => {
      for (const record of records) this.applyRecord(record)
      this.db.prepare("DELETE FROM sync_outbox WHERE accepted <= ?").run(cursor)
    })`]] },
  "X-16": { what: "an accepted command is forgotten before a pull has passed it (R06 as written; bug found in this prototype)", patches: [[client, "this.db.prepare(\"UPDATE sync_outbox SET accepted = ? WHERE command_id = ?\").run(version, result.id)", "this.db.prepare(\"DELETE FROM sync_outbox WHERE command_id = ?\").run(result.id)"]] },
  "R06-3": { what: "a record missing from a full pull is deleted locally", patches: [[client, `            if (this.pending(kind, key).some((p) => isComplete(kind, p.patch))) continue
            this.dropPending(kind, key)
            this.enqueue(kind, key, withoutNulls(local))`, `            this.dropLocal(kind, key)`]] },
  "R01-R6": { what: "R01's rule: a CLEAN record missing from a full pull is deleted, unsent ones are kept", patches: [[client, `            this.dropPending(kind, key)
            this.enqueue(kind, key, withoutNulls(local))`, `            if (!fresh && this.pending(kind, key).length === 0) this.dropLocal(kind, key)
            else { this.dropPending(kind, key); this.enqueue(kind, key, withoutNulls(local)) }`]] },
  "R06-4": { what: "server does not remember command UUIDs", patches: [[server, "new Map<string, Result>(known.rows.map((r) => [r.id, r.result]))", "new Map<string, Result>()"], [server, "from jsonb_array_elements($2::jsonb) r\"", "from jsonb_array_elements($2::jsonb) r on conflict do nothing\""]] },
  "R06-5": { what: "server key is the record id alone", patches: [[server, "primary key (account_id, kind, key)", "primary key (kind, key)"], [server, "on conflict (account_id, kind, key)", "on conflict (kind, key)"]] },
  "R06-6": { what: "a move renumbers every item", patches: [[world, "for (const [id, position] of planMove(items, key, to % items.length))", `const rest = items.filter(([k]) => k !== key); rest.splice(to % items.length, 0, [key, ""])
      const keys = generateNKeysBetween(items.at(-1)![1].position as string, null, rest.length + ++this.values).slice(-rest.length) // Fresh keys: the oracle needs unique values.
      for (const [id, position] of rest.map(([k], i): [string, string] => [k, keys[i]!]))`], [world, 'import type { Pool } from "pg"', 'import { generateNKeysBetween } from "fractional-indexing"\nimport type { Pool } from "pg"']] },
  "R06-7a": { what: "cursor from a Postgres sequence, no account lock", patches: [
    [server, "create table sync_account (", "create sequence sync_seq;\ncreate table sync_account ("],
    [server, "where account_id = $1 for update\"", "where account_id = $1\""],
    [server, "(kind, key) in (select * from unnest($2::text[], $3::text[]))`", "(kind, key) in (select * from unnest($2::text[], $3::text[])) for update`"],
    [server, "    for (const command of fresh)", "    const numbers = (await c.query(\"select nextval('sync_seq')::int as n from generate_series(1, 50)\")).rows.map((r) => r.n)\n    for (const command of fresh)"],
    [server, "row.version = ++version", "row.version = numbers.shift()"],
    // Writing the account row at all would make pushes wait for each other, which hides the gap.
    [server, "      await c.query(\"update sync_account set version = $2 where account_id = $1\", [body.account, version])\n", ""],
    [server, " || body.cursor > version", ""]] },
  "V5b": { what: "cursor from updated_at = now(), no account lock", patches: [
    [server, "version::int", "version::float8", "every"],
    [server, "create unique index sync_record_version", "create index sync_record_version"],
    [server, "where account_id = $1 for update\"", "where account_id = $1\""],
    [server, "(kind, key) in (select * from unnest($2::text[], $3::text[]))`", "(kind, key) in (select * from unnest($2::text[], $3::text[])) for update`"],
    [server, "    for (const command of fresh)", "    const now = (await c.query(\"select (extract(epoch from now()) * 1000000)::float8 as n\")).rows[0].n\n    for (const command of fresh)"],
    [server, "row.version = ++version", "row.version = version = now"],
    [server, "      await c.query(\"update sync_account set version = $2 where account_id = $1\", [body.account, version])\n", ""],
    [server, " || body.cursor > version", ""],
    [server, "more: rows.length === body.limit", "more: false"],
    [server, "body.cursor, body.limit]", "body.cursor, 1000000]"]] },
  "V3": { what: "last write by client clock, per field", patches: [
    [server, "  unique_key text,  ", "  stamps     jsonb   not null default '{}',\n  unique_key text,  "],
    [server, "deleted, data, unique_key from sync_record where account_id = $1\"", "deleted, data, stamps, unique_key from sync_record where account_id = $1\""],
    [server, "version, deleted, data, unique_key)\n", "version, deleted, data, stamps, unique_key)\n"],
    [server, "data jsonb, unique_key text)", "data jsonb, stamps jsonb, unique_key text)"],
    [server, "data = excluded.data,", "data = excluded.data, stamps = excluded.stamps,"],
    [server, "    Object.assign(row.data, set)\n", "    for (const [f, v] of Object.entries(set)) if (command.at >= (row.stamps[f] ?? 0)) { row.data[f] = v; row.stamps[f] = command.at }\n"],
    [server, "data: { ...set }, unique_key", "data: { ...set }, stamps: Object.fromEntries(Object.keys(set).map((f) => [f, command.at])), unique_key"],
    ["src/client-schema.ts", "  refused text ", "  at integer,\n  refused text "],
    [client, "INSERT INTO sync_outbox (command_id, kind, key, patch) VALUES (?, ?, ?, ?)", "INSERT INTO sync_outbox (command_id, kind, key, patch, at) VALUES (?, ?, ?, ?, ?)"],
    [client, "patch && JSON.stringify(patch))", "patch && JSON.stringify(patch), this.options.now())"],
    [client, "key: p.key, ...(p.patch", "key: p.key, at: p.at, ...(p.patch"]] },
  "V3b": { what: "last write by client clock, whole record (what an updatedAt column gives)", patches: [
    [server, "  unique_key text,  ", "  stamps     jsonb   not null default '{}',\n  unique_key text,  "],
    [server, "deleted, data, unique_key from sync_record where account_id = $1\"", "deleted, data, stamps, unique_key from sync_record where account_id = $1\""],
    [server, "version, deleted, data, unique_key)\n", "version, deleted, data, stamps, unique_key)\n"],
    [server, "data jsonb, unique_key text)", "data jsonb, stamps jsonb, unique_key text)"],
    [server, "data = excluded.data,", "data = excluded.data, stamps = excluded.stamps,"],
    [server, "    Object.assign(row.data, set)\n", "    for (const [f, v] of Object.entries(set)) if (command.at >= (row.stamps[f] ?? 0)) { row.data[f] = v; row.stamps[f] = command.at }\n"],
    [server, "data: { ...set }, unique_key", "data: { ...set }, stamps: Object.fromEntries(Object.keys(set).map((f) => [f, command.at])), unique_key"],
    ["src/client-schema.ts", "  refused text ", "  at integer,\n  refused text "],
    [client, "INSERT INTO sync_outbox (command_id, kind, key, patch) VALUES (?, ?, ?, ?)", "INSERT INTO sync_outbox (command_id, kind, key, patch, at) VALUES (?, ?, ?, ?, ?)"],
    [client, "patch && JSON.stringify(patch))", "patch && JSON.stringify(patch), this.options.now())"],
    [client, "key: p.key, ...(p.patch", "key: p.key, at: p.at, ...(p.patch"],
    [client, "this.enqueue(kind, key, send)\n", "this.enqueue(kind, key, withoutNulls(this.store.get(kind, key)!))\n"]] },
  "R06-8": { what: "start and end merge separately", patches: [
    [server, "    Object.assign(row.data, set)", "    Object.assign(row.data, set, set.time ? { time: { ...(row.data.time as object), ...(set.time as object) } } : {})"],
    [server, "!field.check(value)", "!(name === 'time' || field.check(value))"],
    [client, "      this.enqueue(kind, key, send)", "      const was = now?.time as Data | undefined\n      if (was && send.time) send = { ...send, time: Object.fromEntries(Object.entries(send.time).filter(([f, v]) => was[f] !== v)) }\n      this.enqueue(kind, key, send)"],
    [client, "Object.assign({}, data, ...pending.map((p) => p.patch)))", "Object.assign({}, data, ...pending.map((p) => p.patch), data.time ? { time: Object.assign({}, data.time, ...pending.map((p) => p.patch?.time)) } : {}))"]] },
  "R06-9": { what: "deletes made while signed out are sent", patches: [[client, `if (state === "kept") this.dropPending(k, id)
        if (state === "connected")`, `if (state !== "never")`]] },
  "R06-10": { what: "a pull creates new commands", patches: [[client, "    this.store.put(kind, key, Object.assign({}, data, ...pending.map((p) => p.patch)))", "    this.store.put(kind, key, Object.assign({}, data, ...pending.map((p) => p.patch)))\n    if (pending.length === 0) this.enqueue(kind, key, data)"]] },
  "R06-11": { what: "undo restores the task under its old id", patches: [[world, "phone.client.save(undo.kind, this.uuid(), undo.data)", "phone.client.save(undo.kind, undo.key, undo.data)"]] },
  "X-0": { what: "a full merge gives unsent creates a new UUID (bug found in this prototype)", patches: [[client, "            if (this.pending(kind, key).some((p) => isComplete(kind, p.patch))) continue\n", ""]] },
  "R06-lit-fill": { what: "R06 2.3 as written: local fills every empty cloud field, also one that was cleared", patches: [[client, "!(f in record.data!)))", "(record.data![f] ?? null) === null))"]] },
  "R06-lit-restore": { what: "R06 2.3 as written: after a server restore the cloud value wins", patches: [[client, "const ahead = !fresh && before.epoch !== stage.epoch && before.cursor > base", "const ahead = false"]] },
  "X-15": { what: "a repeated command returns its result but not the current record (R06 as written)", patches: [[client, "      for (const record of records) this.applyRecord(record)\n    })\n  }\n\n  private applyPull", "    })\n  }\n\n  private applyPull"]] },
  "X-1": { what: "no account row lock", patches: [[server, "where account_id = $1 for update\"", "where account_id = $1\""]] },
  "X-2": { what: "command UUIDs checked before the lock is taken", patches: [[server, "    // The row lock makes", "    const known = await c.query(\"select id, result from sync_command where account_id = $1 and id = any($2)\", [body.account, body.commands.map((x) => x.id)])\n    // The row lock makes"], [server, "    const known = await c.query(\"select id, result from sync_command where account_id = $1 and id = any($2)\", [body.account, body.commands.map((x) => x.id)])\n    const done", "    const done"], [server, "from jsonb_array_elements($2::jsonb) r\"", "from jsonb_array_elements($2::jsonb) r on conflict do nothing\""]] },
  "X-3": { what: "a repeated command answers a plain ok instead of its first result", patches: [[server, "known.rows.map((r) => [r.id, r.result])", "known.rows.map((r) => [r.id, { id: r.id, status: 'ok' }])"]] },
  "X-4": { what: "epoch not changed after a restore", patches: [["sim/variant.ts", "insert into sync_account (account_id, version, base) values ($1, $2, $2)\", [account, version]", "insert into sync_account (account_id, version, base, epoch) values ($1, $2, $2, $3)\", [account, version, (saved as { epoch: string }).epoch]"], ["sim/variant.ts", "return { version, records, commands }", "return { version, records, commands, epoch: (await pool.query('select epoch from sync_account where account_id = $1', [account])).rows[0].epoch }"]] },
  "X-5": { what: "return after Keep resumes from the old cursor", patches: [[client, "    this.joining = { account, fresh }\n", "    if (!fresh) { this.db.exec(\"UPDATE sync_state SET state = 'connected'\"); return }\n    this.joining = { account, fresh }\n"], [world, "phone.joining = account })", "phone.joining = account })\n    if (phone.client.state().state === 'connected') { phone.connected = true; phone.joining = null }"]] },
  "X-6": { what: "no full pull after an app upgrade", patches: [[client, " || s.schema_version < this.options.schemaVersion", ""]] },
  "X-7": { what: "a pull overwrites unsent changes", patches: [[client, "Object.assign({}, data, ...pending.map((p) => p.patch))", "data"]] },
  "X-8": { what: "a pull brings back a record whose delete is unsent", patches: [[client, "    if (pending.some((p) => p.patch === null)) return\n", ""]] },
  "X-9": { what: "server does not delete the tasks of a deleted event", patches: [[server, "if (command.kind === \"personalEvent\")", "if (false)"]] },
  "X-10": { what: "saving sends unchanged fields too (R06 C17)", patches: [[client, "!now || canonical(v) !== canonical(now[f])", "true"]] },
  "X-11": { what: "edits made while signed out are not queued", patches: [[client, "if (this.state().state === \"never\") return", "if (this.state().state !== \"connected\") return"]] },
  "X-12": { what: "a new UUID for every retry", patches: [[client, "rows.map((p) => ({ id: p.command_id,", "rows.map((p) => ({ id: this.fresh(p.command_id),"], [client, "  private enqueue(", "  private fresh(old: string): string {\n    const id = this.options.uuid()\n    this.db.prepare(\"UPDATE sync_outbox SET command_id = ? WHERE command_id = ?\").run(id, old)\n    return id\n  }\n\n  private enqueue("]] },
  "X-13": { what: "a late task for a deleted event is accepted", patches: [[server, "  if (command.kind === \"checklistItem\" && rows.get(rowKey(\"personalEvent\", String(set.eventUid)))?.deleted) return { status: \"gone\" }\n", ""]] },
  "X-14": { what: "a refused command blocks the queue", patches: [[client, "this.db.prepare(\"UPDATE sync_outbox SET refused = ? WHERE command_id = ?\").run(result.code!, result.id)", "void 0"]] },
}

export function plant(id: string, dir = `/tmp/cloud-sync-spikes/mutants/${id}`): string {
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  for (const part of ["src", "sim"]) cpSync(part, join(dir, part), { recursive: true })
  for (const link of ["node_modules", "mobile-migrations", "package.json"]) symlinkSync(join(process.cwd(), link), join(dir, link))
  for (const [file, find, replace, every] of MUTANTS[id]!.patches) {
    const text = readFileSync(join(dir, file), "utf8")
    if (every ? !text.includes(find) : text.split(find).length !== 2) throw new Error(`${id}: patch does not match exactly once in ${file}: ${find.slice(0, 80)}`)
    writeFileSync(join(dir, file), every ? text.replaceAll(find, () => replace) : text.replace(find, () => replace))
  }
  return dir
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const option = (name: string, fallback: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1]! : fallback)
  const ids = option("only", "") ? option("only", "").split(",") : Object.keys(MUTANTS)
  const jobs = ids.map((id) => ({ id, dir: plant(id) }))
  const work = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { id, dir } = job
      const output = await new Promise<string>((done) => {
        let text = ""
        const child = spawn("node", ["sim/run.ts", "sim/core.ts", "--runs", option("runs", "1500"), "--seed", option("seed", "1"), "--length", option("length", "50"), "--without", id === "R06-8" ? "tooLong" : option("without", ""), ...(args.includes("--no-shrink") ? ["--no-shrink"] : [])], { cwd: dir, env: { ...process.env, VARIANT: id, ERRORS_ARE_500: "1" } })
        const timer = setTimeout(() => { text += "\n(stopped at the time limit)"; child.kill() }, Number(option("limit", "75")) * 1000)
        child.stdout.on("data", (d) => (text += d))
        child.stderr.on("data", (d) => (text += d))
        child.on("close", () => { clearTimeout(timer); done(text) })
      })
      if (args.includes("--no-shrink")) { console.log(`${id} | ${MUTANTS[id]!.what} | ${output.split("\n").find((l) => l.includes("first failure") || l.includes(": ok"))?.slice(id.length + 2) ?? output.slice(-200)}`); continue }
      console.log(`### ${id}: ${MUTANTS[id]!.what}\n${output.trim()}\n`)
    }
  }
  await Promise.all(Array.from({ length: Number(option("jobs", "5")) }, work))
}
