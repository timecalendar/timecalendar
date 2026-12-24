import {
  type BackendEnvironment,
  parseLocalApiUrl,
} from "./backend-environment"

// Sign-in settings of each backend environment (server/README.md). Nothing here
// contacts the login server.

export const OIDC_CLIENT_ID = "timecalendar-mobile"

export const LOCAL_OIDC_ISSUER = "http://localhost:37293/realms/timecalendar"
export const PREPROD_OIDC_ISSUER =
  "https://sso.timecalendar.app/realms/timecalendarpreprod"
export const PRODUCTION_OIDC_ISSUER =
  "https://sso.timecalendar.app/realms/timecalendarproduction"

/** `localIssuer` replaces the shared local realm, for example by one with short sessions. */
export function resolveOidcIssuer(
  environment: BackendEnvironment,
  localIssuer?: unknown,
): string {
  if (environment === "production") return PRODUCTION_OIDC_ISSUER
  if (environment === "preprod") return PREPROD_OIDC_ISSUER
  return parseLocalApiUrl(localIssuer) ?? LOCAL_OIDC_ISSUER
}

/** Where the login server sends the answer: each build has its own application id. */
export function oidcRedirectUri(applicationId: string): string {
  return `${applicationId}://oauth/callback`
}
