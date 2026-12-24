import type { PageProps } from "../KcContext"
import { ButtonLink } from "../components/ButtonLink"
import { PageLayout } from "../components/PageLayout"
import { PageText } from "../components/PageText"
import { PostForm } from "../components/PostForm"
import { SubmitButton } from "../components/SubmitButton"
import { plainText } from "../lib/texts"

/** The account already has another Google (or Apple) account linked to it. */
export const ReplaceProviderPage = ({
  kcContext,
  i18n,
}: PageProps<"login-idp-link-confirm-override.ftl">) => {
  const { idpDisplayName, message, url } = kcContext
  const { msgStr } = i18n
  const title = msgStr("tcReplaceProviderTitle", idpDisplayName)

  return (
    <PageLayout i18n={i18n} title={title}>
      {message && <PageText>{plainText(message.summary)}</PageText>}
      <PostForm action={url.loginAction}>
        <SubmitButton name="submitAction" value="confirmOverride">
          {msgStr("tcReplace")}
        </SubmitButton>
      </PostForm>
      <ButtonLink secondary href={url.loginRestartFlowUrl}>
        {msgStr("tcCancel")}
      </ButtonLink>
    </PageLayout>
  )
}
