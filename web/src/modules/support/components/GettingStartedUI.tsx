import { Trans, useTranslation } from "react-i18next"
import { SubHeadingUI } from "@/modules/privacy-policy/components/SubHeadingUI"
import { AppLabelUI } from "@/modules/support/components/AppLabelUI"
import { StepsUI } from "@/modules/support/components/StepsUI"
import { SupportSectionUI } from "@/modules/support/components/SupportSectionUI"
import type { SupportLanguage } from "@/modules/support/constants"

const LISTED_STEPS = ["welcome", "search", "groups"] as const

const NOT_LISTED_STEPS = ["notFound", "guide", "importLink"] as const

const components = { app: <AppLabelUI />, code: <code /> }

export type GettingStartedUIProps = {
  lang: SupportLanguage
  /** Whether the page describes the optional account. */
  withAccount: boolean
}

/** Importing a timetable. */
export function GettingStartedUI({ lang, withAccount }: GettingStartedUIProps) {
  const { t } = useTranslation("support", { lng: lang })
  return (
    <SupportSectionUI lang={lang} section="import">
      <p>{t(withAccount ? "import.introWithAccount" : "import.intro")}</p>
      <SubHeadingUI>{t("import.listed.title")}</SubHeadingUI>
      <StepsUI>
        {LISTED_STEPS.map((step) => (
          <li key={step}>
            <Trans
              t={t}
              i18nKey={`import.listed.steps.${step}`}
              components={components}
            />
          </li>
        ))}
      </StepsUI>
      <SubHeadingUI>{t("import.notListed.title")}</SubHeadingUI>
      <StepsUI>
        {NOT_LISTED_STEPS.map((step) => (
          <li key={step}>
            <Trans
              t={t}
              i18nKey={`import.notListed.steps.${step}`}
              components={components}
            />
          </li>
        ))}
      </StepsUI>
      <p>
        <Trans t={t} i18nKey="import.several" components={components} />
      </p>
    </SupportSectionUI>
  )
}
