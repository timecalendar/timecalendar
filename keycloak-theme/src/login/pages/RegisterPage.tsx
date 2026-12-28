import Link from "@mui/material/Link"
import type { PageProps } from "../KcContext"
import { Field } from "../components/Field"
import { PageLayout } from "../components/PageLayout"
import { PageLink } from "../components/PageLink"
import { PageNotice } from "../components/PageNotice"
import { PageText } from "../components/PageText"
import { PostForm } from "../components/PostForm"
import { ProviderButtons } from "../components/ProviderButtons"
import { QuietLine } from "../components/QuietLine"
import { ServerMessage } from "../components/ServerMessage"
import { SubmitButton } from "../components/SubmitButton"
import { recall, remember } from "../lib/tabMemory"
import { fieldError } from "../lib/texts"

/** Only the address: the password is chosen after the link in the email. */
export const RegisterPage = ({
  kcContext,
  i18n,
}: PageProps<"register.ftl">) => {
  const { profile, social, url } = kcContext
  const { msgStr } = i18n
  const error = fieldError(kcContext, "email", "username")
  const taken = error === msgStr("emailExistsMessage")

  return (
    <PageLayout i18n={i18n} title={msgStr("tcRegisterTitle")}>
      {taken && (
        <PageNotice id="address-taken" type="error">
          {error} {msgStr("tcOtherwise")}{" "}
          <Link href={url.loginResetCredentialsUrl} color="inherit">
            {msgStr("tcSendNewLink")}
          </Link>
        </PageNotice>
      )}
      {taken && <ProviderButtons providers={social?.providers} i18n={i18n} />}
      {!error && <ServerMessage kcContext={kcContext} />}
      <PostForm
        action={url.registrationAction}
        onSubmit={(data) => {
          const email = data.get("email")
          if (typeof email === "string") remember("email", email)
        }}
      >
        <Field
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          label={msgStr("tcRegisterEmail")}
          hint={msgStr("tcRegisterHint")}
          defaultValue={
            profile.attributesByName.email?.value || recall("email")
          }
          error={taken ? undefined : error}
          errorId={taken ? "address-taken" : undefined}
          autoFocus={Boolean(error)}
        />
        <SubmitButton>{msgStr("tcSendLink")}</SubmitButton>
      </PostForm>
      <QuietLine>
        <PageText>{msgStr("tcHaveAccount")}</PageText>
        <PageLink href={url.loginUrl}>{msgStr("tcSignIn")}</PageLink>
      </QuietLine>
      <PageText>
        <Link
          href={msgStr("tcPrivacyPolicyUrl")}
          target="_blank"
          rel="noopener"
          variant="body2"
          color="inherit"
        >
          {msgStr("tcPrivacyPolicy")}
        </Link>
      </PageText>
    </PageLayout>
  )
}
