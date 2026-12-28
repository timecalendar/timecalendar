import type { SFSymbol } from "expo-symbols"
import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"

import { Icon, type MaterialGlyph } from "@/design/icon/icon"
import { ThemedText } from "@/design/text/themed-text"
import {
  Radii,
  Spacing,
  type ThemeColor,
  useIsAccessibilityTextSize,
  useTheme,
} from "@/theme"

export type PageHeroTone = "brand" | "positive" | "warning" | "destructive"

export type PageHeroProps = {
  icon: { ios: SFSymbol; android: MaterialGlyph }
  tone?: PageHeroTone | undefined
  title: string
  /** One short sentence. A page that needs more has rows for it. */
  caption?: string | undefined
  /** In place of the caption, such as who is signed in. */
  children?: ReactNode
  testID: string
}

const TONES: Record<PageHeroTone, { disc: ThemeColor; glyph: ThemeColor }> = {
  brand: { disc: "primarySoft", glyph: "onPrimarySoft" },
  positive: { disc: "positiveSoft", glyph: "positive" },
  warning: { disc: "warningSoft", glyph: "warning" },
  destructive: { disc: "destructiveSoft", glyph: "destructive" },
}

const DISC = 72
const GLYPH = 40

/**
 * The centered opening of a page that asks or tells one thing: a symbol, a title and
 * one sentence. A page of settings opens with its rows instead.
 */
export function PageHero({
  icon,
  tone = "brand",
  title,
  caption,
  children,
  testID,
}: PageHeroProps) {
  const theme = useTheme()
  // With very large text the words need the room.
  const hasSymbol = !useIsAccessibilityTextSize()
  const colors = TONES[tone]
  return (
    <View style={styles.hero} testID={testID}>
      {hasSymbol ? (
        <View style={[styles.disc, { backgroundColor: theme[colors.disc] }]}>
          <Icon
            {...icon}
            size={GLYPH}
            color={theme[colors.glyph]}
            iosWeight="semibold"
            scaling="fixed"
          />
        </View>
      ) : null}
      <View style={styles.words}>
        <ThemedText
          type="title2"
          accessibilityRole="header"
          style={styles.centered}
          testID={`${testID}-title`}
        >
          {title}
        </ThemedText>
        {caption ? (
          <ThemedText tone="secondary" style={styles.centered}>
            {caption}
          </ThemedText>
        ) : null}
        {children}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", gap: Spacing.three },
  disc: {
    width: DISC,
    height: DISC,
    borderRadius: Radii.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  words: { alignSelf: "stretch", alignItems: "center", gap: Spacing.two },
  centered: { textAlign: "center" },
})
