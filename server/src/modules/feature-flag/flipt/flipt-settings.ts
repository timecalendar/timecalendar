import { FLIPT_ENVIRONMENT, FLIPT_TOKEN, FLIPT_URL } from "config/constants"

/**
 * Raw Flipt configuration, as read from the environment. Injected under
 * {@link FLIPT_CONFIG} so tests can swap it without touching `process.env`.
 */
export type FliptConfig = Readonly<{
  url?: string
  environment?: string
  token?: string
}>

/** A complete, usable Flipt configuration. */
export type FliptSettings = Readonly<{
  url: string
  environment: string
  token: string
}>

export type FliptSettingsResolution =
  | Readonly<{ configured: true; settings: FliptSettings }>
  /** Why Flipt is not used. Never contains a configured value. */
  | Readonly<{ configured: false; problems: readonly string[] }>

export const FLIPT_CONFIG = Symbol("FLIPT_CONFIG")

export const fliptConfigFromEnv = (): FliptConfig => ({
  url: FLIPT_URL,
  environment: FLIPT_ENVIRONMENT,
  token: FLIPT_TOKEN,
})

// Visible ASCII, no spaces: what an HTTP header value can carry as is. A value
// Headers would reject must never reach it, since its error quotes the value.
const HEADER_VALUE = /^[\x21-\x7e]+$/

const isHttpUrl = (value: string) => {
  try {
    const { protocol } = new URL(value)
    return protocol === "http:" || protocol === "https:"
  } catch {
    return false
  }
}

/**
 * Flipt is used only when FLIPT_URL, FLIPT_ENVIRONMENT and FLIPT_TOKEN are all
 * set and usable. An empty value counts as unset: a ConfigMap key left blank
 * reaches the process as "". An unusable value falls back like a missing one
 * instead of failing startup.
 */
export const resolveFliptSettings = (
  config: FliptConfig,
): FliptSettingsResolution => {
  const url = config.url?.trim() ?? ""
  const environment = config.environment?.trim() ?? ""
  const token = config.token?.trim() ?? ""

  const problems = [
    !url
      ? "FLIPT_URL is not set"
      : !isHttpUrl(url)
        ? "FLIPT_URL is not an http(s) URL"
        : undefined,
    !environment
      ? "FLIPT_ENVIRONMENT is not set"
      : !HEADER_VALUE.test(environment)
        ? "FLIPT_ENVIRONMENT is not a valid HTTP header value"
        : undefined,
    !token
      ? "FLIPT_TOKEN is not set"
      : !HEADER_VALUE.test(token)
        ? "FLIPT_TOKEN is not a valid HTTP header value"
        : undefined,
  ].filter((problem): problem is string => problem !== undefined)
  if (problems.length > 0) return { configured: false, problems }

  return {
    configured: true,
    settings: { url: url.replace(/\/+$/, ""), environment, token },
  }
}
