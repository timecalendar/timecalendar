import { type BarcodeScanningResult, CameraView } from "expo-camera"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Pressable, ScrollView, StyleSheet, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { GlassSurface } from "@/components/chrome"
import {
  AdaptiveContent,
  Button,
  haptics,
  headerScrollProps,
  Icon,
  RootPage,
  StatusView,
  ThemedText,
} from "@/design"
import { Colors, MinTouchTarget, Radii, Spacing } from "@/theme"

import { ImportProgressView } from "./import-progress-view"
import type { ScanRefusal } from "./use-qr-import-controller"

// The camera chrome is always dark, whatever the app scheme: it sits on a live
// camera feed, like the system Camera and Code Scanner.
const media = Colors.dark
const VIEWFINDER = 248
const VIEWFINDER_RADIUS = 28
// The scrim is one view whose huge border surrounds a rounded hole: a single
// shape gives the cutout real rounded corners on both platforms.
const SCRIM_BORDER = 2000
const PILL_DURATION_MS = 3500
const TORCH_ICON = 22

interface ScannerProps {
  onBarcodeScanned: (result: BarcodeScanningResult) => void
}

export function QrScannerView({
  active,
  onBarcodeScanned,
  refusal,
  invalidScans,
}: ScannerProps & {
  active: boolean
  refusal: ScanRefusal | null
  invalidScans: number
}) {
  const { t } = useTranslation()
  const [torch, setTorch] = useState(false)
  const pill = useInvalidPayloadPill(invalidScans)

  return (
    <View testID="qr-scan-container" style={styles.container}>
      <CameraView
        testID="qr-scan-camera"
        style={styles.camera}
        active={active}
        enableTorch={active && torch}
        accessibilityLabel={t("calendarSources.qrScan.viewfinderLabel")}
        accessibilityHint={t("calendarSources.qrScan.viewfinderHint")}
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={active ? onBarcodeScanned : undefined}
      />
      <View
        testID="qr-scan-scrim"
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.scrimHost]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View style={[styles.scrim, { borderColor: media.scrim }]} />
      </View>
      <SafeAreaView
        testID="qr-scan-overlay"
        edges={["bottom", "left", "right"]}
        style={StyleSheet.absoluteFill}
        pointerEvents="box-none"
      >
        <AdaptiveContent
          testID="qr-overlay-content"
          lane="readable"
          style={styles.fill}
          contentContainerStyle={styles.overlayLane}
          pointerEvents="box-none"
        >
          <View style={styles.top} pointerEvents="box-none">
            {pill ? (
              <GlassSurface
                glassEffectStyle="regular"
                colorScheme="dark"
                style={styles.pill}
              >
                <View
                  testID="qr-scan-invalid-payload"
                  style={styles.pillContent}
                  accessibilityRole="alert"
                  accessibilityLiveRegion="assertive"
                >
                  <Icon
                    ios="exclamationmark.triangle.fill"
                    android="error_outline"
                    size={18}
                    color={media.text}
                    scaling="text"
                    maxFontSizeMultiplier={1.5}
                  />
                  <ThemedText
                    type="label"
                    style={[styles.pillText, { color: media.text }]}
                  >
                    {t(
                      refusal === "sameCode"
                        ? "calendarSources.qrScan.sameCode"
                        : "calendarSources.qrScan.notACalendar",
                    )}
                  </ThemedText>
                </View>
              </GlassSurface>
            ) : null}
          </View>
          <View
            style={[styles.viewfinder, { borderColor: media.text }]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          <View style={styles.bottom} pointerEvents="box-none">
            <ThemedText
              type="headline"
              style={[styles.caption, { color: media.text }]}
            >
              {t("calendarSources.qrScan.instruction")}
            </ThemedText>
            <GlassSurface
              glassEffectStyle="regular"
              colorScheme="dark"
              isInteractive
              style={styles.torch}
            >
              <Pressable
                testID="qr-scan-torch"
                accessibilityRole="switch"
                accessibilityState={{ checked: torch }}
                accessibilityLabel={
                  torch
                    ? t("calendarSources.qrScan.torchOff")
                    : t("calendarSources.qrScan.torchOn")
                }
                onPress={() => {
                  haptics.selection()
                  setTorch((on) => !on)
                }}
                style={({ pressed }) => [
                  styles.torchHit,
                  pressed && styles.pressed,
                ]}
              >
                <Icon
                  ios={torch ? "flashlight.on.fill" : "flashlight.off.fill"}
                  android={torch ? "flashlight_on" : "flashlight_off"}
                  size={TORCH_ICON}
                  color={media.text}
                  scaling="fixed"
                />
              </Pressable>
            </GlassSurface>
          </View>
        </AdaptiveContent>
      </SafeAreaView>
    </View>
  )
}

// A rejected scan floats a notice for a few seconds with a warning tap, then
// lets the viewfinder speak again. The camera keeps reading the same bad code
// many times a second, so only a scan arriving after the notice dismissed
// brings it (and the haptic) back.
function useInvalidPayloadPill(invalidScans: number): boolean {
  // The rejected scans already shown and dismissed: the pill is up while a
  // newer one exists.
  const [dismissedThrough, setDismissedThrough] = useState(0)
  const latest = useRef(invalidScans)
  useEffect(() => {
    latest.current = invalidScans
  }, [invalidScans])
  const visible = invalidScans > dismissedThrough

  useEffect(() => {
    if (!visible) return undefined
    haptics.warning()
    const timer = setTimeout(
      () => setDismissedThrough(latest.current),
      PILL_DURATION_MS,
    )
    return () => clearTimeout(timer)
  }, [visible])

  return visible
}

export function QrImportingView() {
  const { t } = useTranslation()
  return <ImportProgressView message={t("calendarImport.source.importing")} />
}

export function QrImportFailureView({
  retry,
  changeMethod,
  report,
  checkStatus,
}: {
  retry: () => void
  changeMethod: () => void
  report: () => void
  checkStatus: () => void
}) {
  const { t } = useTranslation()
  return (
    <RootPage lane="readable">
      <ScrollView
        testID="qr-scan-failure"
        {...headerScrollProps(false)}
        style={styles.fill}
        contentContainerStyle={styles.failureContent}
      >
        <StatusView
          kind="error"
          presentation="section"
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
          style={styles.failureStatus}
        />
        <View style={styles.failureDiagnostics}>
          <Button
            variant="text"
            testID="qr-scan-report"
            accessibilityRole="link"
            accessibilityHint={t("calendarSources.qrScan.reportHint")}
            label={t("calendarSources.qrScan.report")}
            onPress={report}
          />
          <Button
            variant="text"
            testID="qr-scan-check-status"
            accessibilityRole="link"
            accessibilityHint={t(
              "calendarSources.importFailure.checkStatusHint",
            )}
            label={t("calendarSources.importFailure.checkStatus")}
            icon={{ ios: "arrow.up.right", android: "open_in_new" }}
            iconPosition="trailing"
            onPress={checkStatus}
          />
        </View>
      </ScrollView>
    </RootPage>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: media.background },
  camera: { flex: 1 },
  fill: { flex: 1 },
  scrimHost: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  scrim: {
    width: VIEWFINDER + 2 * SCRIM_BORDER,
    height: VIEWFINDER + 2 * SCRIM_BORDER,
    borderWidth: SCRIM_BORDER,
    borderRadius: SCRIM_BORDER + VIEWFINDER_RADIUS,
  },
  overlayLane: { flex: 1, alignItems: "center" },
  top: {
    flex: 1,
    alignSelf: "stretch",
    alignItems: "center",
    paddingTop: Spacing.four,
  },
  bottom: {
    flex: 1,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: Spacing.four,
    gap: Spacing.four,
  },
  viewfinder: {
    width: VIEWFINDER,
    height: VIEWFINDER,
    borderWidth: 3,
    borderRadius: VIEWFINDER_RADIUS,
    borderCurve: "continuous",
  },
  caption: { textAlign: "center" },
  pill: {
    borderRadius: Radii.pill,
    overflow: "hidden",
    maxWidth: "100%",
  },
  pillContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.twoHalf,
  },
  torch: {
    width: MinTouchTarget + Spacing.two,
    height: MinTouchTarget + Spacing.two,
    borderRadius: Radii.pill,
    overflow: "hidden",
  },
  pillText: { flexShrink: 1 },
  torchHit: { flex: 1, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.7 },
  failureContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: Spacing.five,
  },
  failureStatus: {
    flexGrow: 0,
    alignSelf: "stretch",
  },
  failureDiagnostics: {
    alignSelf: "stretch",
    gap: Spacing.one,
    paddingHorizontal: Spacing.four,
  },
})
