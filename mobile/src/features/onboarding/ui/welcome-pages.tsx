import { Image } from "expo-image"
import { useTranslation } from "react-i18next"
import { ScrollView, StyleSheet, View } from "react-native"

import { AdaptiveContent, ThemedText } from "@/design"
import { Spacing, WordmarkMaxFontScale } from "@/theme"

import { type WelcomePageDescriptor } from "./welcome-page-catalog"

const ILLUSTRATION_MAX_WIDTH = 480

type WelcomePageProps = {
  illustrationHeight: number
  page: WelcomePageDescriptor
}

export function WelcomePage({ illustrationHeight, page }: WelcomePageProps) {
  const { t } = useTranslation()

  return (
    <View collapsable={false} style={styles.page}>
      <ScrollView
        testID={`onboarding-page-scroll-${page.id}`}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
      >
        <AdaptiveContent
          testID={`onboarding-page-content-${page.id}`}
          lane="readable"
          contentContainerStyle={styles.pageContent}
        >
          <View
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={[styles.illustrationFrame, { height: illustrationHeight }]}
          >
            <Image
              testID={`onboarding-illustration-${page.id}`}
              source={page.source}
              contentFit="contain"
              accessible={false}
              style={styles.illustration}
            />
          </View>
          <View style={styles.copy}>
            <ThemedText
              type="title"
              maxFontSizeMultiplier={WordmarkMaxFontScale}
              style={styles.centeredText}
            >
              {t(page.titleKey)}
            </ThemedText>
            <ThemedText tone="secondary" style={styles.centeredText}>
              {t(page.bodyKey)}
            </ThemedText>
          </View>
        </AdaptiveContent>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  page: {
    width: "100%",
    height: "100%",
  },
  scroll: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
  },
  pageContent: {
    gap: Spacing.four,
  },
  // The artwork sits straight on the page canvas: no tinted card around it.
  illustrationFrame: {
    width: "100%",
    maxWidth: ILLUSTRATION_MAX_WIDTH,
    alignSelf: "center",
  },
  illustration: {
    width: "100%",
    height: "100%",
  },
  copy: {
    gap: Spacing.three,
  },
  centeredText: {
    textAlign: "center",
  },
})
