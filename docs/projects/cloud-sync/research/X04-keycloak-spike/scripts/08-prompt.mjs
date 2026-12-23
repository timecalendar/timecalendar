// prompt=login versus max_age=0 with a live browser session, and what reaches the identity provider.
import { createRealm, createUser, admin, App, Browser, claims, reporter, nextSocialUser, socialLog, idp, PASSWORD } from "./lib.mjs"
const r = reporter("08-prompt")
const realm = await createRealm("tc-prompt", {})
// The built-in Google provider with a made-up client id: we only read where it would redirect.
const real = (alias, config) => admin("POST", `/${realm}/identity-provider/instances`, { alias, providerId: "google", enabled: true, trustEmail: true, storeToken: false, config: { clientId: "made-up", clientSecret: "made-up", defaultScope: "openid email", syncMode: "IMPORT", ...config } })
await real("gplain", {}); await real("gselect", { prompt: "select_account" })
const app = new App(realm), web = new App(realm, "app"), S = { scope: "openid email" }
const show = (p) => (p.status === 0 ? "no page, straight back" : `fields=${JSON.stringify(p.visibleFields)} providers=${JSON.stringify(p.links.filter((l) => l.id?.startsWith("social-")).map((l) => l.text))} "${p.text.slice(0, 210)}"`)
const VARIANTS = { "nothing": {}, "prompt=login": { prompt: "login" }, "max_age=0": { max_age: "0" }, "prompt=select_account": { prompt: "select_account" }, "prompt=login + kc_idp_hint=apple": { prompt: "login", kc_idp_hint: "apple" } }
await createUser(realm, "pw@example.test")
const live = async (kind) => { // a browser with a live Keycloak session
  const b = new Browser()
  await nextSocialUser({ sub: "ap-other", email: "ap-other@example.test", email_verified: true })
  if (kind === "password user") return void (await web.exchange(await web.passwordLogin(b, "pw@example.test", undefined, S))) ?? b
  await nextSocialUser({ sub: "ap-1", email: "ap1@example.test", email_verified: true })
  const l = await b.go(web.authUrl(S)); await web.exchange(await b.go(new URL(l.link("broker/apple"), l.url).href)); return b
}
for (const kind of ["password user", "Apple-only user"]) {
  r.h(`live browser session, ${kind}`)
  for (const [name, extra] of Object.entries(VARIANTS)) {
    const b = await live(kind); await socialLog(); const before = Math.floor(Date.now() / 1000); await new Promise((f) => setTimeout(f, 1100))
    let p = await b.go(app.authUrl(extra)); r.log(name, show(p))
    if (p.status === 0) { const c = claims((await app.exchange(p)).id_token); r.log("   auth_time", c.auth_time === undefined ? "absent" : c.auth_time > before ? "new" : "old"); const f = await socialLog(); if (f.length) r.log("   sent to the provider", { prompt: f[0].query.prompt ?? null, max_age: f[0].query.max_age ?? null, login_hint: f[0].query.login_hint ?? null }) }
    else if (p.visibleFields.includes("password") && kind === "password user") { const d = await b.submit(p, { password: PASSWORD }); if (d.status === 0) { const c = claims((await app.exchange(d)).id_token); r.log("   after typing the password, auth_time", c.auth_time > before ? "new" : "old") } }
  }
}
r.h("what each provider receives (fresh browser, click the button)")
for (const [name, extra] of [["prompt=login", { prompt: "login" }], ["max_age=0", { max_age: "0" }], ["nothing", {}], ["login_hint + ui_locales=fr", { login_hint: "x@example.test", ui_locales: "fr" }]]) {
  for (const alias of ["apple", "google"]) {
    const b = new Browser(); await socialLog(); await nextSocialUser({ sub: "ap-1", email: "ap1@example.test", email_verified: true }); const l = await b.go(app.authUrl(extra)); await b.go(new URL(l.link(`broker/${alias}`), l.url).href)
    const q = (await socialLog())[0].query; r.log(`${name} -> mock ${alias} (${alias === "google" ? "prompt=select_account configured" : "no prompt configured"})`, { prompt: q.prompt ?? null, max_age: q.max_age ?? null, login_hint: q.login_hint ?? null, ui_locales: q.ui_locales ?? null })
  }
  for (const alias of ["gplain", "gselect"]) {
    const b = new Browser(), l = await b.go(app.authUrl(extra)), url = new URL(l.link(`broker/${alias}`), l.url).href
    const res = await fetch(url, { redirect: "manual", headers: { cookie: b.cookies(url) } }), q = Object.fromEntries(new URL(res.headers.get("location")).searchParams)
    r.log(`${name} -> built-in Google (${alias === "gselect" ? "prompt=select_account configured" : "no prompt configured"})`, { prompt: q.prompt ?? null, max_age: q.max_age ?? null, login_hint: q.login_hint ?? null, scope: q.scope })
  }
}
r.save()
