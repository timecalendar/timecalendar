import DefaultPage from "keycloakify/login/DefaultPage"
import Template from "keycloakify/login/Template"
import UserProfileFormFields from "keycloakify/login/UserProfileFormFields"
import type { KcContext } from "./KcContext"
import type { I18n } from "./i18n"

type OtherPageProps = { kcContext: KcContext; i18n: I18n }

/**
 * Pages that this realm never shows to a student: codes of an authenticator
 * app, passkeys, consent. They keep the look of Keycloak.
 */
const OtherPage = ({ kcContext, i18n }: OtherPageProps) => (
  <DefaultPage
    kcContext={kcContext}
    i18n={i18n}
    classes={{}}
    Template={Template}
    doUseDefaultCss
    UserProfileFormFields={UserProfileFormFields}
    doMakeUserConfirmPassword
  />
)

export default OtherPage
