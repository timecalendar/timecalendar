import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { useAccount } from "../data/accountContext"
import { SignInButtonsUI } from "./SignInButtonsUI"

/** The way in used last time, or the three when nobody knows which. */
export function SignInAgain() {
  const { t } = useTranslation("account")
  const { session } = useAccount()
  if (!session.identity)
    return <SignInButtonsUI hrefOf={session.signInAgainHref} />
  return (
    <AppButton href={session.signInAgainHref(session.identity.method)}>
      {t("state.signInAgain")}
    </AppButton>
  )
}
