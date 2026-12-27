import { Trans, useTranslation } from "react-i18next"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { AppLabelUI } from "@/modules/support/components/AppLabelUI"
import { SupportSectionUI } from "@/modules/support/components/SupportSectionUI"
import type { SupportLanguage } from "@/modules/support/constants"

const ITEMS = ["start", "end", "change", "stop"] as const

const components = { app: <AppLabelUI /> }

export type RepeatHelpUIProps = { lang: SupportLanguage }

/** A personal event that repeats: how to start, change and stop it. */
export function RepeatHelpUI({ lang }: RepeatHelpUIProps) {
  const { t } = useTranslation("support", { lng: lang })
  return (
    <SupportSectionUI lang={lang} section="repeat">
      <p>{t("repeat.intro")}</p>
      <ListUI>
        {ITEMS.map((item) => (
          <li key={item}>
            <Trans
              t={t}
              i18nKey={`repeat.items.${item}`}
              components={components}
            />
          </li>
        ))}
      </ListUI>
    </SupportSectionUI>
  )
}
