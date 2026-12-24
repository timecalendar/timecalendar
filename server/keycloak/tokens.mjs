#!/usr/bin/env node
// Tokens of a student from the local login server, for tests and by hand. It
// goes through the real pages, so the tokens are the ones the apps receive.
// Needs nothing installed. Usage, options and an example: server/README.md.
//
// The realm `timecalendar` is shared by every checkout: a test makes its own
// student (`--new`), and its own realm when it needs short sessions.
import crypto from "node:crypto"
import fs from "node:fs"
import { pathToFileURL } from "node:url"
import { parseArgs } from "node:util"

const port = (name, fallback) =>
  process.env[`TIMECALENDAR_${name}_PORT`] ?? fallback
export const KEYCLOAK_URL = `http://localhost:${port("KEYCLOAK", "37293")}`
export const MAILBOX_URL = `http://localhost:${port("MAILBOX", "37294")}`
export const STAND_INS_URL = `http://localhost:${port("STAND_INS", "37295")}`
export const SHARED_REALM = "timecalendar"
export const PASSWORD = "timecalendar-local"

const CLIENTS = {
  phone: {
    client_id: "timecalendar-mobile",
    redirect_uri: "fr.samuelprak.timecalendar.dev://oauth/callback",
  },
  web: {
    client_id: "app",
    client_secret: "timecalendar-local-web-secret",
    redirect_uri: "http://timecalendar.localhost/auth/callback",
  },
}
const TEST_REALM = /^timecalendar-test-(\d+)-/
const DAY_MS = 86_400_000

export const claims = (jwt) =>
  JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString())

// ---------- administration ----------

export async function admin(method, path, body) {
  const login = await fetch(
    `${KEYCLOAK_URL}/realms/master/protocol/openid-connect/token`,
    {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "password",
        client_id: "admin-cli",
        username: "admin",
        password: "admin",
      }),
    },
  )
  const { access_token: token } = await login.json()
  const response = await fetch(`${KEYCLOAK_URL}/admin/realms${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: body && JSON.stringify(body),
  })
  const text = await response.text()
  if (!response.ok)
    throw new Error(`${method} ${path}: ${response.status} ${text}`)
  return text ? JSON.parse(text) : response.headers.get("location")
}

/** The realm of the repository, as Keycloak imports it at its first start. */
export function realmFile() {
  const file = new URL("./realm/timecalendar.json", import.meta.url)
  return JSON.parse(
    fs
      .readFileSync(file, "utf8")
      .replaceAll("${STAND_INS_PORT}", new URL(STAND_INS_URL).port),
  )
}

/** A realm of your own with the same settings, without students. Remove it with `dropRealm`. */
export async function createRealm({ accessSeconds, idleSeconds } = {}) {
  for (const { realm } of await admin("GET", "?briefRepresentation=true")) {
    const created = Number(TEST_REALM.exec(realm)?.[1])
    // Left behind by a test that never finished.
    if (Date.now() - created > DAY_MS) await dropRealm(realm).catch(() => {})
  }
  const realm = `timecalendar-test-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`
  const file = realmFile()
  await admin("POST", "", {
    ...file,
    realm,
    users: file.users.filter((user) => user.serviceAccountClientId),
    ...(accessSeconds && { accessTokenLifespan: accessSeconds }),
    ...(idleSeconds && { offlineSessionIdleTimeout: idleSeconds }),
  })
  return realm
}

export async function dropRealm(realm) {
  if (!TEST_REALM.test(realm))
    throw new Error(`${realm} was not made by this script`)
  await admin("DELETE", `/${realm}`)
}

/** Puts the shared realm back as the file says. Every checkout loses its own students and sessions. */
export async function resetSharedRealm() {
  await admin("DELETE", `/${SHARED_REALM}`).catch(() => {})
  await admin("POST", "", realmFile())
}

/** A new student with a verified address and a password. */
export async function createStudent({ realm = SHARED_REALM, email } = {}) {
  const address = email ?? `student-${crypto.randomUUID()}@example.test`
  const location = await admin("POST", `/${realm}/users`, {
    username: address,
    email: address,
    emailVerified: true,
    enabled: true,
    credentials: [{ type: "password", value: PASSWORD }],
  })
  return { id: location.split("/").pop(), email: address }
}

// ---------- the pages, read like a browser without JavaScript ----------

const decode = (text) =>
  text
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code))
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
const attributes = (tag) =>
  Object.fromEntries(
    [...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, name, value]) => [
      name,
      decode(value),
    ]),
  )

/** Follows redirects and keeps cookies until an address that is not a page. */
function browser(isEnd) {
  const jar = new Map()
  return async function open(url, form) {
    let body = form && new URLSearchParams(form)
    for (let hop = 0; hop < 15; hop++) {
      if (isEnd(url)) return { url, html: "" }
      const { host, pathname } = new URL(url)
      const cookie = [...jar.values()]
        .filter((c) => c.host === host && pathname.startsWith(c.path))
        .map((c) => c.pair)
        .join("; ")
      const response = await fetch(url, {
        method: body ? "POST" : "GET",
        body,
        redirect: "manual",
        headers: { cookie },
      })
      for (const line of response.headers.getSetCookie()) {
        const [pair] = line.split(";")
        const path = /;\s*path=([^;]*)/i.exec(line)?.[1] ?? "/"
        jar.set(`${host}${path}${pair.split("=")[0]}`, { host, path, pair })
      }
      const next = response.headers.get("location")
      if (!next) return { url, html: await response.text() }
      url = new URL(next, url).href
      body = undefined
    }
    throw new Error(`Too many redirects at ${url}`)
  }
}

/** What a page says, for an error message. */
const text = (page) =>
  `${page.url.split("?")[0]} says ${page.html
    .replace(/<(head|script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 300)}`

/** Fills the first form that has every named field. */
function fill(page, values) {
  for (const [, open, inside] of page.html.matchAll(
    /<form([^>]*)>([\s\S]*?)<\/form>/gi,
  )) {
    const fields = [...inside.matchAll(/<(?:input|select)([^>]*)>/gi)]
      .map(([, tag]) => attributes(tag))
      .filter((field) => field.name)
    if (!Object.keys(values).every((n) => fields.some((f) => f.name === n)))
      continue
    const hidden = fields.filter((field) => field.type === "hidden")
    return [
      new URL(attributes(open).action, page.url).href,
      {
        ...Object.fromEntries(hidden.map((f) => [f.name, f.value ?? ""])),
        ...values,
      },
    ]
  }
  throw new Error(`No form with ${Object.keys(values)}: ${text(page)}`)
}

const oidc = (realm) =>
  `${KEYCLOAK_URL}/realms/${realm}/protocol/openid-connect`

async function post(realm, client, path, params) {
  const { client_id, client_secret } = CLIENTS[client]
  const response = await fetch(`${oidc(realm)}/${path}`, {
    method: "POST",
    body: new URLSearchParams({
      client_id,
      ...(client_secret && { client_secret }),
      ...params,
    }),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : {} }
}

/** `{ status, body }` of Keycloak's answer. The refresh token changes at each use. */
export const refresh = (
  refreshToken,
  { realm = SHARED_REALM, client = "phone" } = {},
) =>
  post(realm, client, "token", {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  })

/**
 * Signs in as the apps do: authorization code, PKCE, `offline_access`.
 * `method` is `password`, `google` or `apple`, `client` is `phone` or `web`.
 */
export async function signIn({
  realm = SHARED_REALM,
  email = "alice@example.test",
  password = PASSWORD,
  method = "password",
  client = "phone",
} = {}) {
  const { client_id, redirect_uri } = CLIENTS[client]
  const verifier = crypto.randomBytes(32).toString("base64url")
  const open = browser((url) => url.startsWith(redirect_uri))
  const login = await open(
    `${oidc(realm)}/auth?${new URLSearchParams({
      client_id,
      redirect_uri,
      response_type: "code",
      scope: "openid email offline_access",
      state: crypto.randomUUID(),
      nonce: crypto.randomUUID(),
      code_challenge_method: "S256",
      code_challenge: crypto
        .createHash("sha256")
        .update(verifier)
        .digest("base64url"),
    })}`,
  )
  let end
  if (method === "password") {
    end = await open(...fill(login, { username: email, password }))
  } else {
    const link = [...login.html.matchAll(/<a([^>]*)>/gi)]
      .map(([, tag]) => attributes(tag).href)
      .find((href) => href?.includes(`/broker/${method}/`))
    if (!link) throw new Error(`The sign-in page does not offer ${method}`)
    const standIn = await open(new URL(link, login.url).href)
    end = await open(
      ...fill(standIn, { email, sub: "", email_verified: "true" }),
    )
  }
  if (!end.url.startsWith(redirect_uri))
    throw new Error(`Keycloak does not return to the app: ${text(end)}`)
  const code = new URL(end.url).searchParams.get("code")
  const answer = await post(realm, client, "token", {
    grant_type: "authorization_code",
    code,
    redirect_uri,
    code_verifier: verifier,
  })
  if (answer.status !== 200) throw new Error(JSON.stringify(answer))
  const { sub, iss, azp } = claims(answer.body.access_token)
  return { realm, issuer: iss, client_id: azp, email, sub, ...answer.body }
}

// ---------- command line ----------

async function main() {
  const { values: options } = parseArgs({
    options: {
      email: { type: "string" },
      password: { type: "string" },
      method: { type: "string", default: "password" },
      client: { type: "string", default: "phone" },
      new: { type: "boolean", default: false },
      "access-seconds": { type: "string" },
      "idle-seconds": { type: "string" },
      "drop-realm": { type: "string" },
      "reset-realm": { type: "boolean", default: false },
    },
  })
  if (options["drop-realm"]) return dropRealm(options["drop-realm"])
  if (options["reset-realm"]) return resetSharedRealm()

  const accessSeconds = Number(options["access-seconds"] ?? 0)
  const idleSeconds = Number(options["idle-seconds"] ?? 0)
  const realm =
    accessSeconds || idleSeconds
      ? await createRealm({ accessSeconds, idleSeconds })
      : SHARED_REALM
  const email =
    options.new || realm !== SHARED_REALM
      ? (await createStudent({ realm, email: options.email })).email
      : options.email
  const { password, method, client } = options
  const tokens = await signIn({ realm, email, password, method, client })
  console.log(JSON.stringify(tokens, null, 2))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  main().catch((error) => {
    console.error(error.message, error.cause?.code ?? "")
    process.exit(1)
  })
