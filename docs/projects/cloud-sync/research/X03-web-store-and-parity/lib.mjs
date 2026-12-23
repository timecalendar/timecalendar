import http from "node:http"; import fs from "node:fs"; import path from "node:path"
import { chromium, firefox, webkit } from "playwright"
const root = path.resolve("dist")
export const serve = (api) => new Promise((ok) => {
  const s = http.createServer(async (q, r) => {
    const u = new URL(q.url, "http://x")
    if (api && u.pathname.startsWith("/api")) return api(q, r, u)
    if (u.pathname.endsWith(".js") || u.pathname.endsWith(".wasm")) {
      const f = path.join(root, path.normalize(u.pathname)); if (!fs.existsSync(f)) { r.writeHead(404).end(); return }
      r.writeHead(200, { "content-type": f.endsWith(".js") ? "text/javascript" : "application/wasm" }); return r.end(fs.readFileSync(f)) }
    const name = u.pathname.slice(1).replace(".html", "") || "blob"
    r.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><title>${name}</title><script type=module src="/${name}.js"></script>`)
  }).listen(0, "127.0.0.1", () => ok({ url: `http://localhost:${s.address().port}`, close: () => { s.closeAllConnections(); s.close() } }))
})
const W = path.resolve("browsers/webkit-2388/minibrowser-wpe"), L = path.resolve("syslibs/usr/lib/x86_64-linux-gnu")
export const launch = async (name) => {
  const env = { ...process.env, PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS: "1" }
  if (name === "webkit") env.LD_LIBRARY_PATH = `${W}/lib:${W}/sys/lib:${L}`
  if (name === "chromium") return chromium.launch({ executablePath: chromium.executablePath() })
  const p = path.resolve(name === "firefox" ? "browsers/firefox-1572/firefox/firefox" : "browsers/webkit-2388/pw_run.sh")
  return (name === "firefox" ? firefox : webkit).launch({ executablePath: p, env })
}
export const open = async (ctx, url) => { const p = await ctx.newPage(); p.on("pageerror", (e) => console.log("   pageerror", e.message.slice(0, 200))); await p.goto(url); await p.waitForFunction(() => window.ready === true, null, { timeout: 15000 }); return p }
