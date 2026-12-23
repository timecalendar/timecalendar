// First social login when the provider sends no name, or no email.
import { createRealm, admin, findUsers, App, Browser, reporter, nextSocialUser, mailTo, claims } from "./lib.mjs"
const r = reporter("05-names")
const where = (p) => (p.status === 0 ? "straight back in the app" : `${p.status} "${p.text.slice(0, 260)}" fields=${JSON.stringify(p.visibleFields)}`)
const run = async (label, realm, alias, user) => {
  const app = new App(realm), b = new Browser(); await nextSocialUser(user)
  const l = await b.go(app.authUrl()), p = await b.go(new URL(l.link(`broker/${alias}`), l.url).href); r.log(label, where(p)); return { app, b, p }
}
r.h("names admin-only and optional (what we want)")
await createRealm("tc-names")
await run("Google, email, no name", "tc-names", "google", { sub: "n1", email: "n1@example.test", email_verified: true })
await run("Google, email and name", "tc-names", "google", { sub: "n2", email: "n2@example.test", email_verified: true, given_name: "Lea", family_name: "Martin", name: "Lea Martin" })
{ const [u] = await findUsers("tc-names", "n2@example.test"); r.log("  what Keycloak stored for that user", { username: u.username, firstName: u.firstName ?? null, lastName: u.lastName ?? null }) }
{
  const { app, b, p } = await run("Apple, no email", "tc-names", "apple", { sub: "n3" })
  if (p.status !== 0) {
    const q = await b.submit(p, { email: "typed@example.test" }); r.log("  student types an address", where(q))
    const m = await mailTo("typed@example.test", { tries: 8 }); r.log("  mail", m?.subject ?? "none")
    if (m) { const e = await b.go(m.link); r.log("  link, same browser", where(e)); if (e.status === 0) r.log("  token email", { email: claims((await app.exchange(e)).access_token).email }) }
  }
}
r.h("second visit of the same social user: any page?")
await run("Google again", "tc-names", "google", { sub: "n1", email: "n1@example.test", email_verified: true })
r.h("firstName and lastName removed from the user profile altogether")
{
  const profile = await admin("GET", "/tc-names/users/profile"); profile.attributes = profile.attributes.filter((a) => !/Name$/.test(a.name))
  await createRealm("tc-names-none", {}, { profile })
  await run("Google, email and name", "tc-names-none", "google", { sub: "n2", email: "n2@example.test", email_verified: true, given_name: "Lea", family_name: "Martin", name: "Lea Martin" })
  const [u] = await findUsers("tc-names-none", "n2@example.test"); r.log("  what Keycloak stored", { firstName: u.firstName ?? null, lastName: u.lastName ?? null })
}
r.h("names required (today's app-realm module default)")
{
  const profile = (await admin("GET", "/tc-names/users/profile"))
  for (const a of profile.attributes) if (/Name$/.test(a.name)) { a.required = { roles: ["user"] }; a.permissions = { view: ["admin", "user"], edit: ["admin", "user"] } }
  await createRealm("tc-names-req", {}, { profile })
  await run("Google, email, no name", "tc-names-req", "google", { sub: "n1", email: "n1@example.test", email_verified: true })
}
r.save()
