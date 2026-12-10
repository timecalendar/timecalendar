import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Linking, StyleSheet } from "react-native"

import { PageIntro, RootPage, ThemedText } from "@/design"
import { Spacing } from "@/theme"

import { QrActionButton } from "./qr-action-button"

export function QrPermissionLoadingView() {
  const { t } = useTranslation()
  return (
    <PermissionFrame>
      <ThemedText
        themeColor="textSecondary"
        accessibilityLiveRegion="polite"
        accessibilityRole="text"
      >
        {t("calendarSources.qrScan.loading")}
      </ThemedText>
    </PermissionFrame>
  )
}

// One in-flight call at a time, and never an unhandled rejection: a double tap
// must not stack two OS prompts or two Settings launches (G3-M3).
function useSingleFlight(action: () => Promise<unknown>) {
  const inFlight = useRef(false)
  const [busy, setBusy] = useState(false)
  const run = () => {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    void action()
      .catch(() => undefined)
      .finally(() => {
        inFlight.current = false
        setBusy(false)
      })
  }
  return { busy, run }
}

export function QrPermissionRequestView({
  requestPermission,
}: {
  requestPermission: () => Promise<unknown>
}) {
  const { t } = useTranslation()
  const request = useSingleFlight(requestPermission)
  return (
    <PermissionFrame>
      <PageIntro caption={t("calendarSources.qrScan.explainer")} />
      <QrActionButton
        testID="qr-scan-grant"
        label={t("calendarSources.qrScan.grantLabel")}
        text={t("calendarSources.qrScan.grant")}
        disabled={request.busy}
        onPress={request.run}
      />
    </PermissionFrame>
  )
}

export function QrPermissionSettingsView() {
  const { t } = useTranslation()
  const openSettings = useSingleFlight(() => Linking.openSettings())
  return (
    <PermissionFrame>
      <ThemedText
        themeColor="textSecondary"
        accessibilityLiveRegion="polite"
        accessibilityRole="text"
      >
        {t("calendarSources.qrScan.settings")}
      </ThemedText>
      <QrActionButton
        testID="qr-scan-open-settings"
        label={t("calendarSources.qrScan.openSettingsLabel")}
        text={t("calendarSources.qrScan.openSettings")}
        disabled={openSettings.busy}
        onPress={openSettings.run}
      />
    </PermissionFrame>
  )
}

function PermissionFrame({ children }: { children: React.ReactNode }) {
  return (
    <RootPage
      testID="qr-permission-content"
      lane="readable"
      style={styles.fill}
      contentContainerStyle={styles.safeArea}
    >
      {children}
    </RootPage>
  )
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    justifyContent: "center",
    gap: Spacing.three,
  },
})
