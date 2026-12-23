// Does the browser keep a Keycloak session after a sign-in that asked for offline_access?
import { createRealm, createUser, admin, App, Browser, reporter } from "./lib.mjs"
const r = reporter("03a-browser-session")
const realm = await createRealm("tc-bsession")
const app = new App(realm)
const look = async (uid) => (await admin("GET", `/${realm}/users/${uid}/sessions`)).length
for (const scope of ["openid email", "openid email offline_access"]) {
  r.h(`scope "${scope}"`)
  const email = `u${scope.length}@example.test`, uid = await createUser(realm, email), b = new Browser()
  const cb = await app.passwordLogin(b, email, undefined, { scope })
  r.log("online sessions after the login page, before the code exchange", String(await look(uid)))
  const t = await app.exchange(cb)
  r.log("online sessions after the code exchange", String(await look(uid)))
  r.log("cookies left", b.jar.map((c) => c.name))
  const p = await b.go(app.authUrl({ scope }))
  r.log("next sign-in in the same browser", p.status === 0 ? "goes straight back to the app (single sign-on)" : `login page, fields ${JSON.stringify(p.visibleFields)}`)
}
r.h("web session first (no offline_access), then the app signs in with offline_access")
{
  const uid = await createUser(realm, "mix@example.test"), b = new Browser(), web = new App(realm, "app")
  await web.exchange(await web.passwordLogin(b, "mix@example.test", undefined, { scope: "openid email" }))
  const p = await b.go(app.authUrl()); r.log("app sign-in", p.status === 0 ? "no page, straight back to the app" : p.visibleFields)
  await app.exchange(p); r.log("online sessions after", String(await look(uid)))
}
r.save()
