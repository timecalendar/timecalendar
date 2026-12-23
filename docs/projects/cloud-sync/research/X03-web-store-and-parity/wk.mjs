import { serve, launch, open } from "./lib.mjs"
const s = await serve(); const b = await launch("webkit"); const c = await b.newContext(); try { const p = await c.newPage(); await p.goto(s.url + "/dexie.html"); console.log("OK", b.version(), await p.title()) } catch (e) { console.log("ERR", e.message.slice(0, 300)) } await b.close().catch(()=>{}); s.close()
