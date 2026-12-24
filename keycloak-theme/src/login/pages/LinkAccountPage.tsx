import type { PageProps } from "../KcContext"
import { ButtonLink } from "../components/ButtonLink"
import { PageLayout } from "../components/PageLayout"
import { PageText } from "../components/PageText"
import { PostForm } from "../components/PostForm"
import { SubmitButton } from "../components/SubmitButton"
import { providerName } from "../lib/providerName"
import { plainText } from "../lib/texts"

/** Google or Apple gave an address that already has an account. */
export const LinkAccountPage = ({
  kcContext,
  i18n,
}: PageProps<"login-idp-link-confirm.ftl">) => {
  const { idpAlias, message, url } = kcContext
  const { msgStr } = i18n
  const provider = providerName(idpAlias)

  return (
    <PageLayout i18n={i18n} title={msgStr("confirmLinkIdpTitle")}>
      {message && <PageText>{plainText(message.summary)}</PageText>}
      <PageText>{msgStr("tcLinkBody", provider)}</PageText>
      <PostForm action={url.loginAction}>
        <SubmitButton name="submitAction" value="linkAccount">
          {msgStr("tcAddProvider", provider)}
        </SubmitButton>
      </PostForm>
      <ButtonLink secondary href={url.loginRestartFlowUrl}>
        {msgStr("tcUseAnotherAccount")}
      </ButtonLink>
    </PageLayout>
  )
}
