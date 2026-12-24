// Where the web server signs a student in. Read from the environment when a
// request is served, on the server only: these names are not in
// `PUBLIC_ENV_KEYS`, so nothing here reaches the browser. server/README.md has
// the values of each environment.

export interface OidcEnv {
  issuer: string
  clientId: string
}

/** `null` in an environment without a login server. */
export const readOidcEnv = (
  source: Record<string, string | undefined> = process.env,
): OidcEnv | null => {
  const { OIDC_ISSUER: issuer, OIDC_CLIENT_ID: clientId } = source
  return issuer && clientId ? { issuer, clientId } : null
}
