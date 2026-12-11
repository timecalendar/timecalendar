import { Trans, useTranslation } from "react-i18next"
import { ExternalLinkUI } from "@/modules/privacy-policy/components/ExternalLinkUI"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { AppLabelUI } from "@/modules/support/components/AppLabelUI"
import { SupportSectionUI } from "@/modules/support/components/SupportSectionUI"
import { STATUS_URL, type SupportLanguage } from "@/modules/support/constants"

const UPDATE_ITEMS = ["refresh", "status", "newLink", "hidden"] as const

const NOTIFICATION_ITEMS = ["allow", "subscribe", "frequency", "focus"] as const

const components = {
  app: <AppLabelUI />,
  external: <ExternalLinkUI href={STATUS_URL} />,
}

export type TroubleshootingUIProps = { lang: SupportLanguage }

/** Updates, notifications and QR code scanning. */
export function TroubleshootingUI({ lang }: TroubleshootingUIProps) {
  const { t } = useTranslation("support", { lng: lang })
  return (
    <>
      <SupportSectionUI lang={lang} section="updates">
        <p>{t("updates.intro")}</p>
        <ListUI>
          {UPDATE_ITEMS.map((item) => (
            <li key={item}>
              <Trans
                t={t}
                i18nKey={`updates.items.${item}`}
                components={components}
              />
            </li>
          ))}
        </ListUI>
      </SupportSectionUI>

      <SupportSectionUI lang={lang} section="notifications">
        <p>
          <Trans t={t} i18nKey="notifications.intro" components={components} />
        </p>
        <ListUI>
          {NOTIFICATION_ITEMS.map((item) => (
            <li key={item}>
              <Trans
                t={t}
                i18nKey={`notifications.items.${item}`}
                components={components}
              />
            </li>
          ))}
        </ListUI>
      </SupportSectionUI>

      <SupportSectionUI lang={lang} section="qrCode">
        <p>{t("qrCode.body")}</p>
      </SupportSectionUI>
    </>
  )
}
