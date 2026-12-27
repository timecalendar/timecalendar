import type { PageProps } from "../KcContext"
import { Field } from "../components/Field"
import { PageLink } from "../components/PageLink"
import { PageText } from "../components/PageText"
import { PasswordField } from "../components/PasswordField"
import { PostForm } from "../components/PostForm"
import { QuietLine } from "../components/QuietLine"
import { SubmitButton } from "../components/SubmitButton"
import { forget, recall, remember } from "../lib/tabMemory"

type LoginFormProps = PageProps<"login.ftl"> & { backFromEmail: boolean }

export const LoginForm = ({
  kcContext,
  i18n,
  backFromEmail,
}: LoginFormProps) => {
  const { auth, login, messagesPerField, realm, url, usernameHidden } =
    kcContext
  const { msgStr } = i18n
  const refused = messagesPerField.existsError("username", "password")
  const errorId = refused ? "login-error" : undefined
  const resetLink = realm.resetPasswordAllowed && url.loginResetCredentialsUrl

  return (
    <PostForm
      action={url.loginAction}
      onSubmit={(data) => {
        const email = data.get("username")
        if (typeof email === "string") remember("email", email)
        forget("waitingForEmail")
      }}
    >
      {!usernameHidden && (
        <Field
          id="username"
          name="username"
          type="email"
          autoComplete="username"
          label={msgStr("email")}
          defaultValue={login.username || recall("email")}
          errorId={errorId}
        />
      )}
      <PasswordField
        id="password"
        name="password"
        autoComplete="current-password"
        label={msgStr("password")}
        errorId={errorId}
        autoFocus={refused}
        link={
          resetLink &&
          !backFromEmail && (
            <PageLink small href={resetLink}>
              {msgStr("tcForgotPassword")}
            </PageLink>
          )
        }
        i18n={i18n}
      />
      <input
        type="hidden"
        name="credentialId"
        value={auth?.selectedCredential ?? ""}
      />
      <SubmitButton>{msgStr("tcSignIn")}</SubmitButton>
      {resetLink && backFromEmail && (
        <QuietLine>
          <PageText>{msgStr("tcNotChosenYet")}</PageText>
          <PageLink href={resetLink}>{msgStr("tcChoosePassword")}</PageLink>
        </QuietLine>
      )}
    </PostForm>
  )
}
