import type { PageProps } from "../KcContext"
import { Field } from "../components/Field"
import { PageLayout } from "../components/PageLayout"
import { PageLink } from "../components/PageLink"
import { PageText } from "../components/PageText"
import { PostForm } from "../components/PostForm"
import { ServerMessage } from "../components/ServerMessage"
import { SubmitButton } from "../components/SubmitButton"
import { recall, remember } from "../lib/tabMemory"
import { fieldError } from "../lib/texts"

export const ResetPasswordPage = ({
  kcContext,
  i18n,
}: PageProps<"login-reset-password.ftl">) => {
  const { auth, url } = kcContext
  const { msgStr } = i18n
  const error = fieldError(kcContext, "username")

  return (
    <PageLayout i18n={i18n} title={msgStr("tcChoosePassword")}>
      <PageText>{msgStr("tcResetBody")}</PageText>
      {!error && <ServerMessage kcContext={kcContext} />}
      <PostForm
        action={url.loginAction}
        onSubmit={(data) => {
          const email = data.get("username")
          if (typeof email === "string") remember("email", email)
          remember("waitingForEmail", "yes")
        }}
      >
        <Field
          id="username"
          name="username"
          type="email"
          autoComplete="username"
          label={msgStr("email")}
          defaultValue={auth?.attemptedUsername || recall("email")}
          error={error}
          autoFocus={Boolean(error)}
        />
        <SubmitButton>{msgStr("tcSendLink")}</SubmitButton>
      </PostForm>
      <PageLink href={url.loginUrl}>{msgStr("tcBackToSignIn")}</PageLink>
    </PageLayout>
  )
}
