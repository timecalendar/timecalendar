import { Dexie, liveQuery } from "dexie"
// ?code=1 old release, ?code=2 new release. Same origin, same database name.
const code = Number(new URLSearchParams(location.search).get("code") ?? 1)
const guard = new URLSearchParams(location.search).get("guard")
const db: any = new Dexie("tc-anon")
db.version(1).stores({ personalEvents: "id,start", outbox: "++seq,[kind+id]", meta: "key" })
if (code === 2) db.version(2).stores({ hiddenRules: "id,kind" }).upgrade((tx: any) =>
  tx.table("personalEvents").toCollection().modify((r: any) => { r.location = r.location ?? "added-by-v2" }))
const log: string[] = []
const t0 = performance.now()
const say = (m: string) => log.push(`${(performance.now() - t0).toFixed(0)}ms ${m}`)
db.on("versionchange", (e: any) => {
  say(`versionchange ${e.oldVersion} -> ${e.newVersion}`)
  if (guard === "block") return false
  if (guard === "stale") { db.close({ disableAutoOpen: true }); (window as any).stale = true; say("guard: closed for good, page marked stale"); return false }
})
db.on("blocked", () => say("blocked"))
db.on("close", () => say("close"))
const seen: { at: number; ids: string[] }[] = []
const watch = () => liveQuery(() => db.table("personalEvents").toArray()).subscribe({
  next: (rows: any[]) => { seen.push({ at: Date.now(), ids: rows.map((r) => r.id) }) },
  error: (e: any) => say(`liveQuery error ${e.name}`),
})
Object.assign(window, { db, Dexie, liveQuery, log, seen, watch, code, ready: true })
