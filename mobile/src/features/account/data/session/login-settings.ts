import { applicationId } from "expo-application"

import { oidcRedirectUri, resolveOidcIssuer } from "@/config/oidc"
import { getEffectiveBackendEnvironment } from "@/features/environment/data"

/** `EXPO_PUBLIC_OIDC_ISSUER` names another local realm, for development only. */
export const getIssuer = (): string =>
  resolveOidcIssuer(
    getEffectiveBackendEnvironment(),
    process.env.EXPO_PUBLIC_OIDC_ISSUER,
  )

export const getRedirectUri = (): string => oidcRedirectUri(applicationId ?? "")

/** True for the return of a sign-in, whatever it carries. */
export const isRedirectUri = (url: string): boolean =>
  url.split(/[?#]/, 1)[0] === getRedirectUri()
