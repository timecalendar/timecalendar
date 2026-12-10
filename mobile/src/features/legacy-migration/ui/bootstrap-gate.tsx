import { hideAsync } from "expo-splash-screen"
import type { PropsWithChildren } from "react"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { StatusView } from "@/design"
import { recordUnknownError } from "@/firebase"
import { useTheme } from "@/theme"

export function BootstrapGate({
  children,
  initialize,
}: PropsWithChildren<{ initialize: () => Promise<unknown> }>) {
  const { t } = useTranslation()
  const theme = useTheme()
  const [state, setState] = useState<"pending" | "ready" | "failed">("pending")
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let mounted = true
    void initialize().then(
      () => {
        if (mounted) setState("ready")
      },
      (error: unknown) => {
        recordUnknownError(error, "startup/bootstrap")
        if (mounted) setState("failed")
      },
    )
    return () => {
      mounted = false
    }
  }, [attempt, initialize])
  useEffect(() => {
    // The SplashScreen releaser (which hides the native splash) mounts below
    // this gate; release the native splash so the retry below is reachable.
    if (state === "failed") void hideAsync().catch(() => undefined)
  }, [state])
  if (state === "failed")
    return (
      <SafeAreaView
        style={[styles.root, { backgroundColor: theme.background }]}
        testID="bootstrap-failure"
      >
        <StatusView
          kind="error"
          presentation="screen"
          title={t("startup.failure.title")}
          caption={t("startup.failure.message")}
          action={{
            label: t("startup.failure.retry"),
            testID: "bootstrap-retry",
            onPress: () => {
              setState("pending")
              setAttempt((value) => value + 1)
            },
          }}
        />
      </SafeAreaView>
    )
  if (state === "ready") return <>{children}</>
  // The native splash covers a first attempt; a retry runs after it is gone.
  return attempt > 0 ? (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <StatusView
        kind="loading"
        presentation="screen"
        title={t("startup.failure.retrying")}
      />
    </SafeAreaView>
  ) : null
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
})
