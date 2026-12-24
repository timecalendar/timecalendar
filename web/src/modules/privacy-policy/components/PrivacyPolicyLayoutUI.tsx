import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { PropsWithChildren } from "react"
import { useTranslation } from "react-i18next"
import { AppCTAs } from "@/modules/home/components/AppCTAs"
import {
  PRIVACY_POLICY_PATHS,
  type PrivacyPolicyLanguage,
} from "@/modules/privacy-policy/constants"
import { DocumentLayout } from "@/components/layouts/DocumentLayout"

export type PrivacyPolicyLayoutUIProps = PropsWithChildren<{
  lang: PrivacyPolicyLanguage
  /** The day the texts about the account appeared, "2027-01-31", or empty. */
  accountTextsDate: string
}>

const longDate = (day: string, lang: PrivacyPolicyLanguage) =>
  new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-US", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(day))

/** The privacy policy's document frame: title, date, language switch, store badges. */
export function PrivacyPolicyLayoutUI({
  lang,
  accountTextsDate,
  children,
}: PrivacyPolicyLayoutUIProps) {
  const { t } = useTranslation("privacyPolicy", { lng: lang })
  const otherLang: PrivacyPolicyLanguage = lang === "fr" ? "en" : "fr"

  return (
    <DocumentLayout
      lang={lang}
      title={t("layout.title")}
      intro={
        <Typography variant="body2" component="p" sx={{ color: "fg.subtle" }}>
          {accountTextsDate
            ? t("layout.updatedOn", { date: longDate(accountTextsDate, lang) })
            : t("layout.updated")}
        </Typography>
      }
      switchTo={{
        to: PRIVACY_POLICY_PATHS[otherLang],
        lang: otherLang,
        label: t("layout.switchLanguage"),
      }}
      aside={
        <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
          <AppCTAs lang={lang} />
        </Stack>
      }
    >
      {children}
    </DocumentLayout>
  )
}
