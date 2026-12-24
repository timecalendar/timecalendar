import Box from "@mui/material/Box"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { signInAddress, type DeletionLanguage } from "../constants"

/** The way in: a sign-in that ends with the browser, or after 12 hours. */
export function SignInToDeleteUI({ lang }: { lang: DeletionLanguage }) {
  const { t } = useTranslation("accountDeletion", { lng: lang })
  return (
    <>
      <p>{t("action.signIn")}</p>
      <Box>
        <AppButton href={signInAddress(lang)}>
          {t("action.signInButton")}
        </AppButton>
      </Box>
      <p>{t("action.session")}</p>
    </>
  )
}
