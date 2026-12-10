import { useTranslation } from "react-i18next"
import { Platform, ScrollView, StyleSheet, View } from "react-native"

import {
  Badge,
  headerScrollProps,
  ListRow,
  ListSection,
  ListSectionHeader,
  RootPage,
} from "@/design"
import type { ChangelogRelease } from "@/features/changelog/data"
import { Spacing } from "@/theme"

interface ChangelogContentProps {
  readonly releases: readonly ChangelogRelease[]
}

// The release history (Settings → What's new): one inset-grouped section per
// release, newest first, the newest marked "Current". Rows are read-only text,
// so they carry no icon tile or chevron that would make them look tappable.
export function ChangelogContent({ releases }: ChangelogContentProps) {
  const { t } = useTranslation()
  const currentVersion = releases[0]?.version

  return (
    <RootPage
      scrollsUnderHeader
      surface="grouped"
      testID="changelog-safe-area"
      lane="readable"
    >
      {(layout) => (
        <ScrollView
          {...headerScrollProps(true)}
          testID="changelog-scroll-owner"
          contentContainerStyle={styles.scrollContent}
        >
          <View testID="changelog-responsive-content" style={layout.laneStyle}>
            {releases.map((release) => (
              <View key={release.version}>
                <View style={styles.header}>
                  <ListSectionHeader
                    title={t("changelog.versionHeading", {
                      version: release.label,
                    })}
                    testID={`changelog-release-${release.version}-title`}
                    style={styles.headerTitle}
                  />
                  {release.version === currentVersion ? (
                    <Badge
                      label={t("changelog.current")}
                      accessibilityLabel={t("changelog.current")}
                      tone="neutral"
                      size="small"
                      style={styles.badge}
                      testID={`changelog-release-${release.version}-current`}
                    />
                  ) : null}
                </View>
                <ListSection testID={`changelog-release-${release.version}`}>
                  {release.items.map((item, index) => (
                    <ListRow
                      key={item.titleKey}
                      label={t(item.titleKey)}
                      subtitle={t(item.subtitleKey)}
                      testID={`changelog-release-${release.version}-item-${index}`}
                    />
                  ))}
                </ListSection>
              </View>
            ))}
          </View>
        </ScrollView>
      )}
    </RootPage>
  )
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingTop: Spacing.four,
    paddingBottom: Spacing.six,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  headerTitle: { flexShrink: 1 },
  // Lifts the badge by the header title's own bottom inset so the two center
  // on the title's text line.
  badge: {
    marginBottom:
      Platform.OS === "ios" ? Spacing.one + Spacing.half : Spacing.two,
  },
})
