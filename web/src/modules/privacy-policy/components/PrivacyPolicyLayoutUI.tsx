import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { PropsWithChildren } from "react"
import { AppCTAs } from "@/modules/home/components/AppCTAs"
import {
  PRIVACY_POLICY_PATHS,
  type PrivacyPolicyLanguage,
} from "@/modules/privacy-policy/constants"
import { DocumentLayout } from "@/modules/shared/components/layouts/DocumentLayout"

const copy = {
  fr: {
    title: "Politique de confidentialité",
    updated: "Dernière mise à jour : 10 décembre 2026",
    switchLabel: "Read in English",
  },
  en: {
    title: "Privacy policy",
    updated: "Last updated: December 10, 2026",
    switchLabel: "Lire en français",
  },
} as const

export type PrivacyPolicyLayoutUIProps = PropsWithChildren<{
  lang: PrivacyPolicyLanguage
}>

/** The privacy policy's document frame: title, date, language switch, store badges. */
export function PrivacyPolicyLayoutUI({
  lang,
  children,
}: PrivacyPolicyLayoutUIProps) {
  const text = copy[lang]
  const otherLang: PrivacyPolicyLanguage = lang === "fr" ? "en" : "fr"

  return (
    <DocumentLayout
      lang={lang}
      title={text.title}
      intro={
        <Typography variant="body2" component="p" sx={{ color: "fg.subtle" }}>
          {text.updated}
        </Typography>
      }
      switchTo={{
        to: PRIVACY_POLICY_PATHS[otherLang],
        lang: otherLang,
        label: text.switchLabel,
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
