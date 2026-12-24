import { hideAsync } from "expo-splash-screen"
import { StatusBar } from "expo-status-bar"
import {
  type PropsWithChildren,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react"
import { useTranslation } from "react-i18next"
import { ScrollView, StyleSheet } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import {
  type DataRemoval,
  getDataRemoval,
  subscribeDataRemoval,
} from "@/config/data-removal"
import { AdaptiveContent, StatusView } from "@/design"
import {
  eraseCopiesLeft,
  eraseEverything,
  hasCopiesLeft,
  mustEraseAtStart,
} from "@/features/account/data/leaving"
import { useDeviceName } from "@/features/account/ui/shared/device"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { Spacing, useTheme } from "@/theme"

/**
 * Takes the whole app away while the data of the phone is erased, so that nothing
 * reads it or writes it again. At the next start it also ends a removal that was cut,
 * and tries again the copies that the system refused to erase. It stands above
 * everything that uses the data, below the database updates.
 */
export function DataRemovalGate({ children }: PropsWithChildren) {
  const removal = useSyncExternalStore(subscribeDataRemoval, getDataRemoval)
  const [isLeftFromBefore] = useState(mustEraseAtStart)
  const [hasCopies, setHasCopies] = useState(
    () => !isLeftFromBefore && hasCopiesLeft(),
  )

  useEffect(() => {
    if (isLeftFromBefore) void eraseEverything()
  }, [isLeftFromBefore])
  useEffect(() => {
    if (hasCopies) void eraseCopiesLeft().then(() => setHasCopies(false))
  }, [hasCopies])

  // The native splash is still there.
  if (hasCopies) return null
  if (removal === "none" && !isLeftFromBefore) return <>{children}</>
  return <DataRemovalScreen state={removal} onRetry={eraseEverything} />
}

export function DataRemovalScreen({
  state,
  onRetry,
}: {
  state: DataRemoval
  onRetry: () => void
}) {
  const { t } = useTranslation()
  const device = useDeviceName()
  const theme = useTheme()
  const colorScheme = useColorScheme()

  useEffect(() => {
    // Whoever hides the native splash mounts below this gate.
    void hideAsync().catch(() => undefined)
  }, [])

  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: theme.background }]}
      testID="data-removal"
    >
      <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
      <ScrollView contentContainerStyle={styles.content}>
        <AdaptiveContent lane="readable">
          {state === "failed" ? (
            <StatusView
              kind="error"
              presentation="section"
              title={t("account.leaving.removal.failed.title")}
              caption={t("account.leaving.removal.failed.body", { device })}
              action={{
                label: t("account.leaving.retry"),
                testID: "data-removal-retry",
                onPress: onRetry,
              }}
            />
          ) : (
            <StatusView
              kind="loading"
              presentation="section"
              title={t("account.leaving.removal.progress", { device })}
            />
          )}
        </AdaptiveContent>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingVertical: Spacing.four,
  },
})
