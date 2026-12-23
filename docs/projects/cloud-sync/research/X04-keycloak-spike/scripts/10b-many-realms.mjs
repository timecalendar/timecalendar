// 25 realms on one container, created on demand. KC=<base url>
import { realmTemplate } from "./lib.mjs"
const U = process.env.KC, tok = async () => (await (await fetch(`${U}/realms/master/protocol/openid-connect/token`, { method: "POST", body: new URLSearchParams({ grant_type: "password", client_id: "admin-cli", username: "admin", password: "admin" }) })).json()).access_token
const call = async (m, p, b) => { const r = await fetch(`${U}/admin/realms${p}`, { method: m, headers: { authorization: `Bearer ${await tok()}`, "content-type": "application/json" }, body: b && JSON.stringify(b) }); if (!r.ok) throw new Error(`${m} ${p} ${r.status} ${await r.text()}`) }
const ms = []
for (let i = 0; i < 25; i++) { const t = Date.now(); await call("POST", "", realmTemplate(`tc-wt-${i}`, { identityProviders: [] })); ms.push(Date.now() - t) }
const s = [...ms].sort((a, b) => a - b); console.log(`25 realms created one by one: first ${ms[0]}ms, median ${s[12]}ms, slowest ${s[24]}ms`)
const t = Date.now(); await call("DELETE", "/tc-wt-0"); console.log(`delete one realm: ${Date.now() - t}ms`)
console.log("issuer of realm 7:", (await (await fetch(`${U}/realms/tc-wt-7/.well-known/openid-configuration`)).json()).issuer)
