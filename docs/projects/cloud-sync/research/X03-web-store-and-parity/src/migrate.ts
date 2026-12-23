// New release: blob -> Dexie, while tabs of the shipped release may still be open.
import { Dexie } from "dexie"
const KEY = "tc_web_workspace_v1"; const db: any = new Dexie("tc-anon"); db.version(1).stores({ rows: "key", meta: "id" })
const flat = (raw: string | null): Record<string, any> | null => { if (!raw) return null; let o: any; try { o = JSON.parse(raw) } catch { return null } if (!Array.isArray(o?.calendars)) return null
  const out: Record<string, any> = {}; for (const { lastSyncedAt: _, ...c } of o.calendars) out["cal/" + c.id] = c; for (const [k, v] of Object.entries(o.subjects ?? {})) out["subject/" + k] = v
  for (const [list, status] of [["forcedUids", "exam"], ["dismissedUids", "notExam"]] as const) for (const u of o.examOverrides?.[list] ?? []) out["exam/" + u] = { status }; return out }
/** Apply only what changed in the blob since the last import. Missing or unreadable blob: do nothing, never delete. */
const importBlob = () => navigator.locks.request("tc-import", () => db.transaction("rw", db.rows, db.meta, async () => {
  const now = flat(localStorage.getItem(KEY)); if (!now) return 0; const base = (await db.meta.get("blob"))?.flat ?? {}; let n = 0
  for (const [k, v] of Object.entries(now)) { const patch = Object.fromEntries(Object.entries(v).filter(([f, x]) => JSON.stringify(x) !== JSON.stringify(base[k]?.[f]))); if (Object.keys(patch).length) { const row = await db.rows.get(k); await db.rows.put({ key: k, fields: { ...row?.fields, ...patch } }); n++ } }
  for (const k of Object.keys(base)) if (!(k in now)) { await db.rows.delete(k); n++ }
  if (n) await db.meta.put({ id: "blob", flat: now }); return n }))
window.addEventListener("storage", (e) => { if (e.key === KEY) void importBlob() }); (window as any).first = importBlob(); Object.assign(window, { db, importBlob, ready: true })
