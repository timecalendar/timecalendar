import { useTranslation } from "react-i18next"

import { NativeListRow, NativeListSection } from "@/components/chrome"
import { useHasWatchApp } from "@/features/watch/data"

/** What a student cannot guess about the app on their watch. Nothing for the others. */
export function WatchHelpSection() {
  const { t } = useTranslation()
  if (!useHasWatchApp()) return null
  return (
    <NativeListSection
      title={t("watchHelp.title")}
      testID="settings-section-watch"
    >
      <NativeListRow
        kind="value"
        label={t("watchHelp.face.label")}
        subtitle={t("watchHelp.face.text")}
        testID="settings-watch-face"
      />
      <NativeListRow
        kind="value"
        label={t("watchHelp.closedApp.label")}
        subtitle={t("watchHelp.closedApp.text")}
        testID="settings-watch-closed-app"
      />
    </NativeListSection>
  )
}
