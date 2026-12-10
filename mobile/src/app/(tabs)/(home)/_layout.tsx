import { Stack } from "expo-router"
import { useTranslation } from "react-i18next"

import { pageRoute } from "@/components/chrome"

// Nested Stack under the Home tab so the OS draws a real navigation bar: the
// iOS large title that collapses on scroll (Settings' posture) and a compact M3
// top app bar on Android. The screen declares its Add action through
// useHeaderActions. The NativeTabs trigger is "(home)"; the URL stays "/".
export default function HomeStackLayout() {
  const { t } = useTranslation()

  return (
    <Stack
      screenOptions={{
        ...pageRoute({ largeTitle: true }),
        title: t("home.title"),
      }}
    />
  )
}
