// Account linking: every order of "email account" and "social account".
import { createRealm, createUser, admin, findUsers, App, Browser, claims, brief, reporter, mailTo, nextSocialUser, updateClient, PASSWORD } from "./lib.mjs"
const r = reporter("04-linking")
const realm = await createRealm("tc-link")
const app = new App(realm), web = new App(realm, "app")
const click = async (b, page, alias) => b.go(new URL(page.link(`broker/${alias}`), page.url).href)
const where = (p) => (p.status === 0 ? `back in the app: ${p.url.replace(/(code|state|session_state|iss)=[^&]*/g, "$1=..")}` : `${p.status} "${p.text.slice(0, 330)}" fields=${JSON.stringify(p.visibleFields)}`)
const ids = async (uid) => (await admin("GET", `/${realm}/users/${uid}/federated-identity`)).map((f) => f.identityProvider)
const social = async (alias, user, b = new Browser(), extra) => { const app = new App(realm); await nextSocialUser(user); return { b, app, p: await click(b, await b.go(app.authUrl(extra)), alias) } }

r.h("a. email account first, then Google with the same address")
{
  const email = "a@example.test", uid = await createUser(realm, email)
  let { b, p, app: mine } = await social("google", { sub: "g-a", email, email_verified: true }); r.log("1", where(p))
  p = await b.submit(p, { submitAction: "linkAccount" }, (f) => f.inputs.some((i) => i.value === "linkAccount")); r.log("2 after 'link'", where(p))
  const m = await mailTo(email, { tries: 8 }); r.log("mail sent", m ? `${m.subject}` : "none")
  const alt = p.links.map((l) => l.text).filter(Boolean); r.log("links on that page", alt)
  if (m) { const done = await b.go(m.link); r.log("3a mail link in the same browser", where(done)); r.log("linked providers", await ids(uid)); if (done.status === 0) r.log("sub unchanged", String(claims((await mine.exchange(done)).access_token).sub === uid)) }
}
r.h("a2. same, proved with the password instead of the mail")
{
  const email = "a2@example.test", uid = await createUser(realm, email)
  let { b, p, app: mine } = await social("google", { sub: "g-a2", email, email_verified: true })
  p = await b.submit(p, { submitAction: "linkAccount" }, (f) => f.inputs.some((i) => i.value === "linkAccount"))
  const other = p.links.find((l) => /try|autre|essayer/i.test(l.text)) ; const tryForm = p.forms.find((f) => f.inputs.some((i) => i.name === "tryAnotherWay"))
  r.log("another way offered", String(!!(other || tryForm)))
  if (tryForm) { p = await b.submit(p, { tryAnotherWay: "on" }); r.log("choices", where(p)); const f = p.html.match(/name="authenticationExecution"[^>]*value="([^"]+)"/g); r.log("options", String(f?.length)); }
  const forms = p.forms.filter((f) => f.inputs.some((i) => i.name === "authenticationExecution"))
  const pw = forms[1], q = await b.go(new URL(pw.action, p.url).href, { authenticationExecution: pw.inputs[0].value }); r.log("chose 'password'", where(q))
  if (q.visibleFields.includes("password")) r.log("password proof", where(await b.submit(q, { password: PASSWORD })))
  r.log("linked providers", await ids(uid))
}
r.h("b. Google first, then registration with the same address")
{
  const email = "b@example.test"
  const { p } = await social("google", { sub: "g-b", email, email_verified: true }); r.log("google sign-in", where(p))
  const b = new Browser(), l = await b.go(app.authUrl()), reg = await b.go(new URL(l.link("registration"), l.url).href)
  r.log("registration fields", reg.visibleFields)
  const sent = await b.submit(reg, { email }); r.log("submit", where(sent)); r.log("page language and wording when the address exists", sent.text.slice(0, 400))
  const l2 = await b.go(app.authUrl()); r.log("password login on a Google-only account", where(await b.submit(l2, { username: email, password: PASSWORD })))
  const l3 = await b.go(app.authUrl()), fp = await b.go(new URL(l3.link("reset-credentials"), l3.url).href); await b.submit(fp, { username: email })
  const m = await mailTo(email), f = await b.go(m.link); const d = await b.submit(f, { "password-new": PASSWORD, "password-confirm": PASSWORD }); r.log("'forgot password' gives it a password", where(d))
  r.log("accounts with this address", String((await findUsers(realm, email)).length))
}
r.h("c. Google, then Apple with a relay address")
{
  const g = await social("google", { sub: "g-c", email: "c@example.test", email_verified: true }), a = await social("apple", { sub: "ap-c", email: "x7k@privaterelay.appleid.com", email_verified: true })
  const s1 = claims((await g.app.exchange(g.p)).access_token).sub
  r.log("google", where(g.p)); r.log("apple", where(a.p)); r.log("second account created", String((await findUsers(realm, "x7k@privaterelay.appleid.com"))[0]?.id !== s1))
}
r.save()
