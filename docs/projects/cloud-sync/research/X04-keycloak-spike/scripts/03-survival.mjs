// What ends an offline session? (the server restart is in 03b-restart.mjs)
import { createRealm, createUser, admin, App, Browser, brief, reporter, mailTo, updateRealm, sleep, PASSWORD } from "./lib.mjs"
const r = reporter("03-survival")
const realm = await createRealm("tc-survive")
const app = new App(realm), web = new App(realm, "app")
const NEW = "Another-Password-5678"
async function phone(email) {
  const uid = await createUser(realm, email), b = new Browser()
  const t = await app.exchange(await app.passwordLogin(b, email))
  return { uid, b, t, check: async () => { const x = await app.refresh(t.refresh_token); if (x.status === 200) t.refresh_token = x.body.refresh_token; return brief(x) } }
}
for (const tick of [false, true]) {
  r.h(`forgot password on a computer, "sign out other sessions" ${tick ? "ticked" : "not ticked"}`)
  const email = `reset-${tick}@example.test`, p = await phone(email), pc = new Browser()
  const login = await pc.go(web.authUrl({ scope: "openid email" }))
  const ask = await pc.go(new URL(login.link("reset-credentials"), login.url).href)
  await pc.submit(ask, { username: email })
  const m = await mailTo(email)
  const form = await pc.go(m.link)
  r.log("fields on the new password page", form.visibleFields)
  r.log("box ticked by default", /name="logout-sessions"[^>]*checked/.test(form.html))
  const end = await pc.submit(form, { "password-new": NEW, "password-confirm": NEW, ...(tick && { "logout-sessions": "on" }) })
  r.log("computer ends on", end.url.split("?")[0]); r.log("phone refresh", await p.check())
}
for (const tick of [false, true]) {
  r.h(`change password in the app (kc_action=UPDATE_PASSWORD), "sign out other sessions" ${tick ? "ticked" : "not ticked"}`)
  const email = `aia-${tick}@example.test`, p = await phone(email), other = await app.exchange(await app.passwordLogin(new Browser(), email))
  let form = await p.b.go(app.authUrl({ kc_action: "UPDATE_PASSWORD" }))
  r.log("first page in the same browser", form.visibleFields)
  if (form.visibleFields.includes("username")) form = await p.b.submit(form, { username: email, password: PASSWORD })
  r.log("page fields", form.visibleFields)
  const end = await p.b.submit(form, { "password-new": NEW, "password-confirm": NEW, ...(tick && { "logout-sessions": "on" }) })
  r.log("ends on", end.url.replace(/(code|state|session_state|iss)=[^&]*/g, "$1=..") || end.text.slice(0, 200))
  const fresh = await app.exchange(end).catch((e) => ({ error: String(e) })); r.log("code in that callback exchanged for new tokens, then refreshed", fresh.refresh_token ? brief(await app.refresh(fresh.refresh_token)) : brief(fresh))
  r.log("same phone refresh", await p.check()); r.log("other phone refresh", brief(await app.refresh(other.refresh_token)))
}
r.h("normal logout from the browser (RP-initiated, id_token_hint)")
{
  const p = await phone("logout@example.test")
  const end = await p.b.go(`${app.oidc}/logout?${new URLSearchParams({ id_token_hint: p.t.id_token, post_logout_redirect_uri: app.redirect })}`)
  r.log("logout ends on", end.url); const again = await p.b.go(app.authUrl())
  r.log("browser session gone, next sign-in shows", again.visibleFields); r.log("phone refresh", await p.check())
}
r.h("logout endpoint called with the refresh token")
{ const p = await phone("logout-rt@example.test"); const x = await app.post("logout", { refresh_token: p.t.refresh_token }); r.log("logout", String(x.status)); r.log("phone refresh", await p.check()) }
r.h("revocation endpoint called with the refresh token")
{ const p = await phone("revoke@example.test"); const x = await app.post("revoke", { token: p.t.refresh_token, token_type_hint: "refresh_token" }); r.log("revoke", String(x.status)); r.log("phone refresh", await p.check()) }
r.h("user disabled, no refresh while disabled, then enabled")
{ const p = await phone("dis1@example.test"); await admin("PUT", `/${realm}/users/${p.uid}`, { enabled: false }); await admin("PUT", `/${realm}/users/${p.uid}`, { enabled: true }); r.log("phone refresh", await p.check()) }
r.h("user disabled, phone refreshes while disabled, then enabled")
{ const p = await phone("dis2@example.test"); await admin("PUT", `/${realm}/users/${p.uid}`, { enabled: false }); r.log("while disabled", await p.check()); await admin("PUT", `/${realm}/users/${p.uid}`, { enabled: true }); r.log("after enabling", await p.check()) }
r.h("admin 'logout user' (what nest-shared logoutUser calls)")
{
  const p = await phone("adminlogout@example.test"); await sleep(1100); await admin("POST", `/${realm}/users/${p.uid}/logout`)
  r.log("phone refresh", await p.check())
  const [c] = await admin("GET", `/${realm}/clients?clientId=timecalendar-mobile`)
  r.log("offline sessions still listed", (await admin("GET", `/${realm}/users/${p.uid}/offline-sessions/${c.id}`)).length)
  const again = await app.exchange(await app.passwordLogin(new Browser(), "adminlogout@example.test")); r.log("sign in again, refresh", brief(await app.refresh(again.refresh_token)))
}
r.h("email changed by the admin")
{ const p = await phone("mail1@example.test"); await admin("PUT", `/${realm}/users/${p.uid}`, { email: "mail2@example.test", emailVerified: true }); r.log("phone refresh", await p.check()) }
r.save()
