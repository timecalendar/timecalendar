import { useTranslation } from "react-i18next"

import { StatusView } from "@/design"

// Home's no-calendar state (G3-C1): a student who skipped or left first-launch
// onboarding, or deleted their last calendar, lands on an empty Home. The
// personal-event FAB is not a way in, so this offers the import journey.
export function HomeImportCallout({
  visible,
  onImport,
}: {
  visible: boolean
  onImport: () => void
}) {
  const { t } = useTranslation()
  if (!visible) return null
  return (
    <StatusView
      kind="empty"
      presentation="section"
      testID="home-import-callout"
      symbol={{ ios: "calendar.badge.plus", android: "calendar_add_on" }}
      title={t("home.import.title")}
      caption={t("home.import.caption")}
      action={{
        testID: "home-import-calendar",
        label: t("home.import.action"),
        accessibilityHint: t("home.import.hint"),
        onPress: onImport,
      }}
    />
  )
}
