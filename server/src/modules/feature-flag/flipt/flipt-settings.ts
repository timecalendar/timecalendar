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

/** A complete Flipt configuration: every value present and non-empty. */
export type FliptSettings = Readonly<{
  url: string
  environment: string
  token: string
}>

export type FliptSettingsResolution =
  | Readonly<{ configured: true; settings: FliptSettings }>
  | Readonly<{ configured: false; missing: readonly string[] }>

export const FLIPT_CONFIG = Symbol("FLIPT_CONFIG")

export const fliptConfigFromEnv = (): FliptConfig => ({
  url: FLIPT_URL,
  environment: FLIPT_ENVIRONMENT,
  token: FLIPT_TOKEN,
})

/**
 * Flipt is used only when FLIPT_URL, FLIPT_ENVIRONMENT and FLIPT_TOKEN are all
 * set. An empty value counts as unset: a ConfigMap key left blank reaches the
 * process as "".
 */
export const resolveFliptSettings = (
  config: FliptConfig,
): FliptSettingsResolution => {
  const url = config.url?.trim() ?? ""
  const environment = config.environment?.trim() ?? ""
  const token = config.token?.trim() ?? ""

  const missing = [
    ...(url ? [] : ["FLIPT_URL"]),
    ...(environment ? [] : ["FLIPT_ENVIRONMENT"]),
    ...(token ? [] : ["FLIPT_TOKEN"]),
  ]
  if (missing.length > 0) return { configured: false, missing }

  return {
    configured: true,
    settings: { url: url.replace(/\/+$/, ""), environment, token },
  }
}
