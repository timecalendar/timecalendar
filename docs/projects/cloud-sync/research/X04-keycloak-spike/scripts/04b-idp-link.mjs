// Client-initiated linking (kc_action=idp_link:apple): what it needs.
import { createRealm, createUser, admin, App, Browser, claims, brief, reporter, nextSocialUser, updateClient, PASSWORD } from "./lib.mjs"
const r = reporter("04b-idp-link")
const where = (p) => (p.status === 0 ? `back in the app: ${p.url.replace(/(code|state|session_state|iss)=[^&]*/g, "$1=..")}` : `${p.status} "${p.text.slice(0, 260)}" fields=${JSON.stringify(p.visibleFields)}`)
const realms = {}
const run = async (name, { fullScope, mapRole, userRole = true }) => {
  const realm = (realms[name] = await createRealm(`tc-aia-${name}`)), app = new App(realm), email = "a@example.test", uid = await createUser(realm, email)
  const c = await updateClient(realm, "timecalendar-mobile", (c) => { c.fullScopeAllowed = fullScope })
  const [acc] = await admin("GET", `/${realm}/clients?clientId=account`)
  const role = await admin("GET", `/${realm}/clients/${acc.id}/roles/manage-account-links`)
  if (mapRole) await admin("POST", `/${realm}/clients/${c.id}/scope-mappings/clients/${acc.id}`, [role])
  if (!userRole) { const dr = await admin("GET", `/${realm}/users/${uid}/role-mappings/realm`); await admin("DELETE", `/${realm}/users/${uid}/role-mappings/realm`, dr); await admin("POST", `/${realm}/users/${uid}/role-mappings/realm`, [await admin("GET", `/${realm}/roles/offline_access`)]) }
  const L = [], b = new Browser()
  const t = await app.exchange(await app.passwordLogin(b, email))
  L.push(["access token aud / resource_access", { aud: claims(t.access_token).aud, ra: claims(t.access_token).resource_access }])
  let p = await b.go(app.authUrl({ kc_action: "idp_link:apple" }))
  L.push(["first page", where(p)])
  await nextSocialUser({ sub: `ap-${name}`, email: `${name}@relay.example.test`, email_verified: true })
  if (p.visibleFields.includes("username")) { p = await b.submit(p, { username: email, password: PASSWORD }); L.push(["after signing in again", where(p)]) }
  if (p.status !== 0) { p = await b.submit(p, {}, (f) => /required-action/.test(f.action ?? "")); L.push(["after confirming", where(p)]) }
  L.push(["linked", (await admin("GET", `/${realm}/users/${uid}/federated-identity`)).map((f) => f.identityProvider)])
  // Refresh token of the phone must still work afterwards
  L.push(["phone refresh afterwards", brief(await app.refresh(t.refresh_token))])
  const ev = b.hops.length; return [name, L]
}
const res = []
res.push(await run("fullscope", { fullScope: true, mapRole: false }))
res.push(await run("nofull-norole", { fullScope: false, mapRole: false }))
res.push(await run("nofull-role", { fullScope: false, mapRole: true }))
res.push(await run("user-lacks-role", { fullScope: false, mapRole: true, userRole: false }))
for (const [n, L] of res) { r.h(n); L.forEach(([k, v]) => r.log(k, v)) }

r.h("Apple identity already used by another TimeCalendar account")
{
  const realm = realms["nofull-role"], app = new App(realm), b = new Browser()
  await nextSocialUser({ sub: "ap-taken", email: "taken@relay.example.test", email_verified: true })
  const l = await b.go(app.authUrl()); const second = await b.go(new URL(l.link("broker/apple"), l.url).href); r.log("second account through Apple", where(second))
  const uid = await createUser(realm, "owner@example.test"), b2 = new Browser()
  let p = await b2.go(app.authUrl({ kc_action: "idp_link:apple" })); p = await b2.submit(p, { username: "owner@example.test", password: PASSWORD })
  if (p.status !== 0) p = await b2.submit(p, {}, (f) => /required-action/.test(f.action ?? "")); r.log("link attempt", where(p))
  r.log("linked", (await admin("GET", `/${realm}/users/${uid}/federated-identity`)).map((f) => f.identityProvider))
}
r.save()
