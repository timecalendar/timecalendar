import LogoutRounded from "@mui/icons-material/LogoutRounded"
import type { PageProps } from "../KcContext"
import { ButtonLink } from "../components/ButtonLink"
import { PageLayout } from "../components/PageLayout"
import { PostForm } from "../components/PostForm"
import { SubmitButton } from "../components/SubmitButton"

export const SignOutPage = ({
  kcContext,
  i18n,
}: PageProps<"logout-confirm.ftl">) => {
  const { client, logoutConfirm, url } = kcContext
  const { msgStr } = i18n
  return (
    <PageLayout
      i18n={i18n}
      symbol={{ icon: <LogoutRounded /> }}
      title={msgStr("tcSignOutTitle")}
    >
      <PostForm action={url.logoutConfirmAction}>
        <input type="hidden" name="session_code" value={logoutConfirm.code} />
        <SubmitButton name="confirmLogout" value="yes">
          {msgStr("tcSignOut")}
        </SubmitButton>
      </PostForm>
      {!logoutConfirm.skipLink && client.baseUrl && (
        <ButtonLink secondary href={client.baseUrl}>
          {msgStr("tcBackToApp")}
        </ButtonLink>
      )}
    </PageLayout>
  )
}
