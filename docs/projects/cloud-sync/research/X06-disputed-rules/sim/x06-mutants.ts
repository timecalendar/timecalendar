import { cpSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { spawn } from "node:child_process"
import { join } from "node:path"

// X06: planted bugs for F1, F2 and F3. Each one is a text patch on a copy of the sources.
// node sim/x06-mutants.ts [--only F1/ids,F3/also] [--jobs 12] [--limit 40] [--seeds 1,2]
type Patch = [file: string, find: string, replace: string]
const f1 = "src/client.ts", f3 = "src/ids-client.ts", f2 = "src/final-client.ts", server = "src/server.ts", variant = "sim/variant.ts"
const both = (what: string, patch: (file: string) => Patch[]) => ({ F1: { what, patches: patch(f1) }, F3: { what, patches: patch(f3) } })
const RESTORE: Patch[] = [
  [variant, "values ($1, $2, $2, $3)\", [account, version, forgotten])", "values ($1, $2, $2, $3)\", [account, version, forgotten])\n      await pool.query(\"update sync_account set epoch = $2 where account_id = $1\", [account, (saved as { epoch: string }).epoch])"],
  [variant, "return { ...version, records, commands }", "return { ...version, records, commands, epoch: (await pool.query(\"select epoch from sync_account where account_id = $1\", [account])).rows[0].epoch }"],
]
const shared: Record<string, Record<string, { what: string; patches: Patch[] }>> = {
  forgets: both("an accepted row is deleted at once, not after a pull", (f) => [[f, "this.db.prepare(\"UPDATE sync_outbox SET accepted = ? WHERE command_id = ?\").run(version, result.id)", "this.db.prepare(\"DELETE FROM sync_outbox WHERE command_id = ?\").run(result.id)"]]),
  newId: both("a new id at every try", (f) => [[f, "const commands = this.unsent(this.options.batch)\n", "const commands = this.unsent(this.options.batch).map((c) => ({ ...c, id: this.again(c.id) }))\n"], [f, "  private enqueue(", "  private again(old: string): string {\n    const id = this.options.uuid()\n    this.db.prepare(\"UPDATE sync_outbox SET command_id = ? WHERE command_id = ?\").run(id, old)\n    return id\n  }\n\n  private enqueue("]]),
  overwrites: both("a pull overwrites an unsent field", (f) => [[f, "Object.assign({}, data, ...pending.map((p) => p.patch))", "data"]]),
  noIds: both("the server does not remember ids", () => [[server, "const done = new Map<string, Applied>(known.rows.map((r) => [r.id, r.result]))", "const done = new Map<string, Applied>()"]]),
  oldEpoch: both("the epoch stays the same after a restore", () => RESTORE),
  noFull: both("no full download when the app version differs", (f) => [[f, " || s.schema_version !== this.options.schemaVersion", ""]]),
  undelete: both("a pull brings back a record whose delete is unsent", (f) => [[f, "    if (pending.some((p) => p.patch === null)) return\n", ""]]),
  allFields: both("saving sends unchanged fields too", (f) => [[f, "!now || canonical(v) !== canonical(now[f])", "true"]]),
  noRepair: both("nobody repairs after a restore", (f) => [[f, "const ahead = !fresh && before.epoch !== stage.epoch && before.cursor > base", "const ahead = false"]]),
  absent: both("a record missing from a full download is deleted here", (f) => [[f, "            this.dropPending(kind, key)\n            this.enqueue(kind, key, withoutNulls(local)" + (f === f1 ? ", false)" : ", [], false)"), "            this.dropLocal(kind, key)"]]),
  tasks: both("deleting an event leaves its tasks on the server", () => [[server, "if (change.kind === \"personalEvent\") for (const child of children()) if (!child.deleted) {", "if (false) for (const child of children()) if (!child.deleted) {"]]),
  createId: both("a full merge gives an unsent creation a new id", (f) => [[f, "            if (this.pending(kind, key).some((p) => isComplete(kind, p.patch))) continue\n", ""]]),
}
const F3: Record<string, { what: string; patches: Patch[] }> = {
  also: { what: "a new edit forgets the id it replaced", patches: [[f3, "return old.flatMap((o) => [...JSON.parse(o.also), o.command_id])", "return []"]] },
  alsoDelete: { what: "a delete forgets the ids it replaced", patches: [[f3, "this.enqueue(k, id, null, old)", "this.enqueue(k, id, null)"]] },
  alsoServer: { what: "the server ignores the replaced ids", patches: [[server, "(result.status === \"refused\" ? [] : (x.also ?? [])", "(true ? [] : (x.also ?? [])"]] },
  creation: { what: "a creation reads all fields when sending, not a fixed list", patches: [[f3, "{ set: this.read(p)! }", "{ set: isComplete(p.kind, this.read(p)) ? withoutNulls(this.store.get(p.kind, p.key)!) : this.read(p)! }"]] },
  asNull: { what: "a value that cannot be read is sent as null", patches: [[f3, "return readable.slice(0,", "return rows.slice(0,"]] },
  marker: { what: "a delete of an unknown record leaves no marker", patches: [[server, "if (!row) { // Never", "if (false) { // Never"]] },
  sameRow: { what: "a second edit reuses the row and id of the first", patches: [[f3, "if (!whole) for (const f of Object.keys(send)) this.enqueue(", "if (!whole) for (const f of Object.keys(send)) if (!this.db.prepare(\"SELECT 1 FROM sync_outbox WHERE accepted IS NULL AND kind = ? AND key = ? AND fields = ?\").get(kind, key, JSON.stringify([f]))) this.enqueue("]] },
}
const F2: Record<string, { what: string; patches: Patch[] }> = {
  newId: { what: "a new batch id at every try", patches: [[f2, "return request(s.epoch, s.cursor, { id: batch.id,", "return request(s.epoch, s.cursor, { id: this.options.uuid(),"]] },
  overwrites: { what: "a pull overwrites an unsent field", patches: [[f2, "const free = Object.entries(local).filter(([f, v]) => !rows.some((r) => r.field === f || (r.field === \"*\" && v !== null)))", "const free = Object.entries(local)"]] },
  noIds: { what: "the server does not remember batches", patches: [[server, "[body.account, batch.id])).rows[0]?.result as Result[] | undefined : undefined", "[body.account, batch.id])).rows[9]?.result as Result[] | undefined : undefined"]] },
  oldEpoch: { what: "the epoch stays the same after a restore", patches: RESTORE },
  firstTime: { what: "a new record keeps the time it was created at", patches: [[f2, "UPDATE sync_unsent SET refused = NULL, at = (SELECT now FROM sync_state) WHERE", "UPDATE sync_unsent SET refused = NULL WHERE"]] },
  zero: { what: "A02 5.1 as written: 0 against 0 lets the older copy win", patches: [[server, "(stored.t > mine.t || mine.t === 0)", "stored.t > mine.t"]] },
  noRaise: { what: "`base` of a waiting edit is not raised after an answer", patches: [[f2, "SET base = max(base, ?) WHERE", "SET base = max(base, 0 * ?) WHERE"]] },
  noCap: { what: "`base` is not capped at the restore point", patches: [[f2, "if (restored) this.db.prepare(\"UPDATE sync_unsent SET base = min(base, ?)\").run(restorePoint)", ""]] },
  deletes: { what: "deletes are caught by a trigger", patches: [[f2, "    for (const [field, column] of Object.entries(columns)) {", "    db.exec(`CREATE TRIGGER sync_${table}_delete AFTER DELETE ON ${table} ${on} BEGIN INSERT INTO sync_unsent (kind, key, field, at, base) SELECT '${kind}', OLD.${pk}, '-', now, cursor FROM sync_state; END`)\n    for (const [field, column] of Object.entries(columns)) {"]] },
  noFull: { what: "no full download when the app version differs", patches: [[f2, "UPDATE sync_state SET needs_full = 1 WHERE app <> ? AND phase <> 'off'", "UPDATE sync_state SET needs_full = needs_full WHERE app <> ? AND phase <> 'off'"]] },
  noCount: { what: "the count is not compared", patches: [[f2, "if (!response.more) this.compareCount(response.count!)", ""]] },
  byName: { what: "an answer deletes rows by name, not by `sent`", patches: [[f2, "    request.batch!.changes.forEach((change, i) => {", "    for (const c of request.batch!.changes) for (const f of c.delete ? ['-'] : ['*', ...Object.keys(c.set!)]) this.db.prepare(\"DELETE FROM sync_unsent WHERE kind = ? AND key = ? AND field = ?\").run(c.kind, c.key, f)\n    request.batch!.changes.forEach((change, i) => {"]] },
  echo: { what: "triggers stay on while server data is written", patches: [[f2, "UPDATE sync_state SET capture = 0\")\n      body()", "UPDATE sync_state SET capture = capture\")\n      body()"]] },
  undelete: { what: "a pull brings back a record whose delete is unsent", patches: [[f2, "    if (rows.some((r) => r.field === \"-\")) return\n", ""]] },
  noRepair: { what: "nobody repairs after a restore", patches: [[f2, "const ahead = restored && before.cursor > restorePoint", "const ahead = false && before.cursor > restorePoint"]] },
  absent: { what: "a record missing from a full download is deleted here", patches: [[f2, "if (!record) repair(kind, key, \"*\")", "if (!record) this.dropLocal(kind, key)"]] },
}
const F3T: Record<string, { what: string; patches: Patch[] }> = {
  zero: F2.zero!,
  noProof: { what: "the server does not use the replaced ids as proof", patches: [[server, "const seen = (x: Command) => (x.also ?? []).map(", "const seen = (x: Command) => ([] as string[]).map("]] },
  noCap: { what: "`base` is not capped at the restore point", patches: [[f3, "if (before.epoch !== stage.epoch) this.db.prepare(\"UPDATE sync_outbox SET base = min(base, ?)\").run(base)", ""]] },
  noAccepted: { what: "`base` ignores what the server took since the last pull", patches: [[f3, "Math.max(this.state().cursor, seen ?? 0)", "this.state().cursor"]] },
  noIds: shared.noIds!.F3!, also: F3.also!, noRepair: shared.noRepair!.F3!,
}
const all: Record<string, { what: string; patches: Patch[] }> = {}
for (const [id, m] of Object.entries(F3T)) all[`F3T/${id}`] = m
for (const d of ["F1", "F3"]) for (const [id, m] of Object.entries(shared)) all[`${d}/${id}`] = m[d]!
for (const [id, m] of Object.entries(F3)) all[`F3/${id}`] = m
for (const [id, m] of Object.entries(F2)) all[`F2/${id}`] = m

const args = process.argv.slice(2)
const option = (name: string, fallback: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1]! : fallback)
const HOME = "/tmp/cloud-sync-spikes/rules-mutants"

function plant(id: string): string {
  const dir = join(HOME, id.replace("/", "-"))
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  for (const part of ["src", "sim"]) cpSync(part, join(dir, part), { recursive: true })
  for (const link of ["node_modules", "mobile-migrations", "package.json"]) symlinkSync(join(process.cwd(), link), join(dir, link))
  for (const [file, find, replace] of all[id]?.patches ?? []) {
    const text = readFileSync(join(dir, file), "utf8")
    if (text.split(find).length !== 2) throw new Error(`${id}: patch does not match exactly once in ${file}: ${find.slice(0, 90)}`)
    writeFileSync(join(dir, file), text.replace(find, () => replace))
  }
  return dir
}
const node = (dir: string, id: string, limit: number, ...rest: string[]) => new Promise<string>((done) => {
  const design = id.slice(0, 2)
  const child = spawn("node", rest, { cwd: dir, env: { ...process.env, CLIENT: design, WINNER: design === "F2" || id.startsWith("F3T") ? "repaired" : "arrival", DELETES: "win", NET: "1", VARIANT: id } })
  let text = ""
  const timer = setTimeout(() => child.kill(), limit * 1000)
  child.stdout.on("data", (d) => (text += d)); child.stderr.on("data", (d) => (text += d))
  child.on("close", () => { clearTimeout(timer); done(text) })
})
// A star: the script ends well for the judge, but the older value wins or a deleted item is live.
const fails = (text: string) => text.split("\n").filter((l) => / \| (FAILS|ok \|.*(typed last|is live))/.test(l)).map((l) => l.split(" | ")[1]!.split(":")[0]! + (l.includes("| FAILS") ? "" : "*"))
const cases = async (id: string, dir: string) => { const [a, b, c] = [await node(dir, id, 50, "sim/cases.ts", "A"), await node(dir, id, 40, "sim/directed.ts", "sim/core.ts"), await node(dir, id, 40, "sim/cases.ts", "C")]; return [...fails(a), ...fails(b).map((f) => `X01 ${f}`), ...fails(c).map((f) => `C ${f}`)] }
const handOnly = args.includes("--hand")

const baseline: Record<string, string[]> = Object.fromEntries(await Promise.all(["F1", "F2", "F3", "F3T"].map(async (d) => [d, await cases(`${d}/none`, plant(`${d}/none`))])))
console.log("without a bug:", JSON.stringify(baseline))
const jobs = Object.keys(all).filter((id) => !option("only", "") || option("only", "").split(",").includes(id)).map((id) => ({ id, dir: plant(id) }))
await Promise.all(Array.from({ length: Number(option("jobs", "12")) }, async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const { id, dir } = job
    const hand = (await cases(id, dir)).filter((f) => !baseline[id.split("/")[0]!]!.includes(f))
    const found: string[] = []
    for (const seed of handOnly ? [] : option("seeds", "1,2").split(",")) {
      const text = await node(dir, id, Number(option("limit", "40")), "sim/run.ts", "sim/core.ts", "--runs", "400", "--seed", seed, "--no-shrink", "--without", "rollback,forward,forget")
      const first = text.match(/first failure after (\d+) scripts, [\d.]+s: (P\d+)/)
      found.push(first ? `seed ${seed}: ${first[2]} after ${first[1]}` : /: ok|no failure/.test(text) ? `seed ${seed}: not found in ${text.match(/(\d+) scripts/)?.[1]}` : `seed ${seed}: ${text.slice(-160).replaceAll("\n", " ")}`)
    }
    console.log(`${id} | ${all[id]!.what} | hand-written: ${hand.length ? `${hand.length} (${hand.slice(0, 3).join("; ")})` : "none"} | ${found.join(", ")}`)
  }
}))
