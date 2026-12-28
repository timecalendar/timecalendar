import Box from "@mui/material/Box"
import type { PageProps } from "../KcContext"
import { ButtonLink } from "../components/ButtonLink"
import { PageLayout } from "../components/PageLayout"
import { PostForm } from "../components/PostForm"
import { providerSymbol } from "../components/ProviderSymbol"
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
    <PageLayout
      i18n={i18n}
      symbol={providerSymbol(idpAlias)}
      title={msgStr("confirmLinkIdpTitle")}
      text={
        <>
          {message && (
            <Box component="strong" sx={{ color: "fg.default" }}>
              {plainText(message.summary)}
              <br />
            </Box>
          )}
          {msgStr("tcLinkBody", provider)}
        </>
      }
    >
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
