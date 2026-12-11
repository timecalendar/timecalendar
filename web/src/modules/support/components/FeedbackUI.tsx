import { Trans, useTranslation } from "react-i18next"
import { ContactEmailUI } from "@/modules/privacy-policy/components/ContactEmailUI"
import { ExternalLinkUI } from "@/modules/privacy-policy/components/ExternalLinkUI"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { PRIVACY_POLICY_PATHS } from "@/modules/privacy-policy/constants"
import { TextLink } from "@/modules/shared/components/TextLink"
import { AppLabelUI } from "@/modules/support/components/AppLabelUI"
import { SupportSectionUI } from "@/modules/support/components/SupportSectionUI"
import {
  GITHUB_ISSUES_URL,
  type SupportLanguage,
} from "@/modules/support/constants"

const VERSION_4_ITEMS = ["carryOver", "keepOpen", "missing"] as const

const REPORT_ITEMS = [
  "inApp",
  "importFails",
  "missingSchool",
  "github",
] as const

export type FeedbackUIProps = { lang: SupportLanguage }

/** Version 4 upgrade, reporting a problem and contact. */
export function FeedbackUI({ lang }: FeedbackUIProps) {
  const { t } = useTranslation("support", { lng: lang })
  const components = {
    app: <AppLabelUI />,
    strong: <strong />,
    contact: <ContactEmailUI />,
    external: <ExternalLinkUI href={GITHUB_ISSUES_URL} />,
    privacy: <TextLink to={PRIVACY_POLICY_PATHS[lang]} />,
  }
  return (
    <>
      <SupportSectionUI lang={lang} section="version4">
        <p>{t("version4.intro")}</p>
        <ListUI>
          {VERSION_4_ITEMS.map((item) => (
            <li key={item}>{t(`version4.items.${item}`)}</li>
          ))}
        </ListUI>
      </SupportSectionUI>

      <SupportSectionUI lang={lang} section="report">
        <ListUI>
          {REPORT_ITEMS.map((item) => (
            <li key={item}>
              <Trans
                t={t}
                i18nKey={`report.items.${item}`}
                components={components}
              />
            </li>
          ))}
        </ListUI>
      </SupportSectionUI>

      <SupportSectionUI lang={lang} section="contact">
        <p>
          <Trans t={t} i18nKey="contact.body" components={components} />
        </p>
        <p>
          <Trans t={t} i18nKey="contact.privacy" components={components} />
        </p>
      </SupportSectionUI>
    </>
  )
}
