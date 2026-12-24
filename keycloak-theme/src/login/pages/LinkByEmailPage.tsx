import type { PageProps } from "../KcContext"
import { TryAnotherWay } from "../components/TryAnotherWay"
import { WaitForEmail } from "../components/WaitForEmail"
import { providerName } from "../lib/providerName"

/** The student shows with an email that the existing account is theirs. */
export const LinkByEmailPage = ({
  kcContext,
  i18n,
}: PageProps<"login-idp-link-email.ftl">) => {
  const { brokerContext, idpAlias } = kcContext
  return (
    <WaitForEmail
      kcContext={kcContext}
      i18n={i18n}
      address={brokerContext.username}
      body={i18n.msgStr("tcWaitLink", providerName(idpAlias))}
    >
      <TryAnotherWay kcContext={kcContext} i18n={i18n} />
    </WaitForEmail>
  )
}
