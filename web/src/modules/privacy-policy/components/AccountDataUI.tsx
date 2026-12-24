import { Fragment } from "react"
import { Trans, useTranslation } from "react-i18next"
import { ContactEmailUI } from "@/modules/privacy-policy/components/ContactEmailUI"
import { ExternalLinkUI } from "@/modules/privacy-policy/components/ExternalLinkUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import { SubHeadingUI } from "@/modules/privacy-policy/components/SubHeadingUI"
import {
  ACCOUNT_DELETION_URL,
  type PrivacyPolicyLanguage,
} from "@/modules/privacy-policy/constants"

const TOPICS = ["content", "signIn", "reading", "browser", "deletion"] as const

const components = {
  strong: <strong />,
  contact: <ContactEmailUI />,
  deletion: <ExternalLinkUI href={ACCOUNT_DELETION_URL} />,
}

export type AccountDataUIProps = { lang: PrivacyPolicyLanguage }

/** What an account stores, who can read it and how to delete it. */
export function AccountDataUI({ lang }: AccountDataUIProps) {
  const { t } = useTranslation("privacyPolicy", { lng: lang })
  return (
    <SectionUI id={t("account.id")} title={t("account.title")}>
      <p>{t("account.intro")}</p>
      {TOPICS.map((topic) => (
        <Fragment key={topic}>
          <SubHeadingUI>{t(`account.${topic}.title`)}</SubHeadingUI>
          <p>
            <Trans
              t={t}
              i18nKey={`account.${topic}.body`}
              components={components}
            />
          </p>
        </Fragment>
      ))}
    </SectionUI>
  )
}
