import { serve, launch, open } from "./lib.mjs"
const s = await serve()
for (const n of process.argv[2].split(",")) for (const guard of ["", "stale", "block"]) {
  const b = await launch(n); const c = await b.newContext()
  const old = await open(c, `${s.url}/dexie.html?code=1${guard ? "&guard=" + guard : ""}`)
  await old.evaluate(async () => { await db.personalEvents.put({ id: "p1", title: "Dentiste", start: "2027-01-05" }); watch() })
  const neu = await open(c, `${s.url}/dexie.html?code=2`)
  const up = await neu.evaluate(() => { const t = performance.now(); return Promise.race([db.open().then(() => `opened v${db.verno} in ${(performance.now() - t).toFixed(0)}ms`), new Promise((r) => setTimeout(() => r("STILL WAITING after 3000ms"), 3000))]) })
  await old.waitForTimeout(200)
  const w = await old.evaluate(async () => { try { await db.personalEvents.put({ id: "p1", title: "Dentiste 9h", start: "2027-01-05" }); await db.personalEvents.put({ id: "p2", title: "From old tab", start: "2027-01-06" }); return "old tab write SUCCEEDED, verno " + db.verno } catch (e) { return "old tab write refused: " + e.name } })
  console.log(`\n[${n}] guard=${guard || "none (Dexie default)"}`); console.log("  new tab:", up); console.log("  old tab:", w); console.log("  old log:", (await old.evaluate(() => log)).join(" | ")); console.log("  new log:", (await neu.evaluate(() => log)).join(" | "))
  if (guard !== "block") console.log("  rows now:", JSON.stringify(await neu.evaluate(() => db.personalEvents.toArray())))
  await b.close()
}
s.close()
