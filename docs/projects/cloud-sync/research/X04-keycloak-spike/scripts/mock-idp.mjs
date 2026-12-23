// Tiny OIDC provider standing in for "Google" and "Apple". The browser side is 127.0.0.1,
// the token side is reached by Keycloak over the Docker network. It records what it receives.
import http from "node:http"
import crypto from "node:crypto"

const PORT = 38190
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 })
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "mock", use: "sig", alg: "RS256" }
const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url")
const sign = (claims) => {
  const head = `${b64({ alg: "RS256", typ: "JWT", kid: "mock" })}.${b64(claims)}`
  return `${head}.${crypto.sign("sha256", Buffer.from(head), privateKey).toString("base64url")}`
}
const nextUser = new Map() // per realm, so tests can run in parallel
const codes = new Map()
let log = []

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`)
  let body = ""
  for await (const c of req) body += c
  const json = (v, status = 200) => {
    res.writeHead(status, { "content-type": "application/json" })
    res.end(JSON.stringify(v))
  }
  // Test control
  if (url.pathname === "/_next") { nextUser.set(url.searchParams.get("realm"), JSON.parse(body)); return json({ ok: true }) }
  if (url.pathname === "/_log") {
    const realms = url.searchParams.getAll("realm"), out = log.filter((l) => realms.includes(l.realm))
    log = log.filter((l) => !realms.includes(l.realm))
    return json(out)
  }
  // OIDC
  const [, alias, step] = url.pathname.split("/")
  const issuer = `http://127.0.0.1:${PORT}/${alias}`
  if (step === "authorize") {
    const q = Object.fromEntries(url.searchParams)
    const realm = q.redirect_uri.match(/realms\/([^/]+)/)[1]
    log.push({ alias, realm, query: q })
    const code = crypto.randomUUID()
    codes.set(code, { user: nextUser.get(realm), nonce: q.nonce, aud: q.client_id })
    const back = new URL(q.redirect_uri)
    back.searchParams.set("code", code)
    back.searchParams.set("state", q.state)
    res.writeHead(302, { location: back.href })
    return res.end()
  }
  if (step === "token") {
    const c = codes.get(new URLSearchParams(body).get("code"))
    if (!c) return json({ error: "invalid_grant" }, 400)
    const now = Math.floor(Date.now() / 1000)
    return json({
      access_token: crypto.randomUUID(), token_type: "Bearer", expires_in: 3600,
      id_token: sign({ iss: issuer, aud: c.aud, iat: now, exp: now + 3600, nonce: c.nonce, ...c.user }),
    })
  }
  if (step === "jwks") return json({ keys: [jwk] })
  json({ error: "not found" }, 404)
}).listen(PORT, "0.0.0.0")
