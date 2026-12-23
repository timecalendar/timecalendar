// How long the verification link lives, what an expired or twice-opened link shows, and mail scanners that open links first.
import { createRealm, admin, findUsers, updateRealm, App, Browser, reporter, mailTo, sleep } from "./lib.mjs"
const r = reporter("06c-link-life"), realm = await createRealm("tc-linklife")
const where = (p) => (p.status === 0 ? "back in the app" : `${p.status} "${p.text.slice(0, 200)}" fields=${JSON.stringify(p.visibleFields)}`)
const register = async (email) => { const b = new Browser(), app = new App(realm), l = await b.go(app.authUrl()), f = await b.go(new URL(l.link("registration"), l.url).href); await b.submit(f, { email }); return { b, m: await mailTo(email) } }
const verified = async (email) => (await findUsers(realm, email))[0].emailVerified
const life = (m) => m.text.match(/expire dans[^.]*/)?.[0]
r.h("lifetime"); { const { m } = await register("d@example.test"); r.log("Keycloak default", life(m)) }
r.h("a mail scanner opens the link first, then the student")
{
  const email = "scan@example.test", { b, m } = await register(email), scanner = new Browser(); r.log("scanner sees", where(await scanner.go(m.link))); r.log("verified by the scanner's visit", String(await verified(email)))
  r.log("student, same browser as the sign-up", where(await b.go(m.link))); r.log("verified", String(await verified(email))); r.log("link opened a second time", where(await new Browser().go(m.link)))
}
r.h("expired link (lifetime set to 2 seconds for the test)")
{ await updateRealm(realm, { actionTokenGeneratedByUserLifespan: 2 }); const { b, m } = await register("late@example.test"); await sleep(3500); r.log("same browser", where(await b.go(m.link))); r.log("other browser", where(await new Browser().go(m.link))) }
r.h("lifetime raised for this mail only")
{ const cur = await admin("GET", `/${realm}`); await updateRealm(realm, { actionTokenGeneratedByUserLifespan: 300, attributes: { ...cur.attributes, "actionTokenGeneratedByUserLifespan.verify-email": "86400" } }); const { m } = await register("day@example.test"); r.log("verification mail says", life(m)) }
r.save()
