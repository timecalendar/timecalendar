import { hideAsync } from "expo-splash-screen"
import type { PropsWithChildren } from "react"
import { useEffect, useState, useSyncExternalStore } from "react"
import { useTranslation } from "react-i18next"
import { ScrollView, StyleSheet } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import {
  isBackendRuntimeReady,
  setBackendRuntimeReady,
  subscribeBackendRuntimeReady,
} from "@/config/backend-runtime"
import { StatusView } from "@/design"
import { getBackendEnvironmentCapability } from "@/features/environment/data/runtime"
import { useEffectiveBackendEnvironment } from "@/features/environment/data/store"
import { recoverBackendEnvironmentSwitch } from "@/features/environment/data/switch"
import { setCrashlyticsAttributes } from "@/firebase"
import {
  type BackendResetJournal,
  clearBackendResetJournal,
  readBackendResetJournal,
} from "@/storage"
import { Spacing, useTheme } from "@/theme"

const productionRecoveryJournal: BackendResetJournal = {
  version: 1,
  current: "production",
  target: "production",
}

function getInitialRecoveryJournal(): BackendResetJournal | undefined {
  const result = readBackendResetJournal()
  // A production build can never have started a switch, so a journal here is
  // residue (a v4 preview install, a corrupt MMKV value). Recovering it would
  // wipe the user's calendars: drop it instead.
  if (
    result.state !== "absent" &&
    getBackendEnvironmentCapability() === "production"
  ) {
    clearBackendResetJournal()
    setBackendRuntimeReady(true)
    return undefined
  }
  if (result.state === "absent") {
    setBackendRuntimeReady(true)
    return undefined
  }
  setBackendRuntimeReady(false)
  return result.state === "valid" ? result.journal : productionRecoveryJournal
}

export function EnvironmentRuntimeGate({ children }: PropsWithChildren) {
  const { t } = useTranslation()
  const theme = useTheme()
  const environment = useEffectiveBackendEnvironment()
  // Before the runtime-ready read: this initializer settles that flag.
  const [initialJournal] = useState(getInitialRecoveryJournal)
  const runtimeReady = useSyncExternalStore(
    subscribeBackendRuntimeReady,
    isBackendRuntimeReady,
  )
  const [failedJournal, setFailedJournal] = useState<
    BackendResetJournal | undefined
  >()
  const [attempt, setAttempt] = useState(0)
  const runtimeJournalRead = !runtimeReady
    ? readBackendResetJournal()
    : { state: "absent" as const }
  const blockingJournal =
    initialJournal ??
    (runtimeJournalRead.state === "valid"
      ? runtimeJournalRead.journal
      : !runtimeReady
        ? productionRecoveryJournal
        : undefined)

  useEffect(() => {
    if (blockingJournal === undefined || failedJournal !== undefined) return
    void recoverBackendEnvironmentSwitch(blockingJournal).catch(() => {
      setFailedJournal(blockingJournal)
    })
  }, [attempt, blockingJournal, failedJournal])

  useEffect(() => {
    if (blockingJournal !== undefined || !runtimeReady) return
    void setCrashlyticsAttributes({ backendEnvironment: environment })
  }, [blockingJournal, environment, runtimeReady])

  const blocked = blockingJournal !== undefined || !runtimeReady
  useEffect(() => {
    // The SplashScreen releaser that hides the native splash mounts below this
    // gate: release it here, or the native splash hides the retry for good.
    if (blocked) void hideAsync().catch(() => undefined)
  }, [blocked])

  if (blocked) {
    const isRecovering = failedJournal === undefined
    return (
      <SafeAreaView
        style={[styles.recoverySafeArea, { backgroundColor: theme.background }]}
      >
        <ScrollView
          contentContainerStyle={styles.recovery}
          testID="backend-environment-recovery"
        >
          {isRecovering ? (
            <StatusView
              kind="loading"
              presentation="section"
              title={t("environment.recovery.progress")}
            />
          ) : (
            <StatusView
              kind="error"
              presentation="section"
              title={t("environment.recovery.title")}
              caption={t("environment.recovery.body")}
              action={{
                label: t("environment.recovery.retry"),
                testID: "backend-environment-retry",
                onPress: () => {
                  setFailedJournal(undefined)
                  setAttempt((value) => value + 1)
                },
              }}
            />
          )}
        </ScrollView>
      </SafeAreaView>
    )
  }

  return <>{children}</>
}

const styles = StyleSheet.create({
  recoverySafeArea: {
    flex: 1,
    justifyContent: "center",
  },
  recovery: {
    flexGrow: 1,
    justifyContent: "center",
    padding: Spacing.four,
  },
})
