import { Trans, useTranslation } from "react-i18next"
import { ContactEmailUI } from "@/modules/privacy-policy/components/ContactEmailUI"
import { ExternalLinkUI } from "@/modules/privacy-policy/components/ExternalLinkUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import type { PrivacyPolicyLanguage } from "@/modules/privacy-policy/constants"

/** The sections that are a single paragraph of text. */
const TEXT_SECTIONS = ["security", "cookies", "children", "changes"] as const

export type RightsUIProps = { lang: PrivacyPolicyLanguage }

/** Rights, security, cookies, children, changes and contact. */
export function RightsUI({ lang }: RightsUIProps) {
  const { t } = useTranslation("privacyPolicy", { lng: lang })
  const contact = { contact: <ContactEmailUI /> }
  return (
    <>
      <SectionUI id={t("rights.id")} title={t("rights.title")}>
        <p>
          <Trans t={t} i18nKey="rights.body" components={contact} />
        </p>
        <p>
          <Trans
            t={t}
            i18nKey="rights.complaint"
            components={{
              external: <ExternalLinkUI href={t("rights.cnilHref")} />,
            }}
          />
        </p>
      </SectionUI>

      {TEXT_SECTIONS.map((section) => (
        <SectionUI
          key={section}
          id={t(`${section}.id`)}
          title={t(`${section}.title`)}
        >
          <p>{t(`${section}.body`)}</p>
        </SectionUI>
      ))}

      <SectionUI id={t("contact.id")} title={t("contact.title")}>
        <p>
          <Trans t={t} i18nKey="contact.body" components={contact} />
        </p>
      </SectionUI>
    </>
  )
}
