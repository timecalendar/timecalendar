import type { PageProps } from "../KcContext"
import { CancelAction } from "../components/CancelAction"
import { Field } from "../components/Field"
import { PageLayout } from "../components/PageLayout"
import { PageText } from "../components/PageText"
import { PostForm } from "../components/PostForm"
import { ServerMessage } from "../components/ServerMessage"
import { SignOutOthers } from "../components/SignOutOthers"
import { SubmitButton } from "../components/SubmitButton"
import { fieldError } from "../lib/texts"

type EmailAddressPageProps = PageProps<
  | "update-email.ftl"
  | "login-update-profile.ftl"
  | "idp-review-user-profile.ftl"
>

/**
 * Three pages that ask for one thing, the email address: to change it, or to
 * give it when Google or Apple did not.
 */
export const EmailAddressPage = ({
  kcContext,
  i18n,
}: EmailAddressPageProps) => {
  const { msgStr } = i18n
  const changes = kcContext.pageId === "update-email.ftl"
  const missing = msgStr("missingEmailMessage")
  const found = fieldError(kcContext, "email", "username")
  // Keycloak says twice that an empty field is empty, in two ways.
  const error = found?.startsWith(missing) ? missing : found

  return (
    <PageLayout
      i18n={i18n}
      title={msgStr(changes ? "updateEmailTitle" : "tcEmailTitle")}
    >
      {!changes && <PageText>{msgStr("tcEmailBody")}</PageText>}
      {!error && <ServerMessage kcContext={kcContext} />}
      <PostForm action={kcContext.url.loginAction}>
        <Field
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          label={msgStr("email")}
          defaultValue={kcContext.profile.attributesByName.email?.value}
          error={error}
          autoFocus={Boolean(error)}
        />
        {changes && <SignOutOthers i18n={i18n} />}
        <SubmitButton>{msgStr("tcSendLink")}</SubmitButton>
        <CancelAction kcContext={kcContext} i18n={i18n} />
      </PostForm>
    </PageLayout>
  )
}
