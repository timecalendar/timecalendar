// The phone's browser holds a live web session of user A. How can the student sign in to the app as someone else?
import { createRealm, createUser, App, Browser, brief, reporter, sleep, PASSWORD } from "./lib.mjs"
const r = reporter("08b-switch-account"), realm = await createRealm("tc-switch"), app = new App(realm), web = new App(realm, "app"), s = { scope: "openid email" }
await createUser(realm, "a@example.test"); await createUser(realm, "b@example.test")
const show = (p) => (p.status === 0 ? `no page: ${p.url.split("?")[0]}` : `fields=${JSON.stringify(p.visibleFields)} "${p.text.slice(0, 200)}"`)
const live = async () => { const b = new Browser(); b.web = await web.exchange(await web.passwordLogin(b, "a@example.test", undefined, s)); await sleep(1200); return b }
r.h("max_age=0, then the 'restart login' icon")
{ const b = await live(), p = await b.go(app.authUrl({ max_age: "0" })), u = p.html.match(/href='([^']*login-actions\/restart[^']*)'/)[1].replace(/&amp;/g, "&"); r.log("first page", show(p)); r.log("after 'restart login'", show(await b.go(new URL(u, p.url).href))) }
r.h("end the browser session first, with the ID token the app got through that same session")
{
  const b = await live(), t = await app.exchange(await b.go(app.authUrl())); const out = await b.go(`${app.oidc}/logout?${new URLSearchParams({ id_token_hint: t.id_token, post_logout_redirect_uri: app.redirect })}`)
  r.log("logout", show(out)); r.log("next sign-in", show(await b.go(app.authUrl()))); r.log("app offline session afterwards", brief(await app.refresh(t.refresh_token))); r.log("web session afterwards", brief(await web.refresh(b.web.refresh_token)))
}
r.h("same, but the app's own sign-in happened in another session (or the app never signed in)")
{
  const own = await app.exchange(await app.passwordLogin(new Browser(), "b@example.test")), b = await live()
  r.log("logout with the app's ID token (user B) while the browser is user A", show(await b.go(`${app.oidc}/logout?${new URLSearchParams({ id_token_hint: own.id_token, post_logout_redirect_uri: app.redirect })}`))); r.log("next sign-in", show(await b.go(app.authUrl())))
  const c = await live(); let q = await c.go(`${app.oidc}/logout?${new URLSearchParams({ client_id: app.clientId, post_logout_redirect_uri: app.redirect })}`); r.log("logout with client_id only", show(q))
  if (q.status !== 0) { q = await c.submit(q, {}); r.log("after confirming", show(q)); r.log("next sign-in", show(await c.go(app.authUrl()))) }
}
r.save()
