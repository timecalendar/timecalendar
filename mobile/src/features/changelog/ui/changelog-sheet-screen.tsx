import { router, Stack } from "expo-router"
import { type RefObject, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Platform, ScrollView, StyleSheet, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import {
  Button,
  headerScrollProps,
  Icon,
  ThemedText,
  useAdaptiveLane,
} from "@/design"
import {
  CHANGELOG_VERSION,
  type ChangelogItem,
  getChangelogReleasesAfter,
} from "@/features/changelog/data"
import {
  getChangelogSeenVersion,
  setChangelogSeenVersion,
} from "@/features/changelog/store"
import { Spacing, useTheme } from "@/theme"

const FEATURE_ICON_SIZE = 34

// Continue and the gesture/Back dismissal can both fire, and the sheet can be
// the only route when opened by a direct link: dismiss once, and only what can
// be dismissed.
function dismissOnce(dismissing: RefObject<boolean>): void {
  if (dismissing.current) return
  dismissing.current = true
  if (router.canDismiss()) router.dismiss()
  else router.replace("/")
}

function acknowledgeChangelog(acknowledged: RefObject<boolean>): void {
  if (acknowledged.current) return
  setChangelogSeenVersion(CHANGELOG_VERSION)
  acknowledged.current = true
}

// Apple's "What's New" sheet: a centered hero title, editorial feature rows
// (an accent symbol beside a bold title and a short body) on the plain sheet
// background, and one pinned Continue. No header bar: swiping the sheet down
// (iOS) or Back (Android) also acknowledges, through the unmount below.
export function ChangelogSheetScreen() {
  const { t } = useTranslation()
  const theme = useTheme()
  const { laneStyle, onLayout } = useAdaptiveLane("readable")
  const [initialSeenVersion] = useState(
    () => getChangelogSeenVersion() ?? CHANGELOG_VERSION,
  )
  const acknowledged = useRef(false)
  const dismissing = useRef(false)
  const [releases] = useState(() =>
    getChangelogReleasesAfter(initialSeenVersion),
  )
  const items = releases.flatMap((release) => release.items)

  const acknowledgeAndDismiss = () => {
    acknowledgeChangelog(acknowledged)
    dismissOnce(dismissing)
  }

  useEffect(() => () => acknowledgeChangelog(acknowledged), [])

  // Nothing unseen (a direct link, or a second presentation): close at once
  // rather than show an empty sheet.
  useEffect(() => {
    if (releases.length > 0) return
    acknowledgeChangelog(acknowledged)
    dismissOnce(dismissing)
  }, [releases.length])

  return (
    <>
      <Stack.Screen
        options={{ title: t("changelog.sheet.title"), headerShown: false }}
      />
      <SafeAreaView
        testID="changelog-sheet"
        // The iOS form sheet starts below the status bar already; the Android
        // full-screen modal is edge-to-edge and needs the top inset too.
        edges={
          Platform.OS === "ios"
            ? ["bottom", "left", "right"]
            : ["top", "bottom", "left", "right"]
        }
        style={[styles.page, { backgroundColor: theme.background }]}
        onLayout={onLayout}
      >
        <ScrollView
          {...headerScrollProps(false)}
          testID="changelog-sheet-scroll"
          contentContainerStyle={[laneStyle, styles.scrollContent]}
        >
          <ThemedText
            type="largeTitle"
            style={styles.hero}
            testID="changelog-sheet-title"
          >
            {t("changelog.sheet.heroTitle")}
          </ThemedText>
          <View style={styles.features}>
            {items.map((item, index) => (
              <FeatureRow
                key={item.titleKey}
                item={item}
                accent={theme.primary}
                testID={`changelog-sheet-item-${index}`}
              />
            ))}
          </View>
        </ScrollView>
        <View style={[laneStyle, styles.footer]}>
          <Button
            variant="filled"
            size="large"
            label={t("changelog.continue.label")}
            accessibilityHint={t("changelog.continue.hint")}
            onPress={acknowledgeAndDismiss}
            testID="changelog-continue"
          />
        </View>
      </SafeAreaView>
    </>
  )
}

function FeatureRow({
  item,
  accent,
  testID,
}: {
  item: ChangelogItem
  accent: string
  testID: string
}) {
  const { t } = useTranslation()
  const title = t(item.titleKey)
  const body = t(item.subtitleKey)
  return (
    <View
      accessible
      accessibilityLabel={`${title}, ${body}`}
      testID={testID}
      style={styles.feature}
    >
      <View style={styles.featureIcon}>
        <Icon
          ios={item.icon.ios}
          android={item.icon.android}
          size={FEATURE_ICON_SIZE}
          color={accent}
          scaling="text"
          maxFontSizeMultiplier={1.5}
        />
      </View>
      <View style={styles.featureText}>
        <ThemedText type="headline">{title}</ThemedText>
        <ThemedText type="callout" tone="secondary">
          {body}
        </ThemedText>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  scrollContent: {
    paddingTop: Spacing.six,
    paddingBottom: Spacing.four,
  },
  hero: {
    textAlign: "center",
    marginBottom: Spacing.five,
    paddingHorizontal: Spacing.two,
  },
  features: { gap: Spacing.four },
  feature: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.three,
    paddingHorizontal: Spacing.two,
  },
  featureIcon: {
    minWidth: FEATURE_ICON_SIZE + Spacing.two,
    alignItems: "center",
  },
  featureText: { flex: 1, gap: Spacing.half },
  footer: { paddingTop: Spacing.three, paddingBottom: Spacing.three },
})
