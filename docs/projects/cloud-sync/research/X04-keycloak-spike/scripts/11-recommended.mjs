// The realm we would ask platform for, in one place. Checked end to end, then exported.
import fs from "node:fs"
import { createRealm, createUser, admin, realmTemplate, PROFILE_HIDDEN_NAMES, App, Browser, claims, brief, reporter, nextSocialUser, PASSWORD } from "./lib.mjs"
const r = reporter("11-recommended"), realm = "timecalendar-recommended"
const base = realmTemplate(realm)
for (const c of base.clients) { c.fullScopeAllowed = false; if (c.clientId === "app") c.attributes["client.offline.session.idle.timeout"] = String(30 * 86400) }
base.clients.push({ clientId: "account-deletion", name: "Account deletion (app backend)", publicClient: false, secret: "spike-deletion-secret", serviceAccountsEnabled: true, standardFlowEnabled: false, implicitFlowEnabled: false, directAccessGrantsEnabled: false, fullScopeAllowed: false, defaultClientScopes: ["acr", "basic", "roles", "service_account", "kc-admin-api"], optionalClientScopes: [] })
const profile = { ...PROFILE_HIDDEN_NAMES, attributes: PROFILE_HIDDEN_NAMES.attributes.filter((a) => !/Name$/.test(a.name)) }
await createRealm(realm, { clients: base.clients, attributes: { "actionTokenGeneratedByUserLifespan.verify-email": "86400" } }, { profile })
const client = async (id) => (await admin("GET", `/${realm}/clients?clientId=${id}`))[0]
const account = await client("account"), rm = await client("realm-management"), del = await client("account-deletion")
const link = await admin("GET", `/${realm}/clients/${account.id}/roles/manage-account-links`), mu = await admin("GET", `/${realm}/clients/${rm.id}/roles/manage-users`)
for (const id of ["timecalendar-mobile", "app"]) await admin("POST", `/${realm}/clients/${(await client(id)).id}/scope-mappings/clients/${account.id}`, [link])
await admin("POST", `/${realm}/users/${(await admin("GET", `/${realm}/clients/${del.id}/service-account-user`)).id}/role-mappings/clients/${rm.id}`, [mu])
await admin("POST", `/${realm}/clients/${del.id}/scope-mappings/clients/${rm.id}`, [mu])

const app = new App(realm), web = new App(realm, "app"), email = "check@example.test", uid = await createUser(realm, email)
const m = await app.exchange(await app.passwordLogin(new Browser(), email)), wb = new Browser(), w = await web.exchange(await web.passwordLogin(wb, email))
r.log("mobile refresh_expires_in", String(m.refresh_expires_in)); r.log("web offline refresh_expires_in", String(w.refresh_expires_in)); r.log("mobile refresh", brief(await app.refresh(m.refresh_token)))
r.log("roles in the mobile access token", claims(m.access_token).resource_access ?? null)
{ // link Apple
  const b = new Browser(); await nextSocialUser({ sub: "ap", email: "zz@privaterelay.appleid.com", email_verified: true }); let p = await b.go(app.authUrl({ kc_action: "idp_link:apple" })); p = await b.submit(p, { username: email, password: PASSWORD }); p = await b.submit(p, {}, (f) => /required-action/.test(f.action)); r.log("link Apple", new URL(p.url).searchParams.get("kc_action_status"))
  const b2 = new Browser(), l = await b2.go(app.authUrl()), q = await b2.go(new URL(l.link("broker/apple"), l.url).href); r.log("sign in with that Apple id reaches the same account", String(claims((await app.exchange(q)).access_token).sub === uid))
}
{ // live web session, phone wants another account
  const b = new Browser(), s = { scope: "openid email" }; await web.exchange(await web.passwordLogin(b, email, undefined, s)); await new Promise((f) => setTimeout(f, 1200)); const p = await b.go(app.authUrl({ max_age: "0" })); const restart = p.links.find((l) => /restart/i.test(l.href ?? "")); r.log("max_age=0 with a live session, links", p.links.map((l) => l.text || l.id || l.href?.split("?")[0]))
  if (restart) { const q = await b.go(new URL(restart.href, p.url).href); r.log("after 'restart login'", { fields: q.visibleFields, providers: q.links.filter((l) => l.id?.startsWith("social-")).map((l) => l.text) }) }
}
{ const t = await (await fetch(`${app.oidc}/token`, { method: "POST", body: new URLSearchParams({ grant_type: "client_credentials", client_id: "account-deletion", client_secret: "spike-deletion-secret" }) })).json(); const x = await fetch(`http://localhost:38180/admin/realms/${realm}/users/${uid}`, { method: "DELETE", headers: { authorization: `Bearer ${t.access_token}` } }); r.log("deletion client deletes the user", String(x.status)) }
const exp = await admin("POST", `/${realm}/partial-export?exportClients=true&exportGroupsAndRoles=true`)
exp["_note"] = "Partial export from the local spike. Keycloak masks secrets. Identity providers point at a mock."
fs.writeFileSync("out/realm-export.json", JSON.stringify(exp, null, 2)); r.log("export bytes", String(fs.statSync("out/realm-export.json").size))
r.save()
