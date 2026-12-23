import { serve, launch, open } from "./lib.mjs"
const TOK = (i) => `aaaaaaaa-bbbb-4ccc-8ddd-${String(i).padStart(12,"0")}`
const s = await serve()
for (const n of process.argv[2].split(",")) {
  const b = await launch(n); const c = await b.newContext()
  const a = await open(c, s.url + "/blob.html")
  const add = (p, i, tok) => p.evaluate(([i, tok]) => { try { store.getState().actions.addCalendar({ token: tok, name: "Cal " + i }); return true } catch (e) { return e.message } }, [i, tok])
  console.log(n, "add calendar:", await add(a, 0, TOK(0)))
  // A1: a newer release writes new fields in the same blob, then the old tab does a harmless edit
  const newer = await c.newPage(); await newer.goto(s.url + "/none.html")
  await newer.evaluate(() => { const k = "tc_web_workspace_v1"; const o = JSON.parse(localStorage.getItem(k)); o.personalEvents = [{ id: "p1", title: "Dentiste" }]; o.hiddenEvents = { uids: ["u1"] }; localStorage.setItem(k, JSON.stringify(o)) })
  await a.waitForTimeout(200)
  await a.evaluate(() => store.getState().actions.setPreferences({ sidebarOpen: false }))
  console.log(n, "A1 keys left after old tab toggles its sidebar:", await newer.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("tc_web_workspace_v1")))))
  // A2: two tabs edit different subjects at the same moment, 40 rounds
  const a2 = await open(c, s.url + "/blob.html")
  let lost = 0; const rounds = 40
  for (let i = 0; i < rounds; i++) {
    const at = Date.now() + 60
    const edit = (p, who) => p.evaluate(async ([who, i, at]) => { while (Date.now() < at) {} ; store.getState().actions.saveSubjectRule({ rawTitle: `${who} ${i}`, customTitle: `x${i}` }) }, [who, i, at])
    await Promise.all([edit(a, "tabA"), edit(a2, "tabB")]); await a.waitForTimeout(60)
    const keys = await newer.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("tc_web_workspace_v1")).subjects))
    if (!keys.some((k) => k.toLowerCase().includes(`taba ${i}`) )) lost++
    if (!keys.some((k) => k.toLowerCase().includes(`tabb ${i}`) )) lost++
  }
  console.log(n, `A2 simultaneous edits of DIFFERENT subjects: ${lost} of ${rounds * 2} edits lost`)
  // A3: quota
  const q = await a.evaluate(() => { const before = JSON.stringify(store.getState().subjects).length; let ok = 0; let size = 250_000, name; while (size >= 10) { try { localStorage.setItem("fill" + ok, "x".repeat(size)); ok++ } catch (e) { name = e.name; size = Math.floor(size / 5) } } ; store.getState().actions.saveSubjectRule({ rawTitle: "after quota", customTitle: "z".repeat(60), note: "n".repeat(400) }); const mem = Object.keys(store.getState().subjects).some(k=>k.toLowerCase().includes("after quota")); const disk = localStorage.getItem("tc_web_workspace_v1").toLowerCase().includes("after quota"); return { chunks: ok, error: name, inMemory: mem, onDisk: disk } })
  console.log(n, "A3 full storage, then one edit:", q)
  await b.close()
}
s.close()
