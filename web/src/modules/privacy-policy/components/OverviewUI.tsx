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

const SUMMARY_POINTS_WITH_ACCOUNT = [
  "accountOptional",
  "noAds",
  "onDeviceUnlessAccount",
  "serverMinimumWithoutAccount",
] as const

const ON_DEVICE_ITEMS = [
  "school",
  "offlineCopy",
  "personalEvents",
  "preferences",
  "contactEmail",
] as const

const ON_DEVICE_ITEMS_WITH_ACCOUNT = [
  "school",
  "offlineCopy",
  "personalEventsAndSubjects",
  "preferences",
  "contactEmail",
] as const

export type OverviewUIProps = {
  lang: PrivacyPolicyLanguage
  /** Whether the policy describes the optional account. */
  withAccount: boolean
}

/** Summary and the data kept on the device. */
export function OverviewUI({ lang, withAccount }: OverviewUIProps) {
  const { t } = useTranslation("privacyPolicy", { lng: lang })
  const points = withAccount ? SUMMARY_POINTS_WITH_ACCOUNT : SUMMARY_POINTS
  const onDevice = withAccount ? ON_DEVICE_ITEMS_WITH_ACCOUNT : ON_DEVICE_ITEMS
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
          {points.map((point) => (
            <li key={point}>{t(`summary.points.${point}`)}</li>
          ))}
        </ListUI>
        <p>{t("summary.scope")}</p>
      </SectionUI>

      <SectionUI
        id={t("onDevice.id")}
        title={t(
          withAccount ? "onDevice.titleWithoutAccount" : "onDevice.title",
        )}
      >
        <p>
          {t(withAccount ? "onDevice.introWithoutAccount" : "onDevice.intro")}
        </p>
        <ListUI>
          {onDevice.map((item) => (
            <li key={item}>{t(`onDevice.items.${item}`)}</li>
          ))}
        </ListUI>
        {withAccount && <p>{t("onDevice.removalWithoutAccount")}</p>}
      </SectionUI>
    </>
  )
}
