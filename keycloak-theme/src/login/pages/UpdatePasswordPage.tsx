import type { PageProps } from "../KcContext"
import { CancelAction } from "../components/CancelAction"
import { PageLayout } from "../components/PageLayout"
import { PasswordField } from "../components/PasswordField"
import { PostForm } from "../components/PostForm"
import { ServerMessage } from "../components/ServerMessage"
import { SignOutOthers } from "../components/SignOutOthers"
import { SubmitButton } from "../components/SubmitButton"
import { fieldError } from "../lib/texts"

export const UpdatePasswordPage = ({
  kcContext,
  i18n,
}: PageProps<"login-update-password.ftl">) => {
  const { auth, hasPassword, passwordPolicies, url } = kcContext
  const { msgStr } = i18n
  const passwordError = fieldError(kcContext, "password")
  const confirmError = fieldError(kcContext, "password-confirm")
  const minLength = passwordPolicies?.length

  return (
    <PageLayout i18n={i18n} title={msgStr("tcNewPasswordTitle")}>
      {!passwordError && !confirmError && (
        <ServerMessage kcContext={kcContext} />
      )}
      <PostForm action={url.loginAction}>
        {/* Tells a password manager which account the password is for. */}
        <input
          type="text"
          name="username"
          value={auth?.attemptedUsername ?? ""}
          autoComplete="username"
          readOnly
          hidden
        />
        <PasswordField
          id="password-new"
          name="password-new"
          autoComplete="new-password"
          label={msgStr(hasPassword ? "passwordNew" : "password")}
          hint={
            minLength ? msgStr("tcPasswordRule", String(minLength)) : undefined
          }
          error={passwordError}
          autoFocus={Boolean(passwordError)}
          i18n={i18n}
        />
        <PasswordField
          id="password-confirm"
          name="password-confirm"
          autoComplete="new-password"
          label={msgStr("passwordConfirm")}
          error={confirmError}
          autoFocus={Boolean(confirmError && !passwordError)}
          i18n={i18n}
        />
        {/* A first password has no other device to sign out. */}
        {hasPassword && <SignOutOthers i18n={i18n} />}
        <SubmitButton>{msgStr("tcSave")}</SubmitButton>
        <CancelAction kcContext={kcContext} i18n={i18n} />
      </PostForm>
    </PageLayout>
  )
}
