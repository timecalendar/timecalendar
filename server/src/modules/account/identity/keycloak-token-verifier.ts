import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common"
import {
  createRemoteJWKSet,
  errors,
  type JWTPayload,
  type JWTVerifyGetKey,
  jwtVerify,
} from "jose"
import type { AccountIdentity } from "modules/account/identity/account-identity"
import { AccountTokenVerifier } from "modules/account/identity/account-token-verifier"
import {
  LOGIN_SERVER,
  type LoginServer,
} from "modules/account/identity/login-server"

/** The keys of the login server could not be read: nobody can be checked. */
class KeysUnavailable extends Error {}

/**
 * Checks an access token of Keycloak. The guard of nest-shared does not fit: it
 * answers 401 when the login server is down, which signs a device out, and it
 * reads neither `typ` nor `azp`, so it accepts an ID token and a token of
 * another client.
 */
@Injectable()
export class KeycloakTokenVerifier extends AccountTokenVerifier {
  private readonly logger = new Logger(KeycloakTokenVerifier.name)
  private readonly getKey: JWTVerifyGetKey | null

  constructor(
    @Inject(LOGIN_SERVER) private readonly server: LoginServer | null,
  ) {
    super()
    // Asks nothing before the first token.
    this.getKey = server && readKeysOf(server)
  }

  async verify(token: string): Promise<AccountIdentity | null> {
    if (!this.server || !this.getKey) return null
    try {
      const { payload } = await jwtVerify(token, this.getKey, {
        algorithms: ["RS256"],
        issuer: this.server.issuer,
        audience: this.server.audience,
        requiredClaims: ["exp", "sub"],
      })
      return toIdentity(payload, this.server)
    } catch (error) {
      if (error instanceof errors.JOSEError) return null
      if (!(error instanceof KeysUnavailable)) throw error
      this.logger.warn(`The login server gives no keys: ${error.message}`)
      throw new ServiceUnavailableException("The login server does not answer")
    }
  }
}

const readKeysOf = ({ issuer }: LoginServer): JWTVerifyGetKey => {
  const keys = createRemoteJWKSet(
    new URL(`${issuer}/protocol/openid-connect/certs`),
  )
  return async (header, token) => {
    try {
      return await keys(header, token)
    } catch (error) {
      // A key the login server does not know, or a token that does not say which
      // one while there are several: the token is refused.
      if (
        error instanceof errors.JWKSNoMatchingKey ||
        error instanceof errors.JWKSMultipleMatchingKeys
      )
        throw error
      throw new KeysUnavailable(String(error))
    }
  }
}

const toIdentity = (
  { iss, sub, sid, azp, typ }: JWTPayload,
  { clients }: LoginServer,
): AccountIdentity | null => {
  // An ID token says "ID", a refresh token "Refresh".
  if (typ !== "Bearer") return null
  // The service that deletes logins has a token of the same issuer.
  if (typeof azp !== "string" || !clients.includes(azp)) return null
  if (!iss || !sub) return null
  return {
    issuer: iss,
    subject: sub,
    sessionId: typeof sid === "string" ? sid : null,
    authorizedParty: azp,
  }
}
