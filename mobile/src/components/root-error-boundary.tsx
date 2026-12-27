import type { ErrorBoundaryProps } from "expo-router"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { StatusView } from "@/design"
import { recordUnknownError } from "@/firebase"
import { Spacing, useTheme } from "@/theme"

/**
 * The app-wide render-error fallback, exported by the root layout as Expo
 * Router's `ErrorBoundary`. It replaces the whole tree, so it may rely only on
 * module-level seams (i18n, theme tokens, Crashlytics), never on a provider the
 * crashed layout would have mounted.
 */
export function RootErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const [retrying, setRetrying] = useState(false)

  useEffect(() => {
    recordUnknownError(error, "root/error-boundary")
  }, [error])

  const onRetry = () => {
    setRetrying(true)
    void retry().finally(() => setRetrying(false))
  }

  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: theme.background }]}
      testID="root-error-boundary"
    >
      <StatusView
        kind="error"
        presentation="screen"
        title={t("errors.root.title")}
        caption={t("errors.root.message")}
        action={{
          label: t("errors.root.retry"),
          onPress: onRetry,
          busy: retrying,
          testID: "root-error-boundary-retry",
        }}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: Spacing.four,
  },
})
