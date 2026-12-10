import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Linking } from "react-native"

import { RootPage, StatusView } from "@/design"

// The camera permission states share the app's StatusView: one centred
// symbol, title, caption and a standard filled Button, so they read like every
// other blocking state instead of a bespoke card.

export function QrPermissionLoadingView() {
  const { t } = useTranslation()
  return (
    <RootPage testID="qr-permission-content" lane="readable">
      <StatusView
        kind="loading"
        presentation="screen"
        testID="qr-scan-permission-loading"
        title={t("calendarSources.qrScan.loading")}
      />
    </RootPage>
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
    <RootPage testID="qr-permission-content" lane="readable">
      <StatusView
        kind="empty"
        presentation="screen"
        testID="qr-scan-permission-request"
        symbol={{ ios: "qrcode.viewfinder", android: "qr_code_scanner" }}
        title={t("calendarSources.qrScan.permissionTitle")}
        caption={t("calendarSources.qrScan.explainer")}
        announcementKey="request"
        action={{
          testID: "qr-scan-grant",
          label: t("calendarSources.qrScan.grant"),
          accessibilityLabel: t("calendarSources.qrScan.grantLabel"),
          disabled: request.busy,
          onPress: request.run,
        }}
      />
    </RootPage>
  )
}

export function QrPermissionSettingsView() {
  const { t } = useTranslation()
  const openSettings = useSingleFlight(() => Linking.openSettings())
  return (
    <RootPage testID="qr-permission-content" lane="readable">
      <StatusView
        kind="empty"
        presentation="screen"
        testID="qr-scan-permission-settings"
        symbol={{ ios: "video.slash", android: "visibility_off" }}
        title={t("calendarSources.qrScan.settingsTitle")}
        caption={t("calendarSources.qrScan.settings")}
        announcementKey="settings"
        action={{
          testID: "qr-scan-open-settings",
          label: t("calendarSources.qrScan.openSettings"),
          accessibilityLabel: t("calendarSources.qrScan.openSettingsLabel"),
          disabled: openSettings.busy,
          onPress: openSettings.run,
        }}
      />
    </RootPage>
  )
}
