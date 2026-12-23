// Restart Keycloak and check phone, web and browser sessions, rotation state included.
import { execSync } from "node:child_process"
import { createRealm, createUser, App, Browser, brief, reporter, sleep, KC } from "./lib.mjs"
const r = reporter("03b-restart")
const realm = await createRealm("tc-restart"), app = new App(realm), web = new App(realm, "app")
await createUser(realm, "a@example.test")
const phone = await app.exchange(await app.passwordLogin(new Browser(), "a@example.test"))
const used = await app.exchange(await app.passwordLogin(new Browser(), "a@example.test")), used1 = await app.refresh(used.refresh_token)
const b = new Browser(), w = await web.exchange(await web.passwordLogin(b, "a@example.test", undefined, { scope: "openid email" }))
const t0 = Date.now(); execSync("docker restart cloud-sync-spike-kc")
while (!(await fetch(`${KC}/realms/${realm}`).catch(() => null))?.ok) await sleep(300)
r.log("restart until the realm answers", `${Math.round((Date.now() - t0) / 1000)}s`)
r.log("phone refresh (offline session)", brief(await app.refresh(phone.refresh_token)))
r.log("phone that lost its last answer, same token after the restart", brief(await app.refresh(used.refresh_token)))
r.log("web refresh (normal session)", brief(await web.refresh(w.refresh_token)))
const p = await b.go(web.authUrl({ scope: "openid email" })); r.log("browser single sign-on", p.status === 0 ? "still signed in" : "login page")
r.save()
