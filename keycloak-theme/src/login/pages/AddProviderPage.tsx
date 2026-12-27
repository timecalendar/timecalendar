import type { PageProps } from "../KcContext"
import { PageLayout } from "../components/PageLayout"
import { PostForm } from "../components/PostForm"
import { ServerMessage } from "../components/ServerMessage"
import { providerSymbol } from "../components/ProviderSymbol"
import { SubmitButton } from "../components/SubmitButton"

/** Opened by the app, when a signed-in student adds Google or Apple. */
export const AddProviderPage = ({
  kcContext,
  i18n,
}: PageProps<"link-idp-action.ftl">) => {
  const { idpDisplayName, url } = kcContext
  const { msgStr } = i18n
  return (
    <PageLayout
      i18n={i18n}
      symbol={providerSymbol(idpDisplayName)}
      title={msgStr("tcAddProviderTitle", idpDisplayName)}
    >
      <ServerMessage kcContext={kcContext} />
      <PostForm action={url.loginAction}>
        <SubmitButton name="continue" value="true">
          {msgStr("tcContinue")}
        </SubmitButton>
        <SubmitButton secondary name="cancel-aia" value="true">
          {msgStr("tcCancel")}
        </SubmitButton>
      </PostForm>
    </PageLayout>
  )
}
