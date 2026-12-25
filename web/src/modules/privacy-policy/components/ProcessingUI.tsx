import { Trans, useTranslation } from "react-i18next"
import { ExternalLinkUI } from "@/modules/privacy-policy/components/ExternalLinkUI"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import type { PrivacyPolicyLanguage } from "@/modules/privacy-policy/constants"

/** Each provider's own privacy policy. Apple's depends on the language, and the
 * line of the feedback tool gives none. */
const PROVIDER_LINKS = {
  digitalOcean: "https://www.digitalocean.com/legal/privacy-policy",
  cloudflare: "https://www.cloudflare.com/privacypolicy/",
  cloudflareWithAccount: "https://www.cloudflare.com/privacypolicy/",
  amazon: "https://aws.amazon.com/privacy/",
  firebase: "https://firebase.google.com/support/privacy",
  feedbackTool: null,
  openRouter: "https://openrouter.ai/privacy",
  anthropic: "https://www.anthropic.com/legal/privacy",
  openAi: "https://openai.com/policies/privacy-policy/",
  apple: null,
  googleSignIn: "https://policies.google.com/privacy",
  appleSignIn: null,
} as const

/** Who receives the messages of the contact form. */
const MESSAGE_PROVIDERS = [
  "feedbackTool",
  "openRouter",
  "anthropic",
  "openAi",
] as const

const PROVIDERS = [
  "digitalOcean",
  "cloudflare",
  "firebase",
  "apple",
  ...MESSAGE_PROVIDERS,
] as const

const PROVIDERS_WITH_ACCOUNT = [
  "digitalOcean",
  "cloudflareWithAccount",
  "firebase",
  "apple",
  "googleSignIn",
  "appleSignIn",
  "amazon",
  ...MESSAGE_PROVIDERS,
] as const

const LEGAL_BASES = ["sync", "messages", "diagnostics"] as const

const LEGAL_BASES_WITH_ACCOUNT = [
  "sync",
  "account",
  "messages",
  "diagnostics",
] as const

export type ProcessingUIProps = {
  lang: PrivacyPolicyLanguage
  /** Whether the policy describes the optional account. */
  withAccount: boolean
}

/** Providers and legal bases. */
export function ProcessingUI({ lang, withAccount }: ProcessingUIProps) {
  const { t } = useTranslation("privacyPolicy", { lng: lang })
  const providers = withAccount ? PROVIDERS_WITH_ACCOUNT : PROVIDERS
  const legalBases = withAccount ? LEGAL_BASES_WITH_ACCOUNT : LEGAL_BASES
  return (
    <>
      <SectionUI id={t("hosting.id")} title={t("hosting.title")}>
        <p>{t("hosting.intro")}</p>
        <ListUI>
          {providers.map((provider) => (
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
        <p>
          {t(
            withAccount ? "hosting.transfersWithAccount" : "hosting.transfers",
          )}
        </p>
      </SectionUI>

      <SectionUI id={t("legalBases.id")} title={t("legalBases.title")}>
        <ListUI>
          {legalBases.map((item) => (
            <li key={item}>{t(`legalBases.items.${item}`)}</li>
          ))}
        </ListUI>
      </SectionUI>
    </>
  )
}
