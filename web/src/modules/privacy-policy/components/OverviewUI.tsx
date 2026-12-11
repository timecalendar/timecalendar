import { Trans, useTranslation } from "react-i18next"
import { ContactEmailUI } from "@/modules/privacy-policy/components/ContactEmailUI"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import type { PrivacyPolicyLanguage } from "@/modules/privacy-policy/constants"

const SUMMARY_POINTS = [
  "noAccount",
  "noAds",
  "onDevice",
  "serverMinimum",
] as const

const ON_DEVICE_ITEMS = [
  "school",
  "offlineCopy",
  "personalEvents",
  "preferences",
  "contactEmail",
] as const

export type OverviewUIProps = { lang: PrivacyPolicyLanguage }

/** Summary and the data kept on the device. */
export function OverviewUI({ lang }: OverviewUIProps) {
  const { t } = useTranslation("privacyPolicy", { lng: lang })
  return (
    <>
      <SectionUI id={t("summary.id")} title={t("summary.title")}>
        <p>
          <Trans
            t={t}
            i18nKey="summary.intro"
            components={{ contact: <ContactEmailUI /> }}
          />
        </p>
        <ListUI>
          {SUMMARY_POINTS.map((point) => (
            <li key={point}>{t(`summary.points.${point}`)}</li>
          ))}
        </ListUI>
        <p>{t("summary.scope")}</p>
      </SectionUI>

      <SectionUI id={t("onDevice.id")} title={t("onDevice.title")}>
        <p>{t("onDevice.intro")}</p>
        <ListUI>
          {ON_DEVICE_ITEMS.map((item) => (
            <li key={item}>{t(`onDevice.items.${item}`)}</li>
          ))}
        </ListUI>
      </SectionUI>
    </>
  )
}
