// Claims seen by the backend, and what the real JwtAuthGuard of @lyrolab/nest-shared accepts.
import { createRequire } from "node:module"
import http from "node:http"
import { createRealm, createUser, admin, App, Browser, claims, reporter, KC, PASSWORD } from "./lib.mjs"
const SERVER = process.env.TC_SERVER ?? new URL("../../../../../../server", import.meta.url).pathname
const require = createRequire(`${SERVER}/package.json`)
require("reflect-metadata")
const { Reflector } = require("@nestjs/core")
const { JwtAuthGuard } = require("@lyrolab/nest-shared/auth")
// Not exported by the package, so loaded from its compiled file.
const { JwtStrategy } = require(`${SERVER}/node_modules/@lyrolab/nest-shared/dist/auth/strategies/jwt.strategy.js`)
const r = reporter("09-tokens")
const realm = await createRealm("tc-tokens"), issuer = `${KC}/realms/${realm}`
await createUser(realm, "tok@example.test")
// A second app in the same realm with no audience mapper, one with it, and a service account.
const extra = async (clientId, mapper, sa) => admin("POST", `/${realm}/clients`, { clientId, publicClient: !sa, ...(sa && { secret: "sa", serviceAccountsEnabled: true }), standardFlowEnabled: !sa, redirectUris: ["fr.samuelprak.timecalendar://oauth/callback"], fullScopeAllowed: false,
  defaultClientScopes: ["acr", "basic", "email", "roles"], optionalClientScopes: ["offline_access"], ...(mapper && { protocolMappers: [{ name: "aud", protocol: "openid-connect", protocolMapper: "oidc-audience-mapper", config: { "included.client.audience": "app", "access.token.claim": "true" } }] }) })
await extra("other-client", false); await extra("other-client-aud", true); await extra("some-service", true, true)
const login = async (id) => { const a = new App(realm, id); return a.exchange(await a.passwordLogin(new Browser(), "tok@example.test")) }
const mobile = await login("timecalendar-mobile"), web = await login("app"), o1 = await login("other-client"), o2 = await login("other-client-aud")
const sa = await (await fetch(`${issuer}/protocol/openid-connect/token`, { method: "POST", body: new URLSearchParams({ grant_type: "client_credentials", client_id: "some-service", client_secret: "sa" }) })).json()
const pick = (t) => { const c = claims(t); return Object.fromEntries(["iss", "sub", "aud", "azp", "typ", "email", "email_verified", "auth_time", "acr", "preferred_username", "name", "given_name", "sid", "scope"].map((k) => [k, c[k] ?? "(absent)"])) }
r.h("claims, mobile access token"); r.log("", pick(mobile.access_token)); r.log("all claim names", Object.keys(claims(mobile.access_token)))
r.h("claims, mobile ID token"); r.log("", pick(mobile.id_token)); r.log("all claim names", Object.keys(claims(mobile.id_token)))
r.h("claims, web access token and web ID token"); r.log("access", { aud: claims(web.access_token).aud, azp: claims(web.access_token).azp, typ: claims(web.access_token).typ }); r.log("id", { aud: claims(web.id_token).aud, azp: claims(web.id_token).azp, typ: claims(web.id_token).typ })
{ const a = new App(realm), x = await a.refresh(mobile.refresh_token); r.h("after a refresh"); r.log("auth_time kept in the access token", String(claims(x.body.access_token).auth_time === claims(mobile.access_token).auth_time)); r.log("ID token returned by the refresh", String(!!x.body.id_token)) }
{ const b = createRealm("tc-tokens-b"); await b }
await createUser("tc-tokens-b", "tok@example.test"); const fa = new App("tc-tokens-b"), foreign = await fa.exchange(await fa.passwordLogin(new Browser(), "tok@example.test"))
const TOKENS = { "mobile access": mobile.access_token, "mobile ID": mobile.id_token, "mobile refresh": mobile.refresh_token, "web access": web.access_token, "web ID": web.id_token, "other client access, no audience mapper": o1.access_token, "other client ID": o1.id_token, "other client access, with audience mapper": o2.access_token, "service account access, with audience mapper": sa.access_token, "other realm access": foreign.access_token }
// Runs the real guard and the real passport strategy; only the HTTP request object is faked.
function guardWith(options) {
  new JwtStrategy(options) // registers itself with passport under "jwt", as Nest would
  const guard = new JwtAuthGuard(new Reflector()); class C { me() {} }
  return async (token) => {
    const req = { path: "/me", headers: { authorization: `Bearer ${token}` } }, res = { setHeader() {}, end() {} }
    const ctx = { getHandler: () => C.prototype.me, getClass: () => C, getArgs: () => [req, res], getArgByIndex: (i) => [req, res][i], getType: () => "http", switchToHttp: () => ({ getRequest: () => req, getResponse: () => res, getNext: () => () => {} }) }
    try { return (await guard.canActivate(ctx)) ? `ACCEPTED (user.id=${req.user.id.slice(0, 8)}, email=${req.user.email ?? "-"}, name=${req.user.name ?? "-"})` : "refused" } catch (e) { return `refused, ${e.status ?? e.message}` }
  }
}
const jwksUri = `${issuer}/protocol/openid-connect/certs`
for (const [name, options] of [["issuer and audience 'app' (what R05 asks for)", { issuer, audience: "app", jwksUri, clientId: "app" }], ["issuer only, no audience", { issuer, jwksUri, clientId: "app" }]]) {
  r.h(`real JwtAuthGuard, ${name}`); const check = guardWith(options)
  for (const [k, t] of Object.entries(TOKENS)) { const c = claims(t); r.log(`${k} (typ=${c.typ}, azp=${c.azp}, aud=${JSON.stringify(c.aud)?.slice(0, 60)})`, await check(t)) }
  if (!name.startsWith("issuer and")) { const uid = claims(mobile.access_token).sub; await admin("DELETE", `/${realm}/users/${uid}`); r.log("mobile access token AFTER the user was deleted in Keycloak", await check(mobile.access_token)) }
}
r.save(); process.exit(0)
