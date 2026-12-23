// Admin deletion of a user who has a live offline session.
import { createRealm, createUser, admin, findUsers, App, Browser, claims, brief, reporter, nextSocialUser, KC } from "./lib.mjs"
const r = reporter("07-deletion")
const realm = await createRealm("tc-delete"), app = new App(realm)
const user = { sub: "g-del", email: "del@example.test", email_verified: true }
const signIn = async () => { await nextSocialUser(user); const b = new Browser(), l = await b.go(app.authUrl()); return app.exchange(await b.go(new URL(l.link("broker/google"), l.url).href)) }
const userinfo = async (t) => { const x = await fetch(`${app.oidc}/userinfo`, { headers: { authorization: `Bearer ${t}` } }); return `${x.status} ${x.headers.get("www-authenticate") ?? ""}` }

r.h("which rights the deletion client needs")
const mk = async (clientId, scopes) => {
  const { location } = await admin("POST", `/${realm}/clients`, { clientId, publicClient: false, secret: "del", serviceAccountsEnabled: true, standardFlowEnabled: false, fullScopeAllowed: true, ...(scopes && { defaultClientScopes: scopes }) })
  const id = location.split("/").pop(), sa = await admin("GET", `/${realm}/clients/${id}/service-account-user`), [rm] = await admin("GET", `/${realm}/clients?clientId=realm-management`)
  await admin("POST", `/${realm}/users/${sa.id}/role-mappings/clients/${rm.id}`, [await admin("GET", `/${realm}/clients/${rm.id}/roles/manage-users`)])
  const t = await (await fetch(`${app.oidc}/token`, { method: "POST", body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: "del" }) })).json()
  return (method, uid) => fetch(`${KC}/admin/realms/${realm}/users/${uid}`, { method, headers: { authorization: `Bearer ${t.access_token}` } })
}
const probe = await createUser(realm, "probe@example.test")
const without = await mk("del-without", ["acr", "basic", "roles", "service_account"]); r.log("without scope kc-admin-api: GET user", String((await without("GET", probe)).status))
const withScope = await mk("del-with", ["acr", "basic", "roles", "service_account", "kc-admin-api"]); r.log("with scope kc-admin-api: GET user", String((await withScope("GET", probe)).status))

r.h("delete a user with a live offline session")
const t = await signIn(), sub = claims(t.access_token).sub
r.log("before", { refreshWorks: brief(await app.refresh((t.refresh_token))) }); const fresh = await signIn()
r.log("userinfo before", await userinfo(fresh.access_token))
r.log("DELETE user", String((await withScope("DELETE", sub)).status)); r.log("DELETE again", String((await withScope("DELETE", sub)).status))
r.log("refresh afterwards", brief(await app.refresh(fresh.refresh_token)))
r.log("userinfo afterwards", await userinfo(fresh.access_token))
const intro = new App(realm, "app"); r.log("introspection afterwards", (await intro.post("token/introspect", { token: fresh.access_token })).body)
r.log("seconds the access token still passes a signature and expiry check", String(claims(fresh.access_token).exp - Math.floor(Date.now() / 1000)))
r.h("sign up again with the same Google identity")
const again = await signIn(), sub2 = claims(again.access_token).sub
r.log("new subject", String(sub2 !== sub)); r.log("accounts with this address", String((await findUsers(realm, user.email)).length)); r.log("old refresh token after re-signup", brief(await app.refresh(fresh.refresh_token)))
r.save()
