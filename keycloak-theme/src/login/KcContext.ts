import type { ExtendKcContext } from "keycloakify/login"
import type { KcEnvName, ThemeName } from "../kc.gen"
import type { I18n } from "./i18n"

export type SocialProvider = {
  alias: string
  displayName: string
  loginUrl: string
}

type KcContextExtension = {
  themeName: ThemeName
  properties: Record<KcEnvName, string>
}

// Keycloak sends these too, and Keycloakify leaves them out of its types.
type KcContextExtensionPerPage = {
  // hasPassword comes from page-context.ftl. Undefined when nobody is known yet.
  "login.ftl": { hasPassword?: boolean }
  "login-verify-email.ftl": { hasPassword?: boolean; verifyEmail?: string }
  "login-update-password.ftl": {
    hasPassword?: boolean
    passwordPolicies?: { length?: number }
  }
  "error.ftl": { traceId?: string }
  "register.ftl": {
    social?: { providers?: SocialProvider[] }
    url: { loginResetCredentialsUrl: string }
  }
}

export type KcContext = ExtendKcContext<
  KcContextExtension,
  KcContextExtensionPerPage
>

export type PageContext<PageId extends KcContext["pageId"]> = Extract<
  KcContext,
  { pageId: PageId }
>

export type PageProps<PageId extends KcContext["pageId"]> = {
  kcContext: PageContext<PageId>
  i18n: I18n
}

export type { KcContextExtension, KcContextExtensionPerPage }
