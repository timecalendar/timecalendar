import Link from "@mui/material/Link"
import { useTranslation } from "react-i18next"
import { isSignedIn } from "../business/accountState"
import { useAccount, useAccountSheet } from "../data/accountContext"

/** On the empty calendar, for who already has an account. */
export function AccountWelcomeLink() {
  const { t } = useTranslation("account")
  const { state } = useAccount()
  const sheet = useAccountSheet()
  if (isSignedIn(state) || state.status === "joining") return null
  return (
    <Link
      component="button"
      type="button"
      onClick={sheet.open}
      sx={{ alignSelf: "flex-start", textAlign: "left" }}
    >
      {t("welcomeLink")}
    </Link>
  )
}
