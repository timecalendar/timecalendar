import { serve, launch, open } from "./lib.mjs"; import { makeServer } from "./server.mjs"
const n = process.argv[2]; const srv = makeServer(); const hits = []; let mode = "ok"; let hold = null
const s = await serve(async (q, r, u) => { let d = ""; for await (const x of q) d += x; const body = JSON.parse(d); hits.push({ tab: u.searchParams.get("tab"), batch: body.batch?.id?.slice(0, 8) ?? null, mode })
  const a = srv.handle(body); if (mode === "hang") { hold?.(); return } // applied on the server, answer never sent
  setTimeout(() => { r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(a)) }, 40) })
const b = await launch(n); const c = await b.newContext(); const url = (t) => `${s.url}/sync.html?tab=${t}`
const A = await open(c, url("A")), B = await open(c, url("B"))
await A.evaluate(() => watch()); await B.evaluate(() => watch()); await A.waitForTimeout(300)
// C1 cross-tab latency
const lat = []; for (let i = 0; i < 30; i++) { const t = await A.evaluate(async (i) => { await edit("ev/lat", { title: "t" + i }); return Date.now() }, i); await B.waitForFunction((i) => seen.at(-1)?.rows.some((r) => r.fields.title === "t" + i), i, { timeout: 3000, polling: 5 }); lat.push(await B.evaluate((i) => seen.find((x) => x.rows.some((r) => r.fields.title === "t" + i)).at, i) - t) }
lat.sort((x, y) => x - y); console.log(n, `C1 other tab repaint after commit, ms: median ${lat[15]} max ${lat[29]}`)
// C2 same record, different fields, both tabs at once, 40 rounds
let lost = 0; for (let i = 0; i < 40; i++) { const at = Date.now() + 40; await Promise.all([[A, "a"], [B, "b"]].map(([p, f]) => p.evaluate(async ([f, i, at]) => { while (Date.now() < at) {} await edit("ev/same", { [f]: i }) }, [f, i, at]))); const row = await A.evaluate(() => db.rows.get("ev/same")); if (row.fields.a !== i) lost++; if (row.fields.b !== i) lost++ }
console.log(n, `C2 simultaneous edits of the same record: ${lost} of 80 lost`)
// C3 both tabs ask to sync at the same time
hits.length = 0; const res = await Promise.all([A.evaluate(() => syncNow()), B.evaluate(() => syncNow())]); console.log(n, "C3 both sync:", res.join("+"), "batches sent:", hits.filter((h) => h.batch).length, "duplicates:", srv.stats.duplicates)
// C4 kill tab A after the server applied its batch, before the answer arrives
await A.evaluate(() => edit("ev/kill", { title: "sent then tab died" })); mode = "hang"; hits.length = 0; const reached = new Promise((r) => (hold = r)); A.evaluate(() => syncNow()).catch(() => {}); await reached
await B.evaluate(() => { window.waiting = syncNow(); window.waiting.then((x) => (window.done = x)) }); await B.waitForTimeout(200); const before = await B.evaluate(() => window.done ?? "B is waiting for the lock"); mode = "ok"; await A.close(); await B.waitForFunction(() => window.done, null, { timeout: 8000 })
console.log(n, `C4 before kill: ${before}; after kill: ${await B.evaluate(() => window.done)}; requests:`, JSON.stringify(hits), "server duplicates:", srv.stats.duplicates, "value:", srv.view()["ev/kill"].title)
// C5 offline edit, tab closed at once, reopened online
await c.setOffline(true); const C = await open(c, url("C")).catch(() => null); const D = C ?? B; await D.evaluate(() => edit("ev/train", { title: "typed in the train" })); const off = await D.evaluate(() => syncNow().catch((e) => "sync failed: " + e.message)); await D.close(); await c.setOffline(false)
const E = await open(c, url("E")); const local = (await E.evaluate(() => db.rows.get("ev/train")))?.fields.title; await E.evaluate(() => syncNow()); console.log(n, `C5 offline: "${off}"; after reopen local="${local}" server="${srv.view()["ev/train"]?.title}"`)
await b.close(); s.close()
