import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { signInAddress, type DeletionLanguage } from "../constants"
import { DeletionCardUI } from "./DeletionCardUI"

/** The way in: a sign-in that ends with the browser, or after 12 hours. */
export function SignInToDeleteUI({ lang }: { lang: DeletionLanguage }) {
  const { t } = useTranslation("accountDeletion", { lng: lang })
  return (
    <DeletionCardUI>
      <Typography>{t("action.signIn")}</Typography>
      <AppButton href={signInAddress(lang)}>
        {t("action.signInButton")}
      </AppButton>
    </DeletionCardUI>
  )
}
