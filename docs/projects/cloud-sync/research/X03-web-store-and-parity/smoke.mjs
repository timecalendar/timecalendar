import { serve, launch, open } from "./lib.mjs"
const s = await serve()
await Promise.all(["chromium","firefox","webkit"].map(async (n) => { try { const b = await launch(n); const c = await b.newContext(); const p = await open(c, s.url + "/dexie.html"); console.log(n, b.version(), await p.evaluate(async () => { await db.open(); return { v: db.verno, locks: !!navigator.locks, bc: typeof BroadcastChannel, persisted: await navigator.storage?.persisted?.(), ua: navigator.userAgent } })); await b.close() } catch (e) { console.log(n, "FAILED", String(e.message).slice(0, 700)) } }))
s.close()
