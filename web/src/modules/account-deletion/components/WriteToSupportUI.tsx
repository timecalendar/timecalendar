import { Trans, useTranslation } from "react-i18next"
import { ContactEmailUI } from "@/modules/privacy-policy/components/ContactEmailUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import type { DeletionLanguage } from "../constants"

export type WriteToSupportUIProps = {
  lang: DeletionLanguage
  /** The only way, where the website has no sign-in. */
  isAlone: boolean
}

/** What to write, and where, to have an account deleted. */
export function WriteToSupportUI({ lang, isAlone }: WriteToSupportUIProps) {
  const { t } = useTranslation("accountDeletion", { lng: lang })
  return (
    <SectionUI
      id="support"
      title={t(isAlone ? "support.titleAlone" : "support.title")}
    >
      <p>
        <Trans
          t={t}
          i18nKey="support.body"
          components={{ contact: <ContactEmailUI /> }}
        />
      </p>
    </SectionUI>
  )
}
