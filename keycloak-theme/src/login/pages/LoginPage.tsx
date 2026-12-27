import { useState } from "react"
import type { PageProps } from "../KcContext"
import { ButtonLink } from "../components/ButtonLink"
import { OrDivider } from "../components/OrDivider"
import { PageLayout } from "../components/PageLayout"
import { PageLink } from "../components/PageLink"
import { PageText } from "../components/PageText"
import { ProviderButtons } from "../components/ProviderButtons"
import { QuietLine } from "../components/QuietLine"
import { ServerMessage } from "../components/ServerMessage"
import { TryAnotherWay } from "../components/TryAnotherWay"
import { isLinking } from "../lib/isLinking"
import { recall } from "../lib/tabMemory"
import { plainText } from "../lib/texts"
import { LoginForm } from "./LoginForm"

export const LoginPage = ({ kcContext, i18n }: PageProps<"login.ftl">) => {
  const { auth, message, realm, social, url } = kcContext
  const { msgStr } = i18n
  const [waited] = useState(() => recall("waitingForEmail") !== undefined)

  // The student comes back from the mailbox. Keycloak only says that the page
  // was open for too long; the new password is what it needs.
  const backFromEmail =
    waited &&
    message !== undefined &&
    plainText(message.summary) === msgStr("loginTimeout")
  const knownAccount = auth?.showUsername && !auth.showResetCredentials
  const providers = social?.providers
  const showForm =
    realm.password && !(kcContext.hasPassword === false && providers?.length)
  const formFirst = backFromEmail || message?.type === "success"

  const buttons = <ProviderButtons providers={providers} i18n={i18n} />
  const divider = showForm && Boolean(providers?.length) && (
    <OrDivider i18n={i18n} />
  )

  return (
    <PageLayout
      i18n={i18n}
      title={msgStr(backFromEmail ? "tcJustChosenTitle" : "tcSignIn")}
      text={knownAccount && auth.attemptedUsername}
    >
      {!backFromEmail && (
        <ServerMessage id="login-error" kcContext={kcContext} />
      )}
      {!formFirst && buttons}
      {!formFirst && divider}
      {showForm && (
        <LoginForm
          kcContext={kcContext}
          i18n={i18n}
          backFromEmail={backFromEmail}
        />
      )}
      {formFirst && divider}
      {formFirst && buttons}
      <TryAnotherWay kcContext={kcContext} i18n={i18n} />
      {knownAccount || isLinking(url) ? (
        <ButtonLink secondary href={url.loginRestartFlowUrl}>
          {msgStr("tcUseAnotherAccount")}
        </ButtonLink>
      ) : (
        realm.registrationAllowed && (
          <QuietLine>
            <PageText>{msgStr("tcFirstTime")}</PageText>
            <PageLink href={url.registrationUrl}>
              {msgStr("tcCreateAccount")}
            </PageLink>
          </QuietLine>
        )
      )}
    </PageLayout>
  )
}
