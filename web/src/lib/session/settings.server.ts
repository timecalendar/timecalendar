import { readServerPublicEnv } from "../env"
import { readOidcEnv, type OidcEnv } from "../oidc-env"
import { isSealingKey } from "./sealing.server"

// What the web server needs to sign a student in. web/README.md says what each
// setting is for.

export interface SessionSettings extends OidcEnv {
  clientSecret: string
  /** 32 random bytes, in base64. */
  sealingKey: string
  redisUrl: string
  redisPrefix: string
  /** The site's own origin, as the browser and the login server know it. */
  origin: string
}

type Source = Record<string, string | undefined>

/** `ioredis` quotes an address that it cannot read, password included. */
const isRedisAddress = (text: string) => {
  try {
    const { username, password } = new URL(text)
    decodeURIComponent(username + password)
    return /^rediss?:\/\//i.test(text)
  } catch {
    return false
  }
}

/**
 * `null` unless every setting is there and can be read: the website then has no
 * sign-in.
 */
export const readSessionSettings = (
  source: Source = process.env,
): SessionSettings | null => {
  const oidc = readOidcEnv(source)
  const {
    OIDC_CLIENT_SECRET: clientSecret,
    WEB_SESSION_KEY: sealingKey,
    REDIS_URL: redisUrl,
  } = source
  const origin = readServerPublicEnv(source).VITE_FRONTEND_URL
  if (!oidc || !clientSecret || !sealingKey || !isSealingKey(sealingKey))
    return null
  if (!URL.canParse(origin)) return null
  if (!redisUrl || !isRedisAddress(redisUrl)) return null
  return {
    ...oidc,
    clientSecret,
    sealingKey,
    redisUrl,
    redisPrefix: `${source.REDIS_KEY_PREFIX ?? ""}tc-web-session:`,
    origin: new URL(origin).origin,
  }
}
