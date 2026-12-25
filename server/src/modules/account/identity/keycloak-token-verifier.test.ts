import { ServiceUnavailableException } from "@nestjs/common"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { KeycloakTokenVerifier } from "modules/account/identity/keycloak-token-verifier"
import { readLoginServer } from "modules/account/identity/login-server"
import { TestAccountTokens } from "test-utils/account/test-account-tokens"

/** Publishes the keys of `tokens` where Keycloak does, and counts the reads. */
const openLoginServer = async (tokens: TestAccountTokens) => {
  const state = { reads: 0, status: 200, keys: tokens.jwks().keys }
  const server = createServer((request, response) => {
    state.reads += 1
    const isKeys =
      request.url === "/realms/timecalendar/protocol/openid-connect/certs"
    response.statusCode = isKeys ? state.status : 404
    response.end(JSON.stringify({ keys: state.keys }))
  })
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done))
  const { port } = server.address() as AddressInfo
  return {
    state,
    issuer: `http://127.0.0.1:${port}/realms/timecalendar`,
    close: () =>
      new Promise<void>((done) => {
        server.close(() => done())
        server.closeAllConnections()
      }),
  }
}

describe("KeycloakTokenVerifier", () => {
  const tokens = new TestAccountTokens()
  let login: Awaited<ReturnType<typeof openLoginServer>>
  let verifier: KeycloakTokenVerifier

  const sign = (claims: Record<string, unknown> = {}) =>
    tokens.sign({ subject: "alice", claims: { iss: login.issuer, ...claims } })

  beforeEach(async () => {
    login = await openLoginServer(tokens)
    verifier = new KeycloakTokenVerifier(
      readLoginServer(login.issuer, "app", "app, timecalendar-mobile"),
    )
  })
  afterEach(() => login.close())

  it("reads the person, the session and the app", async () => {
    await expect(verifier.verify(sign())).resolves.toEqual({
      issuer: login.issuer,
      subject: "alice",
      sessionId: "session",
      authorizedParty: "timecalendar-mobile",
    })
  })

  it("accepts the website, and a token without a session", async () => {
    await expect(
      verifier.verify(sign({ azp: "app", sid: undefined })),
    ).resolves.toMatchObject({
      authorizedParty: "app",
      sessionId: null,
    })
  })

  it("looks for our audience in a list", async () => {
    await expect(
      verifier.verify(sign({ aud: ["account", "app", "account-deletion"] })),
    ).resolves.not.toBeNull()
  })

  it.each<[string, Record<string, unknown>]>([
    ["an ID token", { typ: "ID", aud: "app", azp: "app" }],
    ["a refresh token", { typ: "Refresh" }],
    ["a token without a type", { typ: undefined }],
    ["a service token", { azp: "account-deletion" }],
    ["a token of another client", { azp: "somebody-else" }],
    ["a token without a client", { azp: undefined }],
    ["a list of clients", { azp: ["app"] }],
    ["another audience", { aud: "account" }],
    ["a list without our audience", { aud: ["account", "other"] }],
    ["no audience", { aud: undefined }],
    ["another issuer", { iss: "https://login.example.test/realms/other" }],
    ["no issuer", { iss: undefined }],
    ["an expired token", { exp: 1 }],
    ["a token that never ends", { exp: undefined }],
    ["a token of tomorrow", { nbf: Math.floor(Date.now() / 1000) + 86_400 }],
    ["no person", { sub: undefined }],
    ["an empty person", { sub: "" }],
  ])("refuses %s", async (_name, claims) => {
    await expect(verifier.verify(sign(claims))).resolves.toBeNull()
  })

  it("refuses a token signed by somebody else", async () => {
    const other = new TestAccountTokens().sign({
      claims: { iss: login.issuer },
    })
    await expect(verifier.verify(other)).resolves.toBeNull()
  })

  it("refuses a changed token", async () => {
    const [header, , signature] = sign().split(".")
    const [, payload] = sign({ sub: "bob" }).split(".")
    await expect(
      verifier.verify(`${header}.${payload}.${signature}`),
    ).resolves.toBeNull()
  })

  it.each([
    ["none", { alg: "none" }],
    ["HS256", { alg: "HS256", kid: "test" }],
    ["an unknown key", { alg: "RS256", kid: "unknown" }],
  ])("refuses the header %s", async (_name, header) => {
    const [, payload, signature] = sign().split(".")
    const encoded = Buffer.from(JSON.stringify(header)).toString("base64url")
    for (const end of [signature, ""])
      await expect(
        verifier.verify(`${encoded}.${payload}.${end}`),
      ).resolves.toBeNull()
  })

  it("refuses a token that names no key while there are two", async () => {
    login.state.keys = [
      ...tokens.jwks().keys,
      ...new TestAccountTokens().jwks().keys,
    ].map((key, index) => ({ ...key, kid: `key-${index}` }))
    const [, payload, signature] = sign().split(".")
    const header = Buffer.from('{"alg":"RS256"}').toString("base64url")
    await expect(
      verifier.verify(`${header}.${payload}.${signature}`),
    ).resolves.toBeNull()
  })

  it.each(["", "nonsense", "a.b.c", "a.b"])("refuses %j", async (token) => {
    await expect(verifier.verify(token)).resolves.toBeNull()
  })

  it("reads the keys once, and not before the first token", async () => {
    expect(login.state.reads).toBe(0)
    await verifier.verify(sign())
    await verifier.verify(sign())
    expect(login.state.reads).toBe(1)
  })

  it("cannot answer when the login server is stopped", async () => {
    const token = sign()
    await login.close()
    await expect(verifier.verify(token)).rejects.toThrow(
      ServiceUnavailableException,
    )
  })

  it("cannot answer when the login server is broken, then recovers", async () => {
    login.state.status = 500
    await expect(verifier.verify(sign())).rejects.toThrow(
      ServiceUnavailableException,
    )
    login.state.status = 200
    await expect(verifier.verify(sign())).resolves.not.toBeNull()
  })

  it("keeps the keys it has when the login server stops", async () => {
    await verifier.verify(sign())
    await login.close()
    await expect(verifier.verify(sign())).resolves.not.toBeNull()
  })

  it.each([
    ["", "app", "app"],
    ["https://login.example.test", "", "app"],
    ["https://login.example.test", "app", " , "],
  ])(
    "accepts nobody while a setting is absent: %j, %j, %j",
    async (issuer, audience, clients) => {
      const server = readLoginServer(issuer, audience, clients)
      expect(server).toBeNull()
      await expect(
        new KeycloakTokenVerifier(server).verify(sign()),
      ).resolves.toBeNull()
    },
  )
})
