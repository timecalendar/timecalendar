import { readFileSync } from "node:fs"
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

const readRedisUrl = ({ REDIS_URL, REDIS_URL_FILE }: Source) => {
  if (REDIS_URL || !REDIS_URL_FILE) return REDIS_URL
  try {
    return readFileSync(REDIS_URL_FILE, "utf8").trim()
  } catch {
    return undefined
  }
}

/** `null` unless every setting is there: the website then has no sign-in. */
export const readSessionSettings = (
  source: Source = process.env,
): SessionSettings | null => {
  const oidc = readOidcEnv(source)
  const { OIDC_CLIENT_SECRET: clientSecret, WEB_SESSION_KEY: sealingKey } =
    source
  const origin = readServerPublicEnv(source).VITE_FRONTEND_URL
  if (!oidc || !clientSecret || !sealingKey || !isSealingKey(sealingKey))
    return null
  if (!URL.canParse(origin)) return null
  const redisUrl = readRedisUrl(source)
  if (!redisUrl) return null
  return {
    ...oidc,
    clientSecret,
    sealingKey,
    redisUrl,
    redisPrefix: `${source.REDIS_KEY_PREFIX ?? ""}tc-web-session:`,
    origin: new URL(origin).origin,
  }
}
