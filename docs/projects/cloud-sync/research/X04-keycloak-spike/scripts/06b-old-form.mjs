// Same as 06 but with the deprecated switch "Always set password on register form".
import { createRealm, admin, findUsers, App, Browser, reporter, mailTo, nextSocialUser, claims, PASSWORD } from "./lib.mjs"
const r = reporter("06b-old-form"), realm = await createRealm("tc-oldform")
const where = (p) => (p.status === 0 ? "back in the app" : `${p.status} "${p.text.slice(0, 230)}" fields=${JSON.stringify(p.visibleFields)}`)
const ex = (await admin("GET", `/${realm}/authentication/flows/registration/executions`)).find((e) => e.providerId === "registration-password-action")
await admin("POST", `/${realm}/authentication/executions/${ex.id}/config`, { alias: "pw", config: { always_set_password_on_register_form: "true" } })
const register = async (email, password) => { const b = new Browser(), app = new App(realm), l = await b.go(app.authUrl()), f = await b.go(new URL(l.link("registration"), l.url).href); if (email.startsWith("iphone")) r.log("registration fields", f.visibleFields); await b.submit(f, { email, password, "password-confirm": password }); return b }
r.h("iPhone case: the link opens in another browser")
{
  const email = "iphone@example.test", sheet = await register(email, PASSWORD), safari = new Browser(), m = await mailTo(email); let p = await safari.go(m.link); r.log("Safari", where(p))
  p = await safari.go(new URL(p.link("action-token"), p.url).href); r.log("Safari after confirming", where(p)); r.log("links in Safari", p.links.map((l) => l.text))
  const app = new App(realm); r.log("app reopens sign-in, one password entry", where(await app.passwordLogin(sheet, email)))
}
r.h("pre-registration attack with this switch on: attacker chose a password, victim signs in with Google")
{
  const email = "victim@example.test"; await register(email, "Attacker-Password-1"); await mailTo(email)
  await nextSocialUser({ sub: "g-v", email, email_verified: true })
  const v = new Browser(), app = new App(realm), l = await v.go(app.authUrl()); let p = await v.go(new URL(l.link("broker/google"), l.url).href)
  p = await v.submit(p, { submitAction: "linkAccount" }, (f) => f.inputs.some((i) => i.value === "linkAccount")); const m2 = await mailTo(email, { after: 1 }); p = await v.go(m2.link); r.log("victim after the linking mail", where(p))
  const m3 = await mailTo(email, { after: 2, tries: 12 }); if (m3) { p = await v.go(m3.link); r.log("victim after the verification mail", where(p)) }
  const a = new App(realm), back = await a.passwordLogin(new Browser(), email, "Attacker-Password-1"); r.log("ATTACKER signs in with the password they chose", where(back))
  if (back.status === 0) { const [u] = await findUsers(realm, email); r.log("attacker holds tokens for the victim's account", String(claims((await a.exchange(back)).access_token).sub === u.id)) }
}
r.save()
