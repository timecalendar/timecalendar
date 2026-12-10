import { type BarcodeScanningResult, CameraView } from "expo-camera"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import {
  AdaptiveContent,
  ErrorNotice,
  RootPage,
  StatusView,
  ThemedView,
} from "@/design"
import { Radii, Spacing, useTheme } from "@/theme"

import { ImportProgressView } from "./import-progress-view"

interface ScannerProps {
  onBarcodeScanned: (result: BarcodeScanningResult) => void
}

export function QrScannerView({
  active,
  onBarcodeScanned,
  invalidPayload,
}: ScannerProps & { active: boolean; invalidPayload: boolean }) {
  const { t } = useTranslation()
  return (
    <QrCameraFrame active={active} onBarcodeScanned={onBarcodeScanned}>
      {invalidPayload && (
        <ErrorNotice
          testID="qr-scan-invalid-payload"
          message={t("calendarSources.qrScan.notACalendar")}
        />
      )}
    </QrCameraFrame>
  )
}

export function QrImportingView() {
  const { t } = useTranslation()
  return <ImportProgressView message={t("calendarImport.source.importing")} />
}

export function QrImportFailureView({
  retry,
  changeMethod,
}: {
  retry: () => void
  changeMethod: () => void
}) {
  const { t } = useTranslation()
  return (
    <RootPage lane="readable">
      <StatusView
        kind="error"
        presentation="screen"
        testID="qr-scan-failure"
        title={t("calendarSources.qrScan.failureTitle")}
        caption={t("calendarSources.qrScan.failure")}
        action={{
          testID: "qr-scan-retry",
          accessibilityLabel: t("calendarSources.qrScan.retryLabel"),
          label: t("calendarSources.qrScan.retry"),
          onPress: retry,
        }}
        secondaryAction={{
          testID: "qr-scan-change-method",
          label: t("calendarSources.qrScan.changeMethod"),
          onPress: changeMethod,
        }}
      />
    </RootPage>
  )
}

// The preview runs only while the screen is focused and the app active: a
// pushed screen or a backgrounded app must not keep the camera (and its
// barcode callback) live (G3-M4). The overlay is a SIBLING drawn over the
// preview — CameraView does not take children.
function QrCameraFrame({
  active,
  onBarcodeScanned,
  children,
}: ScannerProps & { active: boolean; children?: React.ReactNode }) {
  const { t } = useTranslation()
  const theme = useTheme()
  return (
    <ThemedView style={styles.container}>
      <CameraView
        testID="qr-scan-camera"
        style={styles.camera}
        active={active}
        accessibilityLabel={t("calendarSources.qrScan.viewfinderLabel")}
        accessibilityHint={t("calendarSources.qrScan.viewfinderHint")}
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={active ? onBarcodeScanned : undefined}
      />
      <SafeAreaView
        testID="qr-scan-overlay"
        style={[StyleSheet.absoluteFill, styles.overlay]}
        pointerEvents="box-none"
      >
        <AdaptiveContent
          testID="qr-overlay-content"
          lane="readable"
          contentContainerStyle={styles.overlayLane}
        >
          <View
            style={[styles.viewfinder, { borderColor: theme.primary }]}
            accessibilityElementsHidden
          />
          {children}
        </AdaptiveContent>
      </SafeAreaView>
    </ThemedView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  camera: { flex: 1 },
  overlay: {
    alignItems: "center",
    justifyContent: "center",
  },
  overlayLane: {
    alignItems: "center",
    gap: Spacing.three,
  },
  viewfinder: {
    width: 240,
    height: 240,
    borderWidth: 2,
    borderRadius: Radii.large,
  },
})
