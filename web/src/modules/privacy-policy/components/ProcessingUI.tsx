import { Trans, useTranslation } from "react-i18next"
import { ExternalLinkUI } from "@/modules/privacy-policy/components/ExternalLinkUI"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import type { PrivacyPolicyLanguage } from "@/modules/privacy-policy/constants"

/** Each provider's own privacy policy; Apple's depends on the language. */
const PROVIDER_LINKS = {
  digitalOcean: "https://www.digitalocean.com/legal/privacy-policy",
  cloudflare: "https://www.cloudflare.com/privacypolicy/",
  firebase: "https://firebase.google.com/support/privacy",
  apple: null,
} as const

const PROVIDERS = Object.keys(PROVIDER_LINKS) as Array<
  keyof typeof PROVIDER_LINKS
>

const LEGAL_BASES = ["sync", "messages", "diagnostics"] as const

const RETENTION = ["local", "identifiers", "messages", "crashReports"] as const

export type ProcessingUIProps = { lang: PrivacyPolicyLanguage }

/** Providers, legal bases and retention. */
export function ProcessingUI({ lang }: ProcessingUIProps) {
  const { t } = useTranslation("privacyPolicy", { lng: lang })
  return (
    <>
      <SectionUI id={t("hosting.id")} title={t("hosting.title")}>
        <p>{t("hosting.intro")}</p>
        <ListUI>
          {PROVIDERS.map((provider) => (
            <li key={provider}>
              <Trans
                t={t}
                i18nKey={`hosting.providers.${provider}`}
                components={{
                  strong: <strong />,
                  external: (
                    <ExternalLinkUI
                      href={PROVIDER_LINKS[provider] ?? t("hosting.appleHref")}
                    />
                  ),
                }}
              />
            </li>
          ))}
        </ListUI>
        <p>{t("hosting.transfers")}</p>
      </SectionUI>

      <SectionUI id={t("legalBases.id")} title={t("legalBases.title")}>
        <ListUI>
          {LEGAL_BASES.map((item) => (
            <li key={item}>{t(`legalBases.items.${item}`)}</li>
          ))}
        </ListUI>
      </SectionUI>

      <SectionUI id={t("retention.id")} title={t("retention.title")}>
        <ListUI>
          {RETENTION.map((item) => (
            <li key={item}>{t(`retention.items.${item}`)}</li>
          ))}
        </ListUI>
      </SectionUI>
    </>
  )
}
