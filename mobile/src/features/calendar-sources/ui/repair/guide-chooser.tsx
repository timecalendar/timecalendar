import {
  GUIDE_SCREENS,
  type LinkGuide,
} from "@timecalendar/client-core/import-recovery"
import { Pressable, StyleSheet, View } from "react-native"

import { haptics, Icon, ThemedText, type ThemedTextProps } from "@/design"
import {
  ChevronMaxFontScale,
  IconSize,
  Radii,
  Spacing,
  useTheme,
} from "@/theme"

import { GuidePicture } from "./guide-picture"
import { useRecoveryTexts } from "./use-recovery-texts"

/** Asks which screen looks like the student's: nobody knows the name of theirs. */
export function GuideChooser({
  headingRef,
  guides,
  onChoose,
}: {
  headingRef: ThemedTextProps["ref"]
  guides: readonly LinkGuide[]
  onChoose: (guide: LinkGuide) => void
}) {
  const theme = useTheme()
  const texts = useRecoveryTexts()
  return (
    <View style={styles.block}>
      <ThemedText ref={headingRef} type="sectionTitle">
        {texts.chooser.title}
      </ThemedText>
      <View style={styles.grid}>
        {guides.map((guide) => {
          const { screen } = GUIDE_SCREENS[guide]
          return (
            <Pressable
              key={guide}
              testID={`repair-link-screen-${guide}`}
              accessibilityRole="button"
              accessibilityLabel={texts.guides[guide].screen}
              android_ripple={{ color: theme.ripple, foreground: true }}
              onPress={() => {
                haptics.selection()
                onChoose(guide)
              }}
              style={({ pressed }) => [
                styles.choice,
                screen ? styles.half : styles.whole,
                { borderColor: theme.outline },
                pressed && { backgroundColor: theme.backgroundElement },
              ]}
            >
              {screen ? <GuidePicture picture={screen} decorative /> : null}
              <View style={styles.caption}>
                <ThemedText type="label" style={styles.words}>
                  {texts.guides[guide].screen}
                </ThemedText>
                <Icon
                  ios="chevron.right"
                  android="chevron_right"
                  size={IconSize.medium}
                  color={theme.textSecondary}
                  scaling="text"
                  maxFontSizeMultiplier={ChevronMaxFontScale}
                />
              </View>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: Spacing.three },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.twoHalf },
  choice: {
    padding: Spacing.two,
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radii.large,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  // Two in a row whatever the width: the gap keeps a third one out.
  half: { flexBasis: "40%", flexGrow: 1 },
  whole: { flexBasis: "100%" },
  caption: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    paddingStart: Spacing.one,
    paddingVertical: Spacing.one,
  },
  words: { flex: 1 },
})
