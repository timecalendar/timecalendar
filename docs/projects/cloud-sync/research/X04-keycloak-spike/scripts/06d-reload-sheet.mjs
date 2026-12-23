// Can the waiting page in the app's sheet recover by reloading itself when the student comes back?
import { createRealm, App, Browser, reporter, mailTo, sleep, PASSWORD, MAIL } from "./lib.mjs"
const r = reporter("06d-reload-sheet"), realm = await createRealm("tc-reload"), email = "reload@example.test"
const count = async () => (await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json()).messages_count
const old = await count() ?? 0
const b = new Browser(), app = new App(realm), l = await b.go(app.authUrl()), f = await b.go(new URL(l.link("registration"), l.url).href); const wait = await b.submit(f, { email }); const m = await mailTo(email, { after: old })
for (let i = 0; i < 3; i++) { const p = await b.go(wait.url); if (i === 2) r.log("reload before the link was used", p.text.slice(0, 200)) }
await sleep(1500); r.log("mails sent after 3 reloads", String((await count()) - old))
const s = new Browser(); let q = await s.go(m.link); q = await s.go(new URL(q.link("action-token"), q.url).href); await s.submit(q, { "password-new": PASSWORD, "password-confirm": PASSWORD })
const p = await b.go(wait.url); r.log("reload after the student finished in Safari", p.text.slice(0, 200)); r.log("email prefilled", String(p.html.includes(email)))
const end = await b.submit(p, { username: email, password: PASSWORD }); r.log("password typed in the same sheet", end.status === 0 ? "back in the app" : end.text.slice(0, 200)); if (end.status === 0) r.log("the app's original request still works (state, PKCE)", String(new URL(end.url).searchParams.get("state") === app.state && !!(await app.exchange(end)).refresh_token))
r.save()
