import { Inject, Injectable, Logger } from "@nestjs/common"
import { SignJWT } from "jose"
import {
  DELETION_SETTINGS,
  type DeletionSettings,
} from "modules/account/deletion/deletion-settings"
import {
  describeSafely,
  OutsideError,
} from "modules/account/deletion/outside/outside-error"
import { z } from "zod"

const APPLE_TOKEN = z.object({ access_token: z.string().min(1) })

/** For both requests together: the student waits. */
const TIMEOUT_MS = 5000

@Injectable()
export class AppleAccess {
  private readonly logger = new Logger(AppleAccess.name)

  constructor(
    @Inject(DELETION_SETTINGS) private readonly settings: DeletionSettings,
  ) {}

  /**
   * Withdraws the access the student gave at Apple. `accessToken` is the one of
   * a second sign-in with Apple, already checked. It never throws: a deletion
   * goes on without Apple, and the student hears it.
   */
  async withdraw(accessToken: string): Promise<boolean> {
    const signal = AbortSignal.timeout(TIMEOUT_MS)
    try {
      const token = await this.readAppleToken(accessToken, signal)
      await this.revoke(token, signal)
      return true
    } catch (error) {
      this.logger.warn(
        `The access at Apple was not withdrawn: ${describeSafely(error)}`,
      )
      return false
    }
  }

  /** The login server keeps the token Apple gave at the second sign-in. */
  private async readAppleToken(token: string, signal: AbortSignal) {
    const { loginAdmin } = this.settings
    if (!loginAdmin)
      throw new OutsideError("The login server is not configured")
    const response = await post(
      "The login server",
      `${loginAdmin.issuer}/broker/apple/token`,
      {
        client_id: loginAdmin.clientId,
        client_secret: loginAdmin.clientSecret,
        token,
      },
      signal,
    )
    const answer = APPLE_TOKEN.safeParse(
      await response.json().catch(() => null),
    )
    if (!answer.success)
      throw new OutsideError("The login server gave no token of Apple")
    return answer.data.access_token
  }

  private async revoke(token: string, signal: AbortSignal) {
    const { apple } = this.settings
    if (!apple) throw new OutsideError("Apple is not configured")
    const secret = await new SignJWT()
      .setProtectedHeader({ alg: "ES256", kid: apple.keyId })
      .setIssuer(apple.teamId)
      .setSubject(apple.clientId)
      .setAudience("https://appleid.apple.com")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(apple.key)
    await post(
      "Apple",
      apple.revokeUrl,
      {
        client_id: apple.clientId,
        client_secret: secret,
        token,
        token_type_hint: "access_token",
      },
      signal,
    )
  }
}

const post = async (
  who: string,
  url: string,
  form: Record<string, string>,
  signal: AbortSignal,
) => {
  const response = await fetch(url, {
    method: "POST",
    body: new URLSearchParams(form),
    redirect: "error",
    signal,
  }).catch(() => {
    throw new OutsideError(`${who} does not answer`)
  })
  if (!response.ok) throw new OutsideError(`${who} answered ${response.status}`)
  return response
}
