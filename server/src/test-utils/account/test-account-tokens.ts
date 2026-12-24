import {
  createSign,
  createVerify,
  generateKeyPairSync,
  type KeyObject,
} from "node:crypto"
import type { AccountIdentity } from "modules/account/identity/account-identity"
import { AccountTokenVerifier } from "modules/account/identity/account-token-verifier"

const KEY_ID = "test"

const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url")

const decode = (part: string): Record<string, unknown> =>
  JSON.parse(Buffer.from(part, "base64url").toString())

/**
 * Signs the access tokens of invented students, for tests only.
 *
 *     const tokens = new TestAccountTokens()
 *     const app = await createTestApp(metadata, { overrides: [tokens.override] })
 *     request.set("Authorization", tokens.header({ subject: "alice" }))
 *
 * A deployed image contains this file, and it is harmless there: it refuses to
 * run outside Jest, each instance makes its own key, and the application never
 * asks this verifier. `account-identity.test.ts` proves the three.
 */
export class TestAccountTokens {
  static readonly ISSUER = "https://login.example.test/realms/timecalendar"
  static readonly AUDIENCE = "app"
  static readonly CLIENT = "timecalendar-mobile"

  private readonly privateKey: KeyObject
  private readonly publicKey: KeyObject

  constructor() {
    if (process.env.JEST_WORKER_ID === undefined) {
      throw new Error("Test tokens exist only in tests")
    }
    const { privateKey, publicKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
    })
    this.privateKey = privateKey
    this.publicKey = publicKey
  }

  /**
   * A token that is right in every way, except for what `claims` changes. A
   * claim set to undefined is left out.
   */
  sign({
    subject = "student",
    sessionId = "session",
    claims = {},
  }: {
    subject?: string
    sessionId?: string
    claims?: Record<string, unknown>
  } = {}): string {
    const now = Math.floor(Date.now() / 1000)
    const content = [
      encode({ alg: "RS256", typ: "JWT", kid: KEY_ID }),
      encode({
        iss: TestAccountTokens.ISSUER,
        sub: subject,
        aud: TestAccountTokens.AUDIENCE,
        azp: TestAccountTokens.CLIENT,
        typ: "Bearer",
        sid: sessionId,
        iat: now,
        exp: now + 300,
        ...claims,
      }),
    ].join(".")
    const signature = createSign("RSA-SHA256")
      .update(content)
      .sign(this.privateKey, "base64url")
    return `${content}.${signature}`
  }

  /** The value of the `Authorization` header. */
  header(options?: Parameters<TestAccountTokens["sign"]>[0]): string {
    return `Bearer ${this.sign(options)}`
  }

  /** What the login service would publish, for a test of the real check. */
  jwks(): { keys: Record<string, unknown>[] } {
    const key = this.publicKey.export({ format: "jwk" })
    return { keys: [{ ...key, kid: KEY_ID, alg: "RS256", use: "sig" }] }
  }

  /** Makes a test application accept these tokens, and only these. */
  get override() {
    return {
      provide: AccountTokenVerifier,
      useValue: {
        verify: (token: string) => Promise.resolve(this.read(token)),
      },
    }
  }

  private read(token: string): AccountIdentity | null {
    const [header, payload, signature] = token.split(".")
    if (!signature) return null
    const isOurs = createVerify("RSA-SHA256")
      .update(`${header}.${payload}`)
      .verify(this.publicKey, signature, "base64url")
    if (!isOurs) return null
    const claims = decode(payload)
    if (Number(claims.exp) * 1000 <= Date.now()) return null
    return {
      issuer: String(claims.iss),
      subject: String(claims.sub),
      sessionId: typeof claims.sid === "string" ? claims.sid : null,
      authorizedParty: String(claims.azp),
    }
  }
}
