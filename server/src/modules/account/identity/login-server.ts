import { OIDC_AUDIENCE, OIDC_CLIENTS, OIDC_ISSUER } from "config/constants"

/** The login server whose tokens are accepted. */
export interface LoginServer {
  issuer: string
  /** Must be in the list of audiences of a token. */
  audience: string
  /** The apps a person signs in with (`azp`). */
  clients: readonly string[]
}

/** Injects the `LoginServer`, or null when this environment has none. */
export const LOGIN_SERVER = Symbol("LOGIN_SERVER")

export const readLoginServer = (
  issuer: string,
  audience: string,
  clients: string,
): LoginServer | null => {
  const names = clients
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean)
  return issuer && audience && names.length > 0
    ? { issuer, audience, clients: names }
    : null
}

export const loginServerFromEnv = () =>
  readLoginServer(OIDC_ISSUER, OIDC_AUDIENCE, OIDC_CLIENTS)
