import { Trans, useTranslation } from "react-i18next"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import type { PrivacyPolicyLanguage } from "@/modules/privacy-policy/constants"

const DIAGNOSTICS = ["crashlytics"] as const

export type DiagnosticsUIProps = {
  lang: PrivacyPolicyLanguage
  /** Whether the policy describes the optional account. */
  withAccount: boolean
}

/** Crash reports and the camera. */
export function DiagnosticsUI({ lang, withAccount }: DiagnosticsUIProps) {
  const { t } = useTranslation("privacyPolicy", { lng: lang })
  return (
    <>
      <SectionUI id={t("diagnostics.id")} title={t("diagnostics.title")}>
        <ListUI>
          {DIAGNOSTICS.map((item) => (
            <li key={item}>
              <Trans
                t={t}
                i18nKey={`diagnostics.items.${item}`}
                components={{ strong: <strong /> }}
              />
            </li>
          ))}
        </ListUI>
        <p>
          {t(
            withAccount
              ? "diagnostics.notLinkedWithAccount"
              : "diagnostics.notLinked",
          )}
        </p>
      </SectionUI>

      <SectionUI id={t("camera.id")} title={t("camera.title")}>
        <p>{t("camera.body")}</p>
      </SectionUI>
    </>
  )
}
