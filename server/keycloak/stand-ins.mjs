// Stand-ins for Google and Apple, for the local login server only. One page asks
// who to be, then answers Keycloak like an OpenID Connect provider. Nothing here
// contacts Google or Apple, and nothing here proves how they behave.
//
// Addresses, for `google` and for `apple`:
//   GET  /<provider>/authorize  the page. Its form can be posted by a script
//   POST /<provider>/token      called by Keycloak
//   GET  /<provider>/jwks       called by Keycloak
//   POST /<provider>/revoke     withdraws a token, as Apple's own address does
//   GET  /<provider>/revoked?token=...   { "revoked": true } once withdrawn
import crypto from "node:crypto"
import http from "node:http"

const PUBLIC_URL = process.env.PUBLIC_URL ?? "http://localhost:37295"
const NAMES = { google: "Google", apple: "Apple" }
const STUDENTS = ["alice", "bob", "carol"].map((name) => `${name}@example.test`)

// A new key and a new key id at each start: Keycloak then reads the key again.
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
})
const kid = crypto.randomUUID()
const jwk = {
  ...publicKey.export({ format: "jwk" }),
  kid,
  use: "sig",
  alg: "RS256",
}

const encode = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url")
function sign(claims) {
  const text = `${encode({ alg: "RS256", typ: "JWT", kid })}.${encode(claims)}`
  const signature = crypto.sign("sha256", Buffer.from(text), privateKey)
  return `${text}.${signature.toString("base64url")}`
}

const codes = new Map()
const revoked = new Set()

const escape = (text) =>
  String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

function page(provider, query) {
  const hidden = ["redirect_uri", "state", "nonce", "client_id"]
    .map(
      (name) =>
        `<input type="hidden" name="${name}" value="${escape(query.get(name) ?? "")}">`,
    )
    .join("")
  const action = `/${provider}/authorize`
  const buttons = STUDENTS.map(
    (email) =>
      `<form method="post" action="${action}">${hidden}<input type="hidden" name="email" value="${email}"><button type="submit">${email}</button></form>`,
  ).join("")
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Stand-in for ${NAMES[provider]}</title>
<style>body{font:16px sans-serif;max-width:24rem;margin:2rem auto;padding:0 1rem}button,input,select{font:inherit;padding:.6rem;margin:.3rem 0;width:100%;box-sizing:border-box}</style>
<h1>Stand-in for ${NAMES[provider]}</h1><p>Local work only. Who are you?</p>${buttons}
<h2>Somebody else</h2><form method="post" action="${action}" id="other">${hidden}
<label>Email <input type="email" name="email" required></label>
<label>Id at ${NAMES[provider]}, made from the email when empty <input type="text" name="sub"></label>
<label>Does ${NAMES[provider]} say the email is verified? <select name="email_verified"><option>true</option><option>false</option><option>absent</option></select></label>
<button type="submit">Continue</button></form></html>`
}

function authorize(provider, form) {
  const email = form.get("email")
  const verified = form.get("email_verified") || "true"
  const code = crypto.randomUUID()
  codes.set(code, {
    aud: form.get("client_id"),
    nonce: form.get("nonce") || undefined,
    sub: form.get("sub") || `${provider}-${email}`,
    email,
    ...(verified !== "absent" && { email_verified: verified === "true" }),
  })
  const back = new URL(form.get("redirect_uri"))
  back.searchParams.set("code", code)
  back.searchParams.set("state", form.get("state"))
  return back.href
}

function tokens(provider, code) {
  const claims = codes.get(code)
  if (!claims) return undefined
  codes.delete(code)
  const now = Math.floor(Date.now() / 1000)
  return {
    access_token: `${provider}-access-${crypto.randomUUID()}`,
    refresh_token: `${provider}-refresh-${crypto.randomUUID()}`,
    token_type: "Bearer",
    expires_in: 3600,
    id_token: sign({
      iss: `${PUBLIC_URL}/${provider}`,
      iat: now,
      exp: now + 3600,
      ...claims,
    }),
  }
}

async function answer(req, res) {
  const url = new URL(req.url, PUBLIC_URL)
  const [, provider, step] = url.pathname.split("/")
  const send = (status, type, body, headers = {}) => {
    res.writeHead(status, { "content-type": type, ...headers })
    res.end(body)
  }
  const json = (value, status = 200) =>
    send(status, "application/json", JSON.stringify(value))
  if (!Object.hasOwn(NAMES, provider)) return json({ error: "not_found" }, 404)

  let body = ""
  for await (const chunk of req) body += chunk
  const form = new URLSearchParams(body)

  switch (`${req.method} ${step}`) {
    case "GET authorize":
      return send(
        200,
        "text/html; charset=utf-8",
        page(provider, url.searchParams),
      )
    case "POST authorize":
      return send(303, "text/plain", "", {
        location: authorize(provider, form),
      })
    case "POST token": {
      const answer = tokens(provider, form.get("code"))
      return answer ? json(answer) : json({ error: "invalid_grant" }, 400)
    }
    case "GET jwks":
      return json({ keys: [jwk] })
    case "POST revoke":
      revoked.add(form.get("token"))
      return json({})
    case "GET revoked":
      return json({ revoked: revoked.has(url.searchParams.get("token")) })
    default:
      return json({ error: "not_found" }, 404)
  }
}

http
  .createServer((req, res) => {
    answer(req, res).catch((error) => {
      console.error(error)
      res.writeHead(400).end()
    })
  })
  .listen(8080)

process.on("SIGTERM", () => process.exit(0))
