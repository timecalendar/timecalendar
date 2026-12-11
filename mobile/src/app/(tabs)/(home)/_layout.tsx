import { Stack } from "expo-router"
import { useTranslation } from "react-i18next"
import { Platform } from "react-native"

import { pageRoute } from "@/components/chrome"

// Nested Stack under the Home tab: iOS draws its native large-title bar with
// Liquid Glass actions, while Android uses Home's open arrival header directly
// inside the top calendar surface (avoiding the compact grey M3 toolbar strip).
export default function HomeStackLayout() {
  const { t } = useTranslation()

  return (
    <Stack
      screenOptions={{
        ...pageRoute({ largeTitle: true }),
        ...(Platform.OS === "android" ? { headerShown: false } : {}),
        title: t("home.title"),
      }}
    />
  )
}
