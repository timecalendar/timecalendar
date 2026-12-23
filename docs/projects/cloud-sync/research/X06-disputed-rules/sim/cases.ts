import pg from "pg"
import type { Action, Script } from "./script.ts"
import type { Rules } from "../src/server.ts"
import { core } from "./variant.ts"
import { World } from "./world.ts"

// The disputed cases of X06, written by hand. CLIENT=A1|A2|A3 WINNER=... DELETES=... node sim/cases.ts <part> [--only text] [--trace] [--end]
// Kinds: 0 calendar, 1 event, 2 task, 3 hidden, 4 exam, 5 subject. Phone 2 is the copy when there are two phones.
type Case = { part: string; script: Script; rules?: Partial<Rules> }
const script = (kinds: number[], shared: number, actions: Action[], more: Partial<Script> = {}): Script =>
  ({ devices: 2, signedIn: true, oldApp: false, accounts: 1, kinds, shared, muted: [], actions, ...more })
const title = 0, note = 3
const edit = (d: number, field = title, kind = 0, n = 0): Action => ({ a: "edit", d, kind, n, field })
const clear = (d: number, field: number, kind = 0, n = 0): Action => ({ a: "clear", d, kind, n, field })
const add = (d: number, kind = 0, n = 0): Action => ({ a: "add", d, kind, n })
const del = (d: number, kind = 0, n = 0): Action => ({ a: "delete", d, kind, n })
const sync = (d: number): Action => ({ a: "sync", d, fates: [] })
const step = (d: number, fate: "ok" | "loseRequest" | "loseResponse" = "ok"): Action => ({ a: "step", d, fate })
const wait = (hours: number): Action => ({ a: "wait", hours })
const backup: Action = { a: "backup", d: 0 }, copy: Action = { a: "fromBackup", d: 0 }, replace: Action = { a: "fromBackup", d: 0, lost: true }
const keep: Action = { a: "signOut", d: 0, mode: "keep" }, back: Action = { a: "signIn", d: 0, account: 0, choice: "add" }
const rollback: Action = { a: "rollback", d: 0 }, forward: Action = { a: "forward", d: 0 }
const snap: Action = { a: "snapshot" }, restore: Action = { a: "restore" }, forget: Action = { a: "forget" }

const A = (name: string, s: Script): [string, Case] => [name, { part: "A", script: s }]
const C = (name: string, s: Script): [string, Case] => [name, { part: "C", script: s }]
export const CASES: Record<string, Case> = Object.fromEntries([
  A("copy 1: unsent edit in the backup; the old phone sends it and edits again", script([5], 1, [edit(0), backup, sync(0), edit(0), sync(0), copy, sync(2)])),
  A("copy 2: batch frozen, request lost, then backup; the old phone goes on", script([5], 1, [edit(0), step(0, "loseRequest"), backup, sync(0), edit(0), sync(0), copy, sync(2)])),
  A("copy 3: batch frozen, ANSWER lost, then backup; the old phone goes on", script([5], 1, [edit(0), step(0, "loseResponse"), backup, sync(0), edit(0), sync(0), copy, sync(2)])),
  A("copy 4: an unsent new item in the backup; the old phone sends it and edits it", script([1], 0, [add(0), backup, sync(0), edit(0), sync(0), copy, sync(2)])),
  A("copy 5: frozen batch in the backup; the LAPTOP edits the field since", script([5], 1, [edit(0), step(0, "loseResponse"), backup, sync(0), sync(1), edit(1), sync(1), copy, sync(2)])),
  A("copy 6: the old phone is lost; the backup holds the only copy of an edit", script([5], 1, [edit(0), backup, replace, sync(2)])),
  A("copy 7: as 6, and the laptop changed ANOTHER field of the record since", script([5], 1, [edit(0), backup, clear(1, 1), edit(1, 1), edit(1, 1), sync(1), replace, sync(2)])),
  A("copy 8: as 6, and the laptop had changed the SAME field before that edit", script([5], 1, [edit(1), wait(1), edit(0), backup, sync(1), replace, sync(2)])),
  A("copy 9: as 3, and the keychain marker came along, so nobody notices", script([5], 1, [edit(0), step(0, "loseResponse"), backup, sync(0), edit(0), sync(0), { a: "fromBackup", d: 0, marker: true }, sync(2)])),
  A("copy 10: as 9, and the server forgot the ids (90 days)", script([5], 1, [edit(0), step(0, "loseResponse"), backup, sync(0), edit(0), sync(0), forget, { a: "fromBackup", d: 0, marker: true }, sync(2)])),
  A("copy 11: as 3, and the server forgot the ids (90 days)", script([5], 1, [edit(0), step(0, "loseResponse"), backup, sync(0), edit(0), sync(0), forget, copy, sync(2)])),
  A("copy 12: an unsent delete in the backup; the old phone sent it and undid it", script([1], 1, [del(0), backup, sync(0), { a: "undo", d: 0 }, sync(0), copy, sync(2)])),
  A("copy 13: both phones live on and edit different fields", script([5], 1, [edit(0), step(0, "loseResponse"), backup, copy, edit(0, 1), edit(2), sync(2), sync(0)])),
  A("rollback 1: an edit made with the bundle that has no sync", script([5], 1, [rollback, edit(0), sync(1), forward])),
  A("rollback 2: a new item made with it", script([1], 0, [rollback, add(0), forward])),
  A("rollback 3: a delete made with it", script([1], 1, [rollback, del(0), forward])),
  A("rollback 4: a batch was frozen before, the same field is edited with it", script([5], 1, [edit(0), step(0, "loseResponse"), rollback, edit(0), sync(1), edit(1), sync(1), forward])),
  A("rollback 5: an unsent edit, then the field is edited with it", script([5], 1, [edit(0), rollback, edit(0), forward])),
  A("downgrade 1: another device fills a field the old version does not know", script([1], 1, [{ a: "downgrade", d: 0 }, sync(0), edit(1, note), edit(1, note), sync(1), sync(0)])),
  A("downgrade 2: an unsent edit of that field, then the old version", script([1], 1, [edit(0, note), edit(0, note), { a: "downgrade", d: 0 }, sync(0)])),
  A("downgrade 3: the phone had the field, another device changes it meanwhile", script([1], 1, [edit(0, note), edit(0, note), sync(0), sync(1), { a: "downgrade", d: 0 }, sync(0), edit(1, note), edit(1, note), sync(1), sync(0), edit(0)])),
  A("wipe 1: the tables are emptied by accident", script([1, 5], 2, [{ a: "wipe", d: 0 }, sync(0)])),
  A("wipe 2: and there was an unsent edit", script([5], 1, [edit(0), { a: "wipe", d: 0 }, sync(0)])),
  A("keep 1: edits on both sides while signed out", script([5], 1, [keep, edit(0), edit(1, 1), sync(1), back])),
  A("keep 2: the same field on both sides while signed out", script([5], 1, [keep, edit(0), edit(1), sync(1), back])),
  A("keep 3: a new item, and a task deleted, while signed out", script([1, 2], 2, [keep, add(0), del(0, 1), back])),
  A("keep 4: a frozen batch, then sign out, edit, sign in", script([5], 1, [edit(0), step(0, "loseResponse"), keep, edit(0), back])),
  A("accounts 1: keep, then another account with 'add', then the first again", script([1], 1, [keep, { a: "signIn", d: 0, account: 1, choice: "add" }, sync(0), edit(0), sync(0), edit(1), sync(1), keep, back], { accounts: 2 })),
  A("accounts 2: an unsent delete for one account, then the other", script([1], 1, [del(0), keep, { a: "signIn", d: 0, account: 1, choice: "add" }, sync(0), keep, back], { accounts: 2 })),
  A("accounts 3: 'remove' on return to another account", script([1], 1, [edit(0), keep, { a: "signIn", d: 0, account: 1, choice: "remove" }, sync(0), add(0)], { accounts: 2 })),
  A("restore 1: the server forgets an accepted edit", script([5], 1, [snap, edit(0), sync(0), sync(1), restore])),
  A("restore 2: the server forgets an accepted delete", script([1], 1, [snap, del(0), sync(0), sync(1), restore])),
  A("restore 3: the server forgets a new item, and an unsent edit waits on it", script([1], 0, [snap, add(0), sync(0), sync(1), edit(1), restore, sync(0), sync(1)])),
  A("restore 4: accepted, answer lost, restore", script([5], 1, [snap, edit(0), step(0, "loseResponse"), restore])),
  A("restore 5: after the restore one phone edits first, the other still has the newer copy", script([5], 1, [snap, edit(0), sync(0), sync(1), restore, sync(1), edit(1), sync(1), sync(0)])),
  A("restore 6: a phone that was offline since before the snapshot has an unsent edit", script([5], 1, [edit(1), snap, clear(0, note), edit(0, 1), sync(0), restore, sync(1), sync(0)])),
  A("change and change back while another device changed it", script([5], 1, [edit(1), sync(1), wait(1), { a: "editBack", d: 0, kind: 0, n: 0, field: title }, sync(0)])),
  A("change and change back, first half already sent", script([5], 1, [edit(0), step(0), edit(1, 1), sync(1), sync(0)])),
  A("a field cleared on one phone, another field changed on the other", script([1], 1, [edit(0, note), edit(0, note), sync(0), sync(1), clear(0, note), edit(1), sync(1), sync(0)])),
  A("a field cleared offline while the other phone changed it before", script([1], 1, [edit(0, note), edit(0, note), sync(0), sync(1), edit(1, note), edit(1, note), sync(1), wait(1), clear(0, note), sync(0)])),
  A("a field cleared, answer lost, then filled again", script([1], 1, [edit(0, note), edit(0, note), sync(0), clear(0, note), step(0, "loseResponse"), edit(0, note), edit(0, note), sync(0)])),
  A("form 1: opened before a sync, saved after it, writes ALL fields (the app today)", script([1], 1, [{ a: "openForm", d: 0, kind: 0, n: 0 }, edit(1), sync(1), sync(0), { a: "saveForm", d: 0, field: 1, mode: "all" }, sync(0)])),
  A("form 2: as form 1, writes only what differs from the opening", script([1], 1, [{ a: "openForm", d: 0, kind: 0, n: 0 }, edit(1), sync(1), sync(0), { a: "saveForm", d: 0, field: 1, mode: "changed" }, sync(0)])),
  A("form 3: writes only what changed, and the same field changed elsewhere", script([1], 1, [{ a: "openForm", d: 0, kind: 0, n: 0 }, edit(1), sync(1), sync(0), { a: "saveForm", d: 0, field: 0, mode: "changed" }, sync(0)])),
  A("restore twice 1: the same backup, one phone sees both", script([5], 1, [snap, edit(0), sync(0), restore, sync(0), edit(0), sync(0), sync(1), restore])),
  A("restore twice 2: the same backup, one phone sleeps through the first", script([1, 5], 2, [snap, edit(1), sync(1), sync(0), restore, sync(0), edit(0), sync(0), restore, sync(0), edit(0, 1), sync(0), sync(1)])),
  A("restore twice 3: new items after each restore, then the phone that slept", script([1], 1, [snap, add(1), sync(1), restore, add(0), add(0), sync(0), restore, sync(0), add(0), add(0), add(0), sync(0), sync(1)])),
  A("form 4: writes ALL fields, and the edit of the other phone is not here yet", script([1], 1, [{ a: "openForm", d: 0, kind: 0, n: 0 }, edit(1), sync(1), { a: "saveForm", d: 0, field: 1, mode: "all" }, sync(0)])),
  A("copy 14: as 1, the old phone's clock was a day ahead, the new phone's is right", script([5], 1, [{ a: "clock", d: 0, minutes: 1440 }, edit(0), backup, sync(0), edit(0), sync(0), copy, { a: "clock", d: 2, minutes: 0 }, sync(2)])),
  A("copy 15: as 1, the old phone's clock was a day behind, the new phone's is right", script([5], 1, [{ a: "clock", d: 0, minutes: -1440 }, edit(0), backup, sync(0), edit(0), sync(0), copy, { a: "clock", d: 2, minutes: 0 }, sync(2)])),
  A("copy 16: as 14, but the newer value was typed on the laptop", script([5], 1, [{ a: "clock", d: 0, minutes: 1440 }, edit(0), backup, sync(0), sync(1), edit(1), sync(1), replace, { a: "clock", d: 2, minutes: 0 }, sync(2)])),
  A("a01 seed 944: edit, delete, sign out with keep before sending", script([1], 1, [edit(0), edit(1, note), del(1), { a: "signOut", d: 1, mode: "keep" }, sync(0)])),
  A("a01 seed 952: the same on one phone", script([1], 0, [add(0), edit(0), sync(0), edit(0, note), del(0), keep, edit(0)])),
  A("a01 seed 953: a good title, then a title that is too long, both unsent", script([1], 1, [edit(0), { a: "tooLong", d: 0, n: 0 }, sync(0), sync(1)])),
  A("clock 7: sent, a second edit before any download, then the clock is put forward a day", script([5], 1, [edit(0), step(0), edit(0), { a: "clock", d: 0, minutes: 1440 }, sync(0), sync(1)])),
  A("clock 8: the answer is lost, a second edit, then the clock is put forward a day", script([5], 1, [edit(0), step(0, "loseResponse"), edit(0), { a: "clock", d: 0, minutes: 1440 }, sync(0), sync(1)])),
  A("restore 8: two phones repair at the same time, the one with the older copy sends last", script([5], 1, [snap, edit(0), sync(0), sync(1), edit(1), sync(1), restore, step(0), step(0), step(1), step(1), sync(1), sync(0)])),
  A("restore 9: an old unsent edit from before the restore, a newer one from after it", script([5], 1, [snap, edit(1, 1), sync(1), edit(1, 1), sync(1), edit(1, 1), sync(1), sync(0), edit(0), restore, sync(1), edit(1), sync(1), sync(0)])),
  A("copy 17: an unsent new item in the backup, the copy downloads everything before it sends", script([1], 0, [add(0), backup, copy, { a: "downgrade", d: 2 }, step(2), sync(0), edit(0), sync(0), sync(2)])),
  A("restore 11: accepted but not pulled yet, the other phone saw it and replaced it after the restore", script([5], 1, [snap, edit(1), step(1), sync(0), restore, edit(0), sync(0), sync(1), sync(0)])),
  A("restore 10: a new item is lost, two phones repair at the same time, the older copy is sent last", script([5], 0, [snap, add(0), sync(0), sync(1), edit(1), sync(1), restore, step(0), step(0), step(1), step(1), sync(1), sync(0)])),
  A("downgrade 4: an unsent delete, then a full download comes first", script([1], 1, [del(0), edit(1), sync(1), { a: "downgrade", d: 0 }, step(0), sync(0)])),
  A("tasks 1: an event is deleted on a phone that has not seen the newest task", script([1, 2], 1, [add(1, 1), sync(1), del(0), sync(0), sync(1)])),
  A("clock 1: sent, then the clock is put back a day, then a second edit before any download", script([5], 1, [edit(0), step(0), { a: "clock", d: 0, minutes: -1440 }, edit(0), sync(0), sync(1)])),
  A("clock 2: sent and downloaded, then the clock is put back a day, then a second edit", script([5], 1, [edit(0), sync(0), { a: "clock", d: 0, minutes: -1440 }, edit(0), sync(0), sync(1)])),
  A("clock 3: two edits offline, the clock is put back a day in between", script([5], 1, [edit(0), { a: "clock", d: 0, minutes: -1440 }, edit(0), sync(0), sync(1)])),
  A("clock 4: the answer is lost, the clock is put back a day, then a second edit", script([5], 1, [edit(0), step(0, "loseResponse"), { a: "clock", d: 0, minutes: -1440 }, edit(0), sync(0), sync(1)])),
  A("clock 5: offline edit, then the clock is put FORWARD a day, while a newer edit came from elsewhere", script([5], 1, [edit(0), edit(1), sync(1), { a: "clock", d: 0, minutes: 1440 }, sync(0)])),
  A("clock 6: offline edit, then the clock is put BACK a day, while a newer edit came from elsewhere", script([5], 1, [edit(0), edit(1), sync(1), { a: "clock", d: 0, minutes: -1440 }, sync(0)])),
  A("slow request: a second edit of the same field while the first is on its way", script([5], 1, [{ a: "edit", d: 0, kind: 0, n: 0, field: title }, { a: "slow", d: 0, e: 0, minutes: 5, kind: 0, n: 0, field: title, fate: "ok" }, sync(0)])),
  A("slow request, and its answer is lost", script([5], 1, [edit(0), { a: "slow", d: 0, e: 0, minutes: 5, kind: 0, n: 0, field: title, fate: "loseResponse" }, sync(0)])),
  A("slow request here, a later edit elsewhere arrives first", script([5], 1, [edit(0), { a: "slow", d: 1, e: 1, minutes: 0, kind: 0, n: 0, field: title, fate: "ok" }, { a: "step", d: 1, fate: "ok" }, { a: "slow", d: 0, e: 2, minutes: 5, kind: 0, n: 0, field: 1, fate: "ok" }, sync(0)])),
  A("copy made between creating an item and editing it, nothing sent yet", script([1], 0, [add(0), backup, wait(1), edit(0), sync(0), copy, sync(2)])),
  A("a01 clone 1: copy with an unsent edit, the original types a newer value and sends, then the copy sends", script([5], 1, [edit(0), { a: "clone", d: 0 }, edit(0), sync(0), sync(2)])),
  A("a01 clone 2: copy with an unsent new event, the original deletes it, then the copy sends", script([1], 0, [add(0), { a: "clone", d: 0 }, del(0), sync(0), sync(2), sync(0)])),
  A("a01 clone 3: ticked and unticked offline while the other phone ticked", script([3], 1, [edit(0), edit(0), edit(1), sync(1), sync(0)])),
  A("a01 C02-2: restored phone holds an unsent description, the laptop changed only the colour", script([1], 1, [edit(0, note), edit(0, note), backup, edit(1, 1), sync(1), replace, sync(2)])),
  A("a01 C02-4: keep, an emoji on a new subject, sign in, merge brings a colour, killed, colour changed on the laptop", script([5], 0, [keep, add(1), edit(1, 1), edit(1, 1), sync(1), add(0), edit(0, 2), back, step(0), edit(1, 1), edit(1, 1), sync(1), sync(0)])),
  A("a refused text, then a good one", script([1], 1, [{ a: "tooLong", d: 0, n: 0 }, sync(0), edit(1), sync(1), sync(0), edit(0), sync(0)])),

  C("text typed before the delete, sent after it", script([1], 1, [edit(1), wait(1), del(0), sync(0), sync(1)])),
  C("text typed after the delete, on a phone that had not seen it", script([1], 1, [del(0), wait(1), edit(1), sync(0), sync(1)])),
  C("as above, but the edit arrives first", script([1], 1, [del(0), wait(1), edit(1), sync(1), sync(0)])),
  C("text typed first, arrives first; the delete was typed later without seeing it", script([1], 1, [edit(1), wait(1), del(0), sync(1), sync(0)])),
  C("a tick after the delete", script([2], 1, [del(0), wait(1), edit(1, 1), sync(0), sync(1)])),
  C("a move after the delete", script([2], 3, [del(0), wait(1), { a: "move", d: 1, n: 0, to: 2 }, sync(0), sync(1)])),
  C("a colour after the delete", script([1], 1, [del(0), wait(1), edit(1, 1), sync(0), sync(1)])),
  C("a tick AND a text after the delete, sent in two requests", script([2], 1, [del(0), sync(0), wait(1), edit(1, 1), step(1), edit(1), sync(1)])),
  C("an event with tasks is deleted, its title is edited later elsewhere", script([1, 2], 2, [del(0), wait(1), edit(1), sync(0), sync(1)])),
  C("an event with tasks is deleted, the TEXT of a task is edited later elsewhere", script([1, 2], 2, [del(0), wait(1), edit(1, 0, 1), sync(0), sync(1)])),
  C("an event is deleted, a NEW task is added to it later elsewhere", script([1, 2], 1, [del(0), wait(1), add(1, 1), sync(0), sync(1)])),
  C("one task was deleted earlier, then its event; the event comes back", script([1, 2], 4, [del(0, 1), sync(0), wait(1), del(0), sync(0), wait(1), edit(1), sync(1)])),
  C("undo of an event with its tasks", script([1, 2], 2, [del(0), sync(0), sync(1), { a: "undo", d: 0 }, sync(0)])),
  C("undo before the delete was sent", script([1, 2], 2, [del(0), { a: "undo", d: 0 }, sync(0)])),
  C("undo here, while another phone edited it", script([1, 2], 2, [del(0), wait(1), edit(1), sync(1), { a: "undo", d: 0 }, sync(0)])),
  C("both phones delete, one undoes", script([1], 1, [del(1), wait(1), del(0), { a: "undo", d: 0 }, sync(0), sync(1)])),
  C("content erased after 30 days, then a late text", script([1], 1, [del(0), sync(0), wait(400), forget, edit(1), sync(1)])),
  C("content erased, then a late edit of ALL fields", script([1], 1, [del(0), sync(0), forget, edit(1), edit(1, 1), edit(1, 2), sync(1)])),
  C("a laptop with a clock 3 days ahead edited before the delete", script([1], 1, [{ a: "clock", d: 1, minutes: 4320 }, edit(1), wait(1), del(0), sync(0), sync(1)])),
  C("a text after the delete, phone then rebooted", script([1], 1, [del(0), wait(1), edit(1), { a: "reboot", d: 1 }, wait(24), sync(0), sync(1)])),
])

if (import.meta.main) {
  const part = process.argv[2]!, has = (x: string) => process.argv.includes(x)
  const only = has("--only") ? process.argv[process.argv.indexOf("--only") + 1]! : ""
  const connection = { host: process.env.PGHOST ?? "127.0.0.1", port: Number(process.env.PGPORT ?? 5432), user: "postgres" }
  const database = `x06_cases_${process.pid}`
  const admin = new pg.Client(connection)
  await admin.connect()
  await admin.query(`create database ${database}`)
  const pool = new pg.Pool({ ...connection, database, max: 8 })
  await pool.query(core.schema)
  for (const [name, c] of Object.entries(CASES).filter(([n, c]) => c.part === part && n.includes(only))) {
    const world = new World(core, pool, c.script, true)
    const result = await world.run().then(() => "ok", (e: Error) => `FAILS ${process.env.STACK ? e.stack : e.message.slice(0, 230)}`)
    console.log(`${core.name} | ${name} | ${result}${world.oracle.misses.length ? ` | ${world.oracle.misses.join("; ").replaceAll("00000000-0000-4000-8000-0000000000", "").slice(0, 200)}` : ""}`)
    if (has("--end")) console.log("   ", JSON.stringify((await world.finalState())[0]).replaceAll("00000000-0000-4000-8000-0000000000", "").slice(0, 600))
    if (has("--trace")) console.log(world.trace.join("\n"))
  }
  await pool.end()
  await admin.query(`drop database ${database}`)
  await admin.end()
}
