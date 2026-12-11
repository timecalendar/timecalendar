import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { PropsWithChildren } from "react"
import { useTranslation } from "react-i18next"
import { AppCTAs } from "@/modules/home/components/AppCTAs"
import {
  PRIVACY_POLICY_PATHS,
  type PrivacyPolicyLanguage,
} from "@/modules/privacy-policy/constants"
import { DocumentLayout } from "@/modules/shared/components/layouts/DocumentLayout"

export type PrivacyPolicyLayoutUIProps = PropsWithChildren<{
  lang: PrivacyPolicyLanguage
}>

/** The privacy policy's document frame: title, date, language switch, store badges. */
export function PrivacyPolicyLayoutUI({
  lang,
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
          {t("layout.updated")}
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
