import { useTranslation } from "react-i18next"
import { DarkCtaBandUI } from "@/components/ui/DarkCtaBandUI"
import { ImportRoutesSectionUI } from "./ImportRoutesSectionUI"
import { OpenSourceSectionUI } from "./OpenSourceSectionUI"

/** Lower homepage bands: import methods, open-source privacy block, and dark closing CTA. */
export function ConnectAndProjectUI() {
  const { t, i18n } = useTranslation("home")
  const isEn = i18n.resolvedLanguage?.startsWith("en") ?? false

  return (
    <>
      <ImportRoutesSectionUI />
      <OpenSourceSectionUI />
      <DarkCtaBandUI
        title={t("closing.title")}
        subtitle={t("closing.subtitle")}
        buttonLabel={t("closing.openWeb")}
        buttonTo="/app"
        lang={isEn ? "en" : "fr"}
      />
    </>
  )
}
