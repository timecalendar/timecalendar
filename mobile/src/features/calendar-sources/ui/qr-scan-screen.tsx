import { useCameraPermissions } from "expo-camera"
import { router, Stack, useIsFocused } from "expo-router"
import * as WebBrowser from "expo-web-browser"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { AppState } from "react-native"

import { useAddCalendar } from "@/features/calendar-sources/data"
import {
  useImportCreateFields,
  useImportDraft,
  useProtectedImportRoute,
} from "@/features/onboarding"
import { recordUnknownError } from "@/firebase"

import {
  QrImportFailureView,
  QrImportingView,
  QrScannerView,
} from "./qr-import-views"
import {
  QrPermissionLoadingView,
  QrPermissionRequestView,
  QrPermissionSettingsView,
} from "./qr-permission-views"
import { showImportResult } from "./show-import-result"
import { useQrImportController } from "./use-qr-import-controller"

const STATUS_PAGE_URL = "https://status.timecalendar.app/"

// Paused while iOS shows the app switcher / Control Center ("inactive") and in
// the background; "unknown" (pre-first-event on some platforms) counts as live.
const isLive = (state: string | null | undefined) =>
  state !== "background" && state !== "inactive"

// The camera permission can change behind the screen's back: the student
// opens Settings from the denied view, allows the camera and comes back.
// expo-camera's hook only reads the status on mount, so without a re-read the
// screen stays on the Settings view forever (G3-M3). Re-read on every focus and
// on every return to the foreground; the same AppState feed pauses the camera
// while the app is not active (G3-M4).
function useLiveCameraPermission() {
  const [permission, requestPermission, getPermission] = useCameraPermissions()
  const isFocused = useIsFocused()
  const [appActive, setAppActive] = useState(() =>
    isLive(AppState.currentState),
  )

  useEffect(() => {
    if (isFocused) void getPermission().catch(() => undefined)
  }, [getPermission, isFocused])
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      setAppActive(isLive(state))
      if (state === "active") void getPermission().catch(() => undefined)
    })
    return () => subscription.remove()
  }, [getPermission])

  return { permission, requestPermission, active: isFocused && appActive }
}

export default function QrScanScreen() {
  const { t } = useTranslation()
  const camera = useLiveCameraPermission()
  const { permission, requestPermission } = camera
  const { missingSubscriptionId } = useImportDraft()
  const { addCalendarFromUrl } = useAddCalendar(missingSubscriptionId)
  const fields = useImportCreateFields()
  const legal = useProtectedImportRoute("qr", "/onboarding/qr-scan")
  const controller = useQrImportController({
    fields,
    addCalendarFromUrl,
    complete: showImportResult,
    openMethodChooser: () => router.dismissTo("/onboarding/import"),
    recordError: recordUnknownError,
  })

  if (!legal) return null

  let content: React.ReactNode
  if (permission === null) content = <QrPermissionLoadingView />
  else if (!permission.granted && !permission.canAskAgain)
    content = <QrPermissionSettingsView />
  else if (!permission.granted)
    content = <QrPermissionRequestView requestPermission={requestPermission} />
  else
    switch (controller.phase) {
      case "scanning":
        content = (
          <QrScannerView
            active={camera.active}
            onBarcodeScanned={controller.handleBarcode}
            invalidScans={controller.invalidScans}
          />
        )
        break
      case "importing":
        content = <QrImportingView />
        break
      case "failed": {
        const { url, fields: attemptFields } = controller.attempt
        const report = () => {
          router.push({
            pathname: "/feedback",
            params: {
              calendarUrl: url,
              ...(attemptFields.schoolId
                ? { schoolId: attemptFields.schoolId }
                : {}),
              ...(attemptFields.schoolName
                ? { schoolName: attemptFields.schoolName }
                : {}),
              ...(attemptFields.name
                ? { calendarName: attemptFields.name }
                : {}),
            },
          })
        }
        const checkStatus = () => {
          void (async () => {
            try {
              await WebBrowser.openBrowserAsync(STATUS_PAGE_URL)
            } catch (error) {
              recordUnknownError(error, "calendar-sources/open-status")
            }
          })()
        }
        content = (
          <QrImportFailureView
            retry={controller.retry}
            changeMethod={controller.changeMethod}
            report={report}
            checkStatus={checkStatus}
          />
        )
        break
      }
      case "completed":
        content = <QrImportingView />
        break
    }
  return (
    <>
      <Stack.Screen options={{ title: t("calendarSources.qrScan.title") }} />
      {content}
    </>
  )
}
