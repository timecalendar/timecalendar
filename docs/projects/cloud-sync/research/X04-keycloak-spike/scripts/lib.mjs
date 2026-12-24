// Shared helpers: admin API, a scripted browser with its own cookie jar, mail, token calls.
import crypto from "node:crypto"
import fs from "node:fs"

// `LOGIN_SERVER=local` runs a script against the login server of `pnpm worker up`
// (server/README.md) and its realm file, instead of the containers of this spike.
const local = process.env.LOGIN_SERVER === "local" ? await import("../../../../../../server/keycloak/tokens.mjs") : null
export const KC = local?.KEYCLOAK_URL ?? "http://localhost:38180"
export const MAIL = local?.MAILBOX_URL ?? "http://127.0.0.1:38125"
export const IDP = local?.STAND_INS_URL ?? "http://127.0.0.1:38190"
const IDP_INTERNAL = "http://cloud-sync-spike-kc-idp:38190"
export const MOBILE_REDIRECT = "fr.samuelprak.timecalendar://oauth/callback"
export const WEB_REDIRECT = "http://localhost:39999/auth/callback"
export const WEB_SECRET = local ? "timecalendar-local-web-secret" : "spike-web-secret"
export const PASSWORD = "Spike-Password-1234"
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const claims = (jwt) => JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString())

// ---------- admin ----------
let adminToken = { value: "", until: 0 }
export async function admin(method, path, body) {
  if (Date.now() > adminToken.until) {
    const r = await fetch(`${KC}/realms/master/protocol/openid-connect/token`, {
      method: "POST",
      body: new URLSearchParams({ grant_type: "password", client_id: "admin-cli", username: "admin", password: "admin" }),
    })
    const t = await r.json()
    if (!t.access_token) throw new Error("admin login: " + JSON.stringify(t))
    adminToken = { value: t.access_token, until: Date.now() + 40_000 }
  }
  const res = await fetch(`${KC}/admin/realms${path}`, {
    method,
    headers: { authorization: `Bearer ${adminToken.value}`, ...(body !== undefined && { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`)
  return text ? JSON.parse(text) : { location: res.headers.get("location") }
}

const NAME_ATTR = (name) => ({
  name, displayName: "${" + name + "}", multivalued: false,
  permissions: { view: ["admin"], edit: ["admin"] },
  validations: { length: { max: 255 }, "person-name-prohibited-characters": {} },
})
export const PROFILE_HIDDEN_NAMES = {
  attributes: [
    { name: "username", displayName: "${username}", multivalued: false, permissions: { view: ["admin", "user"], edit: ["admin", "user"] },
      validations: { length: { min: 3, max: 255 }, "username-prohibited-characters": {}, "up-username-not-idn-homograph": {} } },
    { name: "email", displayName: "${email}", multivalued: false, required: { roles: ["user"] },
      permissions: { view: ["admin", "user"], edit: ["admin", "user"] }, validations: { email: {}, length: { max: 255 } } },
    NAME_ATTR("firstName"), NAME_ATTR("lastName"),
  ],
  groups: [{ name: "user-metadata", displayHeader: "User metadata", displayDescription: "Attributes, which refer to user metadata" }],
}

export const idp = (alias, config = {}, rep = {}) => ({
  alias, displayName: alias[0].toUpperCase() + alias.slice(1), providerId: "oidc", enabled: true,
  trustEmail: true, storeToken: false, firstBrokerLoginFlowAlias: "first broker login",
  config: {
    clientId: `kc-at-${alias}`, clientSecret: "mock", clientAuthMethod: "client_secret_post", syncMode: "IMPORT",
    issuer: `${IDP}/${alias}`, authorizationUrl: `${IDP}/${alias}/authorize`,
    tokenUrl: `${IDP_INTERNAL}/${alias}/token`, jwksUrl: `${IDP_INTERNAL}/${alias}/jwks`,
    useJwksUrl: "true", validateSignature: "true", disableUserInfo: "true", defaultScope: "openid email", ...config,
  }, ...rep,
})

export function realmTemplate(realm, overrides = {}) {
  const audience = { name: "app-audience", protocol: "openid-connect", protocolMapper: "oidc-audience-mapper",
    config: { "included.client.audience": "app", "id.token.claim": "false", "access.token.claim": "true" } }
  return {
    realm, enabled: true, displayName: "TimeCalendar",
    registrationAllowed: true, registrationEmailAsUsername: true, loginWithEmailAllowed: true, duplicateEmailsAllowed: false,
    verifyEmail: true, resetPasswordAllowed: true, rememberMe: true, bruteForceProtected: true, sslRequired: "external",
    passwordPolicy: "length(12) and notUsername(undefined) and notEmail(undefined)",
    internationalizationEnabled: true, supportedLocales: ["en", "fr"], defaultLocale: "fr",
    accessTokenLifespan: 300, ssoSessionIdleTimeout: 1800, ssoSessionMaxLifespan: 36000,
    offlineSessionIdleTimeout: 365 * 86400, offlineSessionMaxLifespanEnabled: false,
    revokeRefreshToken: true, refreshTokenMaxReuse: 2,
    smtpServer: { host: "cloud-sync-spike-kc-mail", port: "1025", from: "noreply@mail.timecalendar.test", fromDisplayName: "TimeCalendar" },
    clients: [
      { clientId: "timecalendar-mobile", name: "TimeCalendar mobile app", publicClient: true, standardFlowEnabled: true,
        implicitFlowEnabled: false, directAccessGrantsEnabled: false, redirectUris: [MOBILE_REDIRECT], webOrigins: [],
        attributes: { "pkce.code.challenge.method": "S256", "post.logout.redirect.uris": MOBILE_REDIRECT },
        defaultClientScopes: ["acr", "basic", "email", "roles", "web-origins"], optionalClientScopes: ["offline_access"],
        fullScopeAllowed: true, protocolMappers: [audience] },
      { clientId: "app", name: "TimeCalendar web server", publicClient: false, secret: WEB_SECRET, standardFlowEnabled: true,
        implicitFlowEnabled: false, directAccessGrantsEnabled: false, redirectUris: [WEB_REDIRECT], webOrigins: [],
        attributes: { "pkce.code.challenge.method": "S256" },
        defaultClientScopes: ["acr", "basic", "email", "roles", "web-origins"], optionalClientScopes: ["offline_access"],
        protocolMappers: [audience] },
    ],
    identityProviders: [idp("google", { prompt: "select_account" }), idp("apple")],
    ...overrides,
  }
}
// The realm of server/keycloak without its students. 04b gives the role `manage-account-links` itself, to compare.
function localRealm(realm, overrides) {
  const file = local.realmFile()
  delete file.clientScopeMappings.account
  return { ...file, realm, users: file.users.filter((u) => u.serviceAccountClientId), ...overrides }
}
const mine = [] // realms created by this process: the mock provider keys its next user by realm
if (local) {
  const dropMine = async () => { for (const realm of mine.splice(0)) await admin("DELETE", `/${realm}`) }
  process.on("beforeExit", dropMine)
  process.on("uncaughtException", async (error) => { console.error(error); await dropMine().catch(console.error); process.exit(1) })
}
export async function createRealm(realm, overrides, { profile = PROFILE_HIDDEN_NAMES } = {}) {
  if (local) realm += `-${crypto.randomUUID().slice(0, 8)}` // another checkout may run the same script
  mine.push(realm)
  if (!local) await admin("DELETE", `/${realm}`).catch(() => {})
  await admin("POST", "", local ? localRealm(realm, overrides) : realmTemplate(realm, overrides))
  if (profile && !local) await admin("PUT", `/${realm}/users/profile`, profile)
  return realm
}
export const updateRealm = async (realm, patch) => admin("PUT", `/${realm}`, { ...(await admin("GET", `/${realm}`)), ...patch })
export async function updateClient(realm, clientId, fn) {
  const [c] = await admin("GET", `/${realm}/clients?clientId=${clientId}`)
  fn(c)
  await admin("PUT", `/${realm}/clients/${c.id}`, c)
  return c
}
export async function createUser(realm, email, rep = {}) {
  const { location } = await admin("POST", `/${realm}/users`, {
    username: email, email, emailVerified: true, enabled: true,
    credentials: [{ type: "password", value: PASSWORD, temporary: false }], ...rep,
  })
  return location.split("/").pop()
}
export const findUsers = (realm, email) => admin("GET", `/${realm}/users?exact=true&email=${encodeURIComponent(email)}`)

// ---------- pages ----------
const unescape = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].map((m) => [m[1], unescape(m[2])]))
export class Page {
  constructor(url, status, html) { Object.assign(this, { url, status, html }) }
  get text() {
    return unescape(this.html.replace(/<head[\s\S]*?<\/head>/i, "").replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<option[\s\S]*?<\/option>/gi, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()
  }
  get forms() {
    return [...this.html.matchAll(/<form([^>]*)>([\s\S]*?)<\/form>/gi)].map((m) => ({
      ...attrs(m[1]),
      inputs: [...m[2].matchAll(/<(?:input|button)([^>]*)>/gi)].map((i) => attrs(i[1])).filter((i) => i.name),
    }))
  }
  get visibleFields() { return this.forms.flatMap((f) => f.inputs.filter((i) => i.type !== "hidden").map((i) => i.name)) }
  get links() { return [...this.html.matchAll(/<a([^>]*)>([\s\S]*?)<\/a>/gi)].map((m) => ({ ...attrs(m[1]), text: unescape(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim() })) }
  link(part) { return this.links.find((l) => l.href?.includes(part) || l.id === part || l.text.includes(part))?.href }
}

// ---------- scripted browser (one instance = one cookie jar) ----------
export class Browser {
  jar = []
  hops = []
  cookies(url) {
    const u = new URL(url)
    return this.jar.filter((c) => c.host === u.hostname && u.pathname.startsWith(c.path)).map((c) => `${c.name}=${c.value}`).join("; ")
  }
  has(name) { return this.jar.some((c) => c.name === name) }
  async go(url, form) {
    this.hops = []
    let method = form ? "POST" : "GET"
    for (let i = 0; i < 15; i++) {
      this.hops.push(url)
      if (!url.startsWith("http") || url.startsWith(WEB_REDIRECT)) return new Page(url, 0, "")
      const res = await fetch(url, {
        method, redirect: "manual",
        headers: { cookie: this.cookies(url), "accept-language": this.lang ?? "fr", ...(form && method === "POST" && { "content-type": "application/x-www-form-urlencoded" }) },
        body: form && method === "POST" ? new URLSearchParams(form) : undefined,
      })
      for (const sc of res.headers.getSetCookie()) {
        const [pair, ...rest] = sc.split(";").map((s) => s.trim())
        const eq = pair.indexOf("=")
        const opt = Object.fromEntries(rest.map((r) => [r.split("=")[0].toLowerCase(), r.split("=").slice(1).join("=")]))
        const c = { name: pair.slice(0, eq), value: pair.slice(eq + 1), path: opt.path ?? "/", host: new URL(url).hostname }
        this.jar = this.jar.filter((o) => !(o.name === c.name && o.path === c.path && o.host === c.host))
        if (opt["max-age"] !== "0" && c.value !== "") this.jar.push(c)
      }
      const loc = res.headers.get("location")
      if (res.status >= 300 && res.status < 400 && loc) { url = new URL(loc, url).href; method = "GET"; form = undefined; continue }
      const page = new Page(url, res.status, await res.text())
      return local && url.startsWith(`${IDP}/`) ? this.answerStandIn(page) : page
    }
    throw new Error("too many redirects: " + url)
  }
  // The local stand-ins ask who signs in, the mock provider of this spike is told before.
  answerStandIn(page) {
    const form = page.forms.find((f) => f.id === "other")
    const hidden = form.inputs.filter((i) => i.type === "hidden").map((i) => [i.name, i.value])
    const { sub, email, email_verified = "absent" } = nextUser
    return this.go(new URL(form.action, page.url).href, { ...Object.fromEntries(hidden), sub, email, email_verified })
  }
  // Submit the first form that has every named field (or form index 0), keeping hidden inputs.
  submit(page, values = {}, pick) {
    const names = Object.keys(values)
    const f = pick ? page.forms.find(pick) : page.forms.find((f) => names.every((n) => f.inputs.some((i) => i.name === n)))
    if (!f) throw new Error(`no form with ${names} on: ${page.text.slice(0, 300)}`)
    const base = Object.fromEntries(f.inputs.filter((i) => i.type === "hidden" || (/^(text|email)$/.test(i.type) && i.value)).map((i) => [i.name, i.value ?? ""]))
    return this.go(new URL(f.action, page.url).href, { ...base, ...values })
  }
}

// ---------- OIDC client ----------
export class App {
  constructor(realm, clientId = "timecalendar-mobile") {
    Object.assign(this, { realm, clientId, web: clientId === "app", oidc: `${KC}/realms/${realm}/protocol/openid-connect` })
    this.redirect = this.web ? WEB_REDIRECT : MOBILE_REDIRECT
  }
  authUrl(extra = {}) {
    this.verifier = crypto.randomBytes(32).toString("base64url")
    this.state = crypto.randomUUID()
    const q = { client_id: this.clientId, redirect_uri: this.redirect, response_type: "code", scope: "openid email offline_access", state: this.state,
      nonce: crypto.randomUUID(), code_challenge_method: "S256", code_challenge: crypto.createHash("sha256").update(this.verifier).digest("base64url"), ...extra }
    return `${this.oidc}/auth?${new URLSearchParams(q)}`
  }
  async post(path, params) {
    const res = await fetch(`${this.oidc}/${path}`, { method: "POST", body: new URLSearchParams({ client_id: this.clientId, ...(this.web && { client_secret: WEB_SECRET }), ...params }) })
    const text = await res.text()
    let body; try { body = JSON.parse(text) } catch { body = text }
    return { status: res.status, body }
  }
  async exchange(page) {
    const q = new URL(page.url).searchParams
    if (!q.get("code")) throw new Error(`no code: ${page.url} ${page.text.slice(0, 400)}`)
    const r = await this.post("token", { grant_type: "authorization_code", code: q.get("code"), redirect_uri: this.redirect, code_verifier: this.verifier })
    if (r.status !== 200) throw new Error("exchange " + JSON.stringify(r))
    return r.body
  }
  refresh(refresh_token) { return this.post("token", { grant_type: "refresh_token", refresh_token }) }
  async passwordLogin(browser, email, password = PASSWORD, extra) {
    const p = await browser.go(this.authUrl(extra))
    return browser.submit(p, { username: email, password })
  }
}
export const brief = (r) => (r.status === 200 ? `200 OK` : `${r.status} ${JSON.stringify(r.body)}`)

// ---------- mail and mock provider ----------
// Only mails whose link points at a realm of this test: other tests run in parallel and reuse addresses.
export async function mailTo(email, { after = 0, tries = 40 } = {}) {
  for (let i = 0; i < tries; i++) {
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json()
    if (list.messages.length > after) {
      const all = await Promise.all(list.messages.map(async (x) => (await fetch(`${MAIL}/api/v1/message/${x.ID}`)).json()))
      const own = all.filter((m) => mine.some((realm) => m.Text.includes(`/realms/${realm}/`)))
      if (own.length > after) return { subject: own[0].Subject, text: own[0].Text, link: own[0].Text.match(/https?:\/\/\S+/)?.[0], count: own.length }
    }
    await sleep(250)
  }
  return null
}
let nextUser
export const nextSocialUser = (u) => local ? void (nextUser = u) : Promise.all(mine.map((m) => fetch(`${IDP}/_next?realm=${m}`, { method: "POST", body: JSON.stringify(u) })))
export const socialLog = async () => (await fetch(`${IDP}/_log?${mine.map((m) => `realm=${m}`).join("&")}`)).json()

// ---------- report ----------
export function reporter(name) {
  const lines = []
  return {
    h: (s) => { lines.push(`\n## ${s}`); console.log(`\n## ${s}`) },
    log: (k, v = "") => { const l = `${k}${v === "" ? "" : ": "}${typeof v === "string" ? v : JSON.stringify(v)}`; lines.push(l); console.log(l) },
    save: () => { fs.mkdirSync("out", { recursive: true }); fs.writeFileSync(`out/${name}.txt`, lines.join("\n") + "\n") },
  }
}
